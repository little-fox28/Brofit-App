import { roundTo } from './volume';

/**
 * Estimated one-rep max (e1RM) formulas.
 * All are empirical and lose accuracy above ~10–12 reps; we cap the input and say so in the UI.
 */
export const ONE_RM_FORMULAS = ['epley', 'brzycki', 'lombardi'] as const;
export type OneRepMaxFormula = (typeof ONE_RM_FORMULAS)[number];

/** Above this rep count estimates are unreliable; callers should treat results as rough. */
export const ONE_RM_MAX_RELIABLE_REPS = 12;

/**
 * @returns e1RM in the same unit as `weight`, rounded to 0.1. Returns 0 for invalid input.
 */
export function estimateOneRepMax(
  weight: number,
  reps: number,
  formula: OneRepMaxFormula = 'epley',
): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return roundTo(weight, 1);

  let e1rm: number;
  switch (formula) {
    case 'epley':
      e1rm = weight * (1 + reps / 30);
      break;
    case 'brzycki':
      // Diverges as reps → 37; clamp to keep the function total.
      e1rm = (weight * 36) / (37 - Math.min(reps, 36));
      break;
    case 'lombardi':
      e1rm = weight * reps ** 0.1;
      break;
  }
  return roundTo(e1rm, 1);
}

/** Best e1RM across a list of sets (e.g. all working sets of one exercise in a session). */
export function bestEstimatedOneRepMax(
  sets: readonly { weightKg: number; reps: number; isWarmup?: boolean; deletedAt?: number | null }[],
  formula: OneRepMaxFormula = 'epley',
): number {
  let best = 0;
  for (const s of sets) {
    if (s.deletedAt != null || s.isWarmup) continue;
    best = Math.max(best, estimateOneRepMax(s.weightKg, s.reps, formula));
  }
  return best;
}
