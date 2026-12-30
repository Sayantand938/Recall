import type { ChangesetRow, SyncChangeset } from '@/data/sync-repository';

/**
 * Pure sync logic for file-based sync — no DB access, no React.
 * The changeset types live in '@/data/sync-repository' (imported type-only
 * here, so this module stays free of runtime dependencies); the repository
 * layer consumes these functions for hashing and conflict resolution.
 */

/** Tables that participate in file-based sync. Keep in sync with
 *  TABLE_SPECS in '@/data/sync-repository'. */
export const SYNCABLE_TABLES = [
  'decks',
  'notes',
  'cards',
  'tags',
  'note_tags',
  'settings',
] as const;

/** JSON.stringify with recursively sorted object keys, so equal data always
 *  serializes to equal strings regardless of key insertion order. */
function stableStringify(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  const entries = keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(',')}}`;
}

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

/** Stable non-cryptographic hash (64-bit FNV-1a over UTF-16 code units) of
 *  row data, used for change detection. Not suitable for security purposes. */
export function computeRowHash(data: Record<string, unknown>): string {
  const input = stableStringify(data);
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    hash = ((hash ^ BigInt(code & 0xff)) * FNV_PRIME) & MASK_64;
    hash = ((hash ^ BigInt(code >>> 8)) * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Last-write-wins conflict resolution between two versions of the same row.
 * Higher updatedAt wins; at equal timestamps a tombstone (deletedAt non-null)
 * beats a live row; fully tied rows break deterministically on content hash
 * so every device converges on the same winner. Returns one of the two
 * inputs by reference — callers compare with === to identify the winner.
 */
export function resolveConflict(local: ChangesetRow, remote: ChangesetRow): ChangesetRow {
  if (local.updatedAt !== remote.updatedAt) {
    return local.updatedAt > remote.updatedAt ? local : remote;
  }
  const localDeleted = local.deletedAt !== null;
  const remoteDeleted = remote.deletedAt !== null;
  if (localDeleted !== remoteDeleted) {
    return localDeleted ? local : remote;
  }
  const localHash = computeRowHash(local.data);
  const remoteHash = computeRowHash(remote.data);
  if (localHash === remoteHash) return local;
  return localHash > remoteHash ? local : remote;
}

/** Merge two changesets into one, deduplicating rows by (table, rowId) with
 *  resolveConflict. The merged changeset keeps the later timestamp, the
 *  higher usn, and the device ID of the changeset with the later timestamp. */
export function mergeChangesets(local: SyncChangeset, remote: SyncChangeset): SyncChangeset {
  const byKey = new Map<string, ChangesetRow>();
  for (const row of local.rows) {
    byKey.set(`${row.table}:${row.rowId}`, row);
  }
  for (const row of remote.rows) {
    const key = `${row.table}:${row.rowId}`;
    const existing = byKey.get(key);
    byKey.set(key, existing ? resolveConflict(existing, row) : row);
  }
  const later = local.timestamp >= remote.timestamp ? local : remote;
  return {
    deviceId: later.deviceId,
    timestamp: Math.max(local.timestamp, remote.timestamp),
    usn: Math.max(local.usn, remote.usn),
    rows: [...byKey.values()],
  };
}

function validateRow(row: unknown, index: number, errors: string[]): void {
  const at = `rows[${index}]`;
  if (typeof row !== 'object' || row === null || Array.isArray(row)) {
    errors.push(`${at} must be an object`);
    return;
  }
  const record = row as Record<string, unknown>;
  if (
    typeof record.table !== 'string' ||
    !(SYNCABLE_TABLES as readonly string[]).includes(record.table)
  ) {
    errors.push(`${at}.table must be one of: ${SYNCABLE_TABLES.join(', ')}`);
  }
  if (typeof record.rowId !== 'string' || record.rowId.length === 0) {
    errors.push(`${at}.rowId must be a non-empty string`);
  }
  if (typeof record.data !== 'object' || record.data === null || Array.isArray(record.data)) {
    errors.push(`${at}.data must be an object`);
  }
  if (
    record.deletedAt !== null &&
    (typeof record.deletedAt !== 'number' || !Number.isFinite(record.deletedAt))
  ) {
    errors.push(`${at}.deletedAt must be a finite number or null`);
  }
  if (typeof record.updatedAt !== 'number' || !Number.isFinite(record.updatedAt)) {
    errors.push(`${at}.updatedAt must be a finite number`);
  }
}

/** Structural validation of an imported changeset (e.g. pasted JSON).
 *  Checks shape only — per-table column checks happen at apply time. */
export function validateChangeset(data: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { valid: false, errors: ['Changeset must be a JSON object'] };
  }
  const record = data as Record<string, unknown>;
  if (typeof record.deviceId !== 'string' || record.deviceId.length === 0) {
    errors.push('deviceId must be a non-empty string');
  }
  if (typeof record.timestamp !== 'number' || !Number.isFinite(record.timestamp)) {
    errors.push('timestamp must be a finite number');
  }
  if (typeof record.usn !== 'number' || !Number.isFinite(record.usn)) {
    errors.push('usn must be a finite number');
  }
  if (!Array.isArray(record.rows)) {
    errors.push('rows must be an array');
  } else {
    record.rows.forEach((row, index) => validateRow(row, index, errors));
  }
  return { valid: errors.length === 0, errors };
}

/** Serialize a changeset to JSON with stable (sorted) key ordering, so the
 *  same changeset always produces byte-identical output. */
export function serializeChangeset(changeset: SyncChangeset): string {
  return stableStringify(changeset);
}

/** Parse and validate a changeset JSON string. Throws an Error listing every
 *  validation failure when the input is not a well-formed changeset. */
export function parseChangeset(json: string): SyncChangeset {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid changeset: not valid JSON');
  }
  const { valid, errors } = validateChangeset(parsed);
  if (!valid) {
    throw new Error(`Invalid changeset: ${errors.join('; ')}`);
  }
  return parsed as SyncChangeset;
}
