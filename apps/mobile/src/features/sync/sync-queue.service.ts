import {
  SYNC_ENTITIES,
  SYNC_PUSH_BATCH_LIMIT,
  syncPullResponseSchema,
  syncPushRequestSchema,
  syncPushResponseSchema,
  type SyncEntity,
} from '@brofit/shared';
import { and, asc, count, eq } from 'drizzle-orm';
import { ENV } from '@/config/env';
import { db, expoDb, getOrCreateDeviceId } from '@/db/client';
import {
  exercises,
  programExercises,
  programs,
  syncMeta,
  workoutSessions,
  workoutSets,
} from '@/db/schema';

const LAST_PULL_CURSOR_KEY = 'last_pull_server_time';

export interface EntityQueueCounts {
  pending: number;
  failed: number;
  synced: number;
}

export interface SyncQueueSummary {
  totalPending: number;
  totalFailed: number;
  lastPullServerTime: number;
  byEntity: Record<SyncEntity, EntityQueueCounts>;
}

export interface SyncRunReport {
  pushedAccepted: number;
  pushedRejected: number;
  pulledUpserted: number;
  serverTime: number;
  durationMs: number;
  finishedAt: number;
}

const ENTITY_TABLES = {
  exercises,
  programs,
  programExercises,
  workoutSessions,
  workoutSets,
} as const;

async function countByStatus(entity: SyncEntity): Promise<EntityQueueCounts> {
  const table = ENTITY_TABLES[entity];
  const rows = await db
    .select({
      status: table.syncStatus,
      total: count(),
    })
    .from(table)
    .groupBy(table.syncStatus);

  const counts: EntityQueueCounts = { pending: 0, failed: 0, synced: 0 };
  for (const row of rows) {
    if (row.status === 'PENDING') counts.pending = row.total;
    else if (row.status === 'FAILED') counts.failed = row.total;
    else if (row.status === 'SYNCED') counts.synced = row.total;
  }
  return counts;
}

export async function getSyncQueueSummary(): Promise<SyncQueueSummary> {
  const [cursorRow] = await db
    .select()
    .from(syncMeta)
    .where(eq(syncMeta.key, LAST_PULL_CURSOR_KEY));
  const lastPullServerTime = cursorRow ? Number(cursorRow.value) || 0 : 0;

  const entries = await Promise.all(
    SYNC_ENTITIES.map(async (entity) => [entity, await countByStatus(entity)] as const),
  );

  const byEntity = Object.fromEntries(entries) as Record<SyncEntity, EntityQueueCounts>;
  let totalPending = 0;
  let totalFailed = 0;
  for (const entity of SYNC_ENTITIES) {
    totalPending += byEntity[entity].pending;
    totalFailed += byEntity[entity].failed;
  }

  return {
    totalPending,
    totalFailed,
    lastPullServerTime,
    byEntity,
  };
}

function stripLocalSyncStatus<T extends { syncStatus: unknown }>(row: T): Omit<T, 'syncStatus'> {
  const { syncStatus: _ignored, ...wireRow } = row;
  return wireRow;
}

/**
 * Push all `PENDING` rows (up to `SYNC_PUSH_BATCH_LIMIT` per entity) to NestJS `/api/v1/sync/push`,
 * looping until the local `PENDING` queue drains or a batch makes no forward progress.
 */
