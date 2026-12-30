import { getDatabase } from './database';
import { createId } from './ids';

/** A normalized tag. `createdAt` is epoch milliseconds. Tag names are unique
 *  case-insensitively; the stored casing is kept from first creation. */
export type Tag = {
  id: string;
  name: string;
  createdAt: number;
};

/** Async repository interface — mirrors DB calls, so callers `await`. */
export interface TagsRepository {
  /** All tags, oldest first. */
  listAll(): Promise<Tag[]>;
  /** Tags attached to one note, oldest first. */
  listByNote(noteId: string): Promise<Tag[]>;
  /** Find a tag by name (case-insensitive) or create it if missing. */
  findOrCreate(name: string): Promise<Tag>;
  /** Replace all tags on a note with the given names (case-insensitively
   *  deduplicated; blank names are ignored). */
  setTagsForNote(noteId: string, tagNames: string[]): Promise<void>;
  /** Attach a tag to a note, creating the tag if missing. No-op if already attached. */
  addTagToNote(noteId: string, tagName: string): Promise<void>;
  /** Detach a tag from a note (case-insensitive name match). No-op if absent. */
  removeTagFromNote(noteId: string, tagName: string): Promise<void>;
  /** IDs of notes carrying the given tag (case-insensitive name match). */
  listNotesByTag(tagName: string): Promise<string[]>;
  /** Soft-delete tags that no note references; returns how many were removed.
   *  Records tombstones for sync. */
  deleteUnusedTags(): Promise<number>;
}

type TagRow = {
  id: string;
  name: string;
  created_at: number;
};

type NoteIdRow = {
  note_id: string;
};

const TAG_COLUMNS = 'id, name, created_at';
const TAG_SELECT = `SELECT ${TAG_COLUMNS} FROM tags`;
const OLDEST_FIRST = 'ORDER BY created_at ASC, id ASC';

function tagFromRow(row: TagRow): Tag {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
  };
}

/** Trim and drop blank names, then dedupe case-insensitively (first casing wins). */
function normalizeNames(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

class SQLiteTagsRepository implements TagsRepository {
  async listAll(): Promise<Tag[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TagRow>(`${TAG_SELECT} WHERE deleted_at IS NULL ${OLDEST_FIRST}`);
    return rows.map(tagFromRow);
  }

  async listByNote(noteId: string): Promise<Tag[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TagRow>(
      `SELECT ${TAG_COLUMNS} FROM tags
       JOIN note_tags ON note_tags.tag_id = tags.id
       WHERE note_tags.note_id = ? AND tags.deleted_at IS NULL ${OLDEST_FIRST}`,
      noteId,
    );
    return rows.map(tagFromRow);
  }

  async findOrCreate(name: string): Promise<Tag> {
    const db = await getDatabase();
    const trimmed = name.trim();
    const existing = await db.getFirstAsync<TagRow>(
      `${TAG_SELECT} WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL`,
      trimmed,
    );
    if (existing) return tagFromRow(existing);
    const tag: Tag = { id: createId(), name: trimmed, createdAt: Date.now() };
    await db.runAsync(
      'INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)',
      tag.id,
      tag.name,
      tag.createdAt,
    );
    return tag;
  }

  async setTagsForNote(noteId: string, tagNames: string[]): Promise<void> {
    const db = await getDatabase();
    const names = normalizeNames(tagNames);
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM note_tags WHERE note_id = ?', noteId);
      for (const name of names) {
        const tag = await this.findOrCreate(name);
        await db.runAsync(
          'INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)',
          noteId,
          tag.id,
        );
      }
    });
  }

  async addTagToNote(noteId: string, tagName: string): Promise<void> {
    const db = await getDatabase();
    const name = tagName.trim();
    if (!name) return;
    await db.withTransactionAsync(async () => {
      const tag = await this.findOrCreate(name);
      await db.runAsync(
        'INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)',
        noteId,
        tag.id,
      );
    });
  }

  async removeTagFromNote(noteId: string, tagName: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `DELETE FROM note_tags WHERE note_id = ? AND tag_id = (
         SELECT id FROM tags WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL
       )`,
      noteId,
      tagName.trim(),
    );
  }

  async listNotesByTag(tagName: string): Promise<string[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<NoteIdRow>(
      `SELECT note_tags.note_id FROM note_tags
       JOIN tags ON tags.id = note_tags.tag_id
       WHERE tags.name = ? COLLATE NOCASE AND tags.deleted_at IS NULL`,
      tagName.trim(),
    );
    return rows.map((row) => row.note_id);
  }

  async deleteUnusedTags(): Promise<number> {
    const db = await getDatabase();
    const now = Date.now();
    let count = 0;
    await db.withTransactionAsync(async () => {
      const unused = await db.getAllAsync<{ id: string }>(
        `SELECT id FROM tags WHERE deleted_at IS NULL AND id NOT IN (SELECT tag_id FROM note_tags)`,
      );
      for (const tag of unused) {
        await db.runAsync('UPDATE tags SET deleted_at = ? WHERE id = ?', now, tag.id);
        await db.runAsync(
          'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
          'tags',
          tag.id,
          now,
        );
      }
      count = unused.length;
    });
    return count;
  }
}

export const tagsRepository: TagsRepository = new SQLiteTagsRepository();
