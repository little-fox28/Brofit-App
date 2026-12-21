import { z } from 'zod';
import { syncableEntitySchema } from './common';

export const FITNESS_GOALS = [
  'body_recomposition',
  'hypertrophy',
  'strength',
  'fat_loss',
  'general_fitness',
] as const;
export const fitnessGoalSchema = z.enum(FITNESS_GOALS);
export type FitnessGoal = z.infer<typeof fitnessGoalSchema>;

export const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const experienceLevelSchema = z.enum(EXPERIENCE_LEVELS);
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>;

export const TRAINING_EQUIPMENTS = ['commercial_gym', 'home_gym', 'bodyweight'] as const;
export const trainingEquipmentSchema = z.enum(TRAINING_EQUIPMENTS);
export type TrainingEquipment = z.infer<typeof trainingEquipmentSchema>;

export const WEEKLY_TARGET_DAYS_OPTIONS = [2, 3, 4, 5, 6, 7] as const;
export const SESSION_DURATION_OPTIONS = [30, 45, 60, 75, 90] as const;

export const userProfileFieldsSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  goal: fitnessGoalSchema,
  heightCm: z.number().min(80).max(260),
  currentWeightKg: z.number().min(20).max(400),
  targetWeightKg: z.number().min(20).max(400),
  experienceLevel: experienceLevelSchema,
  weeklyTargetDays: z.number().int().min(1).max(7),
  sessionDurationMin: z.number().int().min(15).max(180),
  equipment: trainingEquipmentSchema,
});

export type UserProfileFields = z.infer<typeof userProfileFieldsSchema>;

export const userProfileSchema = syncableEntitySchema.merge(userProfileFieldsSchema);
export const UserProfileSchema = userProfileSchema;
export type UserProfileDto = z.infer<typeof userProfileSchema>;

export const DEFAULT_USER_PROFILE_ID = '44444444-4444-4444-8444-444444444401';

export function createDefaultUserProfileFields(): UserProfileFields {
  return {
    displayName: 'Brofit Athlete',
    goal: 'body_recomposition',
    heightCm: 175,
    currentWeightKg: 74,
    targetWeightKg: 70,
    experienceLevel: 'intermediate',
    weeklyTargetDays: 4,
    sessionDurationMin: 60,
    equipment: 'commercial_gym',
  };
}
