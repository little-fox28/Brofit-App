import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useEffect, useState } from 'react';
import migrations from '../../drizzle/migrations';
import * as schema from './schema';
import { seedStarterCatalogIfEmpty } from './seed';

export const DATABASE_NAME = 'brofit.db';

/**
 * Raw synchronous Expo SQLite handle.
 * Exposed alongside Drizzle `db` so multi-table commits (e.g. finishing a workout or applying a
 * sync batch) can wrap statements inside `expoDb.withTransactionAsync(...)`.
 */
export const expoDb = SQLite.openDatabaseSync(DATABASE_NAME);

try {
  // WAL lets UI reads proceed concurrently while a background sync batch writes.
  expoDb.execSync('PRAGMA journal_mode = WAL;');
  expoDb.execSync('PRAGMA foreign_keys = ON;');
} catch {
  // Web WASM SQLite may not support WAL mode; safe to continue in default journal mode.
}

export const db = drizzle(expoDb, { schema });
export type MobileDatabase = typeof db;

const DEVICE_ID_KEY = 'device_id';

export async function getOrCreateDeviceId(): Promise<string> {
  const [row] = await db
    .select()
    .from(schema.syncMeta)
    .where(eq(schema.syncMeta.key, DEVICE_ID_KEY));
  if (row?.value) {
    return row.value;
  }
  const generated = `brofit-${Crypto.randomUUID()}`;
  await db
    .insert(schema.syncMeta)
    .values({ key: DEVICE_ID_KEY, value: generated })
    .onConflictDoNothing();
  return generated;
}

export type DatabaseStatus = 'INITIALIZING' | 'READY' | 'ERROR';

export interface DatabaseInitState {
  status: DatabaseStatus;
  isReady: boolean;
  error: Error | null;
}

/**
 * Runs bundled Drizzle SQL migrations and seeds the starter exercise/program catalog once.
 */
export function useDatabaseInit(): DatabaseInitState {
  const { success, error } = useMigrations(db, migrations);
  const [isSeeded, setIsSeeded] = useState(false);
  const [seedError, setSeedError] = useState<Error | null>(null);

  useEffect(() => {
    if (!success) return;
    let cancelled = false;
    seedStarterCatalogIfEmpty(db)
      .then(() => {
        if (!cancelled) setIsSeeded(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSeedError(err instanceof Error ? err : new Error(String(err)));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [success]);

  const combinedError = error ?? seedError;
  const isReady = success && isSeeded;
  const status: DatabaseStatus = combinedError ? 'ERROR' : isReady ? 'READY' : 'INITIALIZING';

  return {
    status,
    isReady,
    error: combinedError,
  };
}