export async function pushPendingToApi(apiUrl = ENV.apiUrl): Promise<{
  accepted: number;
  rejected: number;
  serverTime: number;
}> {
  const deviceId = await getOrCreateDeviceId();
  let totalAccepted = 0;
  let totalRejected = 0;
  let latestServerTime = Date.now();

  for (let round = 0; round < 10; round += 1) {
    const [pendingExercises, pendingPrograms, pendingSlots, pendingSessions, pendingSets] =
      await Promise.all([
        db
          .select()
          .from(exercises)
          .where(eq(exercises.syncStatus, 'PENDING'))
          .orderBy(asc(exercises.updatedAt))
          .limit(SYNC_PUSH_BATCH_LIMIT),
        db
          .select()
          .from(programs)
          .where(eq(programs.syncStatus, 'PENDING'))
          .orderBy(asc(programs.updatedAt))
          .limit(SYNC_PUSH_BATCH_LIMIT),
        db
          .select()
          .from(programExercises)
          .where(eq(programExercises.syncStatus, 'PENDING'))
          .orderBy(asc(programExercises.updatedAt))
          .limit(SYNC_PUSH_BATCH_LIMIT),
        db
          .select()
          .from(workoutSessions)
          .where(eq(workoutSessions.syncStatus, 'PENDING'))
          .orderBy(asc(workoutSessions.updatedAt))
          .limit(SYNC_PUSH_BATCH_LIMIT),
        db
          .select()
          .from(workoutSets)
          .where(eq(workoutSets.syncStatus, 'PENDING'))
          .orderBy(asc(workoutSets.updatedAt))
          .limit(SYNC_PUSH_BATCH_LIMIT),
      ]);

    const batchCount =
      pendingExercises.length +
      pendingPrograms.length +
      pendingSlots.length +
      pendingSessions.length +
      pendingSets.length;

    if (batchCount === 0) {
      break;
    }

    // Track exact `updatedAt` snapshot sent on the wire for Compare-And-Swap acknowledgement.
    const sentUpdatedAt = new Map<string, number>();
    for (const r of pendingExercises) sentUpdatedAt.set(`exercises:${r.id}`, r.updatedAt);
    for (const r of pendingPrograms) sentUpdatedAt.set(`programs:${r.id}`, r.updatedAt);
    for (const r of pendingSlots) sentUpdatedAt.set(`programExercises:${r.id}`, r.updatedAt);
    for (const r of pendingSessions) sentUpdatedAt.set(`workoutSessions:${r.id}`, r.updatedAt);
    for (const r of pendingSets) sentUpdatedAt.set(`workoutSets:${r.id}`, r.updatedAt);

    const payload = syncPushRequestSchema.parse({
      deviceId,
      changes: {
        exercises: pendingExercises.map(stripLocalSyncStatus),
        programs: pendingPrograms.map(stripLocalSyncStatus),
        programExercises: pendingSlots.map(stripLocalSyncStatus),
        workoutSessions: pendingSessions.map(stripLocalSyncStatus),
        workoutSets: pendingSets.map(stripLocalSyncStatus),
      },
    });

    const response = await fetch(`${apiUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => response.statusText);
      throw new Error(`Push failed (${response.status}): ${errorText}`);
    }

    const parsed = syncPushResponseSchema.parse(await response.json());
    latestServerTime = parsed.serverTime;

    await expoDb.withTransactionAsync(async () => {
      for (const ack of parsed.accepted) {
        const table = ENTITY_TABLES[ack.entity];
        const snapshotTs = sentUpdatedAt.get(`${ack.entity}:${ack.id}`) ?? ack.updatedAt;
        // CAS guard: only transition to SYNCED if the user hasn't modified the row since we sent it.
        await db
          .update(table)
          .set({ syncStatus: 'SYNCED' })
          .where(and(eq(table.id, ack.id), eq(table.updatedAt, snapshotTs)));
      }

      for (const rej of parsed.rejected) {
        const table = ENTITY_TABLES[rej.entity];
        if (rej.reason === 'STALE') {
          // Server already holds a newer row; mark local row SYNCED so the upcoming pull overwrites it cleanly.
          await db.update(table).set({ syncStatus: 'SYNCED' }).where(eq(table.id, rej.id));
        } else {
          await db.update(table).set({ syncStatus: 'FAILED' }).where(eq(table.id, rej.id));
        }
      }
    });

    totalAccepted += parsed.accepted.length;
    totalRejected += parsed.rejected.length;

    if (batchCount < SYNC_PUSH_BATCH_LIMIT || parsed.accepted.length === 0) {
      break;
    }
  }

  return {
    accepted: totalAccepted,
    rejected: totalRejected,
    serverTime: latestServerTime,
  };
}

/**
 * Pull server rows updated after `last_pull_server_time` and apply Last-Write-Wins (`updatedAt`)
 * in foreign-key parent-first order inside a single transaction.
 */
export async function pullChangesFromApi(apiUrl = ENV.apiUrl): Promise<{
  upserted: number;
  serverTime: number;
}> {
  const [cursorRow] = await db
    .select()
    .from(syncMeta)
    .where(eq(syncMeta.key, LAST_PULL_CURSOR_KEY));
  const since = cursorRow ? Number(cursorRow.value) || 0 : 0;

  const response = await fetch(`${apiUrl}/api/v1/sync/pull?since=${encodeURIComponent(String(since))}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => response.statusText);
    throw new Error(`Pull failed (${response.status}): ${errorText}`);
  }

  const parsed = syncPullResponseSchema.parse(await response.json());
  let upserted = 0;

  await expoDb.withTransactionAsync(async () => {
    for (const row of parsed.changes.exercises) {
      const [local] = await db.select().from(exercises).where(eq(exercises.id, row.id));
      if (!local || row.updatedAt >= local.updatedAt) {
        await db
          .insert(exercises)
          .values({ ...row, syncStatus: 'SYNCED' })
          .onConflictDoUpdate({
            target: exercises.id,
            set: { ...row, syncStatus: 'SYNCED' },
          });
        upserted += 1;
      }
    }

    for (const row of parsed.changes.programs) {
      const [local] = await db.select().from(programs).where(eq(programs.id, row.id));
      if (!local || row.updatedAt >= local.updatedAt) {
        await db
          .insert(programs)
          .values({ ...row, syncStatus: 'SYNCED' })
          .onConflictDoUpdate({
            target: programs.id,
            set: { ...row, syncStatus: 'SYNCED' },
          });
        upserted += 1;
      }
    }

    for (const row of parsed.changes.programExercises) {
      const [local] = await db
        .select()
        .from(programExercises)
        .where(eq(programExercises.id, row.id));
      if (!local || row.updatedAt >= local.updatedAt) {
        await db
          .insert(programExercises)
          .values({ ...row, syncStatus: 'SYNCED' })
          .onConflictDoUpdate({
            target: programExercises.id,
            set: { ...row, syncStatus: 'SYNCED' },
          });
        upserted += 1;
      }
    }

    for (const row of parsed.changes.workoutSessions) {
      const [local] = await db.select().from(workoutSessions).where(eq(workoutSessions.id, row.id));
      if (!local || row.updatedAt >= local.updatedAt) {
        await db
          .insert(workoutSessions)
          .values({ ...row, syncStatus: 'SYNCED' })
          .onConflictDoUpdate({
            target: workoutSessions.id,
            set: { ...row, syncStatus: 'SYNCED' },
          });
        upserted += 1;
      }
    }

    for (const row of parsed.changes.workoutSets) {
      const [local] = await db.select().from(workoutSets).where(eq(workoutSets.id, row.id));
      if (!local || row.updatedAt >= local.updatedAt) {
        await db
          .insert(workoutSets)
          .values({ ...row, syncStatus: 'SYNCED' })
          .onConflictDoUpdate({
            target: workoutSets.id,
            set: { ...row, syncStatus: 'SYNCED' },
          });
        upserted += 1;
      }
    }

    await db
      .insert(syncMeta)
      .values({ key: LAST_PULL_CURSOR_KEY, value: String(parsed.serverTime) })
      .onConflictDoUpdate({
        target: syncMeta.key,
        set: { value: String(parsed.serverTime) },
      });
  });

  return { upserted, serverTime: parsed.serverTime };
}

/**
 * Explicit two-phase sync run:
 *   1. Push local `PENDING` records first so local edits reach the server before pulling.
 *   2. Pull incremental changes since `last_pull_server_time`.
 */
export async function runExplicitSync(apiUrl = ENV.apiUrl): Promise<SyncRunReport> {
  const started = Date.now();
  const pushResult = await pushPendingToApi(apiUrl);
  const pullResult = await pullChangesFromApi(apiUrl);
  const finishedAt = Date.now();

  return {
    pushedAccepted: pushResult.accepted,
    pushedRejected: pushResult.rejected,
    pulledUpserted: pullResult.upserted,
    serverTime: pullResult.serverTime,
    durationMs: finishedAt - started,
    finishedAt,
  };
}

/** Manual escape hatch in the Sync Inspector UI to re-queue `FAILED` rows back to `PENDING`. */
export async function requeueFailedSyncRows(): Promise<void> {
  await expoDb.withTransactionAsync(async () => {
    for (const entity of SYNC_ENTITIES) {
      const table = ENTITY_TABLES[entity];
      await db
        .update(table)
        .set({ syncStatus: 'PENDING' })
        .where(eq(table.syncStatus, 'FAILED'));
    }
  });
}
