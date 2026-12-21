import { describe, expect, it } from 'vitest';
import {
  DEFAULT_USER_PROFILE_ID,
  createDefaultUserProfileFields,
  userProfileFieldsSchema,
  userProfileSchema,
} from './profile';

describe('user profile schema', () => {
  it('validates default user profile fields and syncable entity shape', () => {
    const defaults = createDefaultUserProfileFields();
    expect(userProfileFieldsSchema.parse(defaults)).toEqual(defaults);

    const entity = userProfileSchema.parse({
      id: DEFAULT_USER_PROFILE_ID,
      createdAt: 1_735_689_600_000,
      updatedAt: 1_735_689_600_000,
      deletedAt: null,
      ...defaults,
    });
    expect(entity.id).toBe(DEFAULT_USER_PROFILE_ID);
    expect(entity.deletedAt).toBeNull();
  });

  it('rejects blank display names and out-of-range metrics', () => {
    const defaults = createDefaultUserProfileFields();
    expect(userProfileFieldsSchema.safeParse({ ...defaults, displayName: '   ' }).success).toBe(
      false,
    );
    expect(userProfileFieldsSchema.safeParse({ ...defaults, heightCm: 30 }).success).toBe(false);
    expect(userProfileFieldsSchema.safeParse({ ...defaults, heightCm: 320 }).success).toBe(false);
    expect(userProfileFieldsSchema.safeParse({ ...defaults, currentWeightKg: 5 }).success).toBe(
      false,
    );
    expect(userProfileFieldsSchema.safeParse({ ...defaults, targetWeightKg: 500 }).success).toBe(
      false,
    );
    expect(userProfileFieldsSchema.safeParse({ ...defaults, weeklyTargetDays: 0 }).success).toBe(
      false,
    );
    expect(
      userProfileFieldsSchema.safeParse({ ...defaults, sessionDurationMin: 240 }).success,
    ).toBe(false);
  });
});
