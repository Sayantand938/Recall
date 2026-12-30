/**
 * cli-db — database connection, row types, and shared helpers for the
 * Recall CLI (mirrors the repositories in src/data/).
 */

import BetterSqlite3 from 'better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createEmptyCard, State } from 'ts-fsrs';
import { v7 as uuidv7 } from 'uuid';
import {
  MIGRATION_V1_TO_V2,
  MIGRATION_V2_TO_V3,
  MIGRATION_V3_TO_V5,
  MIGRATION_V5_TO_V6,
  MIGRATION_V6_TO_V7,
  SCHEMA_SQL,
  SCHEMA_VERSION,
} from './cli-schema';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Db = BetterSqlite3.Database;

export type DeckRow = { id: string; name: string };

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
  deleted_at: number | null;
};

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
  deleted_at: number | null;
};

// ---------------------------------------------------------------------------
// Database opening / migrations
// ---------------------------------------------------------------------------

export function openDb(dbPath: string): Db {
  const dir = path.dirname(dbPath);
  if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
  const db = new BetterSqlite3(dbPath);
  // Connection settings must be applied outside the migration transaction.
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const version = (db.pragma('user_version', { simple: true }) as number) ?? 0;
  if (version > SCHEMA_VERSION) {
    db.close();
    throw new Error(
      `Database schema ${version} is newer than this CLI supports (${SCHEMA_VERSION})`,
    );
  }
  if (version === SCHEMA_VERSION) return db;

  const migrate = db.transaction(() => {
    if (version < 1) {
      db.exec(SCHEMA_SQL);
      // Same defaults the app inserts on first creation. (The app also seeds
      // three stub decks here; the CLI intentionally does not.)
      const now = Date.now();
      db.prepare(
        "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('desired_retention', '0.9', ?)",
      ).run(now);
      db.prepare(
        "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('daily_new_limit', '20', ?)",
      ).run(now);
      db.prepare(
        "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('daily_review_limit', '200', ?)",
      ).run(now);
    } else {
      if (version < 2) db.exec(MIGRATION_V1_TO_V2);
      if (version < 3) db.exec(MIGRATION_V2_TO_V3);
      if (version < 5) db.exec(MIGRATION_V3_TO_V5);
      if (version < 6) db.exec(MIGRATION_V5_TO_V6);
      if (version < 7) db.exec(MIGRATION_V6_TO_V7);
    }
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
  });
  migrate();
  return db;
}

/** Open the DB at dbPath, run fn, always close. Errors propagate to the caller. */
export function withDb<T>(dbPath: string, fn: (db: Db) => T): T {
  const db = openDb(dbPath);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// Shared helpers (mirroring src/data/ repositories)
// ---------------------------------------------------------------------------

/** Compute a simple checksum of note content for duplicate detection. */
export function computeCsum(question: string, options: string[], answer: number): number {
  const str = `${question}|${options.join('|')}|${answer}`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const chr = str.charCodeAt(i);
    hash = (hash << 5) - hash + chr;
    hash |= 0; // Convert to 32bit integer
  }
  return hash;
}

/** Resolve a deck by id, or by unique case-insensitive name match. */
export function resolveDeck(db: Db, ref: string): DeckRow {
  const byId = db
    .prepare('SELECT id, name FROM decks WHERE id = ? AND deleted_at IS NULL')
    .get(ref) as DeckRow | undefined;
  if (byId) return byId;
  const byName = db
    .prepare('SELECT id, name FROM decks WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL')
    .all(ref) as DeckRow[];
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    throw new Error(`Multiple decks named "${ref}" — use a deck id (see list-decks)`);
  }
  throw new Error(`Deck not found: "${ref}" (see list-decks for available decks)`);
}

export const DEFAULT_DESIRED_RETENTION = 0.9;
export const MIN_DESIRED_RETENTION = 0.7;
export const MAX_DESIRED_RETENTION = 0.97;

