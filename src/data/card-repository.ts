import { fsrs, Rating, State } from 'ts-fsrs';

import {
  ACTIVITY_SQL,
  REVIEW_ORDER,
  REVIEW_SELECT,
  REVIEW_WHERE,
  buryCardUntil,
  incrementDailyCountRow,
  insertCardForNote,
  reviewCardFromRow,
  selectCardById,
  selectCardByNoteId,
  selectDailyCounts,
  setCardFlags,
  setCardSuspended,
  unburyCardRow,
  unburyDeckCards,
  updateCardRow,
  type ActivityRow,
  type ReviewRow,
} from './card-queries';
import {
  fromFsrsCard,
  toFsrsCard,
  toGrade,
  type Card,
  type DailyCounts,
  type DeckActivity,
  type ReviewCard,
  type ReviewMode,
} from './card-types';
import { getDatabase } from './database';
import { NOTE_COLUMNS, noteFromRow, type NoteRow } from './note-row';
import { revlogRepository, ReviewType } from './revlog-repository';
import { SETTING_DEFAULTS, settingsRepository } from './settings-repository';

export { Rating, insertCardForNote };
export type { Card, ReviewCard, ReviewMode, DeckActivity, DailyCounts } from './card-types';

/** Parse a comma-separated steps string (e.g. "1m,10m") into ts-fsrs Steps format. */
type FsrsStep = `${number}h` | `${number}m` | `${number}d`;
function parseSteps(stepsStr: string): FsrsStep[] {
  return stepsStr
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is FsrsStep => /^\d+[mhd]$/.test(s));
}

/** Create an FSRS scheduler with all user settings applied:
 *  desired retention, fuzz, learning/relearning steps, maximum interval,
 *  and custom FSRS weights (when set via weight optimization). */
async function createScheduler() {
  const [desiredRetention, learningStepsStr, relearningStepsStr, maximumInterval, customWeights] =
    await Promise.all([
      settingsRepository.getDesiredRetention(),
      settingsRepository.getLearningSteps(),
      settingsRepository.getRelearningSteps(),
      settingsRepository.getMaximumInterval(),
      settingsRepository.getWeights(),
    ]);
  return fsrs({
    enable_fuzz: true,
    request_retention: desiredRetention,
    learning_steps: parseSteps(learningStepsStr),
    relearning_steps: parseSteps(relearningStepsStr),
    maximum_interval: maximumInterval,
    ...(customWeights !== null ? { w: customWeights } : {}),
  });
}

/** Format a date as a local calendar day (YYYY-MM-DD), not a UTC day. */
function localDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

/** Sync UI-display check using the default leech threshold (8).
 *  The authoritative check in review() reads the user's setting. */
export function isLeech(card: Card): boolean {
  return card.lapses >= SETTING_DEFAULTS.leechThreshold;
}

/** Async repository interface — mirrors DB calls, so callers `await`. */
export interface CardRepository {
  /** Generate a card for every note in the deck that lacks one. */
  ensureCardsForDeck(deckId: string): Promise<void>;
  /** Review queue for a mode. `all` = due cards first, then new.
   *  Excludes suspended, buried, and soft-deleted cards. */
  getReviewQueue(deckId: string, mode?: ReviewMode, now?: Date): Promise<ReviewCard[]>;
  getDeckActivity(deckId: string, now?: Date): Promise<DeckActivity>;
  getById(id: string): Promise<Card | null>;
  /** Look up a card by its note ID (cards are 1:1 with notes). */
  getByNoteId(noteId: string): Promise<Card | null>;
  /** Apply an FSRS grade, persist the rescheduled card, and log to revlog.
   *  `durationMs` is the time the user spent on this card. */
  review(id: string, rating: Rating, now?: Date, durationMs?: number): Promise<Card | null>;
  /** Restore a card to a previous state (used for undo). */
  restore(card: Card): Promise<void>;
  /** Suspend or unsuspend a card. Suspended cards are excluded from review queues. */
  setSuspended(id: string, suspended: boolean): Promise<void>;
  /** Set the card's flag (0=none, 1=red, 2=orange, 3=green, 4=blue, 5=pink, 6=turquoise, 7=purple). */
  setFlags(id: string, flags: number): Promise<void>;
  /** Total number of reviews across all cards (for FSRS optimization gating). */
  getReviewCount(): Promise<number>;
  /** Bury a card until `untilMs` (epoch ms). Buried cards are excluded from
   *  review queues until that time passes. */
  buryCard(id: string, untilMs: number): Promise<void>;
  /** Unbury a single card (clear its buried_until). */
  unburyCard(id: string): Promise<void>;
  /** Unbury every card in a deck. */
  unburyAll(deckId: string): Promise<void>;
  /** Daily new/review counts for a deck on a local calendar day (YYYY-MM-DD). */
  getDailyCounts(deckId: string, date: string): Promise<DailyCounts>;
  /** Increment the daily new or review count for a deck on a date. */
  incrementDailyCount(deckId: string, date: string, type: 'new' | 'review'): Promise<void>;
}

