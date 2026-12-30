import type { SQLiteDatabase } from 'expo-sqlite';
import type { State } from 'ts-fsrs';

import {
  CARD_COLUMNS,
  cardFromRow,
  emptyCardForNote,
  type Card,
  type CardRow,
  type DailyCounts,
  type ReviewCard,
  type ReviewMode,
} from './card-types';
import { noteFromRow } from './note-row';
import type { Note } from './notes-repository';

export type ReviewRow = {
  card_id: string;
  card_note_id: string;
  card_deck_id: string;
  card_due: number;
  card_stability: number;
  card_difficulty: number;
  card_scheduled_days: number;
  card_learning_steps: number;
  card_reps: number;
  card_lapses: number;
  card_state: State;
  card_last_review: number | null;
  card_suspended: number;
  card_flags: number;
  card_buried_until: number | null;
  card_usn: number;
  card_created_at: number;
  card_updated_at: number;
  note_id: string;
  note_deck_id: string;
  note_subject: string;
  note_question: string;
  note_option_1: string;
  note_option_2: string;
  note_option_3: string;
  note_option_4: string;
  note_answer: number;
  note_explanation: string;
  note_csum: number;
  note_created_at: number;
  note_updated_at: number;
};

export function reviewCardFromRow(row: ReviewRow): ReviewCard {
  return {
    card: cardFromRow({
      id: row.card_id,
      note_id: row.card_note_id,
      deck_id: row.card_deck_id,
      due: row.card_due,
      stability: row.card_stability,
      difficulty: row.card_difficulty,
      scheduled_days: row.card_scheduled_days,
      learning_steps: row.card_learning_steps,
      reps: row.card_reps,
      lapses: row.card_lapses,
      state: row.card_state,
      last_review: row.card_last_review,
      suspended: row.card_suspended,
      flags: row.card_flags,
      buried_until: row.card_buried_until,
      usn: row.card_usn,
      created_at: row.card_created_at,
      updated_at: row.card_updated_at,
    }),
    note: noteFromRow({
      id: row.note_id,
      deck_id: row.note_deck_id,
      subject: row.note_subject,
      question: row.note_question,
      option_1: row.note_option_1,
      option_2: row.note_option_2,
      option_3: row.note_option_3,
      option_4: row.note_option_4,
      answer: row.note_answer,
      explanation: row.note_explanation,
      csum: row.note_csum,
      created_at: row.note_created_at,
      updated_at: row.note_updated_at,
    }),
  };
}

export const REVIEW_SELECT = `
SELECT
  c.id AS card_id, c.note_id AS card_note_id, c.deck_id AS card_deck_id,
  c.due AS card_due, c.stability AS card_stability, c.difficulty AS card_difficulty,
  c.scheduled_days AS card_scheduled_days, c.learning_steps AS card_learning_steps,
  c.reps AS card_reps, c.lapses AS card_lapses, c.state AS card_state,
  c.last_review AS card_last_review, c.suspended AS card_suspended,
  c.flags AS card_flags, c.buried_until AS card_buried_until, c.usn AS card_usn,
  c.created_at AS card_created_at, c.updated_at AS card_updated_at,
  n.id AS note_id, n.deck_id AS note_deck_id, n.subject AS note_subject,
  n.question AS note_question,
  n.option_1 AS note_option_1, n.option_2 AS note_option_2,
  n.option_3 AS note_option_3, n.option_4 AS note_option_4,
  n.answer AS note_answer, n.explanation AS note_explanation,
  n.csum AS note_csum,
  n.created_at AS note_created_at, n.updated_at AS note_updated_at
FROM cards c
JOIN notes n ON n.id = c.note_id
`;

/** Shared filters: not soft-deleted, not suspended, not buried, note not deleted. */
const REVIEW_BASE_FILTERS =
  'c.deleted_at IS NULL AND n.deleted_at IS NULL AND c.suspended = 0 AND (c.buried_until IS NULL OR c.buried_until <= ?)';

export const REVIEW_WHERE: Record<ReviewMode, string> = {
  all: `WHERE c.deck_id = ? AND ${REVIEW_BASE_FILTERS} AND (c.state = ? OR c.due <= ?)`,
  new: `WHERE c.deck_id = ? AND ${REVIEW_BASE_FILTERS} AND c.state = ?`,
  due: `WHERE c.deck_id = ? AND ${REVIEW_BASE_FILTERS} AND c.state != ? AND c.due <= ?`,
};

export const REVIEW_ORDER: Record<ReviewMode, string> = {
  all: 'ORDER BY CASE WHEN c.state = ? THEN 1 ELSE 0 END, c.due ASC, c.created_at ASC',
  new: 'ORDER BY c.due ASC, c.created_at ASC',
  due: 'ORDER BY c.due ASC, c.created_at ASC',
};

export const ACTIVITY_SQL = `
SELECT
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS new_count,
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS learning_count,
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS review_count,
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS relearning_count,
  COALESCE(SUM(reps), 0) AS total_reps,
  COALESCE(SUM(lapses), 0) AS total_lapses,
  MAX(last_review) AS last_review_at,
  MIN(CASE WHEN state != ? AND due > ? THEN due END) AS next_due_at
FROM cards
WHERE deck_id = ? AND deleted_at IS NULL
`;

