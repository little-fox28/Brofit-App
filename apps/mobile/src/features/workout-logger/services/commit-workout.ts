import { bestEstimatedOneRepMax, hardSetCount, totalVolume } from '@brofit/shared';
import { asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db, expoDb } from '@/db/client';
import {
  exercises,
  workoutSessions,
  workoutSets,
  type WorkoutSessionRow,
  type WorkoutSetRow,
} from '@/db/schema';
import type { IHealthService } from '@/services/native';
import type { ActiveWorkoutDraft } from '../store/active-workout.store';

export interface CommittedWorkoutResult {
  sessionId: string;
  committedSets: number;
  totalVolumeKg: number;
}

/**
 * Commits an active workout session + all its sets from RAM/kv-store into relational `expo-sqlite`
 * inside ONE atomic transaction with `syncStatus = 'PENDING'`.
 */
export async function commitActiveWorkoutToSqlite(
  draft: ActiveWorkoutDraft,
  healthService?: IHealthService,
): Promise<CommittedWorkoutResult> {
  const endedAt = Date.now();
  const flatSets: (typeof workoutSets.$inferInsert)[] = [];

  for (const block of draft.blocks) {
    block.sets.forEach((setDraft, setIndex) => {
      flatSets.push({
        id: setDraft.id,
        sessionId: draft.id,
        exerciseId: block.exerciseId,
        setIndex,
        weightKg: setDraft.weightKg,
        reps: setDraft.reps,
        rpe: setDraft.rpe,
        isWarmup: setDraft.isWarmup,
        completedAt: setDraft.completedAt ?? endedAt,
        createdAt: draft.startedAt,
        updatedAt: endedAt,
        deletedAt: null,
        syncStatus: 'PENDING',
      });
    });
  }

  await expoDb.withTransactionAsync(async () => {
    await db.insert(workoutSessions).values({
      id: draft.id,
      programId: draft.programId,
      name: draft.name.trim() || 'Workout Session',
      startedAt: draft.startedAt,
      endedAt,
      notes: draft.notes.trim() ? draft.notes.trim() : null,
      createdAt: draft.startedAt,
      updatedAt: endedAt,
      deletedAt: null,
      syncStatus: 'PENDING',
    });

    if (flatSets.length > 0) {
      await db.insert(workoutSets).values(flatSets);
    }
  });

  const volumeKg = totalVolume(flatSets);

  if (healthService) {
    await healthService.exportWorkoutSession({
      sessionId: draft.id,
      workoutName: draft.name,
      startedAt: draft.startedAt,
      endedAt,
      totalVolumeKg: volumeKg,
    });
  }

  return {
    sessionId: draft.id,
    committedSets: flatSets.length,
    totalVolumeKg: volumeKg,
  };
}

export interface WorkoutHistoryItem extends WorkoutSessionRow {
  sets: (WorkoutSetRow & { exerciseName: string })[];
  totalVolumeKg: number;
  workingSets: number;
  bestE1rmKg: number;
}

export async function listRecentWorkoutHistory(limit = 25): Promise<WorkoutHistoryItem[]> {
  const sessions = await db
    .select()
    .from(workoutSessions)
    .where(isNull(workoutSessions.deletedAt))
    .orderBy(desc(workoutSessions.startedAt))
    .limit(limit);

  if (sessions.length === 0) return [];

  const sessionIds = sessions.map((s) => s.id);
  const setRows = await db
    .select({
      set: workoutSets,
      exerciseName: exercises.name,
    })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .where(inArray(workoutSets.sessionId, sessionIds))
    .orderBy(asc(workoutSets.setIndex));

  const setsBySession = new Map<string, (WorkoutSetRow & { exerciseName: string })[]>();
  for (const row of setRows) {
    if (row.set.deletedAt !== null) continue;
    const list = setsBySession.get(row.set.sessionId) ?? [];
    list.push({ ...row.set, exerciseName: row.exerciseName });
    setsBySession.set(row.set.sessionId, list);
  }

  return sessions.map((session) => {
    const sets = setsBySession.get(session.id) ?? [];
    return {
      ...session,
      sets,
      totalVolumeKg: totalVolume(sets),
      workingSets: hardSetCount(sets),
      bestE1rmKg: bestEstimatedOneRepMax(sets),
    };
  });
}

export async function softDeleteWorkoutSession(sessionId: string): Promise<void> {
  const now = Date.now();
  await expoDb.withTransactionAsync(async () => {
    await db
      .update(workoutSets)
      .set({ deletedAt: now, updatedAt: now, syncStatus: 'PENDING' })
      .where(eq(workoutSets.sessionId, sessionId));

    await db
      .update(workoutSessions)
      .set({ deletedAt: now, updatedAt: now, syncStatus: 'PENDING' })
      .where(eq(workoutSessions.id, sessionId));
  });
}
