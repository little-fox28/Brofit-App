import { z } from 'zod';
import { epochMsSchema, syncableEntitySchema, uuidSchema } from './common';

export const workoutSessionSchema = syncableEntitySchema.extend({
  /** Optional: ad-hoc workouts are not tied to a program. */
  programId: uuidSchema.nullable(),
  name: z.string().trim().min(1).max(120),
  startedAt: epochMsSchema,
  endedAt: epochMsSchema.nullable(),
  notes: z.string().max(4000).nullable(),
});
export type WorkoutSessionDto = z.infer<typeof workoutSessionSchema>;

export const workoutSetSchema = syncableEntitySchema.extend({
  sessionId: uuidSchema,
  exerciseId: uuidSchema,
  /** 0-based order of the set within its exercise in the session. */
  setIndex: z.number().int().nonnegative(),
  /** Always stored in kilograms; convert to lb only at the UI edge. */
  weightKg: z.number().min(0).max(1000),
  reps: z.number().int().min(0).max(1000),
  rpe: z.number().min(1).max(10).multipleOf(0.5).nullable(),
  isWarmup: z.boolean(),
  completedAt: epochMsSchema.nullable(),
});
export type WorkoutSetDto = z.infer<typeof workoutSetSchema>;
