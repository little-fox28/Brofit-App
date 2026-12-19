import { roundTo } from './volume';

/**
 * RPE (Rate of Perceived Exertion, RTS/Tuchscherer scale) helpers.
 *
 * The RTS chart is a single curve indexed by "effective reps" = reps + RIR, where RIR = 10 - RPE.
 * e.g. 5 reps @ RPE 8 ≡ 7 effective reps ≡ 81.1 % of 1RM. Storing the curve once (instead of the
 * usual 2-D table) removes duplication and makes the lookup trivially testable.
 */
export const RPE_MIN = 6.5;
export const RPE_MAX = 10;
export const RPE_STEP = 0.5;

/** %1RM for effective reps 1, 1.5, 2, … 15.5 (30 entries). */
const RTS_CURVE: readonly number[] = [
  100, 97.8, 95.5, 93.9, 92.2, 90.7, 89.2, 87.8, 86.3, 85.0, 83.7, 82.4, 81.1, 79.9, 78.6, 77.4,
  76.2, 75.1, 73.9, 72.3, 70.7, 69.4, 68.0, 66.7, 65.3, 64.0, 62.6, 61.3, 59.9, 58.6,
];
export const RPE_CHART_MAX_REPS = 12;

export function isValidRpe(rpe: number): boolean {
  return Number.isFinite(rpe) && rpe >= 1 && rpe <= 10 && Number.isInteger(rpe / RPE_STEP);
}

/** Reps In Reserve implied by an RPE (RPE 8 → 2 RIR). */
export function rpeToRir(rpe: number): number {
  return Math.max(0, 10 - rpe);
}

/**
 * Fraction (0–1) of 1RM a set of `reps` at `rpe` represents, or `null` when outside the chart
 * (reps 1–12, RPE 6.5–10 in 0.5 steps).
 */
export function percentOfOneRepMax(reps: number, rpe: number): number | null {
  if (!Number.isInteger(reps) || reps < 1 || reps > RPE_CHART_MAX_REPS) return null;
  if (!isValidRpe(rpe) || rpe < RPE_MIN || rpe > RPE_MAX) return null;
  const effectiveReps = reps + rpeToRir(rpe);
  const index = Math.round((effectiveReps - 1) / RPE_STEP);
  const pct = RTS_CURVE[index];
  return pct === undefined ? null : pct / 100;
}

/** e1RM from a single set using the RPE chart (more accurate than rep-only formulas near failure). */
export function estimateOneRepMaxFromRpe(weight: number, reps: number, rpe: number): number | null {
  const pct = percentOfOneRepMax(reps, rpe);
  if (pct === null || !Number.isFinite(weight) || weight <= 0) return null;
  return roundTo(weight / pct, 1);
}

/**
 * Suggested load for a prescription (e.g. 5 reps @ RPE 8) from a known e1RM,
 * rounded to the nearest plate increment (default 2.5 kg).
 */
export function targetWeightForRpe(
  oneRepMax: number,
  reps: number,
  rpe: number,
  increment = 2.5,
): number | null {
  const pct = percentOfOneRepMax(reps, rpe);
  if (pct === null || !Number.isFinite(oneRepMax) || oneRepMax <= 0 || increment <= 0) return null;
  return roundTo(Math.round((oneRepMax * pct) / increment) * increment, 2);
}
