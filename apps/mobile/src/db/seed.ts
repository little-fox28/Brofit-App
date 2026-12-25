import { DEFAULT_USER_PROFILE_ID, createDefaultUserProfileFields } from '@brofit/shared';
import { count } from 'drizzle-orm';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

/**
 * Deterministic UUIDs & epoch baseline so starter catalog rows reconcile idempotently across
 * devices and the NestJS API under Last-Write-Wins (`updatedAt`).
 */
const SEED_EPOCH_MS = 1_735_689_600_000;

export const SEED_EXERCISE_IDS = {
  benchPress: '11111111-1111-4111-8111-111111111101',
  inclineDbPress: '11111111-1111-4111-8111-111111111102',
  barbellRow: '11111111-1111-4111-8111-111111111103',
  overheadPress: '11111111-1111-4111-8111-111111111104',
  backSquat: '11111111-1111-4111-8111-111111111105',
  romanianDeadlift: '11111111-1111-4111-8111-111111111106',
} as const;

export const SEED_PROGRAM_IDS = {
  upperStrength: '22222222-2222-4222-8222-222222222201',
  lowerHypertrophy: '22222222-2222-4222-8222-222222222202',
} as const;

export async function seedDefaultProfileIfEmpty(
  db: ExpoSQLiteDatabase<typeof schema>,
): Promise<void> {
  const [existing] = await db.select({ total: count() }).from(schema.userProfiles);
  if ((existing?.total ?? 0) > 0) {
    return;
  }

  await db
    .insert(schema.userProfiles)
    .values({
      id: DEFAULT_USER_PROFILE_ID,
      createdAt: SEED_EPOCH_MS,
      updatedAt: SEED_EPOCH_MS,
      deletedAt: null,
      syncStatus: 'PENDING',
      weightUpdatedAt: null,
      ...createDefaultUserProfileFields(),
    })
    .onConflictDoNothing();
}

export async function seedStarterCatalogIfEmpty(
  db: ExpoSQLiteDatabase<typeof schema>,
): Promise<void> {
  // Always ensure the default athlete profile exists independently (handles DB upgrades 0000 → 0001).
  await seedDefaultProfileIfEmpty(db);

  const [existing] = await db.select({ total: count() }).from(schema.exercises);
  if ((existing?.total ?? 0) > 0) {
    return;
  }

  const baseMeta = {
    createdAt: SEED_EPOCH_MS,
    updatedAt: SEED_EPOCH_MS,
    deletedAt: null,
    syncStatus: 'PENDING' as const,
  };

  await db
    .insert(schema.exercises)
    .values([
      {
        ...baseMeta,
        id: SEED_EXERCISE_IDS.benchPress,
        name: 'Barbell Bench Press',
        primaryMuscle: 'chest',
        equipment: 'barbell',
        isCustom: false,
        notes: 'Retract scapulae, controlled 2s eccentric to lower sternum.',
      },
      {
        ...baseMeta,
        id: SEED_EXERCISE_IDS.inclineDbPress,
        name: 'Incline Dumbbell Press',
        primaryMuscle: 'chest',
        equipment: 'dumbbell',
        isCustom: false,
        notes: '30-degree bench angle, deep stretch at bottom.',
      },
      {
        ...baseMeta,
        id: SEED_EXERCISE_IDS.barbellRow,
        name: 'Pendlay Barbell Row',
        primaryMuscle: 'back',
        equipment: 'barbell',
        isCustom: false,
        notes: 'Strict torso parallel to floor, pull to upper abdomen.',
      },
      {
        ...baseMeta,
        id: SEED_EXERCISE_IDS.overheadPress,
        name: 'Standing Overhead Press',
        primaryMuscle: 'shoulders',
        equipment: 'barbell',
        isCustom: false,
        notes: 'Brace glutes & abs, press bar straight over mid-foot.',
      },
      {
        ...baseMeta,
        id: SEED_EXERCISE_IDS.backSquat,
        name: 'High-Bar Back Squat',
        primaryMuscle: 'quads',
        equipment: 'barbell',
        isCustom: false,
        notes: 'Full depth below parallel while keeping midfoot balance.',
      },
      {
        ...baseMeta,
        id: SEED_EXERCISE_IDS.romanianDeadlift,
        name: 'Romanian Deadlift',
        primaryMuscle: 'hamstrings',
        equipment: 'barbell',
        isCustom: false,
        notes: 'Hinge hips back with soft knees; stop when hips stop moving.',
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(schema.programs)
    .values([
      {
        ...baseMeta,
        id: SEED_PROGRAM_IDS.upperStrength,
        name: 'Upper Power A',
        description: 'Compound horizontal/vertical push & pull focus (RPE 7.5–8.5).',
      },
      {
        ...baseMeta,
        id: SEED_PROGRAM_IDS.lowerHypertrophy,
        name: 'Lower Strength B',
        description: 'Squat + posterior chain hinge session.',
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(schema.programExercises)
    .values([
      {
        ...baseMeta,
        id: '33333333-3333-4333-8333-333333333301',
        programId: SEED_PROGRAM_IDS.upperStrength,
        exerciseId: SEED_EXERCISE_IDS.benchPress,
        position: 0,
        targetSets: 3,
        targetRepsMin: 5,
        targetRepsMax: 5,
        targetRpe: 8,
        restSeconds: 180,
      },
      {
        ...baseMeta,
        id: '33333333-3333-4333-8333-333333333302',
        programId: SEED_PROGRAM_IDS.upperStrength,
        exerciseId: SEED_EXERCISE_IDS.barbellRow,
        position: 1,
        targetSets: 3,
        targetRepsMin: 6,
        targetRepsMax: 8,
        targetRpe: 8,
        restSeconds: 150,
      },
      {
        ...baseMeta,
        id: '33333333-3333-4333-8333-333333333303',
        programId: SEED_PROGRAM_IDS.upperStrength,
        exerciseId: SEED_EXERCISE_IDS.overheadPress,
        position: 2,
        targetSets: 3,
        targetRepsMin: 6,
        targetRepsMax: 8,
        targetRpe: 8,
        restSeconds: 120,
      },
      {
        ...baseMeta,
        id: '33333333-3333-4333-8333-333333333304',
        programId: SEED_PROGRAM_IDS.upperStrength,
        exerciseId: SEED_EXERCISE_IDS.inclineDbPress,
        position: 3,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
        targetRpe: 8.5,
        restSeconds: 90,
      },
      {
        ...baseMeta,
        id: '33333333-3333-4333-8333-333333333305',
        programId: SEED_PROGRAM_IDS.lowerHypertrophy,
        exerciseId: SEED_EXERCISE_IDS.backSquat,
        position: 0,
        targetSets: 4,
        targetRepsMin: 5,
        targetRepsMax: 5,
        targetRpe: 8,
        restSeconds: 180,
      },
      {
        ...baseMeta,
        id: '33333333-3333-4333-8333-333333333306',
        programId: SEED_PROGRAM_IDS.lowerHypertrophy,
        exerciseId: SEED_EXERCISE_IDS.romanianDeadlift,
        position: 1,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 10,
        targetRpe: 8,
        restSeconds: 150,
      },
    ])
    .onConflictDoNothing();
}
