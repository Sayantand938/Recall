#!/usr/bin/env tsx
/**
 * recall-cli — headless CLI for the Recall flashcard database.
 *
 * Lets AI agents (and humans) work with the app's SQLite database without
 * the UI. Mirrors the data model in src/data/ (schema v5, UUID v7 IDs) and
 * uses the same FSRS scheduler configuration as the app (ts-fsrs, fuzz
 * enabled, desired retention read from the settings table).
 *
 * Database path resolution: --db <path> flag, then RECALL_DB env var,
 * then ./recall.db. A missing database is created automatically with the
 * app's schema (src/data/database.ts SCHEMA_SQL).
 *
 * Output is plain, parseable text (TSV tables / key: value lines).
 * Exit codes: 0 = success, 1 = error.
 *
 * Module layout (dev-dna 1.4: no file over ~300 lines):
 *   cli-schema.ts            schema SQL + migrations
 *   cli-db.ts                connection, row types, shared helpers
 *   cli-review.ts            review queue, ratings, FSRS applyReview
 *   cli-output.ts            TSV/CSV output helpers
 *   cli-commands-*.ts        command registrars (decks/notes/review/stats/settings)
 *
 * Run with: npx tsx recall-cli.ts <command> [options]
 */

import { Command } from 'commander';
import { registerDeckCommands } from './cli-commands-decks';
import { registerNoteCommands } from './cli-commands-notes';
import { registerReviewCommands } from './cli-commands-review';
import { registerSettingsCommands } from './cli-commands-settings';
import { registerStatsCommands } from './cli-commands-stats';

/**
 * Historical --help listing order. Commander lists commands in registration
 * order, but modules register cohesive groups, so re-sort after registration
 * to keep the help output stable. Unknown names (e.g. the auto-added help
 * command) sort last.
 */
const COMMAND_ORDER = [
  'list-decks',
  'add-deck',
  'add-note',
  'list-notes',
  'review',
  'stats',
  'set-retention',
  'get-retention',
  'list-tags',
  'export',
  'delete-note',
  'find-duplicates',
  'optimize-weights',
  'clear-weights',
];

async function main(): Promise<void> {
  const program = new Command();

  program
    .name('recall-cli')
    .description('Headless CLI for the Recall flashcard SQLite database')
    .option(
      '--db <path>',
      'database file path (default: RECALL_DB env var, then ./recall.db)',
      process.env.RECALL_DB || './recall.db',
    )
    .version('1.0.0');

  registerDeckCommands(program);
  registerNoteCommands(program);
  registerReviewCommands(program);
  registerStatsCommands(program);
  registerSettingsCommands(program);

  const order = (name: string): number => {
    const i = COMMAND_ORDER.indexOf(name);
    return i === -1 ? COMMAND_ORDER.length : i;
  };
  // Typed readonly by commander, but a plain mutable array at runtime.
  const commands = program.commands as Command[];
  commands.sort((a, b) => order(a.name()) - order(b.name()));

  await program.parseAsync(process.argv);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`error: ${message}`);
  process.exitCode = 1;
});
