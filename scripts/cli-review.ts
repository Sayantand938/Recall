/**
 * cli-review — review queue, rating parsing, and FSRS scheduling logic
 * (mirrors cardRepository.getReviewQueue / cardRepository.review).
 */

import {
  fsrs,
  State,
  type Card as FsrsCard,
  type Grade,
} from 'ts-fsrs';
import {
  ensureCardsForDeck,
  getDesiredRetention,
  reviewTypeForState,
  type CardRow,
  type Db,
} from './cli-db';

// ---------------------------------------------------------------------------
// Review queue (mirrors cardRepository.getReviewQueue)
// ---------------------------------------------------------------------------

export type QueueRow = CardRow & {
  note_question: string;
  note_option_1: string;
  note_option_2: string;
  note_option_3: string;
  note_option_4: string;
  note_answer: number;
  note_explanation: string;
};

export type ReviewMode = 'new' | 'due' | 'all';

const QUEUE_SELECT = `
SELECT
  c.id, c.note_id, c.deck_id, c.due, c.stability, c.difficulty, c.scheduled_days,
  c.learning_steps, c.reps, c.lapses, c.state, c.last_review, c.suspended,
  c.flags, c.buried_until, c.usn, c.created_at, c.updated_at, c.deleted_at,
  n.question AS note_question,
  n.option_1 AS note_option_1,
  n.option_2 AS note_option_2,
  n.option_3 AS note_option_3,
  n.option_4 AS note_option_4,
  n.answer AS note_answer,
  n.explanation AS note_explanation
FROM cards c
JOIN notes n ON n.id = c.note_id
`;

const QUEUE_WHERE: Record<ReviewMode, string> = {
  all: 'WHERE c.deck_id = ? AND c.suspended = 0 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (c.state = ? OR c.due <= ?)',
  new: 'WHERE c.deck_id = ? AND c.suspended = 0 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND c.state = ?',
  due: 'WHERE c.deck_id = ? AND c.suspended = 0 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND c.state != ? AND c.due <= ?',
};

const QUEUE_ORDER: Record<ReviewMode, string> = {
  all: 'ORDER BY CASE WHEN c.state = ? THEN 1 ELSE 0 END, c.due ASC, c.created_at ASC',
  new: 'ORDER BY c.due ASC, c.created_at ASC',
  due: 'ORDER BY c.due ASC, c.created_at ASC',
};

export function getReviewQueue(db: Db, deckId: string, mode: ReviewMode, nowMs: number): QueueRow[] {
  ensureCardsForDeck(db, deckId, nowMs);
  const sql = `${QUEUE_SELECT} ${QUEUE_WHERE[mode]} ${QUEUE_ORDER[mode]}`;
  const params =
    mode === 'new'
      ? [deckId, State.New]
      : mode === 'due'
        ? [deckId, State.New, nowMs]
        : [deckId, State.New, nowMs, State.New];
  return db.prepare(sql).all(...params) as QueueRow[];
}

// ---------------------------------------------------------------------------
// Rating parsing
// ---------------------------------------------------------------------------

export const RATING_NAMES: Record<number, string> = {
  1: 'again',
  2: 'hard',
  3: 'good',
  4: 'easy',
};

/** Parse a rating word. Returns null for skip/empty/unknown input. */
export function parseRating(raw: string): Grade | null {
  switch (raw.trim().toLowerCase()) {
    case 'again':
    case 'a':
      return 1;
    case 'hard':
    case 'h':
      return 2;
    case 'good':
    case 'g':
      return 3;
    case 'easy':
    case 'e':
      return 4;
    default:
      return null;
  }
}

export function parseRatingOrThrow(raw: string): Grade {
  const grade = parseRating(raw);
  if (grade === null) {
    throw new Error(`Invalid rating "${raw}" — expected one of: again, hard, good, easy`);
  }
  return grade;
}

export function stateName(state: number): string {
  switch (state) {
    case State.New:
      return 'new';
    case State.Learning:
      return 'learning';
    case State.Review:
      return 'review';
    case State.Relearning:
      return 'relearning';
    default:
      return `unknown(${state})`;
  }
}

// ---------------------------------------------------------------------------
// FSRS scheduling (mirrors cardRepository.review)
// ---------------------------------------------------------------------------

function toFsrsCard(row: CardRow): FsrsCard {
  return {
    due: new Date(row.due),
    stability: row.stability,
    difficulty: row.difficulty,
    scheduled_days: row.scheduled_days,
    learning_steps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state,
    last_review: row.last_review === null ? undefined : new Date(row.last_review),
  };
}

/** Camel-case card object, same shape the app stores in revlog.snapshot. */
function cardSnapshot(row: CardRow): string {
  return JSON.stringify({
    id: row.id,
    noteId: row.note_id,
    deckId: row.deck_id,
    due: row.due,
    stability: row.stability,
    difficulty: row.difficulty,
    scheduledDays: row.scheduled_days,
    learningSteps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state,
    lastReview: row.last_review,
    suspended: row.suspended !== 0,
    flags: row.flags,
    buriedUntil: row.buried_until,
    usn: row.usn,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  });
}

/** Apply an FSRS grade, persist the rescheduled card, and log to revlog
 *  (same as cardRepository.review). Returns the updated scheduling fields. */
export function applyReview(
  db: Db,
  card: CardRow,
  grade: Grade,
  now: Date,
  durationMs: number,
): { due: number; scheduledDays: number; state: State; stability: number; difficulty: number } {
  const scheduler = fsrs({
    enable_fuzz: true,
    request_retention: getDesiredRetention(db),
  });
  const reviewType = reviewTypeForState(card.state);
  const scheduled = scheduler.repeat(toFsrsCard(card), now)[grade].card;
  const updated = {
    due: scheduled.due.getTime(),
    stability: scheduled.stability,
    difficulty: scheduled.difficulty,
    scheduledDays: scheduled.scheduled_days,
    learningSteps: scheduled.learning_steps,
    reps: scheduled.reps,
    lapses: scheduled.lapses,
    state: scheduled.state,
    lastReview: scheduled.last_review ? scheduled.last_review.getTime() : null,
  };

  const txn = db.transaction(() => {
    db.prepare(
      `UPDATE cards SET due = ?, stability = ?, difficulty = ?, scheduled_days = ?,
       learning_steps = ?, reps = ?, lapses = ?, state = ?, last_review = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      updated.due,
      updated.stability,
      updated.difficulty,
      updated.scheduledDays,
      updated.learningSteps,
      updated.reps,
      updated.lapses,
      updated.state,
      updated.lastReview,
      now.getTime(),
      card.id,
    );
    db.prepare(
      `INSERT INTO revlog (card_id, rating, review_type, scheduled_days, previous_days, duration_ms, reviewed_at, snapshot)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      card.id,
      grade,
      reviewType,
      updated.scheduledDays,
      card.scheduled_days,
      durationMs,
      now.getTime(),
      cardSnapshot(card),
    );
  });
  txn();
  return updated;
}
