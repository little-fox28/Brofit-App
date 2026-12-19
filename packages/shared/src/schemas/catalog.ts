import { z } from 'zod';
import { syncableEntitySchema, uuidSchema } from './common';

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'core',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'full_body',
] as const;
export const muscleGroupSchema = z.enum(MUSCLE_GROUPS);
export type MuscleGroup = z.infer<typeof muscleGroupSchema>;

export const EQUIPMENT = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'kettlebell',
  'bodyweight',
  'band',
  'other',
] as const;
export const equipmentSchema = z.enum(EQUIPMENT);
export type Equipment = z.infer<typeof equipmentSchema>;

export const exerciseSchema = syncableEntitySchema.extend({
  name: z.string().trim().min(1).max(120),
  primaryMuscle: muscleGroupSchema,
  equipment: equipmentSchema,
  /** User-created (true) vs. seeded catalog entry (false). */
  isCustom: z.boolean(),
  notes: z.string().max(2000).nullable(),
});
export type ExerciseDto = z.infer<typeof exerciseSchema>;

export const programSchema = syncableEntitySchema.extend({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).nullable(),
});
export type ProgramDto = z.infer<typeof programSchema>;

/** An ordered exercise slot inside a program, with its prescription. */
export const programExerciseSchema = syncableEntitySchema.extend({
  programId: uuidSchema,
  exerciseId: uuidSchema,
  position: z.number().int().nonnegative(),
  targetSets: z.number().int().min(1).max(20),
  targetRepsMin: z.number().int().min(1).max(100),
  targetRepsMax: z.number().int().min(1).max(100),
  targetRpe: z.number().min(1).max(10).multipleOf(0.5).nullable(),
  restSeconds: z.number().int().min(0).max(1800).nullable(),
});
export type ProgramExerciseDto = z.infer<typeof programExerciseSchema>;
