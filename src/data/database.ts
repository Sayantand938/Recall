import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { migrateV3ToV4, migrateV4ToV5 } from './database-migrations';
import {
  MIGRATION_V1_TO_V2,
  MIGRATION_V2_TO_V3,
  MIGRATION_V5_TO_V6,
  MIGRATION_V6_TO_V7,
  SCHEMA_SQL,
} from './database-schema';
import { createId } from './ids';
import { seedDecks } from './seed-decks';

const DATABASE_NAME = 'recall.db';
const SCHEMA_VERSION = 7;

/** One shared local database. Screens never touch this directly — all
 *  access goes through the repository interfaces. */
let dbPromise: Promise<SQLiteDatabase> | null = null;

export function getDatabase(): Promise<SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = initialise().catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

async function initialise(): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync(DATABASE_NAME);
  // Connection settings must be applied outside the migration transaction.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = versionRow?.user_version ?? 0;
  if (version > SCHEMA_VERSION) {
    throw new Error(`Database schema ${version} is newer than this app supports (${SCHEMA_VERSION})`);
  }
  if (version === SCHEMA_VERSION) {
    return db;
  }

  await db.withTransactionAsync(async () => {
    if (version < 1) {
      await db.execAsync(SCHEMA_SQL);
      const now = Date.now();
      for (const [index, deck] of seedDecks.entries()) {
        await db.runAsync(
          'INSERT OR IGNORE INTO decks (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
          createId(),
          deck.name,
          now + index,
          now + index,
        );
      }
      await db.runAsync(
        'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
        'desired_retention',
        '0.9',
        now,
      );
      await db.runAsync(
        'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
        'daily_new_limit',
        '20',
        now,
      );
      await db.runAsync(
        'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
        'daily_review_limit',
        '200',
        now,
      );
    } else {
      if (version < 2) await db.execAsync(MIGRATION_V1_TO_V2);
      if (version < 3) await db.execAsync(MIGRATION_V2_TO_V3);
      if (version < 4) await migrateV3ToV4(db);
      if (version < 5) await migrateV4ToV5(db);
      if (version < 6) await db.execAsync(MIGRATION_V5_TO_V6);
      if (version < 7) await db.execAsync(MIGRATION_V6_TO_V7);
    }
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  });

  return db;
}
