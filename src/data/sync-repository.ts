import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import { computeRowHash, resolveConflict, SYNCABLE_TABLES } from '@/utils/sync-engine';

import { getDatabase } from './database';
import { createId } from './ids';

/**
 * Sync state + changeset repository for file-based sync.
 *
 * SCHEMA ADDITION — the parent agent owns the migration in database.ts
 * (bump SCHEMA_VERSION and create this table there, like every other
 * table; this module deliberately does not create it itself):
 *
 *   CREATE TABLE IF NOT EXISTS sync_state (
 *     key TEXT PRIMARY KEY NOT NULL,
 *     value TEXT NOT NULL,
 *     updated_at INTEGER NOT NULL
 *   );
 *
 * Keys stored in sync_state:
 *   'last_sync_at'  — epoch ms of the last completed import; absent = never synced.
 *   'usn_counter'   — local sequence number stamped on each exported changeset.
 *   'device_id'     — UUID v7 identifying this device, generated on first read.
 *
 * Scope notes for v1 file-based sync:
 *   - Synced tables: decks, notes, cards, tags, note_tags, settings.
 *     revlog (append-only local history) and daily_counts (per-device
 *     usage counters) are intentionally excluded.
 *   - tags and note_tags have no usn/updated_at columns, so incremental
 *     exports approximate their changes via parent rows (see comments below).
 *   - Rows applied from a remote changeset are stamped usn = 0 (local-only):
 *     file-based sync has no server sequence, and this keeps
 *     exportChangeset(0) a complete export.
 */

/** Snapshot of the local sync state. */
export type SyncState = {
  lastSyncAt: number | null;
  usnCounter: number;
  deviceId: string;
};

/** One row inside a changeset. `data` holds the raw DB columns
 *  (snake_case keys) so rows round-trip without per-table mapping.
 *  `deletedAt` non-null marks a tombstone; `updatedAt` drives
 *  last-write-wins conflict resolution. */
export type ChangesetRow = {
  table: string;
  rowId: string;
  data: Record<string, unknown>;
  deletedAt: number | null;
  updatedAt: number;
};

/** A portable set of changes produced by one device at one point in time. */
export type SyncChangeset = {
  deviceId: string;
  timestamp: number;
  usn: number;
  rows: ChangesetRow[];
};

/** Async repository interface — mirrors DB calls, so callers `await`. */
export interface SyncRepository {
  /** Current sync state; generates and persists the device ID on first call. */
  getSyncState(): Promise<SyncState>;
  /** Stamp the last completed sync time (epoch ms). */
  setLastSyncAt(timestamp: number): Promise<void>;
  /** Atomically increment and return the usn_counter. */
  getNextUsn(): Promise<number>;
  /** Return the persisted device ID, generating a UUID v7 on first call. */
  getOrCreateDeviceId(): Promise<string>;
  /**
   * Build a changeset of every row with usn >= sinceUsn OR updated_at >
   * lastSyncAt, across decks, notes, cards, tags, note_tags, and settings.
   * sinceUsn <= 0 means a full export (every row). Soft-deleted rows are
   * included as tombstones, as are purged rows recorded in `tombstones`.
   * The returned changeset is stamped with a fresh usn from the counter.
   */
  exportChangeset(sinceUsn: number): Promise<SyncChangeset>;
  /**
   * Merge a remote changeset into the local DB. Upserts by rowId with
   * last-write-wins on updated_at (tombstones win ties). Returns how many
   * rows were applied and how many conflicts were seen (both sides changed
   * since last sync). Callers should validate untrusted input with
   * parseChangeset/validateChangeset from '@/utils/sync-engine' first.
   */
  applyChangeset(changeset: SyncChangeset): Promise<{ applied: number; conflicts: number }>;
  /** All rows changed since `timestamp` (epoch ms), including tombstones. */
  getChangesSince(timestamp: number): Promise<ChangesetRow[]>;
  /** Clear last_sync_at so the next export/import is a full re-sync.
   *  Keeps device_id and usn_counter; deletes no user data. */
  resetSyncState(): Promise<void>;
}

/** Per-table sync metadata: column list, primary key, and which of the
 *  usn/updated_at/deleted_at columns the table actually has.
 *  `columnDefaults` provides fallback values for columns added in later
 *  schema versions — incoming changesets from older app versions won't
 *  have these columns, and we fill them in rather than rejecting the row. */
