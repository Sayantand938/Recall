import { getDatabase } from './database';

/** What happens when a card lapses past the leech threshold. */
export type LeechAction = 'none' | 'tag' | 'suspend';

/** Default values for every typed setting. */
export const SETTING_DEFAULTS = {
  learningSteps: '1m,10m',
  relearningSteps: '10m',
  maximumInterval: 36500,
  leechThreshold: 8,
  leechAction: 'none' as LeechAction,
  dailyNewLimit: 20,
  dailyReviewLimit: 200,
} as const;

/** Allowed min/max ranges for numeric settings. */
export const SETTING_RANGES = {
  maximumInterval: { min: 1, max: 36500 },
  leechThreshold: { min: 1, max: 100 },
  dailyNewLimit: { min: 0, max: 9999 },
  dailyReviewLimit: { min: 0, max: 99999 },
} as const;

const STEPS_PATTERN = /^\d+[mhd]$/;

/** Normalize a comma-separated learning-steps string like "1m, 10m".
 *  Each step must be a whole number followed by m (minutes), h (hours),
 *  or d (days). Returns the canonical comma-joined form, or null when
 *  any step is invalid or the list is empty. */
export function normalizeSteps(input: string): string | null {
  const parts = input.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (!STEPS_PATTERN.test(part)) return null;
  }
  return parts.join(',');
}

/** Async key-value settings repository — mirrors DB calls, so callers `await`.
 *  Values are stored as TEXT; typed getters parse them with a fallback. */
export interface SettingsRepository {
  /** Raw stored value for a key, or null if the key has never been set. */
  get(key: string): Promise<string | null>;
  /** Insert or replace a key's value, stamping `updated_at`. */
  set(key: string, value: string): Promise<void>;
  /** Parsed numeric value for a key, or `fallback` if unset or unparseable. */
  getNumber(key: string, fallback: number): Promise<number>;
  /** FSRS desired retention ('desired_retention'), fallback 0.9. */
  getDesiredRetention(): Promise<number>;
  /** Set FSRS desired retention; must be within 0.70–0.97. */
  setDesiredRetention(value: number): Promise<void>;
  /** FSRS learning steps as a normalized string (e.g. '1m,10m'). */
  getLearningSteps(): Promise<string>;
  /** Set FSRS learning steps; must pass normalizeSteps validation. */
  setLearningSteps(steps: string): Promise<void>;
  /** FSRS relearning steps as a normalized string (e.g. '10m'). */
  getRelearningSteps(): Promise<string>;
  /** Set FSRS relearning steps; must pass normalizeSteps validation. */
  setRelearningSteps(steps: string): Promise<void>;
  /** Maximum review interval in days, fallback 36500. */
  getMaximumInterval(): Promise<number>;
  /** Set the maximum interval in days. */
  setMaximumInterval(days: number): Promise<void>;
  /** Lapse count at which a card is a leech, fallback 8. */
  getLeechThreshold(): Promise<number>;
  /** Set the leech threshold (lapses). */
  setLeechThreshold(value: number): Promise<void>;
  /** Action taken when a card becomes a leech, fallback 'none'. */
  getLeechAction(): Promise<LeechAction>;
  /** Set the leech action. */
  setLeechAction(action: LeechAction): Promise<void>;
  /** Maximum new cards per day ('daily_new_limit'), fallback 20. */
  getDailyNewLimit(): Promise<number>;
  /** Set the daily new-card limit; must be a non-negative integer. */
  setDailyNewLimit(value: number): Promise<void>;
  /** Maximum reviews per day ('daily_review_limit'), fallback 200. */
  getDailyReviewLimit(): Promise<number>;
  /** Set the daily review limit; must be a non-negative integer. */
  setDailyReviewLimit(value: number): Promise<void>;
  /** Custom FSRS-6 weights as a 21-element number array, or null if unset
   *  (scheduler falls back to ts-fsrs defaults). Stored as JSON. */
  getWeights(): Promise<number[] | null>;
  /** Set custom FSRS-6 weights; must be exactly 21 finite numbers. */
  setWeights(weights: number[]): Promise<void>;
  /** Clear custom weights, reverting to ts-fsrs defaults. */
  clearWeights(): Promise<void>;
}

type SettingRow = {
  value: string;
};

const DESIRED_RETENTION_KEY = 'desired_retention';
const DEFAULT_DESIRED_RETENTION = 0.9;
const MIN_DESIRED_RETENTION = 0.7;
const MAX_DESIRED_RETENTION = 0.97;

const LEARNING_STEPS_KEY = 'learning_steps';
const RELEARNING_STEPS_KEY = 'relearning_steps';
const MAXIMUM_INTERVAL_KEY = 'maximum_interval';
const LEECH_THRESHOLD_KEY = 'leech_threshold';
const LEECH_ACTION_KEY = 'leech_action';
const DAILY_NEW_LIMIT_KEY = 'daily_new_limit';
const DAILY_REVIEW_LIMIT_KEY = 'daily_review_limit';
const FSRS_WEIGHTS_KEY = 'fsrs_weights';
const FSRS_WEIGHT_COUNT = 21;

const LEECH_ACTIONS: readonly LeechAction[] = ['none', 'tag', 'suspend'];