export type ActivityRow = {
  new_count: number;
  learning_count: number;
  review_count: number;
  relearning_count: number;
  total_reps: number;
  total_lapses: number;
  last_review_at: number | null;
  next_due_at: number | null;
};

type DailyCountsRow = {
  new_count: number;
  review_count: number;
};

/** Insert the FSRS-generated card for a note (no-op if it already exists).
 *  Used by the notes repository so note + card writes stay atomic. */
export async function insertCardForNote(
  db: SQLiteDatabase,
  note: Note,
  nowMs: number,
): Promise<Card> {
  const card = emptyCardForNote(note, nowMs);
  await db.runAsync(
    `INSERT OR IGNORE INTO cards (${CARD_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    card.id,
    card.noteId,
    card.deckId,
    card.due,
    card.stability,
    card.difficulty,
    card.scheduledDays,
    card.learningSteps,
    card.reps,
    card.lapses,
    card.state,
    card.lastReview,
    card.suspended ? 1 : 0,
    card.flags,
    card.buriedUntil,
    card.usn,
    card.createdAt,
    card.updatedAt,
  );
  return card;
}

export async function selectCardById(db: SQLiteDatabase, id: string): Promise<Card | null> {
  const row = await db.getFirstAsync<CardRow>(
    `SELECT ${CARD_COLUMNS} FROM cards WHERE id = ? AND deleted_at IS NULL`,
    id,
  );
  return row ? cardFromRow(row) : null;
}

export async function selectCardByNoteId(db: SQLiteDatabase, noteId: string): Promise<Card | null> {
  const row = await db.getFirstAsync<CardRow>(
    `SELECT ${CARD_COLUMNS} FROM cards WHERE note_id = ? AND deleted_at IS NULL`,
    noteId,
  );
  return row ? cardFromRow(row) : null;
}

export async function updateCardRow(db: SQLiteDatabase, card: Card, updatedAt: number): Promise<void> {
  await db.runAsync(
    'UPDATE cards SET due = ?, stability = ?, difficulty = ?, scheduled_days = ?, learning_steps = ?, reps = ?, lapses = ?, state = ?, last_review = ?, suspended = ?, flags = ?, buried_until = ?, usn = ?, updated_at = ? WHERE id = ?',
    card.due,
    card.stability,
    card.difficulty,
    card.scheduledDays,
    card.learningSteps,
    card.reps,
    card.lapses,
    card.state,
    card.lastReview,
    card.suspended ? 1 : 0,
    card.flags,
    card.buriedUntil,
    card.usn,
    updatedAt,
    card.id,
  );
}

export async function setCardSuspended(db: SQLiteDatabase, id: string, suspended: boolean): Promise<void> {
  await db.runAsync(
    'UPDATE cards SET suspended = ?, updated_at = ? WHERE id = ?',
    suspended ? 1 : 0,
    Date.now(),
    id,
  );
}

export async function setCardFlags(db: SQLiteDatabase, id: string, flags: number): Promise<void> {
  await db.runAsync('UPDATE cards SET flags = ?, updated_at = ? WHERE id = ?', flags, Date.now(), id);
}

export async function buryCardUntil(db: SQLiteDatabase, id: string, untilMs: number): Promise<void> {
  await db.runAsync('UPDATE cards SET buried_until = ?, updated_at = ? WHERE id = ?', untilMs, Date.now(), id);
}

export async function unburyCardRow(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('UPDATE cards SET buried_until = NULL, updated_at = ? WHERE id = ?', Date.now(), id);
}

export async function unburyDeckCards(db: SQLiteDatabase, deckId: string): Promise<void> {
  await db.runAsync(
    'UPDATE cards SET buried_until = NULL, updated_at = ? WHERE deck_id = ? AND buried_until IS NOT NULL',
    Date.now(),
    deckId,
  );
}

export async function selectDailyCounts(
  db: SQLiteDatabase,
  deckId: string,
  date: string,
): Promise<DailyCounts> {
  const row = await db.getFirstAsync<DailyCountsRow>(
    'SELECT new_count, review_count FROM daily_counts WHERE date = ? AND deck_id = ?',
    date,
    deckId,
  );
  return {
    newCount: row?.new_count ?? 0,
    reviewCount: row?.review_count ?? 0,
  };
}

export async function incrementDailyCountRow(
  db: SQLiteDatabase,
  deckId: string,
  date: string,
  type: 'new' | 'review',
): Promise<void> {
  const column = type === 'new' ? 'new_count' : 'review_count';
  await db.runAsync(
    `INSERT INTO daily_counts (date, deck_id, new_count, review_count) VALUES (?, ?, ?, ?)
     ON CONFLICT(date, deck_id) DO UPDATE SET ${column} = ${column} + 1`,
    date,
    deckId,
    type === 'new' ? 1 : 0,
    type === 'review' ? 1 : 0,
  );
}
