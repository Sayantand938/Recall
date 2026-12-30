/**
 * cli-schema — SQLite schema SQL and migrations for the Recall CLI.
 *
 * Copied from src/data/database.ts + src/data/database-schema.ts — keep in
 * sync with the app (schema v7, UUID v7 IDs for all new rows).
 */

/** Fixed subject list — keep in sync with src/data/subjects.ts. */
export const SUBJECTS = [
  'MATH',
  'ENGLISH',
  'BENGALI',
  'COMPUTER',
  'CURRENT AFFAIRS',
  'STATIC GK',
  'HISTORY',
  'GEOGRAPHY',
  'BIOLOGY',
  'PHYSICS',
  'CHEMISTRY',
  'ECONOMY',
  'POLITY',
] as const;

export type Subject = (typeof SUBJECTS)[number];

/** Subject assigned when none is specified (also the DB column default). */
export const DEFAULT_SUBJECT: Subject = 'STATIC GK';

export function isValidSubject(value: string): value is Subject {
  return (SUBJECTS as readonly string[]).includes(value);
}

export const SCHEMA_VERSION = 7;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  usn INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT '${DEFAULT_SUBJECT}',
  question TEXT NOT NULL DEFAULT '',
  option_1 TEXT NOT NULL DEFAULT '',
  option_2 TEXT NOT NULL DEFAULT '',
  option_3 TEXT NOT NULL DEFAULT '',
  option_4 TEXT NOT NULL DEFAULT '',
  answer INTEGER NOT NULL CHECK (answer BETWEEN 1 AND 4),
  explanation TEXT NOT NULL DEFAULT '',
  csum INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  usn INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER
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
  flags INTEGER NOT NULL DEFAULT 0,
  buried_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  usn INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS revlog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  review_type INTEGER NOT NULL DEFAULT 0,
  scheduled_days REAL NOT NULL,
  previous_days REAL NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  reviewed_at INTEGER NOT NULL,
  usn INTEGER NOT NULL DEFAULT 0,
  snapshot TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS note_tags (
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, tag_id)
);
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
CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_deck_created ON notes (deck_id, created_at);
CREATE INDEX IF NOT EXISTS idx_cards_deck_due ON cards (deck_id, due);
CREATE INDEX IF NOT EXISTS idx_cards_due ON cards (due);
CREATE INDEX IF NOT EXISTS idx_revlog_card ON revlog (card_id);
CREATE INDEX IF NOT EXISTS idx_revlog_reviewed_at ON revlog (reviewed_at);
CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags (tag_id);
`;

/** Migration from schema v1 to v2: adds revlog table, flags + usn columns. */
export const MIGRATION_V1_TO_V2 = `
ALTER TABLE decks ADD COLUMN usn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notes ADD COLUMN usn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cards ADD COLUMN flags INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cards ADD COLUMN usn INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS revlog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  scheduled_days REAL NOT NULL,
  previous_days REAL NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  reviewed_at INTEGER NOT NULL,
  usn INTEGER NOT NULL DEFAULT 0,
  snapshot TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_revlog_card ON revlog (card_id);
CREATE INDEX IF NOT EXISTS idx_revlog_reviewed_at ON revlog (reviewed_at);
`;

/** Migration from schema v2 to v3: adds settings + normalized tags tables. */
export const MIGRATION_V2_TO_V3 = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS note_tags (
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags (tag_id);
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('desired_retention', '0.9', 0);
`;

/**
 * Migration from schema v3 to v5: adds soft-delete columns, buried_until,
 * review_type, csum, and the tombstones + daily_counts tables.
 * Existing rows keep their old ID format; all NEW IDs are UUID v7.
 */
export const MIGRATION_V3_TO_V5 = `
ALTER TABLE decks ADD COLUMN deleted_at INTEGER;
ALTER TABLE notes ADD COLUMN deleted_at INTEGER;
ALTER TABLE notes ADD COLUMN csum INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cards ADD COLUMN deleted_at INTEGER;
ALTER TABLE cards ADD COLUMN buried_until INTEGER;
ALTER TABLE tags ADD COLUMN deleted_at INTEGER;
ALTER TABLE revlog ADD COLUMN review_type INTEGER NOT NULL DEFAULT 0;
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
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('daily_new_limit', '20', 0);
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('daily_review_limit', '200', 0);
`;

/** Migration from schema v5 to v6: adds the sync_state table. */
export const MIGRATION_V5_TO_V6 = `
CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

/** Migration from schema v6 to v7: adds the subject column to notes.
 *  Existing rows are backfilled with the default subject. */
export const MIGRATION_V6_TO_V7 = `
ALTER TABLE notes ADD COLUMN subject TEXT NOT NULL DEFAULT '${DEFAULT_SUBJECT}';
`;
