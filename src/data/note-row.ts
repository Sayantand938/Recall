import type { Note } from './notes-repository';

export type NoteRow = {
  id: string;
  deck_id: string;
  question: string;
  option_1: string;
  option_2: string;
  option_3: string;
  option_4: string;
  answer: number;
  explanation: string;
  csum: number;
  created_at: number;
  updated_at: number;
};

export const NOTE_COLUMNS =
  'id, deck_id, question, option_1, option_2, option_3, option_4, answer, explanation, csum, created_at, updated_at';

export function noteFromRow(row: NoteRow): Note {
  return {
    id: row.id,
    deckId: row.deck_id,
    question: row.question,
    options: [row.option_1, row.option_2, row.option_3, row.option_4],
    answer: row.answer,
    explanation: row.explanation,
    csum: row.csum,
  };
}
