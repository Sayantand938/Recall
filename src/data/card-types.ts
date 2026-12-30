import {
  createEmptyCard,
  Rating,
  type Card as FsrsCard,
  type Grade,
  type State,
} from 'ts-fsrs';

import { createId } from './ids';
import type { Note } from './notes-repository';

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
  flags: number;
  /** Epoch ms until which the card is buried (excluded from review queues).
   *  Null when the card is not buried. */
  buriedUntil: number | null;
  usn: number;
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

/** Daily review counts for one deck on one local calendar day. */
export type DailyCounts = {
  newCount: number;
  reviewCount: number;
};

export type CardRow = {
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
  flags: number;
  buried_until: number | null;
  usn: number;
  created_at: number;
  updated_at: number;
};

export const CARD_COLUMNS =
  'id, note_id, deck_id, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state, last_review, suspended, flags, buried_until, usn, created_at, updated_at';

export function cardFromRow(row: CardRow): Card {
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
    flags: row.flags,
    buriedUntil: row.buried_until,
    usn: row.usn,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toGrade(rating: Rating): Grade | null {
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

export function toFsrsCard(card: Card): FsrsCard {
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

export function fromFsrsCard(
  fsrsCard: FsrsCard,
  base: Pick<Card, 'id' | 'noteId' | 'deckId' | 'createdAt' | 'suspended' | 'flags' | 'buriedUntil' | 'usn'>,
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
    flags: base.flags,
    buriedUntil: base.buriedUntil,
    usn: base.usn,
    createdAt: base.createdAt,
    updatedAt,
  };
}

export function emptyCardForNote(note: Note, nowMs: number): Card {
  return fromFsrsCard(
    createEmptyCard(new Date(nowMs)),
    {
      id: createId(),
      noteId: note.id,
      deckId: note.deckId,
      createdAt: nowMs,
      suspended: false,
      flags: 0,
      buriedUntil: null,
      usn: 0,
    },
    nowMs,
  );
}