/** Determine the revlog review_type from the card's state BEFORE scheduling. */
function reviewTypeForState(state: State): ReviewType {
  switch (state) {
    case State.New:
    case State.Learning:
      return ReviewType.Learn;
    case State.Review:
      return ReviewType.Review;
    case State.Relearning:
      return ReviewType.Relearn;
    default:
      return ReviewType.Learn;
  }
}

class SQLiteCardRepository implements CardRepository {
  async ensureCardsForDeck(deckId: string): Promise<void> {
    const db = await getDatabase();
    const noteRows = await db.getAllAsync<NoteRow>(
      `SELECT ${NOTE_COLUMNS} FROM notes WHERE deck_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, rowid ASC`,
      deckId,
    );
    if (noteRows.length === 0) return;
    const nowMs = Date.now();
    await db.withTransactionAsync(async () => {
      for (const row of noteRows) {
        await insertCardForNote(db, noteFromRow(row), nowMs);
      }
    });
  }

  async getReviewQueue(
    deckId: string,
    mode: ReviewMode = 'all',
    now: Date = new Date(),
  ): Promise<ReviewCard[]> {
    await this.ensureCardsForDeck(deckId);
    const db = await getDatabase();
    const sql = `${REVIEW_SELECT} ${REVIEW_WHERE[mode]} ${REVIEW_ORDER[mode]}`;
    const nowMs = now.getTime();
    const params =
      mode === 'new'
        ? [deckId, nowMs, State.New]
        : mode === 'due'
          ? [deckId, nowMs, State.New, nowMs]
          : [deckId, nowMs, State.New, nowMs, State.New];
    const rows = await db.getAllAsync<ReviewRow>(sql, params);
    let result = rows.map(reviewCardFromRow);

    // Apply daily limits: cap new cards and due (review) cards per day.
    if (mode !== 'due') {
      const today = localDateString(now);
      const [counts, newLimit] = await Promise.all([
        this.getDailyCounts(deckId, today),
        settingsRepository.getDailyNewLimit(),
      ]);
      const remainingNew = Math.max(0, newLimit - counts.newCount);
      if (remainingNew <= 0) {
        result = result.filter((entry) => entry.card.state !== State.New);
      } else {
        let newSeen = 0;
        result = result.filter((entry) => {
          if (entry.card.state !== State.New) return true;
          newSeen += 1;
          return newSeen <= remainingNew;
        });
      }
    }

    if (mode !== 'new') {
      const today = localDateString(now);
      const [counts, reviewLimit] = await Promise.all([
        this.getDailyCounts(deckId, today),
        settingsRepository.getDailyReviewLimit(),
      ]);
      const remainingReview = Math.max(0, reviewLimit - counts.reviewCount);
      if (remainingReview <= 0) {
        result = result.filter((entry) => entry.card.state === State.New);
      } else {
        let reviewSeen = 0;
        result = result.filter((entry) => {
          if (entry.card.state === State.New) return true;
          reviewSeen += 1;
          return reviewSeen <= remainingReview;
        });
      }
    }

    return result;
  }

