import type { SQLiteDatabase } from 'expo-sqlite';
import { createEmptyCard, FSRS, Rating, State, type Card as FsrsCard, type Grade } from 'ts-fsrs';

import { getDatabase } from './database';
import { NOTE_COLUMNS, noteFromRow, type NoteRow } from './note-row';
import type { Note } from './notes-repository';

export { Rating };

/** One reviewable card, generated from a note by the FSRS scheduler.
 *  Scheduling fields mirror ts-fsrs' Card; dates are epoch milliseconds. */
export type Card = {
  id: string;
  noteId: string;
  deckId: string;
  due: number;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: State;
  lastReview: number | null;
  suspended: boolean;
  createdAt: number;
  updatedAt: number;
};

/** A card plus the note content the review screen presents. */
export type ReviewCard = {
  card: Card;
  note: Note;
};

/** Which slice of the deck to study: `new` = never-reviewed cards,
 *  `due` = learning/review cards whose due time has passed, `all` = both. */
export type ReviewMode = 'new' | 'due' | 'all';

/** Real aggregates over a deck's cards, for the Activity widget. */
export type DeckActivity = {
  newCount: number;
  learningCount: number;
  reviewCount: number;
  relearningCount: number;
  totalReps: number;
  totalLapses: number;
  lastReviewAt: number | null;
  nextDueAt: number | null;
};

/** Async repository interface — mirrors DB calls, so callers `await`. */
export interface CardRepository {
  /** Generate a card for every note in the deck that lacks one. */
  ensureCardsForDeck(deckId: string): Promise<void>;
  /** Review queue for a mode. `all` = due cards first, then new. */
  getReviewQueue(deckId: string, mode?: ReviewMode, now?: Date): Promise<ReviewCard[]>;
  getDeckActivity(deckId: string, now?: Date): Promise<DeckActivity>;
  getById(id: string): Promise<Card | null>;
  /** Apply an FSRS grade and persist the rescheduled card. */
  review(id: string, rating: Rating, now?: Date): Promise<Card | null>;
}

type CardRow = {
  id: string;
  note_id: string;
  deck_id: string;
  due: number;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: State;
  last_review: number | null;
  suspended: number;
  created_at: number;
  updated_at: number;
};

const CARD_COLUMNS =
  'id, note_id, deck_id, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state, last_review, suspended, created_at, updated_at';