type SyncTableSpec = {
  table: string;
  columns: readonly string[];
  pkColumns: readonly string[];
  hasUsn: boolean;
  hasUpdatedAt: boolean;
  hasDeletedAt: boolean;
  columnDefaults?: Readonly<Record<string, unknown>>;
  rowIdFromData: (data: Record<string, unknown>) => string;
  pkFromRowId: (rowId: string) => SQLiteBindValue[];
};

const singlePkRowId =
  (pkColumn: string) =>
  (data: Record<string, unknown>): string =>
    String(data[pkColumn]);

const singlePkFromRowId = (rowId: string): SQLiteBindValue[] => [rowId];

const TABLE_SPECS: Record<string, SyncTableSpec> = {
  decks: {
    table: 'decks',
    columns: ['id', 'name', 'created_at', 'updated_at', 'usn', 'deleted_at'],
    pkColumns: ['id'],
    hasUsn: true,
    hasUpdatedAt: true,
    hasDeletedAt: true,
    rowIdFromData: singlePkRowId('id'),
    pkFromRowId: singlePkFromRowId,
  },
  notes: {
    table: 'notes',
    columns: [
      'id',
      'deck_id',
      'subject',
      'question',
      'option_1',
      'option_2',
      'option_3',
      'option_4',
      'answer',
      'explanation',
      'created_at',
      'updated_at',
      'usn',
      'deleted_at',
    ],
    pkColumns: ['id'],
    hasUsn: true,
    hasUpdatedAt: true,
    hasDeletedAt: true,
    // Pre-v7 changesets lack subject — default rather than reject.
    columnDefaults: { subject: 'STATIC GK' },
    rowIdFromData: singlePkRowId('id'),
    pkFromRowId: singlePkFromRowId,
  },
  cards: {
    table: 'cards',
    columns: [
      'id',
      'note_id',
      'deck_id',
      'due',
      'stability',
      'difficulty',
      'scheduled_days',
      'learning_steps',
      'reps',
      'lapses',
      'state',
      'last_review',
      'suspended',
      'flags',
      'buried_until',
      'created_at',
      'updated_at',
      'usn',
      'deleted_at',
    ],
    pkColumns: ['id'],
    hasUsn: true,
    hasUpdatedAt: true,
    hasDeletedAt: true,
    rowIdFromData: singlePkRowId('id'),
    pkFromRowId: singlePkFromRowId,
  },
  tags: {
    table: 'tags',
    columns: ['id', 'name', 'created_at', 'deleted_at'],
    pkColumns: ['id'],
    // tags has no usn/updated_at columns; deletions carry the only timestamp.
    hasUsn: false,
    hasUpdatedAt: false,
    hasDeletedAt: true,
    rowIdFromData: singlePkRowId('id'),
    pkFromRowId: singlePkFromRowId,
  },
  settings: {
    table: 'settings',
    columns: ['key', 'value', 'updated_at'],
    pkColumns: ['key'],
    hasUsn: false,
    hasUpdatedAt: true,
    hasDeletedAt: false,
    rowIdFromData: singlePkRowId('key'),
    pkFromRowId: singlePkFromRowId,
  },
  note_tags: {
    table: 'note_tags',
    columns: ['note_id', 'tag_id'],
    pkColumns: ['note_id', 'tag_id'],
    hasUsn: false,
    hasUpdatedAt: false,
    hasDeletedAt: false,
    // Composite key serialized as "noteId:tagId" — UUIDs never contain ':'.
    rowIdFromData: (data) => `${String(data.note_id)}:${String(data.tag_id)}`,
    pkFromRowId: (rowId) => rowId.split(':'),
  },
};

/** FK-safe apply order: parent tables before child tables. */
const APPLY_ORDER = ['decks', 'tags', 'notes', 'cards', 'note_tags', 'settings'] as const;

/** Tables with usn + updated_at, where the spec's export filter applies directly. */
const TIMESTAMPED_TABLES = ['decks', 'notes', 'cards'] as const;

function pkWhere(spec: SyncTableSpec): string {
  return spec.pkColumns.map((column) => `${column} = ?`).join(' AND ');
}

/** Map a raw DB row to a ChangesetRow. Tables without updated_at fall back
 *  to deleted_at (tags) or 0 (note_tags) for the LWW timestamp. */
function rowToChangesetRow(spec: SyncTableSpec, row: Record<string, unknown>): ChangesetRow {
  const data: Record<string, unknown> = {};
  for (const column of spec.columns) {
    data[column] = row[column] ?? null;
  }
  const deletedAt = spec.hasDeletedAt ? ((data.deleted_at as number | null) ?? null) : null;
  let updatedAt = 0;
  if (spec.hasUpdatedAt) {
    updatedAt = (data.updated_at as number | null) ?? 0;
  } else if (deletedAt !== null) {
    updatedAt = deletedAt;
  }
  return { table: spec.table, rowId: spec.rowIdFromData(data), data, deletedAt, updatedAt };
}

