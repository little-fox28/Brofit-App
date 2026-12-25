import type {
  Equipment,
  ExperienceLevel,
  FitnessGoal,
  MuscleGroup,
  SyncStatus,
  TrainingEquipment,
} from '@brofit/shared';
import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Shared columns required on every syncable workout table:
 *  - `id`: UUID v4 generated client-side (`expo-crypto`)
 *  - `createdAt` / `updatedAt`: UTC epoch milliseconds
 *  - `deletedAt`: soft-delete tombstone (`null` when active; synced to propagate deletes)
 *  - `syncStatus`: device-only state (`PENDING` | `SYNCED` | `FAILED`)
 */
const syncColumns = () => ({
  id: text('id').primaryKey(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status').$type<SyncStatus>().notNull().default('PENDING'),
});

export const exercises = sqliteTable(
  'exercises',
  {
    ...syncColumns(),
    name: text('name').notNull(),
    primaryMuscle: text('primary_muscle').$type<MuscleGroup>().notNull(),
    equipment: text('equipment').$type<Equipment>().notNull(),
    isCustom: integer('is_custom', { mode: 'boolean' }).notNull().default(false),
    notes: text('notes'),
  },
  (t) => [
    index('idx_exercises_sync_status').on(t.syncStatus, t.updatedAt),
    index('idx_exercises_muscle').on(t.primaryMuscle),
  ],
);

export const programs = sqliteTable(
  'programs',
  {
    ...syncColumns(),
    name: text('name').notNull(),
    description: text('description'),
  },
  (t) => [index('idx_programs_sync_status').on(t.syncStatus, t.updatedAt)],
);

export const programExercises = sqliteTable(
  'program_exercises',
  {
    ...syncColumns(),
    programId: text('program_id')
      .notNull()
      .references(() => programs.id),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    position: integer('position').notNull(),
    targetSets: integer('target_sets').notNull(),
    targetRepsMin: integer('target_reps_min').notNull(),
    targetRepsMax: integer('target_reps_max').notNull(),
    targetRpe: real('target_rpe'),
    restSeconds: integer('rest_seconds'),
  },
  (t) => [
    index('idx_program_exercises_program').on(t.programId, t.position),
    index('idx_program_exercises_sync_status').on(t.syncStatus, t.updatedAt),
  ],
);

export const workoutSessions = sqliteTable(
  'workout_sessions',
  {
    ...syncColumns(),
    programId: text('program_id').references(() => programs.id),
    name: text('name').notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    notes: text('notes'),
  },
  (t) => [
    index('idx_workout_sessions_started_at').on(t.startedAt),
    index('idx_workout_sessions_sync_status').on(t.syncStatus, t.updatedAt),
  ],
);

export const workoutSets = sqliteTable(
  'workout_sets',
  {
    ...syncColumns(),
    sessionId: text('session_id')
      .notNull()
      .references(() => workoutSessions.id),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    setIndex: integer('set_index').notNull(),
    weightKg: real('weight_kg').notNull(),
    reps: integer('reps').notNull(),
    rpe: real('rpe'),
    isWarmup: integer('is_warmup', { mode: 'boolean' }).notNull().default(false),
    completedAt: integer('completed_at'),
  },
  (t) => [
    index('idx_workout_sets_session').on(t.sessionId, t.setIndex),
    index('idx_workout_sets_exercise').on(t.exerciseId),
    index('idx_workout_sets_sync_status').on(t.syncStatus, t.updatedAt),
  ],
);

/** Offline-first athlete profile (single active row in Phase 1 MVP, syncable). */
export const userProfiles = sqliteTable(
  'user_profiles',
  {
    ...syncColumns(),
    displayName: text('display_name').notNull(),
    goal: text('goal').$type<FitnessGoal>().notNull(),
    heightCm: real('height_cm').notNull(),
    currentWeightKg: real('current_weight_kg').notNull(),
    weightUpdatedAt: integer('weight_updated_at'),
    targetWeightKg: real('target_weight_kg').notNull(),
    experienceLevel: text('experience_level').$type<ExperienceLevel>().notNull(),
    weeklyTargetDays: integer('weekly_target_days').notNull(),
    sessionDurationMin: integer('session_duration_min').notNull(),
    equipment: text('equipment').$type<TrainingEquipment>().notNull(),
  },
  (t) => [index('idx_user_profiles_sync_status').on(t.syncStatus, t.updatedAt)],
);

/** Offline-first InBody body composition scans (14 metric fields + sync columns). */
export const inbodyRecords = sqliteTable(
  'inbody_records',
  {
    ...syncColumns(),
    measuredAt: integer('measured_at').notNull(),
    weightKg: real('weight_kg').notNull(),
    skeletalMuscleMassKg: real('skeletal_muscle_mass_kg'),
    bodyFatPercentage: real('body_fat_percentage'),
    bodyFatMassKg: real('body_fat_mass_kg'),
    visceralFatLevel: integer('visceral_fat_level'),
    bmrKcal: integer('bmr_kcal'),
    inbodyScore: integer('inbody_score'),
    bmi: real('bmi'),
    waistHipRatio: real('waist_hip_ratio'),
    recommendedCalorieKcal: integer('recommended_calorie_kcal'),
    fatControlKg: real('fat_control_kg'),
    muscleControlKg: real('muscle_control_kg'),
    deviceModel: text('device_model'),
  },
  (t) => [
    index('idx_inbody_records_measured_at').on(t.measuredAt),
    index('idx_inbody_records_sync_status').on(t.syncStatus, t.updatedAt),
  ],
);

/** Device-local cursor & device identity storage (never synced). */
export const syncMeta = sqliteTable('sync_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type ExerciseRow = typeof exercises.$inferSelect;
export type NewExerciseRow = typeof exercises.$inferInsert;
export type ProgramRow = typeof programs.$inferSelect;
export type NewProgramRow = typeof programs.$inferInsert;
export type ProgramExerciseRow = typeof programExercises.$inferSelect;
export type NewProgramExerciseRow = typeof programExercises.$inferInsert;
export type WorkoutSessionRow = typeof workoutSessions.$inferSelect;
export type NewWorkoutSessionRow = typeof workoutSessions.$inferInsert;
export type WorkoutSetRow = typeof workoutSets.$inferSelect;
export type NewWorkoutSetRow = typeof workoutSets.$inferInsert;
export type UserProfileRow = typeof userProfiles.$inferSelect;
export type NewUserProfileRow = typeof userProfiles.$inferInsert;
export type InBodyRecordRow = typeof inbodyRecords.$inferSelect;
export type NewInBodyRecordRow = typeof inbodyRecords.$inferInsert;
