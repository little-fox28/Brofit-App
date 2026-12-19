import * as Crypto from 'expo-crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { db, expoDb } from '@/db/client';
import {
  exercises,
  programExercises,
  programs,
  type ExerciseRow,
  type ProgramExerciseRow,
  type ProgramRow,
} from '@/db/schema';

export interface ProgramSlotWithExercise extends ProgramExerciseRow {
  exercise: ExerciseRow;
}

export interface ProgramWithSlots extends ProgramRow {
  slots: ProgramSlotWithExercise[];
}

export async function listProgramsWithSlots(): Promise<ProgramWithSlots[]> {
  const activePrograms = await db
    .select()
    .from(programs)
    .where(isNull(programs.deletedAt))
    .orderBy(asc(programs.name));

  if (activePrograms.length === 0) return [];

  const joined = await db
    .select({
      slot: programExercises,
      exercise: exercises,
    })
    .from(programExercises)
    .innerJoin(exercises, eq(programExercises.exerciseId, exercises.id))
    .where(and(isNull(programExercises.deletedAt), isNull(exercises.deletedAt)))
    .orderBy(asc(programExercises.position));

  const slotsByProgram = new Map<string, ProgramSlotWithExercise[]>();
  for (const row of joined) {
    const list = slotsByProgram.get(row.slot.programId) ?? [];
    list.push({ ...row.slot, exercise: row.exercise });
    slotsByProgram.set(row.slot.programId, list);
  }

  return activePrograms.map((program) => ({
    ...program,
    slots: slotsByProgram.get(program.id) ?? [],
  }));
}

export interface CreateProgramInput {
  name: string;
  description?: string | null;
  exerciseIds: string[];
}

export async function createProgramWithExercises(input: CreateProgramInput): Promise<string> {
  const now = Date.now();
  const programId = Crypto.randomUUID();

  await expoDb.withTransactionAsync(async () => {
    await db.insert(programs).values({
      id: programId,
      name: input.name.trim(),
      description: input.description?.trim() ? input.description.trim() : null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'PENDING',
    });

    for (let index = 0; index < input.exerciseIds.length; index += 1) {
      const exerciseId = input.exerciseIds[index];
      if (!exerciseId) continue;
      await db.insert(programExercises).values({
        id: Crypto.randomUUID(),
        programId,
        exerciseId,
        position: index,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
        targetRpe: 8,
        restSeconds: 120,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        syncStatus: 'PENDING',
      });
    }
  });

  return programId;
}