async function fetchLocalRow(
  db: SQLiteDatabase,
  spec: SyncTableSpec,
  rowId: string,
): Promise<Record<string, unknown> | null> {
  return db.getFirstAsync<Record<string, unknown>>(
    `SELECT * FROM ${spec.table} WHERE ${pkWhere(spec)}`,
    spec.pkFromRowId(rowId),
  );
}

async function recordTombstone(
  db: SQLiteDatabase,
  table: string,
  rowId: string,
  deletedAt: number,
): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
    [table, rowId, deletedAt],
  );
}

/** Propagate a deletion: soft-delete when the table supports it (and record
 *  a tombstone), hard-delete otherwise (settings, note_tags). */
async function markDeleted(
  db: SQLiteDatabase,
  spec: SyncTableSpec,
  rowId: string,
  deletedAt: number,
): Promise<void> {
  if (!spec.hasDeletedAt) {
    await db.runAsync(`DELETE FROM ${spec.table} WHERE ${pkWhere(spec)}`, spec.pkFromRowId(rowId));
    return;
  }
  const sets = ['deleted_at = ?'];
  const params: SQLiteBindValue[] = [deletedAt];
  if (spec.hasUpdatedAt) {
    sets.push('updated_at = ?');
    params.push(deletedAt);
  }
  params.push(...spec.pkFromRowId(rowId));
  await db.runAsync(`UPDATE ${spec.table} SET ${sets.join(', ')} WHERE ${pkWhere(spec)}`, params);
  await recordTombstone(db, spec.table, rowId, deletedAt);
}

/** Insert or replace a full row. Applied rows are stamped usn = 0
 *  (local-only): file-based sync has no server sequence, and this keeps
 *  exportChangeset(0) a complete export. */
async function upsertRow(
  db: SQLiteDatabase,
  spec: SyncTableSpec,
  row: ChangesetRow,
): Promise<void> {
  const values = spec.columns.map(
    (column) => (column === 'usn' ? 0 : (row.data[column] ?? null)) as SQLiteBindValue,
  );
  const placeholders = spec.columns.map(() => '?').join(', ');
  const updateColumns = spec.columns.filter((column) => !spec.pkColumns.includes(column));
  const sql = `INSERT INTO ${spec.table} (${spec.columns.join(', ')}) VALUES (${placeholders}) ON CONFLICT(${spec.pkColumns.join(', ')}) DO UPDATE SET ${updateColumns
    .map((column) => `${column} = excluded.${column}`)
    .join(', ')}`;
  await db.runAsync(sql, values);
  if (row.deletedAt !== null && spec.hasDeletedAt) {
    await recordTombstone(db, spec.table, row.rowId, row.deletedAt);
  }
}

type ApplyOutcome = { applied: number; conflicts: number };

const NO_OUTCOME: ApplyOutcome = { applied: 0, conflicts: 0 };

/** Apply one incoming row. Conflict = both sides changed since last sync
 *  (local.updatedAt > lastSyncAt AND incoming.updatedAt > lastSyncAt) and
 *  the content differs; resolution is last-write-wins via resolveConflict. */
