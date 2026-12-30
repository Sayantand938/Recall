/** cli-commands-notes — add-note, list-notes, delete-note, find-duplicates. */

import type { Command } from 'commander';
import { createEmptyCard } from 'ts-fsrs';
import { v7 as uuidv7 } from 'uuid';
import {
  computeCsum,
  getCardByNoteId,
  resolveDeck,
  setTagsForNote,
  tagsForNote,
  withDb,
  type NoteRow,
} from './cli-db';
import { DEFAULT_SUBJECT, isValidSubject, SUBJECTS } from './cli-schema';
import { tsv } from './cli-output';

export function registerNoteCommands(program: Command): void {
  const dbPath = (): string => program.opts().db as string;

  // --- add-note ------------------------------------------------------------
  program
    .command('add-note')
    .description('Add a note (auto-creates its FSRS card)')
    .requiredOption('--deck <deckId>', 'deck id (or unique deck name)')
    .requiredOption('--question <q>', 'question text')
    .requiredOption('--options <o1,o2,o3,o4>', 'comma-separated answer options (exactly 4)')
    .requiredOption('--answer <1-4>', 'index of the correct option (1-4)')
    .option('--explanation <e>', 'explanation shown after review', '')
    .option('--tags <t1,t2>', 'comma-separated tag names')
    .option('--subject <name>', `subject, one of: ${SUBJECTS.join(', ')}`, DEFAULT_SUBJECT)
    .action((opts: {
      deck: string;
      question: string;
      options: string;
      answer: string;
      explanation: string;
      tags?: string;
      subject: string;
    }) => {
      withDb(dbPath(), (db) => {
        const deck = resolveDeck(db, opts.deck);
        const subject = opts.subject.trim();
        if (!isValidSubject(subject)) {
          throw new Error(
            `Invalid subject "${opts.subject}" — must be one of: ${SUBJECTS.join(', ')}`,
          );
        }
        const question = opts.question.trim();
        if (!question) throw new Error('Question must not be empty');
        const options = opts.options.split(',').map((o) => o.trim());
        if (options.length !== 4 || options.some((o) => !o)) {
          throw new Error(`--options must contain exactly 4 non-empty comma-separated values, got ${options.length}`);
        }
        const answer = Number(opts.answer);
        if (!Number.isInteger(answer) || answer < 1 || answer > 4) {
          throw new Error(`--answer must be an integer between 1 and 4, got "${opts.answer}"`);
        }
        const noteId = uuidv7();
        const cardId = uuidv7();
        const csum = computeCsum(question, options, answer);
        const now = Date.now();
        const txn = db.transaction(() => {
          db.prepare(
            `INSERT INTO notes (id, deck_id, subject, question, option_1, option_2, option_3, option_4, answer, explanation, csum, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            noteId,
            deck.id,
            subject,
            question,
            options[0],
            options[1],
            options[2],
            options[3],
            answer,
            opts.explanation ?? '',
            csum,
            now,
            now,
          );
          const empty = createEmptyCard(new Date(now));
          db.prepare(
            `INSERT OR IGNORE INTO cards
             (id, note_id, deck_id, due, stability, difficulty, scheduled_days, learning_steps,
              reps, lapses, state, last_review, suspended, flags, usn, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            cardId,
            noteId,
            deck.id,
            empty.due.getTime(),
            empty.stability,
            empty.difficulty,
            empty.scheduled_days,
            empty.learning_steps,
            empty.reps,
            empty.lapses,
            empty.state,
            null,
            0,
            0,
            0,
            now,
            now,
          );
        });
        txn();
        if (opts.tags) setTagsForNote(db, noteId, opts.tags.split(','));
        console.log(`note_id: ${noteId}`);
        console.log(`card_id: ${cardId}`);
        console.log(`deck_id: ${deck.id}`);
        console.log(`subject: ${subject}`);
      });
    });

  // --- list-notes ----------------------------------------------------------
  program
    .command('list-notes')
    .description('List notes in a deck, optionally filtered by tag (TSV)')
    .requiredOption('--deck <deckId>', 'deck id (or unique deck name)')
    .option('--tag <tagName>', 'filter by tag name (case-insensitive)')
    .action((opts: { deck: string; tag?: string }) => {
      withDb(dbPath(), (db) => {
        const deck = resolveDeck(db, opts.deck);
        const base = `
          SELECT n.id, n.subject, n.question, n.option_1, n.option_2, n.option_3, n.option_4, n.answer
          FROM notes n
          `;
        let rows: NoteRow[];
        if (opts.tag) {
          rows = db
            .prepare(
              `${base}
               JOIN note_tags nt ON nt.note_id = n.id
               JOIN tags t ON t.id = nt.tag_id
               WHERE n.deck_id = ? AND n.deleted_at IS NULL AND t.name = ? COLLATE NOCASE
               ORDER BY n.created_at ASC, n.rowid ASC`,
            )
            .all(deck.id, opts.tag.trim()) as NoteRow[];
        } else {
          rows = db
            .prepare(
              `${base}
               WHERE n.deck_id = ? AND n.deleted_at IS NULL
               ORDER BY n.created_at ASC, n.rowid ASC`,
            )
            .all(deck.id) as NoteRow[];
        }
        const out: (string | number)[][] = [
          ['id', 'subject', 'question', 'option_1', 'option_2', 'option_3', 'option_4', 'answer', 'tags'],
        ];
        for (const row of rows) {
          out.push([
            row.id,
            row.subject,
            row.question,
            row.option_1,
            row.option_2,
            row.option_3,
            row.option_4,
            row.answer,
            tagsForNote(db, row.id).join(','),
          ]);
        }
        tsv(out);
      });
    });

  // --- delete-note ---------------------------------------------------------
  program
    .command('delete-note')
    .description('Soft-delete a note (sets deleted_at, records tombstone)')
    .argument('<noteId>', 'note id to delete')
    .action((noteId: string) => {
      withDb(dbPath(), (db) => {
        const note = db
          .prepare('SELECT id, deck_id FROM notes WHERE id = ? AND deleted_at IS NULL')
          .get(noteId) as { id: string; deck_id: string } | undefined;
        if (!note) throw new Error(`Note not found: ${noteId}`);
        const now = Date.now();
        const txn = db.transaction(() => {
          db.prepare('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?').run(
            now,
            now,
            noteId,
          );
          db.prepare('UPDATE cards SET deleted_at = ?, updated_at = ? WHERE note_id = ?').run(
            now,
            now,
            noteId,
          );
          db.prepare(
            'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
          ).run('notes', noteId, now);
          const card = getCardByNoteId(db, noteId);
          if (card) {
            db.prepare(
              'INSERT OR REPLACE INTO tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)',
            ).run('cards', card.id, now);
          }
        });
        txn();
        console.log(`deleted: ${noteId}`);
      });
    });

  // --- find-duplicates -----------------------------------------------------
  program
    .command('find-duplicates')
    .description('Find duplicate notes in a deck by csum (TSV: csum, count, note_ids)')
    .requiredOption('--deck <deckId>', 'deck id (or unique deck name)')
    .action((opts: { deck: string }) => {
      withDb(dbPath(), (db) => {
        const deck = resolveDeck(db, opts.deck);
        const rows = db
          .prepare(
            `SELECT csum, COUNT(*) AS count, GROUP_CONCAT(id) AS note_ids
             FROM notes
             WHERE deck_id = ? AND deleted_at IS NULL
             GROUP BY csum
             HAVING COUNT(*) > 1
             ORDER BY count DESC`,
          )
          .all(deck.id) as { csum: number; count: number; note_ids: string }[];
        if (rows.length === 0) {
          console.log('no duplicates found');
          return;
        }
        tsv([
          ['csum', 'count', 'note_ids'],
          ...rows.map((r) => [r.csum, r.count, r.note_ids]),
        ]);
      });
    });
}
