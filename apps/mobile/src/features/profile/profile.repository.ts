import {
  DEFAULT_USER_PROFILE_ID,
  createDefaultUserProfileFields,
  userProfileFieldsSchema,
  type UserProfileFields,
} from '@brofit/shared';
import { eq, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { userProfiles, type UserProfileRow } from '@/db/schema';

export async function getActiveUserProfile(): Promise<UserProfileRow> {
  const [existing] = await db
    .select()
    .from(userProfiles)
    .where(isNull(userProfiles.deletedAt))
    .limit(1);

  if (existing) {
    return existing;
  }

  const now = Date.now();
  const defaults = createDefaultUserProfileFields();
  const newRow: UserProfileRow = {
    id: DEFAULT_USER_PROFILE_ID,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'PENDING',
    weightUpdatedAt: null,
    ...defaults,
  };

  await db.insert(userProfiles).values(newRow).onConflictDoNothing();

  const [created] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.id, DEFAULT_USER_PROFILE_ID))
    .limit(1);

  return created ?? newRow;
}

export async function updateUserProfile(
  patch: Partial<UserProfileFields>,
): Promise<UserProfileRow> {
  const current = await getActiveUserProfile();

  const validated = userProfileFieldsSchema.parse({
    displayName: patch.displayName ?? current.displayName,
    goal: patch.goal ?? current.goal,
    heightCm: patch.heightCm ?? current.heightCm,
    currentWeightKg: patch.currentWeightKg ?? current.currentWeightKg,
    targetWeightKg: patch.targetWeightKg ?? current.targetWeightKg,
    experienceLevel: patch.experienceLevel ?? current.experienceLevel,
    weeklyTargetDays: patch.weeklyTargetDays ?? current.weeklyTargetDays,
    sessionDurationMin: patch.sessionDurationMin ?? current.sessionDurationMin,
    equipment: patch.equipment ?? current.equipment,
  });

  const updatedAt = Date.now();
  const nextWeightUpdatedAt =
    patch.currentWeightKg !== undefined ? updatedAt : current.weightUpdatedAt;

  await db
    .update(userProfiles)
    .set({
      ...validated,
      weightUpdatedAt: nextWeightUpdatedAt,
      updatedAt,
      syncStatus: 'PENDING',
    })
    .where(eq(userProfiles.id, current.id));

  return {
    ...current,
    ...validated,
    weightUpdatedAt: nextWeightUpdatedAt,
    updatedAt,
    syncStatus: 'PENDING',
  };
}