async function applyRow(
  db: SQLiteDatabase,
  spec: SyncTableSpec,
  row: ChangesetRow,
  lastSyncAt: number,
): Promise<ApplyOutcome> {
  // Immutable join rows (note_tags): no timestamps, so no LWW — insert if
  // missing, hard-delete if the incoming row is a tombstone.
  if (!spec.hasUpdatedAt && !spec.hasDeletedAt) {
    if (row.deletedAt !== null) {
      const result = await db.runAsync(
        `DELETE FROM ${spec.table} WHERE ${pkWhere(spec)}`,
        spec.pkFromRowId(row.rowId),
      );
      return { applied: result.changes > 0 ? 1 : 0, conflicts: 0 };
    }
    const values = spec.columns.map((column) => (row.data[column] ?? null) as SQLiteBindValue);
    const placeholders = spec.columns.map(() => '?').join(', ');
    const result = await db.runAsync(
      `INSERT OR IGNORE INTO ${spec.table} (${spec.columns.join(', ')}) VALUES (${placeholders})`,
      values,
    );
    return { applied: result.changes > 0 ? 1 : 0, conflicts: 0 };
  }

  const localDbRow = await fetchLocalRow(db, spec, row.rowId);

  // Fill in defaults for columns added in later schema versions — older
  // changesets won't have them, and we'd otherwise reject the entire row.
  if (spec.columnDefaults) {
    for (const [column, defaultValue] of Object.entries(spec.columnDefaults)) {
      if (!(column in row.data)) {
        row.data[column] = defaultValue;
      }
    }
  }

  const isFullRow = spec.columns.every((column) => column in row.data);

  // Tombstone-only row (data carries just deleted_at, e.g. a row already
  // purged on the sender): propagate the deletion, touch nothing else.
  if (!isFullRow) {
    if (row.deletedAt === null) return NO_OUTCOME; // malformed, skip
    if (!localDbRow) {
      if (!spec.hasDeletedAt) return NO_OUTCOME; // nothing local to delete
      await recordTombstone(db, spec.table, row.rowId, row.deletedAt);
      return { applied: 1, conflicts: 0 };
    }
    const local = rowToChangesetRow(spec, localDbRow);
    if (local.deletedAt !== null) return NO_OUTCOME; // already deleted
    const bothChanged = local.updatedAt > lastSyncAt && row.updatedAt > lastSyncAt;
    if (resolveConflict(local, row) === row) {
      await markDeleted(db, spec, row.rowId, row.deletedAt);
      return { applied: 1, conflicts: bothChanged ? 1 : 0 };
    }
    return { applied: 0, conflicts: bothChanged ? 1 : 0 };
  }

  if (!localDbRow) {
    await upsertRow(db, spec, row);
    return { applied: 1, conflicts: 0 };
  }

  const local = rowToChangesetRow(spec, localDbRow);
  if (computeRowHash(local.data) === computeRowHash(row.data)) {
    return NO_OUTCOME; // identical content, nothing to do
  }
  const bothChanged = local.updatedAt > lastSyncAt && row.updatedAt > lastSyncAt;
  if (resolveConflict(local, row) === row) {
    await upsertRow(db, spec, row);
    return { applied: 1, conflicts: bothChanged ? 1 : 0 };
  }
  return { applied: 0, conflicts: bothChanged ? 1 : 0 };
}

class SQLiteSyncRepository implements SyncRepository {
  async getSyncState(): Promise<SyncState> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{ key: string; value: string }>(
      "SELECT key, value FROM sync_state WHERE key IN ('last_sync_at', 'usn_counter', 'device_id')",
    );
    const values = new Map(rows.map((row) => [row.key, row.value]));

    const lastSyncRaw = values.get('last_sync_at');
    const lastSyncParsed = lastSyncRaw == null ? null : Number(lastSyncRaw);
    const lastSyncAt =
      lastSyncParsed !== null && Number.isFinite(lastSyncParsed) ? lastSyncParsed : null;

    const usnParsed = Number(values.get('usn_counter') ?? '0');
    const usnCounter = Number.isFinite(usnParsed) ? usnParsed : 0;