function cardFromRow(row: CardRow): Card {
  return {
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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toFsrsCard(card: Card): FsrsCard {
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.lastReview === null ? undefined : new Date(card.lastReview),
  };
}

function fromFsrsCard(
  fsrsCard: FsrsCard,
  base: Pick<Card, 'id' | 'noteId' | 'deckId' | 'createdAt' | 'suspended'>,
  updatedAt: number,
): Card {
  return {
    id: base.id,
    noteId: base.noteId,
    deckId: base.deckId,
    due: fsrsCard.due.getTime(),
    stability: fsrsCard.stability,
    difficulty: fsrsCard.difficulty,
    scheduledDays: fsrsCard.scheduled_days,
    learningSteps: fsrsCard.learning_steps,
    reps: fsrsCard.reps,
    lapses: fsrsCard.lapses,
    state: fsrsCard.state,
    lastReview: fsrsCard.last_review?.getTime() ?? null,
    suspended: base.suspended,
    createdAt: base.createdAt,
    updatedAt,
  };
}

function emptyCardForNote(note: Note, nowMs: number): Card {
  return fromFsrsCard(
    createEmptyCard(new Date(nowMs)),
    { id: `card-${note.id}`, noteId: note.id, deckId: note.deckId, createdAt: nowMs, suspended: false },
    nowMs,
  );
}

/** Insert the FSRS-generated card for a note (no-op if it already exists).
 *  Used by the notes repository so note + card writes stay atomic. */
export async function insertCardForNote(
  db: SQLiteDatabase,
  note: Note,
  nowMs: number,
): Promise<Card> {
  const card = emptyCardForNote(note, nowMs);
  await db.runAsync(
    `INSERT OR IGNORE INTO cards (${CARD_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    card.createdAt,
    card.updatedAt,
  );
  return card;
}

type ReviewRow = {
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
  card_created_at: number;
  card_updated_at: number;
  note_id: string;
  note_deck_id: string;
  note_question: string;
  note_option_1: string;
  note_option_2: string;
  note_option_3: string;
  note_option_4: string;
  note_answer: number;
  note_explanation: string;
  note_created_at: number;
  note_updated_at: number;
};

function reviewCardFromRow(row: ReviewRow): ReviewCard {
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
      created_at: row.card_created_at,
      updated_at: row.card_updated_at,
    }),
    note: noteFromRow({
      id: row.note_id,
      deck_id: row.note_deck_id,
      question: row.note_question,
      option_1: row.note_option_1,
      option_2: row.note_option_2,
      option_3: row.note_option_3,
      option_4: row.note_option_4,
      answer: row.note_answer,
      explanation: row.note_explanation,
      created_at: row.note_created_at,
      updated_at: row.note_updated_at,
    }),
  };
}

const REVIEW_SELECT = `
SELECT
  c.id AS card_id, c.note_id AS card_note_id, c.deck_id AS card_deck_id,
  c.due AS card_due, c.stability AS card_stability, c.difficulty AS card_difficulty,
  c.scheduled_days AS card_scheduled_days, c.learning_steps AS card_learning_steps,
  c.reps AS card_reps, c.lapses AS card_lapses, c.state AS card_state,
  c.last_review AS card_last_review, c.suspended AS card_suspended,
  c.created_at AS card_created_at, c.updated_at AS card_updated_at,
  n.id AS note_id, n.deck_id AS note_deck_id, n.question AS note_question,
  n.option_1 AS note_option_1, n.option_2 AS note_option_2,
  n.option_3 AS note_option_3, n.option_4 AS note_option_4,
  n.answer AS note_answer, n.explanation AS note_explanation,
  n.created_at AS note_created_at, n.updated_at AS note_updated_at
FROM cards c
JOIN notes n ON n.id = c.note_id
`;

const REVIEW_WHERE: Record<ReviewMode, string> = {
  all: 'WHERE c.deck_id = ? AND c.suspended = 0 AND (c.state = ? OR c.due <= ?)',
  new: 'WHERE c.deck_id = ? AND c.suspended = 0 AND c.state = ?',
  due: 'WHERE c.deck_id = ? AND c.suspended = 0 AND c.state != ? AND c.due <= ?',
};

const REVIEW_ORDER: Record<ReviewMode, string> = {
  all: 'ORDER BY CASE WHEN c.state = ? THEN 1 ELSE 0 END, c.due ASC, c.created_at ASC',
  new: 'ORDER BY c.due ASC, c.created_at ASC',
  due: 'ORDER BY c.due ASC, c.created_at ASC',
};

const ACTIVITY_SQL = `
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
WHERE deck_id = ?
`;

type ActivityRow = {
  new_count: number;
  learning_count: number;
  review_count: number;
  relearning_count: number;
  total_reps: number;
  total_lapses: number;
  last_review_at: number | null;
  next_due_at: number | null;
};

function toGrade(rating: Rating): Grade | null {
  switch (rating) {
    case Rating.Again:
      return 1;
    case Rating.Hard:
      return 2;
    case Rating.Good:
      return 3;
    case Rating.Easy:
      return 4;
    default:
      return null;
  }
}

class SQLiteCardRepository implements CardRepository {
  async ensureCardsForDeck(deckId: string): Promise<void> {
    const db = await getDatabase();
    const noteRows = await db.getAllAsync<NoteRow>(
      `SELECT ${NOTE_COLUMNS} FROM notes WHERE deck_id = ? ORDER BY created_at ASC, rowid ASC`,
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
    const params =
      mode === 'new'
        ? [deckId, State.New]
        : mode === 'due'
          ? [deckId, State.New, now.getTime()]
          : [deckId, State.New, now.getTime(), State.New];
    const rows = await db.getAllAsync<ReviewRow>(sql, params);
    return rows.map(reviewCardFromRow);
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
    const row = await db.getFirstAsync<CardRow>(
      `SELECT ${CARD_COLUMNS} FROM cards WHERE id = ?`,
      id,
    );
    return row ? cardFromRow(row) : null;
  }

  async review(id: string, rating: Rating, now: Date = new Date()): Promise<Card | null> {
    const grade = toGrade(rating);
    if (grade === null) return null;
    const existing = await this.getById(id);
    if (!existing) return null;

    const scheduled = new FSRS().repeat(toFsrsCard(existing), now)[grade].card;
    const updated = fromFsrsCard(
      scheduled,
      {
        id: existing.id,
        noteId: existing.noteId,
        deckId: existing.deckId,
        createdAt: existing.createdAt,
        suspended: existing.suspended,
      },
      now.getTime(),
    );

    const db = await getDatabase();
    await db.runAsync(
      'UPDATE cards SET due = ?, stability = ?, difficulty = ?, scheduled_days = ?, learning_steps = ?, reps = ?, lapses = ?, state = ?, last_review = ?, suspended = ?, updated_at = ? WHERE id = ?',
      updated.due,
      updated.stability,
      updated.difficulty,
      updated.scheduledDays,
      updated.learningSteps,
      updated.reps,
      updated.lapses,
      updated.state,
      updated.lastReview,
      updated.suspended ? 1 : 0,
      updated.updatedAt,
      updated.id,
    );
    return updated;
  }
}

export const cardRepository: CardRepository = new SQLiteCardRepository();
