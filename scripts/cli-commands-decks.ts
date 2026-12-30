/** cli-commands-decks — list-decks and add-deck commands. */

import type { Command } from 'commander';
import { State } from 'ts-fsrs';
import { v7 as uuidv7 } from 'uuid';
import { ensureCardsForDeck, withDb, type Db, type DeckRow } from './cli-db';
import { tsv } from './cli-output';

export function registerDeckCommands(program: Command): void {
  const dbPath = (): string => program.opts().db as string;

  // --- list-decks ----------------------------------------------------------
  program
    .command('list-decks')
    .description('List all decks with card counts (TSV: id, name, cards, new, due)')
    .action(() => {
      withDb(dbPath(), (db) => {
        const decks = db
          .prepare('SELECT id, name FROM decks WHERE deleted_at IS NULL ORDER BY created_at ASC, rowid ASC')
          .all() as DeckRow[];
        const now = Date.now();
        const rows: (string | number)[][] = [['id', 'name', 'cards', 'new', 'due']];
        for (const deck of decks) {
          ensureCardsForDeck(db, deck.id, now);
          const counts = db
            .prepare(
              `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN state = ? AND suspended = 0 THEN 1 ELSE 0 END), 0) AS new_count,
                COALESCE(SUM(CASE WHEN state != ? AND suspended = 0 AND due <= ? THEN 1 ELSE 0 END), 0) AS due_count
               FROM cards WHERE deck_id = ? AND deleted_at IS NULL`,
            )
            .get(State.New, State.New, now, deck.id) as {
            total: number;
            new_count: number;
            due_count: number;
          };
          rows.push([deck.id, deck.name, counts.total, counts.new_count, counts.due_count]);
        }
        tsv(rows);
      });
    });

  // --- add-deck ------------------------------------------------------------
  program
    .command('add-deck')
    .description('Create a new deck')
    .argument('<name>', 'deck name')
    .action((name: string) => {
      withDb(dbPath(), (db) => {
        const trimmed = name.trim();
        if (!trimmed) throw new Error('Deck name must not be empty');
        const existing = db
          .prepare('SELECT id FROM decks WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL')
          .get(trimmed) as { id: string } | undefined;
        if (existing) throw new Error(`Deck already exists: "${trimmed}" (id: ${existing.id})`);
        const id = uuidv7();
        const now = Date.now();
        db.prepare('INSERT INTO decks (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
          id,
          trimmed,
          now,
          now,
        );
        console.log(`id: ${id}`);
        console.log(`name: ${trimmed}`);
      });
    });
}
