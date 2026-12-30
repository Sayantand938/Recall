import { State } from 'ts-fsrs';

import { getDatabase } from './database';
import { createId } from './ids';

/** A deck, shown on Home as a card. total/newCount/due are computed from
 *  the cards table on every list() — they are never stored on the deck. */
export type Deck = {
  id: string;
  name: string;
  total: number;
  newCount: number;
  due: number;
};

/** Async repository interface — method shapes mirror real DB calls, so
 *  callers already `await` everything. */
export interface DeckRepository {
  list(): Promise<Deck[]>;
  create(name: string): Promise<Deck>;
  rename(id: string, name: string): Promise<void>;
  /** Soft-delete: sets deleted_at on the deck, its notes, and its cards,
   *  and records tombstones for sync. */
  remove(id: string): Promise<void>;
}

type DeckRow = {
  id: string;
  name: string;
  total: number;
  new_count: number;
  due_count: number;
};

const LIST_SQL = `
SELECT
  d.id AS id,
  d.name AS name,
  COUNT(c.id) AS total,
  COALESCE(SUM(CASE WHEN c.state = ? THEN 1 ELSE 0 END), 0) AS new_count,
  COALESCE(SUM(CASE WHEN c.state != ? AND c.due <= ? THEN 1 ELSE 0 END), 0) AS due_count
FROM decks d
LEFT JOIN cards c ON c.deck_id = d.id AND c.deleted_at IS NULL
WHERE d.deleted_at IS NULL
GROUP BY d.id
ORDER BY d.created_at ASC, d.rowid ASC
`;

class SQLiteDeckRepository implements DeckRepository {
  async list(): Promise<Deck[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<DeckRow>(LIST_SQL, State.New, State.New, Date.now());
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      total: row.total,
      newCount: row.new_count,
      due: row.due_count,
    }));
  }

  async create(name: string): Promise<Deck> {
    const db = await getDatabase();
    const now = Date.now();
    const id = createId();
    await db.runAsync(
      'INSERT INTO decks (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
      id,
      name,
      now,
      now,
    );
    return { id, name, total: 0, newCount: 0, due: 0 };
  }

  async rename(id: string, name: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('UPDATE decks SET name = ?, updated_at = ? WHERE id = ?', name, Date.now(), id);
  }

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    const now = Date.now();
    await db.withTransactionAsync(async () => {
      // Soft-delete cards, notes, then the deck. Each gets a tombstone.
      const cardRows = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM cards WHERE deck_id = ? AND deleted_at IS NULL',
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
      const noteRows = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM notes WHERE deck_id = ? AND deleted_at IS NULL',
        id,
      );
      for (const note of noteRows) {
        await db.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, note.id);
        await db.runAsync(
          'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
          'notes',
          note.id,
          now,
        );
      }
      await db.runAsync('UPDATE decks SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
      await db.runAsync(
        'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
        'decks',
        id,
        now,
      );
    });
  }
}

export const deckRepository: DeckRepository = new SQLiteDeckRepository();
