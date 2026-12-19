import type {
  ExerciseDto,
  ProgramDto,
  ProgramExerciseDto,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  SyncRejection,
  SyncRowRef,
  WorkoutSessionDto,
  WorkoutSetDto,
} from '@brofit/shared';
import { asc, eq, gt } from 'drizzle-orm';
import type { ApiDatabase } from '../db/database.module.js';
import {
  exercises,
  programExercises,
  programs,
  workoutSessions,
  workoutSets,
} from '../db/schema.js';
import type { ISyncStore } from './sync-store.port.js';

function stripServerMeta<
  T extends { serverReceivedAt: number; lastDeviceId: string },
>(row: T): Omit<T, 'serverReceivedAt' | 'lastDeviceId'> {
  const { serverReceivedAt: _sr, lastDeviceId: _ld, ...dto } = row;
  return dto;
}

/**
 * Production PostgreSQL + Drizzle ORM sync store.
 * Applies incoming batches inside a single ACID database transaction in parent-first FK order,
 * enforcing Last-Write-Wins on `updatedAt` while stamping `serverReceivedAt` for pull cursors.
 */
export class PostgresDrizzleSyncStore implements ISyncStore {
  readonly driverName = 'postgres-drizzle' as const;
  private lastWatermark = 0;

  constructor(private readonly db: ApiDatabase) {}

  private nextWatermark(): number {
    this.lastWatermark = Math.max(Date.now(), this.lastWatermark + 1);
    return this.lastWatermark;
  }

  async pushChanges(request: SyncPushRequest): Promise<SyncPushResponse> {
    const serverTime = this.nextWatermark();
    const accepted: SyncRowRef[] = [];
    const rejected: SyncRejection[] = [];

    await this.db.transaction(async (tx) => {
      for (const row of request.changes.exercises) {
        const [existing] = await tx
          .select({ updatedAt: exercises.updatedAt })
          .from(exercises)
          .where(eq(exercises.id, row.id));
        if (existing && existing.updatedAt > row.updatedAt) {
          rejected.push({
            entity: 'exercises',
            id: row.id,
            updatedAt: existing.updatedAt,
            reason: 'STALE',
          });
          continue;
        }
        const values = { ...row, serverReceivedAt: serverTime, lastDeviceId: request.deviceId };
        await tx
          .insert(exercises)
          .values(values)
          .onConflictDoUpdate({ target: exercises.id, set: values });
        accepted.push({ entity: 'exercises', id: row.id, updatedAt: row.updatedAt });
      }

      for (const row of request.changes.programs) {
        const [existing] = await tx
          .select({ updatedAt: programs.updatedAt })
          .from(programs)
          .where(eq(programs.id, row.id));
        if (existing && existing.updatedAt > row.updatedAt) {
          rejected.push({
            entity: 'programs',
            id: row.id,
            updatedAt: existing.updatedAt,
            reason: 'STALE',
          });
          continue;
        }
        const values = { ...row, serverReceivedAt: serverTime, lastDeviceId: request.deviceId };
        await tx
          .insert(programs)
          .values(values)
          .onConflictDoUpdate({ target: programs.id, set: values });
        accepted.push({ entity: 'programs', id: row.id, updatedAt: row.updatedAt });
      }

      for (const row of request.changes.programExercises) {
        const [existing] = await tx
          .select({ updatedAt: programExercises.updatedAt })
          .from(programExercises)
          .where(eq(programExercises.id, row.id));
        if (existing && existing.updatedAt > row.updatedAt) {
          rejected.push({
            entity: 'programExercises',
            id: row.id,
            updatedAt: existing.updatedAt,
            reason: 'STALE',
          });
          continue;
        }
        const values = { ...row, serverReceivedAt: serverTime, lastDeviceId: request.deviceId };
        await tx
          .insert(programExercises)
          .values(values)
          .onConflictDoUpdate({ target: programExercises.id, set: values });
        accepted.push({ entity: 'programExercises', id: row.id, updatedAt: row.updatedAt });
      }

      for (const row of request.changes.workoutSessions) {
        const [existing] = await tx
          .select({ updatedAt: workoutSessions.updatedAt })
          .from(workoutSessions)
          .where(eq(workoutSessions.id, row.id));
        if (existing && existing.updatedAt > row.updatedAt) {
          rejected.push({
            entity: 'workoutSessions',
            id: row.id,
            updatedAt: existing.updatedAt,
            reason: 'STALE',
          });
          continue;
        }
        const values = { ...row, serverReceivedAt: serverTime, lastDeviceId: request.deviceId };
        await tx
          .insert(workoutSessions)
          .values(values)
          .onConflictDoUpdate({ target: workoutSessions.id, set: values });
        accepted.push({ entity: 'workoutSessions', id: row.id, updatedAt: row.updatedAt });
      }

      for (const row of request.changes.workoutSets) {
        const [existing] = await tx
          .select({ updatedAt: workoutSets.updatedAt })
          .from(workoutSets)
          .where(eq(workoutSets.id, row.id));
        if (existing && existing.updatedAt > row.updatedAt) {
          rejected.push({
            entity: 'workoutSets',
            id: row.id,
            updatedAt: existing.updatedAt,
            reason: 'STALE',
          });
          continue;
        }
        const values = { ...row, serverReceivedAt: serverTime, lastDeviceId: request.deviceId };
        await tx
          .insert(workoutSets)
          .values(values)
          .onConflictDoUpdate({ target: workoutSets.id, set: values });
        accepted.push({ entity: 'workoutSets', id: row.id, updatedAt: row.updatedAt });
      }
    });

    return { accepted, rejected, serverTime };
  }

  async pullChanges(since: number): Promise<SyncPullResponse> {
    const serverTime = this.nextWatermark();
    const [exRows, progRows, slotRows, sessRows, setRows] = await Promise.all([
      this.db
        .select()
        .from(exercises)
        .where(gt(exercises.serverReceivedAt, since))
        .orderBy(asc(exercises.serverReceivedAt)),
      this.db
        .select()
        .from(programs)
        .where(gt(programs.serverReceivedAt, since))
        .orderBy(asc(programs.serverReceivedAt)),
      this.db
        .select()
        .from(programExercises)
        .where(gt(programExercises.serverReceivedAt, since))
        .orderBy(asc(programExercises.serverReceivedAt)),
      this.db
        .select()
        .from(workoutSessions)
        .where(gt(workoutSessions.serverReceivedAt, since))
        .orderBy(asc(workoutSessions.serverReceivedAt)),
      this.db
        .select()
        .from(workoutSets)
        .where(gt(workoutSets.serverReceivedAt, since))
        .orderBy(asc(workoutSets.serverReceivedAt)),
    ]);

    return {
      changes: {
        exercises: exRows.map((r): ExerciseDto => stripServerMeta(r)),
        programs: progRows.map((r): ProgramDto => stripServerMeta(r)),
        programExercises: slotRows.map((r): ProgramExerciseDto => stripServerMeta(r)),
        workoutSessions: sessRows.map((r): WorkoutSessionDto => stripServerMeta(r)),
        workoutSets: setRows.map((r): WorkoutSetDto => stripServerMeta(r)),
      },
      serverTime,
    };
  }
}