export function getDesiredRetention(db: Db): number {
  const row = db
    .prepare("SELECT value FROM settings WHERE key = 'desired_retention'")
    .get() as { value: string } | undefined;
  if (!row) return DEFAULT_DESIRED_RETENTION;
  const parsed = Number(row.value);
  return Number.isFinite(parsed) ? parsed : DEFAULT_DESIRED_RETENTION;
}

export function setDesiredRetention(db: Db, value: number): void {
  if (!Number.isFinite(value) || value < MIN_DESIRED_RETENTION || value > MAX_DESIRED_RETENTION) {
    throw new Error(
      `desired_retention must be between ${MIN_DESIRED_RETENTION} and ${MAX_DESIRED_RETENTION}, got ${value}`,
    );
  }
  db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
  ).run('desired_retention', String(value), Date.now());
}

export function tagsForNote(db: Db, noteId: string): string[] {
  const rows = db
    .prepare(
      `SELECT t.name FROM tags t
       JOIN note_tags nt ON nt.tag_id = t.id
       WHERE nt.note_id = ?
       ORDER BY t.created_at ASC, t.id ASC`,
    )
    .all(noteId) as { name: string }[];
  return rows.map((r) => r.name);
}

/** Trim + drop blanks, dedupe case-insensitively (first casing wins). */
export function normalizeTagNames(names: string[]): string[] {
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

export function findOrCreateTag(db: Db, name: string): { id: string; name: string } {
  const trimmed = name.trim();
  const existing = db
    .prepare('SELECT id, name FROM tags WHERE name = ? COLLATE NOCASE')
    .get(trimmed) as { id: string; name: string } | undefined;
  if (existing) return existing;
  const id = uuidv7();
  db.prepare('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)').run(id, trimmed, Date.now());
  return { id, name: trimmed };
}

export function setTagsForNote(db: Db, noteId: string, tagNames: string[]): void {
  const names = normalizeTagNames(tagNames);
  const txn = db.transaction(() => {
    db.prepare('DELETE FROM note_tags WHERE note_id = ?').run(noteId);
    for (const name of names) {
      const tag = findOrCreateTag(db, name);
      db.prepare('INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)').run(noteId, tag.id);
    }
  });
  txn();
}

/** Generate an FSRS card for every note in the deck that lacks one
 *  (same as cardRepository.ensureCardsForDeck). */
export function ensureCardsForDeck(db: Db, deckId: string, nowMs: number = Date.now()): void {
  const notes = db
    .prepare('SELECT id FROM notes WHERE deck_id = ? AND deleted_at IS NULL')
    .all(deckId) as { id: string }[];
  if (notes.length === 0) return;
  const insert = db.prepare(
    `INSERT OR IGNORE INTO cards
     (id, note_id, deck_id, due, stability, difficulty, scheduled_days, learning_steps,
      reps, lapses, state, last_review, suspended, flags, usn, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const txn = db.transaction(() => {
    for (const note of notes) {
      const empty = createEmptyCard(new Date(nowMs));
      insert.run(
        uuidv7(),
        note.id,
        deckId,
        empty.due.getTime(),
        empty.stability,
        empty.difficulty,
        empty.scheduled_days,
        empty.learning_steps,
        empty.reps,
        empty.lapses,
        empty.state,
        empty.last_review ? empty.last_review.getTime() : null,
        0,
        0,
        0,
        nowMs,
        nowMs,
      );
    }
  });
  txn();
}

/** Look up a card by its note_id (card IDs are independent UUIDs, not derived). */
export function getCardByNoteId(db: Db, noteId: string): CardRow | undefined {
  return db
    .prepare('SELECT * FROM cards WHERE note_id = ?')
    .get(noteId) as CardRow | undefined;
}

/** Map card state to revlog review_type (0=learn, 1=review, 2=relearn, 3=manual). */
export function reviewTypeForState(state: State): number {
  switch (state) {
    case State.New:
    case State.Learning:
      return 0;
    case State.Review:
      return 1;
    case State.Relearning:
      return 2;
    default:
      return 3;
  }
}
