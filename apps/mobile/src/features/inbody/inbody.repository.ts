import {
  buildProfileWeightSyncPatch,
  inbodyRecordInputSchema,
  parseInBodyMeasuredAtMs,
  type InBodyRecordInput,
} from '@brofit/shared';
import { desc, eq, isNull } from 'drizzle-orm';
import * as Crypto from 'expo-crypto';
import { db, expoDb } from '@/db/client';
import {
  inbodyRecords,
  userProfiles,
  type InBodyRecordRow,
  type NewInBodyRecordRow,
  type UserProfileRow,
} from '@/db/schema';
import { getActiveUserProfile } from '@/features/profile/profile.repository';

export interface SaveInBodyRecordResult {
  record: InBodyRecordRow;
  profileSynced: boolean;
  updatedProfile: UserProfileRow | null;
}

/**
 * Atomically inserts a validated 14-field InBody record into SQLite (`syncStatus: 'PENDING'`)
 * and conditionally updates `user_profiles.currentWeightKg` + `weightUpdatedAt` ONLY when
 * `incomingMeasuredAtMs >= Math.max(latestRecordedMeasuredAtMs, profile.weightUpdatedAt)`.
 */
export async function saveInBodyRecordAtomic(
  input: InBodyRecordInput,
): Promise<SaveInBodyRecordResult> {
  const validated = inbodyRecordInputSchema.parse(input);
  const incomingMeasuredAtMs = parseInBodyMeasuredAtMs(validated.measuredAt);

  if (incomingMeasuredAtMs === null) {
    throw new Error('Invalid measuredAt date for InBody record.');
  }

  // Ensure an active profile row exists before starting the single atomic write transaction.
  const initialProfile = await getActiveUserProfile();
  const now = Date.now();
  const id = Crypto.randomUUID();

  const newRow: NewInBodyRecordRow = {
    id,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'PENDING',
    measuredAt: incomingMeasuredAtMs,
    weightKg: validated.weightKg,
    skeletalMuscleMassKg: validated.skeletalMuscleMassKg,
    bodyFatPercentage: validated.bodyFatPercentage,
    bodyFatMassKg: validated.bodyFatMassKg,
    visceralFatLevel: validated.visceralFatLevel,
    bmrKcal: validated.bmrKcal,
    inbodyScore: validated.inbodyScore,
    bmi: validated.bmi,
    waistHipRatio: validated.waistHipRatio,
    recommendedCalorieKcal: validated.recommendedCalorieKcal,
    fatControlKg: validated.fatControlKg,
    muscleControlKg: validated.muscleControlKg,
    deviceModel: validated.deviceModel,
  };

  let profileSynced = false;
  let updatedProfile: UserProfileRow | null = null;

  await expoDb.withTransactionAsync(async () => {
    const [latestExisting] = await db
      .select({ measuredAt: inbodyRecords.measuredAt })
      .from(inbodyRecords)
      .where(isNull(inbodyRecords.deletedAt))
      .orderBy(desc(inbodyRecords.measuredAt))
      .limit(1);

    const [activeProfile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.id, initialProfile.id))
      .limit(1);

    const profileRow = activeProfile ?? initialProfile;

    await db.insert(inbodyRecords).values(newRow);

    const syncPatch = buildProfileWeightSyncPatch({
      incomingMeasuredAtMs,
      latestRecordedMeasuredAtMs: latestExisting?.measuredAt ?? null,
      profileWeightUpdatedAtMs: profileRow.weightUpdatedAt,
      weightKg: validated.weightKg,
    });

    if (syncPatch !== null) {
      await db
        .update(userProfiles)
        .set({
          currentWeightKg: syncPatch.currentWeightKg,
          weightUpdatedAt: syncPatch.weightUpdatedAt,
          updatedAt: now,
          syncStatus: 'PENDING',
        })
        .where(eq(userProfiles.id, profileRow.id));

      profileSynced = true;
      updatedProfile = {
        ...profileRow,
        currentWeightKg: syncPatch.currentWeightKg,
        weightUpdatedAt: syncPatch.weightUpdatedAt,
        updatedAt: now,
        syncStatus: 'PENDING',
      };
    }
  });

  const savedRecord: InBodyRecordRow = {
    id: newRow.id,
    createdAt: newRow.createdAt,
    updatedAt: newRow.updatedAt,
    deletedAt: null,
    syncStatus: 'PENDING',
    measuredAt: newRow.measuredAt,
    weightKg: newRow.weightKg,
    skeletalMuscleMassKg: newRow.skeletalMuscleMassKg ?? null,
    bodyFatPercentage: newRow.bodyFatPercentage ?? null,
    bodyFatMassKg: newRow.bodyFatMassKg ?? null,
    visceralFatLevel: newRow.visceralFatLevel ?? null,
    bmrKcal: newRow.bmrKcal ?? null,
    inbodyScore: newRow.inbodyScore ?? null,
    bmi: newRow.bmi ?? null,
    waistHipRatio: newRow.waistHipRatio ?? null,
    recommendedCalorieKcal: newRow.recommendedCalorieKcal ?? null,
    fatControlKg: newRow.fatControlKg ?? null,
    muscleControlKg: newRow.muscleControlKg ?? null,
    deviceModel: newRow.deviceModel ?? null,
  };

  return {
    record: savedRecord,
    profileSynced,
    updatedProfile,
  };
}

export async function getLatestInBodyRecord(): Promise<InBodyRecordRow | null> {
  const [latest] = await db
    .select()
    .from(inbodyRecords)
    .where(isNull(inbodyRecords.deletedAt))
    .orderBy(desc(inbodyRecords.measuredAt))
    .limit(1);

  return latest ?? null;
}

export async function listInBodyRecords(limit = 50): Promise<InBodyRecordRow[]> {
  return db
    .select()
    .from(inbodyRecords)
    .where(isNull(inbodyRecords.deletedAt))
    .orderBy(desc(inbodyRecords.measuredAt))
    .limit(limit);
}
