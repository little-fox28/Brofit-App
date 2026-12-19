import type { Equipment, MuscleGroup } from '@brofit/shared';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Server-side sync columns on every workout table:
 *  - `id`: client-generated UUID v4 primary key
 *  - `createdAt` / `updatedAt`: client UTC epoch ms (`updatedAt` drives Last-Write-Wins conflicts)
 *  - `deletedAt`: soft-delete tombstone (`null` when active; returned in pulls so deletes propagate)
 *  - `serverReceivedAt`: monotonic server commit watermark used strictly for `GET /sync/pull?since=`
 *    so an offline workout logged hours ago and pushed late is still delivered to peer devices.
 */
const serverSyncColumns = () => ({
  id: uuid('id').primaryKey(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  deletedAt: bigint('deleted_at', { mode: 'number' }),
  serverReceivedAt: bigint('server_received_at', { mode: 'number' }).notNull(),
  lastDeviceId: text('last_device_id').notNull(),
});

export const exercises = pgTable(
  'exercises',
  {
    ...serverSyncColumns(),
    name: text('name').notNull(),
    primaryMuscle: text('primary_muscle').$type<MuscleGroup>().notNull(),
    equipment: text('equipment').$type<Equipment>().notNull(),
    isCustom: boolean('is_custom').notNull().default(false),
    notes: text('notes'),
  },
  (t) => [index('idx_pg_exercises_received_at').on(t.serverReceivedAt)],
);

export const programs = pgTable(
  'programs',
  {
    ...serverSyncColumns(),
    name: text('name').notNull(),
    description: text('description'),
  },
  (t) => [index('idx_pg_programs_received_at').on(t.serverReceivedAt)],
);

export const programExercises = pgTable(
  'program_exercises',
  {
    ...serverSyncColumns(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id),
    position: integer('position').notNull(),
    targetSets: integer('target_sets').notNull(),
    targetRepsMin: integer('target_reps_min').notNull(),
    targetRepsMax: integer('target_reps_max').notNull(),
    targetRpe: doublePrecision('target_rpe'),
    restSeconds: integer('rest_seconds'),
  },
  (t) => [
    index('idx_pg_program_exercises_received_at').on(t.serverReceivedAt),
    index('idx_pg_program_exercises_program').on(t.programId, t.position),
  ],
);

export const workoutSessions = pgTable(
  'workout_sessions',
  {
    ...serverSyncColumns(),
    programId: uuid('program_id').references(() => programs.id),
    name: text('name').notNull(),
    startedAt: bigint('started_at', { mode: 'number' }).notNull(),
    endedAt: bigint('ended_at', { mode: 'number' }),
    notes: text('notes'),
  },
  (t) => [
    index('idx_pg_workout_sessions_received_at').on(t.serverReceivedAt),
    index('idx_pg_workout_sessions_started_at').on(t.startedAt),
  ],
);

export const workoutSets = pgTable(
  'workout_sets',
  {
    ...serverSyncColumns(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => workoutSessions.id),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id),
    setIndex: integer('set_index').notNull(),
    weightKg: doublePrecision('weight_kg').notNull(),
    reps: integer('reps').notNull(),
    rpe: doublePrecision('rpe'),
    isWarmup: boolean('is_warmup').notNull().default(false),
    completedAt: bigint('completed_at', { mode: 'number' }),
  },
  (t) => [
    index('idx_pg_workout_sets_received_at').on(t.serverReceivedAt),
    index('idx_pg_workout_sets_session').on(t.sessionId, t.setIndex),
  ],
);
