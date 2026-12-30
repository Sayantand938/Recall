import { getDatabase } from './database';
import { insertCardForNote } from './card-repository';
import { NOTE_COLUMNS, noteFromRow, type NoteRow } from './note-row';

/** Note schema: Question, Option 1–4, Answer (integer 1–4), Explanation.
 *  Each note gets exactly one FSRS card, generated on insert. */
export type Note = {
  id: string;
  deckId: string;
  question: string;
  options: [string, string, string, string];
  answer: number;
  explanation: string;
};

export type NewNote = Omit<Note, 'id'>;

/** Async repository interface — mirrors real DB calls, so callers `await`. */
export interface NotesRepository {
  listByDeck(deckId: string): Promise<Note[]>;
  getById(id: string): Promise<Note | null>;
  add(note: NewNote): Promise<Note>;
  update(id: string, note: NewNote): Promise<void>;
  remove(id: string): Promise<void>;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const NOTE_SELECT = `SELECT ${NOTE_COLUMNS} FROM notes`;

class SQLiteNotesRepository implements NotesRepository {
  async listByDeck(deckId: string): Promise<Note[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<NoteRow>(
      `${NOTE_SELECT} WHERE deck_id = ? ORDER BY created_at ASC, rowid ASC`,
      deckId,
    );
    return rows.map(noteFromRow);
  }

  async getById(id: string): Promise<Note | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<NoteRow>(`${NOTE_SELECT} WHERE id = ?`, id);
    return row ? noteFromRow(row) : null;
  }

  async add(note: NewNote): Promise<Note> {
    const db = await getDatabase();
    const now = Date.now();
    const saved: Note = { ...note, id: createId('note') };
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        'INSERT INTO notes (id, deck_id, question, option_1, option_2, option_3, option_4, answer, explanation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        saved.id,
        saved.deckId,
        saved.question,
        saved.options[0],
        saved.options[1],
        saved.options[2],
        saved.options[3],
        saved.answer,
        saved.explanation,
        now,
        now,
      );
      await insertCardForNote(db, saved, now);
    });
    return saved;
  }

  async update(id: string, note: NewNote): Promise<void> {
    const db = await getDatabase();
    const now = Date.now();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        'UPDATE notes SET deck_id = ?, question = ?, option_1 = ?, option_2 = ?, option_3 = ?, option_4 = ?, answer = ?, explanation = ?, updated_at = ? WHERE id = ?',
        note.deckId,
        note.question,
        note.options[0],
        note.options[1],
        note.options[2],
        note.options[3],
        note.answer,
        note.explanation,
        now,
        id,
      );
      await db.runAsync('UPDATE cards SET deck_id = ?, updated_at = ? WHERE note_id = ?', note.deckId, now, id);
      await insertCardForNote(db, { ...note, id }, now);
    });
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM cards WHERE note_id = ?', id);
      await db.runAsync('DELETE FROM notes WHERE id = ?', id);
    });
  }
}

export const notesRepository: NotesRepository = new SQLiteNotesRepository();
