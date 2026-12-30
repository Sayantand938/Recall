/** cli-commands-settings — set-retention, get-retention, list-tags commands. */

import type { Command } from 'commander';
import {
  getDesiredRetention,
  setDesiredRetention,
  withDb,
} from './cli-db';
import { tsv } from './cli-output';

export function registerSettingsCommands(program: Command): void {
  const dbPath = (): string => program.opts().db as string;

  // --- set-retention -------------------------------------------------------
  program
    .command('set-retention')
    .description('Set desired retention (0.70-0.97)')
    .argument('<value>', 'desired retention, e.g. 0.9')
    .action((value: string) => {
      withDb(dbPath(), (db) => {
        const parsed = Number(value);
        setDesiredRetention(db, parsed);
        console.log(`desired_retention: ${getDesiredRetention(db)}`);
      });
    });

  // --- get-retention -------------------------------------------------------
  program
    .command('get-retention')
    .description('Show current desired retention')
    .action(() => {
      withDb(dbPath(), (db) => {
        console.log(`desired_retention: ${getDesiredRetention(db)}`);
      });
    });

  // --- list-tags -----------------------------------------------------------
  program
    .command('list-tags')
    .description('List all tags with usage counts (TSV: id, name, count)')
    .action(() => {
      withDb(dbPath(), (db) => {
        const rows = db
          .prepare(
            `SELECT t.id, t.name, COUNT(nt.note_id) AS count
             FROM tags t
             LEFT JOIN note_tags nt ON nt.tag_id = t.id
             WHERE t.deleted_at IS NULL
             GROUP BY t.id
             ORDER BY t.created_at ASC, t.id ASC`,
          )
          .all() as { id: string; name: string; count: number }[];
        tsv([['id', 'name', 'count'], ...rows.map((r) => [r.id, r.name, r.count])]);
      });
    });
}
