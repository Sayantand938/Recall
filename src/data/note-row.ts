import type { Note } from './notes-repository';
import { DEFAULT_SUBJECT, isValidSubject } from './subjects';

export type NoteRow = {
  id: string;
  deck_id: string;
  subject: string;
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
  'id, deck_id, subject, question, option_1, option_2, option_3, option_4, answer, explanation, csum, created_at, updated_at';

export function noteFromRow(row: NoteRow): Note {
  return {
    id: row.id,
    deckId: row.deck_id,
    // The column has no CHECK constraint and sync import writes raw
    // changeset values, so validate on read and fall back to the default
    // rather than letting an invalid subject into the Note type.
    subject: isValidSubject(row.subject) ? row.subject : DEFAULT_SUBJECT,
    question: row.question,
    options: [row.option_1, row.option_2, row.option_3, row.option_4],
    answer: row.answer,
    explanation: row.explanation,
    csum: row.csum,
  };
}