class SQLiteSettingsRepository implements SettingsRepository {
  async get(key: string): Promise<string | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<SettingRow>(
      'SELECT value FROM settings WHERE key = ?',
      key,
    );
    return row?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      key,
      value,
      Date.now(),
    );
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const raw = await this.get(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  async getDesiredRetention(): Promise<number> {
    return this.getNumber(DESIRED_RETENTION_KEY, DEFAULT_DESIRED_RETENTION);
  }

  async setDesiredRetention(value: number): Promise<void> {
    if (!Number.isFinite(value) || value < MIN_DESIRED_RETENTION || value > MAX_DESIRED_RETENTION) {
      throw new Error(
        `desired_retention must be between ${MIN_DESIRED_RETENTION} and ${MAX_DESIRED_RETENTION}, got ${value}`,
      );
    }
    await this.set(DESIRED_RETENTION_KEY, String(value));
  }

  async getLearningSteps(): Promise<string> {
    return (await this.get(LEARNING_STEPS_KEY)) ?? SETTING_DEFAULTS.learningSteps;
  }

  async setLearningSteps(steps: string): Promise<void> {
    const normalized = normalizeSteps(steps);
    if (normalized === null) {
      throw new Error(`Invalid learning steps: ${steps}`);
    }
    await this.set(LEARNING_STEPS_KEY, normalized);
  }

  async getRelearningSteps(): Promise<string> {
    return (await this.get(RELEARNING_STEPS_KEY)) ?? SETTING_DEFAULTS.relearningSteps;
  }

  async setRelearningSteps(steps: string): Promise<void> {
    const normalized = normalizeSteps(steps);
    if (normalized === null) {
      throw new Error(`Invalid relearning steps: ${steps}`);
    }
    await this.set(RELEARNING_STEPS_KEY, normalized);
  }

  async getMaximumInterval(): Promise<number> {
    return this.getNumber(MAXIMUM_INTERVAL_KEY, SETTING_DEFAULTS.maximumInterval);
  }

  async setMaximumInterval(days: number): Promise<void> {
    const { min, max } = SETTING_RANGES.maximumInterval;
    if (!Number.isInteger(days) || days < min || days > max) {
      throw new Error(`maximum_interval must be an integer between ${min} and ${max}, got ${days}`);
    }
    await this.set(MAXIMUM_INTERVAL_KEY, String(days));
  }

  async getLeechThreshold(): Promise<number> {
    return this.getNumber(LEECH_THRESHOLD_KEY, SETTING_DEFAULTS.leechThreshold);
  }

  async setLeechThreshold(value: number): Promise<void> {
    const { min, max } = SETTING_RANGES.leechThreshold;
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`leech_threshold must be an integer between ${min} and ${max}, got ${value}`);
    }
    await this.set(LEECH_THRESHOLD_KEY, String(value));
  }

  async getLeechAction(): Promise<LeechAction> {
    const raw = await this.get(LEECH_ACTION_KEY);
    if (raw !== null && (LEECH_ACTIONS as readonly string[]).includes(raw)) {
      return raw as LeechAction;
    }
    return SETTING_DEFAULTS.leechAction;
  }

  async setLeechAction(action: LeechAction): Promise<void> {
    if (!(LEECH_ACTIONS as readonly string[]).includes(action)) {
      throw new Error(`Invalid leech action: ${action}`);
    }
    await this.set(LEECH_ACTION_KEY, action);
  }

  async getDailyNewLimit(): Promise<number> {
    return this.getNumber(DAILY_NEW_LIMIT_KEY, SETTING_DEFAULTS.dailyNewLimit);
  }

  async setDailyNewLimit(value: number): Promise<void> {
    const { min, max } = SETTING_RANGES.dailyNewLimit;
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`daily_new_limit must be an integer between ${min} and ${max}, got ${value}`);
    }
    await this.set(DAILY_NEW_LIMIT_KEY, String(value));
  }

  async getDailyReviewLimit(): Promise<number> {
    return this.getNumber(DAILY_REVIEW_LIMIT_KEY, SETTING_DEFAULTS.dailyReviewLimit);
  }

  async setDailyReviewLimit(value: number): Promise<void> {
    const { min, max } = SETTING_RANGES.dailyReviewLimit;
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`daily_review_limit must be an integer between ${min} and ${max}, got ${value}`);
    }
    await this.set(DAILY_REVIEW_LIMIT_KEY, String(value));
  }

  async getWeights(): Promise<number[] | null> {
    const raw = await this.get(FSRS_WEIGHTS_KEY);
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (
        Array.isArray(parsed) &&
        parsed.length === FSRS_WEIGHT_COUNT &&
        parsed.every((w) => typeof w === 'number' && Number.isFinite(w))
      ) {
        return parsed as number[];
      }
    } catch {
      // Corrupt JSON — fall through to null.
    }
    return null;
  }

  async setWeights(weights: number[]): Promise<void> {
    if (
      !Array.isArray(weights) ||
      weights.length !== FSRS_WEIGHT_COUNT ||
      weights.some((w) => !Number.isFinite(w))
    ) {
      throw new Error(
        `fsrs_weights must be an array of ${FSRS_WEIGHT_COUNT} finite numbers`,
      );
    }
    await this.set(FSRS_WEIGHTS_KEY, JSON.stringify(weights));
  }

  async clearWeights(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM settings WHERE key = ?', FSRS_WEIGHTS_KEY);
  }
}

export const settingsRepository: SettingsRepository = new SQLiteSettingsRepository();
