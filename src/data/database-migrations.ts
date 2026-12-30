import { type SQLiteDatabase } from 'expo-sqlite';

import { createId } from './ids';

/**
 * Assign a fresh UUID v7 to every row's `new_id` column and return the
 * old_id → new_id mapping so FK references can be remapped.
 */
async function assignNewIds(
  db: SQLiteDatabase,
  table: string,
): Promise<Map<string, string>> {
  const rows = await db.getAllAsync<{ id: string }>(`SELECT id FROM ${table}`);
  const map = new Map<string, string>();
  for (const row of rows) {
    const newId = createId();
    map.set(row.id, newId);
    await db.runAsync(`UPDATE ${table} SET new_id = ? WHERE id = ?`, newId, row.id);
  }
  return map;
}

/** Repoint a foreign-key column from old IDs to their new UUIDs. */
async function remapFk(
  db: SQLiteDatabase,
  table: string,
  column: string,
  idMap: Map<string, string>,
): Promise<void> {
  for (const [oldId, newId] of idMap) {
    await db.runAsync(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, newId, oldId);
  }
}

/**
 * Rebuild a table so that `new_id` becomes the primary-key column named `id`.
 * SQLite cannot DROP a PRIMARY KEY column in place, so the table is
 * recreated, data is copied across, the old table is dropped, and the new
 * one is renamed into place. Foreign-key enforcement is deferred to COMMIT
 * (via PRAGMA defer_foreign_keys) so the transient dangling references
 * during the rebuild are tolerated.
 */
async function rebuildTableWithNewId(
  db: SQLiteDatabase,
  table: string,
  createSql: string,
  insertColumns: string,
  selectColumns: string,
): Promise<void> {
  await db.execAsync(createSql);
  await db.execAsync(
    `INSERT INTO ${table}_new (${insertColumns}) SELECT ${selectColumns} FROM ${table}`,
  );
  await db.execAsync(`DROP TABLE ${table}`);
  await db.execAsync(`ALTER TABLE ${table}_new RENAME TO ${table}`);
}

/**
 * Migration from schema v3 to v4:
 *  1. UUID v7 primary keys for decks, notes, cards, tags (cards.id is no
 *     longer derived as `card-${noteId}` — every row gets an independent UUID).
 *  2. `deleted_at` tombstone columns on decks, notes, cards, tags.
 *  3. `buried_until` on cards.
 *  4. `review_type` on revlog (0=learn, 1=review, 2=relearn, 3=manual).
 *  5. New `tombstones` and `daily_counts` tables.
 *  6. Default daily limit settings rows.
 *  revlog.id stays INTEGER AUTOINCREMENT (append-only log).
 */
