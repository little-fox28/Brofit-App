import { describe, expect, it } from 'vitest';
import { bestEstimatedOneRepMax, estimateOneRepMax } from './one-rep-max';
import {
  estimateOneRepMaxFromRpe,
  percentOfOneRepMax,
  rpeToRir,
  targetWeightForRpe,
} from './rpe';
import { hardSetCount, setVolume, totalVolume } from './volume';

describe('volume', () => {
  it('multiplies weight by reps and ignores invalid input', () => {
    expect(setVolume(100, 5)).toBe(500);
    expect(setVolume(-5, 5)).toBe(0);
    expect(setVolume(Number.NaN, 5)).toBe(0);
  });

  it('excludes warm-ups and soft-deleted sets by default', () => {
    const sets = [
      { weightKg: 60, reps: 5, isWarmup: true },
      { weightKg: 100, reps: 5 },
      { weightKg: 100, reps: 5, deletedAt: 123 },
      { weightKg: 102.5, reps: 3 },
    ];
    expect(totalVolume(sets)).toBe(807.5);
    expect(totalVolume(sets, { includeWarmups: true })).toBe(1107.5);
    expect(hardSetCount(sets)).toBe(2);
  });
});

describe('one-rep max', () => {
  it('returns the weight itself for a single', () => {
    expect(estimateOneRepMax(140, 1)).toBe(140);
  });

  it('implements Epley, Brzycki and Lombardi', () => {
    expect(estimateOneRepMax(100, 5, 'epley')).toBe(116.7);
    expect(estimateOneRepMax(100, 5, 'brzycki')).toBe(112.5);
    expect(estimateOneRepMax(100, 5, 'lombardi')).toBe(117.5);
  });

  it('picks the best working set', () => {
    expect(
      bestEstimatedOneRepMax([
        { weightKg: 200, reps: 1, isWarmup: true },
        { weightKg: 100, reps: 5 },
        { weightKg: 110, reps: 3 },
      ]),
    ).toBe(121);
  });
});

describe('rpe', () => {
  it('maps RPE to reps in reserve', () => {
    expect(rpeToRir(8)).toBe(2);
    expect(rpeToRir(10)).toBe(0);
  });

  it('matches known RTS chart cells', () => {
    expect(percentOfOneRepMax(1, 10)).toBe(1);
    expect(percentOfOneRepMax(5, 8)).toBeCloseTo(0.811);
    expect(percentOfOneRepMax(12, 6.5)).toBeCloseTo(0.586);
    expect(percentOfOneRepMax(13, 8)).toBeNull();
    expect(percentOfOneRepMax(5, 8.3)).toBeNull();
  });

  it('estimates e1RM and target loads', () => {
    expect(estimateOneRepMaxFromRpe(100, 5, 8)).toBe(123.3);
    expect(targetWeightForRpe(150, 5, 8)).toBe(122.5);
  });
});
