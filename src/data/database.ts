import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { seedDecks } from './seed-decks';

const DATABASE_NAME = 'recall.db';
const SCHEMA_VERSION = 1;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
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
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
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
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_deck_created ON notes (deck_id, created_at);
CREATE INDEX IF NOT EXISTS idx_cards_deck_due ON cards (deck_id, due);
CREATE INDEX IF NOT EXISTS idx_cards_due ON cards (due);
`;

/** One shared local database. Screens never touch this directly — all
 *  access goes through the repository interfaces. */
let dbPromise: Promise<SQLiteDatabase> | null = null;

export function getDatabase(): Promise<SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = initialise().catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

async function initialise(): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync(DATABASE_NAME);
  // Connection settings must be applied outside the migration transaction.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = versionRow?.user_version ?? 0;
  if (version > SCHEMA_VERSION) {
    throw new Error(`Database schema ${version} is newer than this app supports (${SCHEMA_VERSION})`);
  }
  if (version === SCHEMA_VERSION) {
    return db;
  }

  await db.withTransactionAsync(async () => {
    await db.execAsync(SCHEMA_SQL);
    if (version < 1) {
      const now = Date.now();
      for (const [index, deck] of seedDecks.entries()) {
        await db.runAsync(
          'INSERT OR IGNORE INTO decks (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
          deck.id,
          deck.name,
          now + index,
          now + index,
        );
      }
    }
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  });

  return db;
}