export async function migrateV3ToV4(db: SQLiteDatabase): Promise<void> {
  // Defer FK enforcement to COMMIT so tables can be rebuilt in any order.
  await db.execAsync('PRAGMA defer_foreign_keys = ON;');

  // (a) Add new columns.
  await db.execAsync(`
    ALTER TABLE decks ADD COLUMN new_id TEXT;
    ALTER TABLE decks ADD COLUMN deleted_at INTEGER;
    ALTER TABLE notes ADD COLUMN new_id TEXT;
    ALTER TABLE notes ADD COLUMN deleted_at INTEGER;
    ALTER TABLE cards ADD COLUMN new_id TEXT;
    ALTER TABLE cards ADD COLUMN deleted_at INTEGER;
    ALTER TABLE cards ADD COLUMN buried_until INTEGER;
    ALTER TABLE tags ADD COLUMN new_id TEXT;
    ALTER TABLE tags ADD COLUMN deleted_at INTEGER;
    ALTER TABLE revlog ADD COLUMN review_type INTEGER NOT NULL DEFAULT 0;
  `);

  // (b) Generate a UUID v7 for every existing row.
  const deckIds = await assignNewIds(db, 'decks');
  const noteIds = await assignNewIds(db, 'notes');
  const cardIds = await assignNewIds(db, 'cards');
  const tagIds = await assignNewIds(db, 'tags');

  // (c) Repoint every foreign-key reference at the new UUIDs.
  await remapFk(db, 'cards', 'note_id', noteIds);
  await remapFk(db, 'cards', 'deck_id', deckIds);
  await remapFk(db, 'notes', 'deck_id', deckIds);
  await remapFk(db, 'revlog', 'card_id', cardIds);
  await remapFk(db, 'note_tags', 'note_id', noteIds);
  await remapFk(db, 'note_tags', 'tag_id', tagIds);

  // (d) Rebuild each table so new_id becomes the `id` PRIMARY KEY.
  // Parent tables first so child FK references resolve at COMMIT.
  await rebuildTableWithNewId(
    db,
    'decks',
    `CREATE TABLE decks_new (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      usn INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER
    )`,
    'id, name, created_at, updated_at, usn, deleted_at',
    'new_id, name, created_at, updated_at, usn, deleted_at',
  );

  await rebuildTableWithNewId(
    db,
    'tags',
    `CREATE TABLE tags_new (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`,
    'id, name, created_at, deleted_at',
    'new_id, name, created_at, deleted_at',
  );

  await rebuildTableWithNewId(
    db,
    'notes',
    `CREATE TABLE notes_new (
      id TEXT PRIMARY KEY NOT NULL,
      deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
      question TEXT NOT NULL DEFAULT '',
      option_1 TEXT NOT NULL DEFAULT '',
      option_2 TEXT NOT NULL DEFAULT '',
      option_3 TEXT NOT NULL DEFAULT '',
      option_4 TEXT NOT NULL DEFAULT '',
      answer INTEGER NOT NULL CHECK (answer BETWEEN 1 AND 4),
      explanation TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      usn INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER
    )`,
    'id, deck_id, question, option_1, option_2, option_3, option_4, answer, explanation, created_at, updated_at, usn, deleted_at',
    'new_id, deck_id, question, option_1, option_2, option_3, option_4, answer, explanation, created_at, updated_at, usn, deleted_at',
  );

  await rebuildTableWithNewId(
    db,
    'cards',
    `CREATE TABLE cards_new (
      id TEXT PRIMARY KEY NOT NULL,
      note_id TEXT NOT NULL UNIQUE REFERENCES notes(id) ON DELETE CASCADE,
      deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
      due INTEGER NOT NULL,
      stability REAL NOT NULL DEFAULT 0,
      difficulty REAL NOT NULL DEFAULT 0,
      scheduled_days REAL NOT NULL DEFAULT 0,
      learning_steps INTEGER NOT NULL DEFAULT 0,
      reps INTEGER NOT NULL DEFAULT 0,
      lapses INTEGER NOT NULL DEFAULT 0,
      state INTEGER NOT NULL DEFAULT 0,
      last_review INTEGER,
      suspended INTEGER NOT NULL DEFAULT 0,
      flags INTEGER NOT NULL DEFAULT 0,
      buried_until INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      usn INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER
    )`,
    'id, note_id, deck_id, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state, last_review, suspended, flags, buried_until, created_at, updated_at, usn, deleted_at',
    'new_id, note_id, deck_id, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state, last_review, suspended, flags, buried_until, created_at, updated_at, usn, deleted_at',
  );

  await rebuildTableWithNewId(
    db,
    'note_tags',
    `CREATE TABLE note_tags_new (
      note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (note_id, tag_id)
    )`,
    'note_id, tag_id',
    'note_id, tag_id',
  );

  // revlog keeps its INTEGER AUTOINCREMENT id; only card_id values were
  // remapped above and review_type was added via ALTER TABLE. No rebuild.

  // Recreate indexes dropped along with the old tables.
  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_notes_deck_created ON notes (deck_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_cards_deck_due ON cards (deck_id, due);
    CREATE INDEX IF NOT EXISTS idx_cards_due ON cards (due);
    CREATE INDEX IF NOT EXISTS idx_revlog_card ON revlog (card_id);
    CREATE INDEX IF NOT EXISTS idx_revlog_reviewed_at ON revlog (reviewed_at);
    CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags (tag_id);
  `);

  // (e) New tables for sync tombstones and daily review limits.
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS tombstones (
      table_name TEXT NOT NULL,
      row_id TEXT NOT NULL,
      deleted_at INTEGER NOT NULL,
      PRIMARY KEY (table_name, row_id)
    );
    CREATE TABLE IF NOT EXISTS daily_counts (
      date TEXT NOT NULL,
      deck_id TEXT NOT NULL,
      new_count INTEGER NOT NULL DEFAULT 0,
      review_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (date, deck_id)
    );
  `);

  // Default daily limit settings.
  const now = Date.now();
  await db.runAsync(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
    'daily_new_limit',
    '20',
    now,
  );
  await db.runAsync(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
    'daily_review_limit',
    '200',
    now,
  );
}

/**
 * Frozen copy of computeCsum() from notes-repository.ts, as of schema v5.
 * Migrations must stay self-contained: importing the live implementation
 * would create a circular import (notes-repository → database →
 * notes-repository) and would let a future algorithm change silently alter
 * what this backfill computes. If the algorithm ever changes, add a new
 * migration instead of editing this function.
 */
function computeCsumV5(question: string, options: string[], answer: number): number {
  const content = [question, ...options, String(answer)]
    .map((value) => value.toLowerCase().trim().replace(/\s+/g, ' '))
    .join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    hash ^= content.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Migration from schema v4 to v5: adds the `csum` content-checksum column
 * to notes (Anki-style duplicate detection) and backfills existing rows
 * using the same algorithm as computeCsum().
 */
export async function migrateV4ToV5(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('ALTER TABLE notes ADD COLUMN csum INTEGER NOT NULL DEFAULT 0;');

  const rows = await db.getAllAsync<{
    id: string;
    question: string;
    option_1: string;
    option_2: string;
    option_3: string;
    option_4: string;
    answer: number;
  }>('SELECT id, question, option_1, option_2, option_3, option_4, answer FROM notes');

  for (const row of rows) {
    const csum = computeCsumV5(
      row.question,
      [row.option_1, row.option_2, row.option_3, row.option_4],
      row.answer,
    );
    await db.runAsync('UPDATE notes SET csum = ? WHERE id = ?', csum, row.id);
  }

  await db.execAsync('CREATE INDEX IF NOT EXISTS idx_notes_deck_csum ON notes (deck_id, csum);');
}
