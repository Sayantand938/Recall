/** cli-commands-settings — set-retention, get-retention, list-tags,
 *  optimize-weights, clear-weights commands. */

import type { Command } from 'commander';
import {
  MIN_REVIEWS_FOR_OPTIMIZATION,
  optimizeWeights,
  type OptimizableReview,
} from '../src/utils/fsrs-optimizer';
import {
  getDesiredRetention,
  openDb,
  setDesiredRetention,
  withDb,
  type Db,
} from './cli-db';
import { tsv } from './cli-output';

/** Settings key for custom FSRS-6 weights (mirrors src/data/settings-repository). */
const FSRS_WEIGHTS_KEY = 'fsrs_weights';
const FSRS_WEIGHT_COUNT = 21;

type RevlogRow = {
  card_id: string;
  rating: number;
  scheduled_days: number;
  previous_days: number;
  duration_ms: number;
  reviewed_at: number;
};

/** Total stored reviews (mirrors revlogRepository.getReviewCount). */
function getReviewCount(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS count FROM revlog').get() as { count: number };
  return row.count;
}

/** All reviews ordered by card_id, reviewed_at ASC, mapped to the optimizer's
 *  input shape (mirrors revlogRepository.listAllForOptimization). */
function listReviewsForOptimization(db: Db): OptimizableReview[] {
  const rows = db
    .prepare(
      `SELECT card_id, rating, scheduled_days, previous_days, duration_ms, reviewed_at
       FROM revlog
       ORDER BY card_id ASC, reviewed_at ASC, id ASC`,
    )
    .all() as RevlogRow[];
  return rows.map((row) => ({
    cardId: row.card_id,
    rating: row.rating,
    scheduledDays: row.scheduled_days,
    previousDays: row.previous_days,
    reviewedAt: row.reviewed_at,
    durationMs: row.duration_ms,
  }));
}

/** Custom FSRS-6 weights from settings, or null when unset or corrupt
 *  (mirrors settingsRepository.getWeights). */
function getStoredWeights(db: Db): number[] | null {
  const row = db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get(FSRS_WEIGHTS_KEY) as { value: string } | undefined;
  if (!row) return null;
  try {
    const parsed: unknown = JSON.parse(row.value);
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

/** Persist custom FSRS-6 weights (mirrors settingsRepository.setWeights). */
function setStoredWeights(db: Db, weights: number[]): void {
  if (
    !Array.isArray(weights) ||
    weights.length !== FSRS_WEIGHT_COUNT ||
    weights.some((w) => !Number.isFinite(w))
  ) {
    throw new Error(`fsrs_weights must be an array of ${FSRS_WEIGHT_COUNT} finite numbers`);
  }
  db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
  ).run(FSRS_WEIGHTS_KEY, JSON.stringify(weights), Date.now());
}

export function registerSettingsCommands(program: Command): void {
  const dbPath = (): string => program.opts().db as string;

  // --- set-retention -------------------------------------------------------
  program
    .command('set-retention')
    .description('Set desired retention (0.70-0.97)')
    .argument('<value>', 'desired retention, e.g. 0.9')
    .action((value: string) => {
      withDb(dbPath(), (db) => {
        const parsed = Number(value);
        setDesiredRetention(db, parsed);
        console.log(`desired_retention: ${getDesiredRetention(db)}`);
      });
    });

  // --- get-retention -------------------------------------------------------
  program
    .command('get-retention')
    .description('Show current desired retention')
    .action(() => {
      withDb(dbPath(), (db) => {
        console.log(`desired_retention: ${getDesiredRetention(db)}`);
      });
    });

  // --- list-tags -----------------------------------------------------------
  program
    .command('list-tags')
    .description('List all tags with usage counts (TSV: id, name, count)')
    .action(() => {
      withDb(dbPath(), (db) => {
        const rows = db
          .prepare(
            `SELECT t.id, t.name, COUNT(nt.note_id) AS count
             FROM tags t
             LEFT JOIN note_tags nt ON nt.tag_id = t.id
             WHERE t.deleted_at IS NULL
             GROUP BY t.id
             ORDER BY t.created_at ASC, t.id ASC`,
          )
          .all() as { id: string; name: string; count: number }[];
        tsv([['id', 'name', 'count'], ...rows.map((r) => [r.id, r.name, r.count])]);
      });
    });

  // --- optimize-weights ----------------------------------------------------
  program
    .command('optimize-weights')
    .description(
      `Fit FSRS-6 weights to review history (needs >= ${MIN_REVIEWS_FOR_OPTIMIZATION} reviews)`,
    )
    .action(async () => {
      // Same connection pattern as the async `review` command: open, try/finally.
      // The optimizer itself is pure and never touches the database.
      const db = openDb(dbPath());
      try {
        const count = getReviewCount(db);
        if (count < MIN_REVIEWS_FOR_OPTIMIZATION) {
          throw new Error(
            `optimize-weights needs at least ${MIN_REVIEWS_FOR_OPTIMIZATION} reviews ` +
              `(have ${count}); collect more history first`,
          );
        }
        const reviews = listReviewsForOptimization(db);
        const currentWeights = getStoredWeights(db);

        const result = await optimizeWeights(reviews, currentWeights ?? undefined);

        // Persist only when the fit actually improved on the starting weights.
        if (result.improved) {
          setStoredWeights(db, result.weights);
        }

        let maxAbsDelta = 0;
        let squaredDeltaSum = 0;
        for (let i = 0; i < result.weights.length; i++) {
          const delta = result.weights[i] - result.previousWeights[i];
          maxAbsDelta = Math.max(maxAbsDelta, Math.abs(delta));
          squaredDeltaSum += delta * delta;
        }
        console.log(`review_count: ${result.reviewCount}`);
        console.log(`rmse: ${result.rmse.toFixed(6)}`);
        console.log(`improved: ${result.improved}`);
        console.log(`weight_change_max_abs: ${maxAbsDelta.toFixed(6)}`);
        console.log(`weight_change_l2: ${Math.sqrt(squaredDeltaSum).toFixed(6)}`);
        if (result.improved) {
          console.log('weights_saved: true');
        } else {
          console.log('no improvement found');
          console.log('weights_saved: false');
        }
      } finally {
        db.close();
      }
    });

  // --- clear-weights -------------------------------------------------------
  program
    .command('clear-weights')
    .description('Clear custom FSRS weights, reverting to ts-fsrs defaults')
    .action(() => {
      withDb(dbPath(), (db) => {
        const hadWeights = getStoredWeights(db) !== null;
        db.prepare('DELETE FROM settings WHERE key = ?').run(FSRS_WEIGHTS_KEY);
        console.log(
          hadWeights
            ? 'fsrs_weights: cleared (scheduler now uses ts-fsrs defaults)'
            : 'fsrs_weights: none set (already using ts-fsrs defaults)',
        );
      });
    });
}