  async getDeckActivity(deckId: string, now: Date = new Date()): Promise<DeckActivity> {
    await this.ensureCardsForDeck(deckId);
    const db = await getDatabase();
    const row = await db.getFirstAsync<ActivityRow>(
      ACTIVITY_SQL,
      State.New,
      State.Learning,
      State.Review,
      State.Relearning,
      State.New,
      now.getTime(),
      deckId,
    );
    return {
      newCount: row?.new_count ?? 0,
      learningCount: row?.learning_count ?? 0,
      reviewCount: row?.review_count ?? 0,
      relearningCount: row?.relearning_count ?? 0,
      totalReps: row?.total_reps ?? 0,
      totalLapses: row?.total_lapses ?? 0,
      lastReviewAt: row?.last_review_at ?? null,
      nextDueAt: row?.next_due_at ?? null,
    };
  }

  async getById(id: string): Promise<Card | null> {
    const db = await getDatabase();
    return selectCardById(db, id);
  }

  async getByNoteId(noteId: string): Promise<Card | null> {
    const db = await getDatabase();
    return selectCardByNoteId(db, noteId);
  }

  async review(id: string, rating: Rating, now: Date = new Date(), durationMs: number = 0): Promise<Card | null> {
    const grade = toGrade(rating);
    if (grade === null) return null;
    const existing = await this.getById(id);
    if (!existing) return null;

    // Capture the review type from the card's state BEFORE scheduling.
    const reviewType = reviewTypeForState(existing.state);
    const previousDays = existing.scheduledDays;
    const scheduler = await createScheduler();
    const scheduled = scheduler.repeat(toFsrsCard(existing), now)[grade].card;
    const updated = fromFsrsCard(
      scheduled,
      {
        id: existing.id,
        noteId: existing.noteId,
        deckId: existing.deckId,
        createdAt: existing.createdAt,
        suspended: existing.suspended,
        flags: existing.flags,
        buriedUntil: existing.buriedUntil,
        usn: existing.usn,
      },
      now.getTime(),
    );

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await updateCardRow(db, updated, updated.updatedAt);
      await revlogRepository.add({
        cardId: id,
        rating: grade,
        reviewType,
        scheduledDays: updated.scheduledDays,
        previousDays,
        durationMs,
        reviewedAt: now.getTime(),
        snapshot: JSON.stringify(existing),
      });
    });

    // Increment daily count for this deck.
    const today = localDateString(now);
    const countType = existing.state === State.New ? 'new' : 'review';
    await this.incrementDailyCount(existing.deckId, today, countType);

    // Apply leech action if the card just crossed the leech threshold.
    const leechThreshold = await settingsRepository.getLeechThreshold();
    if (updated.lapses >= leechThreshold && existing.lapses < leechThreshold) {
      const leechAction = await settingsRepository.getLeechAction();
      if (leechAction === 'suspend') {
        await this.setSuspended(id, true);
        updated.suspended = true;
      }
      // 'tag' and 'none' are no-ops at the repository level — tagging is
      // handled by the UI layer which has access to the tags repository.
    }

    return updated;
  }

  async restore(card: Card): Promise<void> {
    const db = await getDatabase();
    await updateCardRow(db, card, Date.now());
  }

  async setSuspended(id: string, suspended: boolean): Promise<void> {
    const db = await getDatabase();
    await setCardSuspended(db, id, suspended);
  }

  async setFlags(id: string, flags: number): Promise<void> {
    const db = await getDatabase();
    await setCardFlags(db, id, flags);
  }

  async getReviewCount(): Promise<number> {
    return revlogRepository.getReviewCount();
  }

  async buryCard(id: string, untilMs: number): Promise<void> {
    const db = await getDatabase();
    await buryCardUntil(db, id, untilMs);
  }

  async unburyCard(id: string): Promise<void> {
    const db = await getDatabase();
    await unburyCardRow(db, id);
  }

  async unburyAll(deckId: string): Promise<void> {
    const db = await getDatabase();
    await unburyDeckCards(db, deckId);
  }

  async getDailyCounts(deckId: string, date: string): Promise<DailyCounts> {
    const db = await getDatabase();
    return selectDailyCounts(db, deckId, date);
  }

  async incrementDailyCount(deckId: string, date: string, type: 'new' | 'review'): Promise<void> {
    const db = await getDatabase();
    await incrementDailyCountRow(db, deckId, date, type);
  }
}

export const cardRepository: CardRepository = new SQLiteCardRepository();
