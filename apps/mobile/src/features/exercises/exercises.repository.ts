import type { Equipment, MuscleGroup } from '@brofit/shared';
import * as Crypto from 'expo-crypto';
import { asc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { exercises, type ExerciseRow } from '@/db/schema';

export interface CreateExerciseInput {
  name: string;
  primaryMuscle: MuscleGroup;
  equipment: Equipment;
  notes?: string | null;
}

export async function listActiveExercises(): Promise<ExerciseRow[]> {
  return db
    .select()
    .from(exercises)
    .where(isNull(exercises.deletedAt))
    .orderBy(asc(exercises.name));
}

export async function createCustomExercise(input: CreateExerciseInput): Promise<ExerciseRow> {
  const now = Date.now();
  const row: ExerciseRow = {
    id: Crypto.randomUUID(),
    name: input.name.trim(),
    primaryMuscle: input.primaryMuscle,
    equipment: input.equipment,
    isCustom: true,
    notes: input.notes?.trim() ? input.notes.trim() : null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'PENDING',
  };
  await db.insert(exercises).values(row);
  return row;
}

/** Soft-delete tombstone: keeps row in SQLite with `syncStatus = 'PENDING'` so delete propagates. */
export async function softDeleteExercise(id: string): Promise<void> {
  const now = Date.now();
  await db
    .update(exercises)
    .set({
      deletedAt: now,
      updatedAt: now,
      syncStatus: 'PENDING',
    })
    .where(eq(exercises.id, id));
}
