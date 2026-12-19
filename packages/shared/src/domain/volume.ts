/**
 * Training volume (tonnage) calculations.
 * Pure functions: no I/O, no Date.now(), no platform APIs → identical results on device and server.
 */

export interface VolumeSet {
  weightKg: number;
  reps: number;
  isWarmup?: boolean;
  /** Soft-deleted sets must never count. */
  deletedAt?: number | null;
}

export interface VolumeOptions {
  /** Warm-ups are excluded by default (standard practice for working volume). */
  includeWarmups?: boolean;
}

/** Volume of one set = weight × reps. Negative / non-finite input is treated as 0. */
export function setVolume(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps) || weightKg <= 0 || reps <= 0) {
    return 0;
  }
  return weightKg * reps;
}

/** Total volume across sets, skipping tombstoned rows and (by default) warm-ups. */
export function totalVolume(sets: readonly VolumeSet[], options: VolumeOptions = {}): number {
  const { includeWarmups = false } = options;
  let total = 0;
  for (const set of sets) {
    if (set.deletedAt != null) continue;
    if (set.isWarmup && !includeWarmups) continue;
    total += setVolume(set.weightKg, set.reps);
  }
  return roundTo(total, 2);
}

/** Number of working (non-warm-up, non-deleted, reps > 0) sets — a common hypertrophy metric. */
export function hardSetCount(sets: readonly VolumeSet[]): number {
  return sets.filter((s) => s.deletedAt == null && !s.isWarmup && s.reps > 0).length;
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
