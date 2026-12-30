import { getDatabase } from './database';

/** Why a review happened, recorded in revlog.review_type:
 *  Learn = card was New or Learning, Review = card was Review,
 *  Relearn = card was Relearning, Manual = user-initiated, not scheduled. */
export enum ReviewType {
  Learn = 0,
  Review = 1,
  Relearn = 2,
  Manual = 3,
}

/** One review recorded for a card. Dates are epoch milliseconds; intervals
 *  are measured in days and `rating` uses the FSRS scale (1=Again, 4=Easy).
 *  `snapshot` is the JSON-serialized Card state BEFORE this review (for undo). */
export type RevlogEntry = {
  id: number;
  cardId: string;
  rating: number;
  reviewType: ReviewType;
  scheduledDays: number;
  previousDays: number;
  durationMs: number;
  reviewedAt: number;
  usn: number;
  snapshot: string;
};

/** Async repository interface — mirrors DB calls, so callers `await`. */
export interface RevlogRepository {
  /** Insert a review and return it with its generated id and initial usn. */
  add(entry: Omit<RevlogEntry, 'id' | 'usn'>): Promise<RevlogEntry>;
  /** Reviews for one card, newest first. Defaults to 50 entries. */
  listByCard(cardId: string, limit?: number): Promise<RevlogEntry[]>;
  /** Reviews across all cards, newest first. Defaults to 50 entries. */
  listRecent(limit?: number): Promise<RevlogEntry[]>;
  /** Most recent reviews across all cards, for cross-session undo. */
  listRecentGlobal(limit: number): Promise<RevlogEntry[]>;
  /** Total number of stored review entries. */
  count(): Promise<number>;
  /** Total number of review entries for one card. */
  countByCard(cardId: string): Promise<number>;
  /** Most recent review for one card, or null if the card has none. */
  getLastByCard(cardId: string): Promise<RevlogEntry | null>;
  /** Delete and return the most recent review for one card (used for undo). */
  deleteLastByCard(cardId: string): Promise<RevlogEntry | null>;
  /** Delete and return a specific review, or null if it does not exist. */
  deleteById(id: number): Promise<RevlogEntry | null>;
  /** Total reviews across all cards, for FSRS optimization gating. */
  getReviewCount(): Promise<number>;
  /** All reviews ordered by card_id then reviewed_at ASC, for replay-based
   *  FSRS weight optimization. No limit — callers should gate on count first. */
  listAllForOptimization(): Promise<RevlogEntry[]>;
}

type RevlogRow = {
  id: number;
  card_id: string;
  rating: number;
  review_type: number;
  scheduled_days: number;
  previous_days: number;
  duration_ms: number;
  reviewed_at: number;
  usn: number;
  snapshot: string;
};

type CountRow = {
  count: number;
};

const REVLOG_COLUMNS =
  'id, card_id, rating, review_type, scheduled_days, previous_days, duration_ms, reviewed_at, usn, snapshot';
const REVLOG_SELECT = `SELECT ${REVLOG_COLUMNS} FROM revlog`;
const DEFAULT_LIST_LIMIT = 50;
const NEWEST_FIRST = 'ORDER BY reviewed_at DESC, id DESC';

function revlogFromRow(row: RevlogRow): RevlogEntry {
  return {
    id: row.id,
    cardId: row.card_id,
    rating: row.rating,
    reviewType: row.review_type as ReviewType,
    scheduledDays: row.scheduled_days,
    previousDays: row.previous_days,
    durationMs: row.duration_ms,
    reviewedAt: row.reviewed_at,
    usn: row.usn,
    snapshot: row.snapshot,
  };
}

class SQLiteRevlogRepository implements RevlogRepository {
  async add(entry: Omit<RevlogEntry, 'id' | 'usn'>): Promise<RevlogEntry> {
    const db = await getDatabase();
    const result = await db.runAsync(
      'INSERT INTO revlog (card_id, rating, review_type, scheduled_days, previous_days, duration_ms, reviewed_at, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      entry.cardId,
      entry.rating,
      entry.reviewType,
      entry.scheduledDays,
      entry.previousDays,
      entry.durationMs,
      entry.reviewedAt,
      entry.snapshot,
    );
    return { ...entry, id: result.lastInsertRowId, usn: 0 };
  }

  async listByCard(cardId: string, limit: number = DEFAULT_LIST_LIMIT): Promise<RevlogEntry[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<RevlogRow>(
      `${REVLOG_SELECT} WHERE card_id = ? ${NEWEST_FIRST} LIMIT ?`,
      cardId,
      limit,
    );
    return rows.map(revlogFromRow);
  }

  async listRecent(limit: number = DEFAULT_LIST_LIMIT): Promise<RevlogEntry[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<RevlogRow>(
      `${REVLOG_SELECT} ${NEWEST_FIRST} LIMIT ?`,
      limit,
    );
    return rows.map(revlogFromRow);
  }

  async listRecentGlobal(limit: number): Promise<RevlogEntry[]> {
    return this.listRecent(limit);
  }

  async count(): Promise<number> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<CountRow>('SELECT COUNT(*) AS count FROM revlog');
    return row?.count ?? 0;
  }

  async countByCard(cardId: string): Promise<number> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<CountRow>(
      'SELECT COUNT(*) AS count FROM revlog WHERE card_id = ?',
      cardId,
    );
    return row?.count ?? 0;
  }

  async getLastByCard(cardId: string): Promise<RevlogEntry | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RevlogRow>(
      `${REVLOG_SELECT} WHERE card_id = ? ${NEWEST_FIRST} LIMIT 1`,
      cardId,
    );
    return row ? revlogFromRow(row) : null;
  }

  async deleteLastByCard(cardId: string): Promise<RevlogEntry | null> {
    const db = await getDatabase();
    let deleted: RevlogEntry | null = null;
    await db.withTransactionAsync(async () => {
      const row = await db.getFirstAsync<RevlogRow>(
        `${REVLOG_SELECT} WHERE card_id = ? ${NEWEST_FIRST} LIMIT 1`,
        cardId,
      );
      if (!row) return;
      await db.runAsync('DELETE FROM revlog WHERE id = ?', row.id);
      deleted = revlogFromRow(row);
    });
    return deleted;
  }

  async deleteById(id: number): Promise<RevlogEntry | null> {
    const db = await getDatabase();
    let deleted: RevlogEntry | null = null;
    await db.withTransactionAsync(async () => {
      const row = await db.getFirstAsync<RevlogRow>(`${REVLOG_SELECT} WHERE id = ?`, id);
      if (!row) return;
      await db.runAsync('DELETE FROM revlog WHERE id = ?', id);
      deleted = revlogFromRow(row);
    });
    return deleted;
  }

  async getReviewCount(): Promise<number> {
    return this.count();
  }

  async listAllForOptimization(): Promise<RevlogEntry[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<RevlogRow>(
      `${REVLOG_SELECT} ORDER BY card_id ASC, reviewed_at ASC, id ASC`,
    );
    return rows.map(revlogFromRow);
  }
}

export const revlogRepository: RevlogRepository = new SQLiteRevlogRepository();
