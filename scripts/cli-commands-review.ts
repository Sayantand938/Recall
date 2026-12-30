/** cli-commands-review — the interactive / one-shot review command. */

import type { Command } from 'commander';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { openDb, resolveDeck } from './cli-db';
import {
  applyReview,
  getReviewQueue,
  parseRating,
  parseRatingOrThrow,
  RATING_NAMES,
  stateName,
  type ReviewMode,
} from './cli-review';

export function registerReviewCommands(program: Command): void {
  const dbPath = (): string => program.opts().db as string;

  // --- review --------------------------------------------------------------
  program
    .command('review')
    .description('Review cards in a deck; rate each card (again/hard/good/easy)')
    .requiredOption('--deck <deckId>', 'deck id (or unique deck name)')
    .option('--mode <mode>', 'review queue: new | due | all', 'all')
    .option('--limit <n>', 'maximum number of cards to review')
    .option(
      '--rate <rating>',
      'non-interactive: apply this rating (again|hard|good|easy) to every card in the queue',
    )
    .action(
      async (opts: { deck: string; mode: string; limit?: string; rate?: string }) => {
        const mode = opts.mode as ReviewMode;
        if (!['new', 'due', 'all'].includes(mode)) {
          throw new Error(`--mode must be one of: new, due, all (got "${opts.mode}")`);
        }
        let limit = Infinity;
        if (opts.limit !== undefined) {
          limit = Number(opts.limit);
          if (!Number.isInteger(limit) || limit <= 0) {
            throw new Error(`--limit must be a positive integer, got "${opts.limit}"`);
          }
        }
        const db = openDb(dbPath());
        let rl: readline.Interface | null = null;
        try {
          const deck = resolveDeck(db, opts.deck);
          const now = Date.now();
          let queue = getReviewQueue(db, deck.id, mode, now);
          if (queue.length > limit) queue = queue.slice(0, limit);

          if (queue.length === 0) {
            console.log(`no cards in queue (deck: ${deck.name}, mode: ${mode})`);
            return;
          }
          console.log(`deck: ${deck.id} (${deck.name})`);
          console.log(`mode: ${mode}`);
          console.log(`queue: ${queue.length} card(s)`);

          // Non-interactive mode: one rating for the whole queue.
          if (opts.rate !== undefined) {
            const grade = parseRatingOrThrow(opts.rate);
            let reviewed = 0;
            for (const card of queue) {
              const updated = applyReview(db, card, grade, new Date(), 0);
              reviewed++;
              console.log(
                [
                  card.id,
                  RATING_NAMES[grade],
                  `due=${new Date(updated.due).toISOString()}`,
                  `interval=${updated.scheduledDays}d`,
                  `state=${stateName(updated.state)}`,
                ].join('\t'),
              );
            }
            console.log(`reviewed: ${reviewed}`);
            return;
          }

          // Interactive mode: prompt per card. Uses readline's async iterator, which
          // buffers piped stdin lines between prompts (rl.question() would drop
          // them), so `printf 'good\nagain\n' | recall-cli review ...` works.
          rl = readline.createInterface({ input });
          const lines = rl[Symbol.asyncIterator]();
          let reviewed = 0;
          for (let i = 0; i < queue.length; i++) {
            const card = queue[i];
            console.log('---');
            console.log(`card: ${card.id} (${i + 1}/${queue.length})`);
            console.log(`state: ${stateName(card.state)}`);
            console.log(`question: ${card.note_question}`);
            console.log(`  1) ${card.note_option_1}`);
            console.log(`  2) ${card.note_option_2}`);
            console.log(`  3) ${card.note_option_3}`);
            console.log(`  4) ${card.note_option_4}`);
            const started = Date.now();
            output.write('rating (again/hard/good/easy, s=skip, q=quit): ');
            const { value: line, done } = await lines.next();
            const durationMs = Date.now() - started;
            if (done) {
              console.log('');
              console.log('(stdin closed)');
              break;
            }
            const answer = (line ?? '').trim().toLowerCase();
            if (answer === 'q' || answer === 'quit') break;
            const grade = parseRating(answer);
            if (grade === null) {
              console.log('skipped');
              continue;
            }
            const updated = applyReview(db, card, grade, new Date(), durationMs);
            reviewed++;
            // Reveal the answer only after rating.
            const options = [
              card.note_option_1,
              card.note_option_2,
              card.note_option_3,
              card.note_option_4,
            ];
            console.log(`answer: ${card.note_answer}) ${options[card.note_answer - 1]}`);
            if (card.note_explanation) console.log(`explanation: ${card.note_explanation}`);
            console.log(
              `scheduled: due=${new Date(updated.due).toISOString()} interval=${updated.scheduledDays}d state=${stateName(updated.state)}`,
            );
          }
          console.log(`reviewed: ${reviewed} of ${queue.length}`);
        } finally {
          if (rl) rl.close();
          db.close();
        }
      },
    );
}
