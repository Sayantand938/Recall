/** cli-commands-stats — stats and export commands. */

import type { Command } from 'commander';
import { State } from 'ts-fsrs';
import {
  ensureCardsForDeck,
  resolveDeck,
  tagsForNote,
  withDb,
  type DeckRow,
  type NoteRow,
} from './cli-db';
import { csvCell } from './cli-output';

export function registerStatsCommands(program: Command): void {
  const dbPath = (): string => program.opts().db as string;

  // --- stats ---------------------------------------------------------------
  program
    .command('stats')
    .description('Show statistics (cards, reviews, retention, avg time, forecast)')
    .option('--deck <deckId>', 'limit stats to one deck (id or unique name)')
    .action((opts: { deck?: string }) => {
      withDb(dbPath(), (db) => {
        const now = Date.now();
        let deck: DeckRow | null = null;
        if (opts.deck) deck = resolveDeck(db, opts.deck);
        const deckFilter = deck ? 'AND deck_id = ?' : '';
        const deckParams: string[] = deck ? [deck.id] : [];
        if (deck) ensureCardsForDeck(db, deck.id, now);

        console.log(`scope: ${deck ? `deck ${deck.id} (${deck.name})` : 'all decks'}`);

        const cardStats = db
          .prepare(
            `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS new_count,
              COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS learning_count,
              COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS review_count,
              COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS relearning_count,
              COALESCE(SUM(CASE WHEN state != ? AND suspended = 0 AND due <= ? THEN 1 ELSE 0 END), 0) AS due_count,
              COALESCE(SUM(CASE WHEN suspended != 0 THEN 1 ELSE 0 END), 0) AS suspended_count
             FROM cards WHERE deleted_at IS NULL ${deckFilter}`,
          )
          .get(
            State.New,
            State.Learning,
            State.Review,
            State.Relearning,
            State.New,
            now,
            ...deckParams,
          ) as Record<string, number>;
        console.log(`total_cards: ${cardStats.total}`);
        console.log(`new_cards: ${cardStats.new_count}`);
        console.log(`learning_cards: ${cardStats.learning_count}`);
        console.log(`review_cards: ${cardStats.review_count}`);
        console.log(`relearning_cards: ${cardStats.relearning_count}`);
        console.log(`due_cards: ${cardStats.due_count}`);
        console.log(`suspended_cards: ${cardStats.suspended_count}`);

        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const reviewStats = db
          .prepare(
            `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN r.rating > 1 THEN 1 ELSE 0 END), 0) AS recalled,
              COALESCE(AVG(r.duration_ms), 0) AS avg_ms,
              COALESCE(SUM(CASE WHEN r.reviewed_at >= ? THEN 1 ELSE 0 END), 0) AS today
             FROM revlog r
             ${deck ? 'JOIN cards c ON c.id = r.card_id AND c.deck_id = ?' : ''}`,
          )
          .get(startOfToday.getTime(), ...deckParams) as {
          total: number;
          recalled: number;
          avg_ms: number;
          today: number;
        };
        console.log(`total_reviews: ${reviewStats.total}`);
        console.log(`reviews_today: ${reviewStats.today}`);
        if (reviewStats.total > 0) {
          const rate = reviewStats.recalled / reviewStats.total;
          console.log(
            `retention_rate: ${(rate * 100).toFixed(1)}% (${reviewStats.recalled}/${reviewStats.total} reviews rated above Again)`,
          );
          console.log(`avg_review_time_ms: ${Math.round(reviewStats.avg_ms)}`);
        } else {
          console.log('retention_rate: n/a (no reviews yet)');
          console.log('avg_review_time_ms: n/a (no reviews yet)');
        }

        // Forecast: non-new, non-suspended cards due in the next 7 days (local time).
        const dueRows = db
          .prepare(
            `SELECT due FROM cards WHERE state != ? AND suspended = 0 AND deleted_at IS NULL AND due < ? ${deckFilter}`,
          )
          .all(State.New, startOfToday.getTime() + 8 * 86400000, ...deckParams) as { due: number }[];
        const localDateKey = (d: Date): string =>
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const buckets = new Map<string, number>();
        let overdue = 0;
        for (let i = 0; i < 7; i++) {
          const day = new Date(startOfToday.getTime());
          day.setDate(day.getDate() + i);
          buckets.set(localDateKey(day), 0);
        }
        for (const row of dueRows) {
          if (row.due < startOfToday.getTime()) {
            overdue++;
            continue;
          }
          const key = localDateKey(new Date(row.due));
          if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
        }
        console.log('forecast_next_7_days (local time):');
        console.log(`  overdue: ${overdue}`);
        for (const [day, count] of buckets) console.log(`  ${day}: ${count}`);
      });
    });

  // --- export --------------------------------------------------------------
  program
    .command('export')
    .description('Export notes in a deck as JSON or CSV (to stdout)')
    .requiredOption('--deck <deckId>', 'deck id (or unique deck name)')
    .option('--format <format>', 'json | csv', 'json')
    .action((opts: { deck: string; format: string }) => {
      withDb(dbPath(), (db) => {
        const deck = resolveDeck(db, opts.deck);
        const format = opts.format.toLowerCase();
        if (format !== 'json' && format !== 'csv') {
          throw new Error(`--format must be one of: json, csv (got "${opts.format}")`);
        }
        const notes = db
          .prepare(
            `SELECT id, deck_id, subject, question, option_1, option_2, option_3, option_4, answer, explanation, csum, created_at, updated_at, deleted_at
             FROM notes WHERE deck_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, rowid ASC`,
          )
          .all(deck.id) as NoteRow[];

        if (format === 'json') {
          const payload = {
            deck: { id: deck.id, name: deck.name },
            exported_at: new Date().toISOString(),
            notes: notes.map((n) => ({
              id: n.id,
              question: n.question,
              options: [n.option_1, n.option_2, n.option_3, n.option_4],
              answer: n.answer,
              explanation: n.explanation,
              tags: tagsForNote(db, n.id),
              created_at: n.created_at,
              updated_at: n.updated_at,
            })),
          };
          console.log(JSON.stringify(payload, null, 2));
          return;
        }

        const header = [
          'id',
          'question',
          'option_1',
          'option_2',
          'option_3',
          'option_4',
          'answer',
          'explanation',
          'tags',
        ];
        console.log(header.join(','));
        for (const n of notes) {
          console.log(
            [
              n.id,
              n.question,
              n.option_1,
              n.option_2,
              n.option_3,
              n.option_4,
              n.answer,
              n.explanation,
              tagsForNote(db, n.id).join(';'),
            ]
              .map(csvCell)
              .join(','),
          );
        }
      });
    });
}
