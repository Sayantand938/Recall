import { getDatabase } from './database';
import { insertCardForNote } from './card-repository';
import { createId } from './ids';
import { NOTE_COLUMNS, noteFromRow, type NoteRow } from './note-row';
import type { Subject } from './subjects';
import { tagsRepository } from './tags-repository';

/** Note schema: Subject, Question, Option 1–4, Answer (integer 1–4), Explanation.
 *  Each note gets exactly one FSRS card, generated on insert.
 *  Notetype is fixed: 'mcq' (multiple choice question). */
export type Note = {
  id: string;
  deckId: string;
  subject: Subject;
  question: string;
  options: [string, string, string, string];
  answer: number;
  explanation: string;
  /** Content checksum for duplicate detection (see computeCsum). */
  csum: number;
};

/** `subject` is required for new notes (flows from Note via Omit). */
export type NewNote = Omit<Note, 'id' | 'csum'> & { tags?: string[] };

/** Async repository interface — mirrors real DB calls, so callers `await`. */
export interface NotesRepository {
  listByDeck(deckId: string): Promise<Note[]>;
  getById(id: string): Promise<Note | null>;
  add(note: NewNote): Promise<Note>;
  update(id: string, note: NewNote): Promise<void>;
  /** Soft-delete: sets deleted_at and records a tombstone for sync. */
  remove(id: string): Promise<void>;
  /** Find a non-deleted note in the deck with the same content checksum. */
  findDuplicate(deckId: string, csum: number, excludeNoteId?: string): Promise<Note | null>;
  /** Groups of notes in a deck that share a content checksum (duplicates). */
  findDuplicates(deckId: string): Promise<{ csum: number; notes: Note[] }[]>;
}

/** Normalize a text field for checksumming: lowercase, trim, collapse whitespace. */
function normalizeForCsum(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Anki-style content checksum: FNV-1a (32-bit) over the normalized note
 * content formatted as "question|option1|option2|option3|option4|answer".
 * Two notes in the same deck with equal csum values are duplicates.
 * Returns an unsigned 32-bit integer. Exported so the CLI and UI can
 * compute checksums without going through the repository.
 *
 * NOTE: database.ts holds a frozen copy (computeCsumV5) for the v4→v5
 * backfill migration — keep the two in sync, or add a new migration.
 */
export function computeCsum(question: string, options: string[], answer: number): number {
  const content = [question, ...options, String(answer)].map(normalizeForCsum).join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    hash ^= content.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

class SQLiteNotesRepository implements NotesRepository {
  async listByDeck(deckId: string): Promise<Note[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<NoteRow>(
      `SELECT ${NOTE_COLUMNS} FROM notes WHERE deck_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, rowid ASC`,
      deckId,
    );
    return rows.map(noteFromRow);
  }

  async getById(id: string): Promise<Note | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<NoteRow>(
      `SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ? AND deleted_at IS NULL`,
      id,
    );
    return row ? noteFromRow(row) : null;
  }

  async findDuplicate(deckId: string, csum: number, excludeNoteId?: string): Promise<Note | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<NoteRow>(
      `SELECT ${NOTE_COLUMNS} FROM notes WHERE deck_id = ? AND csum = ? AND deleted_at IS NULL AND (? IS NULL OR id != ?) LIMIT 1`,
      deckId,
      csum,
      excludeNoteId ?? null,
      excludeNoteId ?? null,
    );
    return row ? noteFromRow(row) : null;
  }

  async findDuplicates(deckId: string): Promise<{ csum: number; notes: Note[] }[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<NoteRow>(
      `SELECT ${NOTE_COLUMNS} FROM notes WHERE deck_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, rowid ASC`,
      deckId,
    );
    const groups = new Map<number, Note[]>();
    for (const row of rows) {
      const note = noteFromRow(row);
      const group = groups.get(row.csum);
      if (group) {
        group.push(note);
      } else {
        groups.set(row.csum, [note]);
      }
    }
    return [...groups.entries()]
      .filter(([, notes]) => notes.length > 1)
      .map(([csum, notes]) => ({ csum, notes }));
  }

  async add(note: NewNote): Promise<Note> {
    const db = await getDatabase();
    const now = Date.now();
    const { tags, ...noteData } = note;
    const csum = computeCsum(noteData.question, noteData.options, noteData.answer);
    const saved: Note = { ...noteData, id: createId(), csum };
    await db.withTransactionAsync(async () => {
      const duplicate = await this.findDuplicate(saved.deckId, csum);
      if (duplicate) {
        throw new Error(
          `Duplicate note: an identical note already exists in this deck: "${duplicate.question}"`,
        );
      }
      await db.runAsync(
        'INSERT INTO notes (id, deck_id, subject, question, option_1, option_2, option_3, option_4, answer, explanation, csum, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        saved.id,
        saved.deckId,
        saved.subject,
        saved.question,
        saved.options[0],
        saved.options[1],
        saved.options[2],
        saved.options[3],
        saved.answer,
        saved.explanation,
        csum,
        now,
        now,
      );
      await insertCardForNote(db, saved, now);
    });
    if (tags && tags.length > 0) {
      await tagsRepository.setTagsForNote(saved.id, tags);
    }
    return saved;
  }

  async update(id: string, note: NewNote): Promise<void> {
    const db = await getDatabase();
    const now = Date.now();
    const { tags, ...noteData } = note;
    const csum = computeCsum(noteData.question, noteData.options, noteData.answer);
    await db.withTransactionAsync(async () => {
      const duplicate = await this.findDuplicate(noteData.deckId, csum, id);
      if (duplicate) {
        throw new Error(
          `Duplicate note: an identical note already exists in this deck: "${duplicate.question}"`,
        );
      }
      await db.runAsync(
        'UPDATE notes SET deck_id = ?, subject = ?, question = ?, option_1 = ?, option_2 = ?, option_3 = ?, option_4 = ?, answer = ?, explanation = ?, csum = ?, updated_at = ? WHERE id = ?',
        noteData.deckId,
        noteData.subject,
        noteData.question,
        noteData.options[0],
        noteData.options[1],
        noteData.options[2],
        noteData.options[3],
        noteData.answer,
        noteData.explanation,
        csum,
        now,
        id,
      );
      await db.runAsync('UPDATE cards SET deck_id = ?, updated_at = ? WHERE note_id = ?', noteData.deckId, now, id);
      await insertCardForNote(db, { ...noteData, id, csum }, now);
    });
    if (tags !== undefined) {
      await tagsRepository.setTagsForNote(id, tags);
    }
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    const now = Date.now();
    await db.withTransactionAsync(async () => {
      // Soft-delete the note's cards, then the note itself. Both get
      // tombstones so the deletion propagates across sync.
      const cardRows = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM cards WHERE note_id = ? AND deleted_at IS NULL',
        id,
      );
      for (const card of cardRows) {
        await db.runAsync('UPDATE cards SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, card.id);
        await db.runAsync(
          'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
          'cards',
          card.id,
          now,
        );
      }
      await db.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
      await db.runAsync(
        'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
        'notes',
        id,
        now,
      );
    });
  }
}

export const notesRepository: NotesRepository = new SQLiteNotesRepository();