    const deviceId = values.get('device_id') ?? (await this.getOrCreateDeviceId());
    return { lastSyncAt, usnCounter, deviceId };
  }

  async setLastSyncAt(timestamp: number): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      ['last_sync_at', String(timestamp), Date.now()],
    );
  }

  async getNextUsn(): Promise<number> {
    const db = await getDatabase();
    // Exclusive transaction: the read-modify-write must be atomic.
    // withExclusiveTransactionAsync returns void, so capture the result.
    let next = 0;
    await db.withExclusiveTransactionAsync(async () => {
      const row = await db.getFirstAsync<{ value: string }>(
        "SELECT value FROM sync_state WHERE key = 'usn_counter'",
      );
      const current = Number(row?.value ?? '0');
      next = (Number.isFinite(current) ? current : 0) + 1;
      await db.runAsync(
        'INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        ['usn_counter', String(next), Date.now()],
      );
    });
    return next;
  }

  async getOrCreateDeviceId(): Promise<string> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM sync_state WHERE key = 'device_id'",
    );
    if (row?.value) return row.value;
    const deviceId = createId();
    await db.runAsync(
      'INSERT OR IGNORE INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)',
      ['device_id', deviceId, Date.now()],
    );
    // Re-read in case another caller won the insert race.
    const confirmed = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM sync_state WHERE key = 'device_id'",
    );
    return confirmed?.value ?? deviceId;
  }

  async exportChangeset(sinceUsn: number): Promise<SyncChangeset> {
    const db = await getDatabase();
    const state = await this.getSyncState();
    const lastSyncAt = state.lastSyncAt ?? 0;
    // sinceUsn <= 0 means full export: every row has usn >= 0 (rows applied
    // from other devices are stamped usn = 0), so the usn filter matches all.
    const full = sinceUsn <= 0;
    const rows: ChangesetRow[] = [];

    // decks, notes, cards: usn >= sinceUsn OR updated_at > lastSyncAt,
    // including soft-deleted rows (they carry deleted_at in their data).
    for (const table of TIMESTAMPED_TABLES) {
      const spec = TABLE_SPECS[table];
      const dbRows = full
        ? await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${table}`)
        : await db.getAllAsync<Record<string, unknown>>(
            `SELECT * FROM ${table} WHERE usn >= ? OR updated_at > ?`,
            [sinceUsn, lastSyncAt],
          );
      for (const dbRow of dbRows) rows.push(rowToChangesetRow(spec, dbRow));
    }

    // settings: no usn column — filter on updated_at alone.
    const settingsSpec = TABLE_SPECS.settings;
    const settingRows = full
      ? await db.getAllAsync<Record<string, unknown>>('SELECT * FROM settings')
      : await db.getAllAsync<Record<string, unknown>>('SELECT * FROM settings WHERE updated_at > ?', [
          lastSyncAt,
        ]);
    for (const dbRow of settingRows) rows.push(rowToChangesetRow(settingsSpec, dbRow));

    const exportedNoteIds = new Set(
      rows.filter((row) => row.table === 'notes').map((row) => row.rowId),
    );

    // tags: no usn/updated_at columns. Full export takes all tags;
    // incremental takes tags referenced by exported notes plus recently
    // deleted tags (the only detectable tag change).
    const tagsSpec = TABLE_SPECS.tags;
    const tagRowsById = new Map<string, Record<string, unknown>>();
    if (full) {
      for (const dbRow of await db.getAllAsync<Record<string, unknown>>('SELECT * FROM tags')) {
        tagRowsById.set(String(dbRow.id), dbRow);
      }
    } else {
      if (exportedNoteIds.size > 0) {
        const placeholders = [...exportedNoteIds].map(() => '?').join(', ');
        const referenced = await db.getAllAsync<Record<string, unknown>>(
          `SELECT DISTINCT tags.* FROM tags JOIN note_tags ON note_tags.tag_id = tags.id WHERE note_tags.note_id IN (${placeholders})`,
          [...exportedNoteIds],
        );
        for (const dbRow of referenced) tagRowsById.set(String(dbRow.id), dbRow);
      }
      const deleted = await db.getAllAsync<Record<string, unknown>>(
        'SELECT * FROM tags WHERE deleted_at > ?',
        [lastSyncAt],
      );
      for (const dbRow of deleted) tagRowsById.set(String(dbRow.id), dbRow);
    }
    for (const dbRow of tagRowsById.values()) rows.push(rowToChangesetRow(tagsSpec, dbRow));

    const exportedTagIds = new Set(
      rows.filter((row) => row.table === 'tags').map((row) => row.rowId),
    );

    // note_tags: no timestamps. Full export takes all join rows; incremental
    // takes join rows touching an exported note or tag.
    const noteTagsSpec = TABLE_SPECS.note_tags;
    let noteTagRows: Record<string, unknown>[];
    if (full) {
      noteTagRows = await db.getAllAsync<Record<string, unknown>>('SELECT * FROM note_tags');
    } else {
      const clauses: string[] = [];
      const params: SQLiteBindValue[] = [];
      if (exportedNoteIds.size > 0) {
        clauses.push(`note_id IN (${[...exportedNoteIds].map(() => '?').join(', ')})`);
        params.push(...exportedNoteIds);
      }
      if (exportedTagIds.size > 0) {
        clauses.push(`tag_id IN (${[...exportedTagIds].map(() => '?').join(', ')})`);
        params.push(...exportedTagIds);
      }
      noteTagRows =
        clauses.length === 0
          ? []
          : await db.getAllAsync<Record<string, unknown>>(
              `SELECT * FROM note_tags WHERE ${clauses.join(' OR ')}`,
              params,
            );
    }
    for (const dbRow of noteTagRows) rows.push(rowToChangesetRow(noteTagsSpec, dbRow));

    // Tombstones for rows already purged locally (not present above as
    // soft-deleted rows), so deletions survive row purges.
    const covered = new Set(rows.map((row) => `${row.table}:${row.rowId}`));
    const tombstoneRows = await db.getAllAsync<{
      table_name: string;
      row_id: string;
      deleted_at: number;
    }>('SELECT * FROM tombstones WHERE deleted_at > ?', [lastSyncAt]);
    for (const tombstone of tombstoneRows) {
      if (!(SYNCABLE_TABLES as readonly string[]).includes(tombstone.table_name)) continue;
      if (covered.has(`${tombstone.table_name}:${tombstone.row_id}`)) continue;
      rows.push({
        table: tombstone.table_name,
        rowId: tombstone.row_id,
        data: { deleted_at: tombstone.deleted_at },
        deletedAt: tombstone.deleted_at,
        updatedAt: tombstone.deleted_at,
      });
    }

    const usn = await this.getNextUsn();
    return { deviceId: state.deviceId, timestamp: Date.now(), usn, rows };
  }

  async applyChangeset(
    changeset: SyncChangeset,
  ): Promise<{ applied: number; conflicts: number }> {
    const db = await getDatabase();
    const state = await this.getSyncState();
    const lastSyncAt = state.lastSyncAt ?? 0;
    let applied = 0;
    let conflicts = 0;
    await db.withTransactionAsync(async () => {
      // Defer FK enforcement to COMMIT so rows can be applied in any order
      // within the batch (APPLY_ORDER already parents-first as a safety net).
      await db.execAsync('PRAGMA defer_foreign_keys = ON;');
      for (const table of APPLY_ORDER) {
        const spec = TABLE_SPECS[table];
        for (const row of changeset.rows) {
          if (row.table !== table) continue;
          const outcome = await applyRow(db, spec, row, lastSyncAt);
          applied += outcome.applied;
          conflicts += outcome.conflicts;
        }
      }
      // Rows with unknown tables are ignored (validateChangeset rejects them).
    });
    return { applied, conflicts };
  }

  async getChangesSince(timestamp: number): Promise<ChangesetRow[]> {
    const db = await getDatabase();
    const rows: ChangesetRow[] = [];

    for (const table of TIMESTAMPED_TABLES) {
      const spec = TABLE_SPECS[table];
      const dbRows = await db.getAllAsync<Record<string, unknown>>(
        `SELECT * FROM ${table} WHERE updated_at > ?`,
        [timestamp],
      );
      for (const dbRow of dbRows) rows.push(rowToChangesetRow(spec, dbRow));
    }

    const settingsSpec = TABLE_SPECS.settings;
    const settingRows = await db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM settings WHERE updated_at > ?',
      [timestamp],
    );
    for (const dbRow of settingRows) rows.push(rowToChangesetRow(settingsSpec, dbRow));

    // tags have no updated_at — only deletions are detectable.
    const tagsSpec = TABLE_SPECS.tags;
    const tagRows = await db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM tags WHERE deleted_at > ?',
      [timestamp],
    );
    for (const dbRow of tagRows) rows.push(rowToChangesetRow(tagsSpec, dbRow));

    // note_tags have no timestamps — the parent note's updated_at is the proxy.
    const noteTagsSpec = TABLE_SPECS.note_tags;
    const noteTagRows = await db.getAllAsync<Record<string, unknown>>(
      'SELECT note_tags.* FROM note_tags JOIN notes ON notes.id = note_tags.note_id WHERE notes.updated_at > ?',
      [timestamp],
    );
    for (const dbRow of noteTagRows) rows.push(rowToChangesetRow(noteTagsSpec, dbRow));

    const covered = new Set(rows.map((row) => `${row.table}:${row.rowId}`));
    const tombstoneRows = await db.getAllAsync<{
      table_name: string;
      row_id: string;
      deleted_at: number;
    }>('SELECT * FROM tombstones WHERE deleted_at > ?', [timestamp]);
    for (const tombstone of tombstoneRows) {
      if (!(SYNCABLE_TABLES as readonly string[]).includes(tombstone.table_name)) continue;
      if (covered.has(`${tombstone.table_name}:${tombstone.row_id}`)) continue;
      rows.push({
        table: tombstone.table_name,
        rowId: tombstone.row_id,
        data: { deleted_at: tombstone.deleted_at },
        deletedAt: tombstone.deleted_at,
        updatedAt: tombstone.deleted_at,
      });
    }

    return rows;
  }

  async resetSyncState(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync("DELETE FROM sync_state WHERE key = 'last_sync_at'");
  }
}

export const syncRepository: SyncRepository = new SQLiteSyncRepository();
