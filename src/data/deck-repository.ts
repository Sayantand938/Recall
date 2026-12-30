import { State } from 'ts-fsrs';

import { getDatabase } from './database';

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
  remove(id: string): Promise<void>;
}

type DeckRow = {
  id: string;
  name: string;
  total: number;
  new_count: number;
  due_count: number;
};

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const LIST_SQL = `
SELECT
  d.id AS id,
  d.name AS name,
  COUNT(c.id) AS total,
  COALESCE(SUM(CASE WHEN c.state = ? THEN 1 ELSE 0 END), 0) AS new_count,
  COALESCE(SUM(CASE WHEN c.state != ? AND c.due <= ? THEN 1 ELSE 0 END), 0) AS due_count
FROM decks d
LEFT JOIN cards c ON c.deck_id = d.id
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
    const id = createId('deck');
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
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM cards WHERE deck_id = ?', id);
      await db.runAsync('DELETE FROM notes WHERE deck_id = ?', id);
      await db.runAsync('DELETE FROM decks WHERE id = ?', id);
    });
  }
}

export const deckRepository: DeckRepository = new SQLiteDeckRepository();
