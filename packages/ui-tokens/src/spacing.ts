/**
 * 4-pt spacing scale (values in density-independent pixels).
 * Keys intentionally mirror Tailwind's numeric scale so `p-4` === spacing[4] === 16dp.
 */
export const spacing = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
  20: 80,
} as const;

export const radii = {
  none: 0,
  sm: 4,
  DEFAULT: 8,
  md: 10,
  lg: 14,
  xl: 20,
  full: 9999,
} as const;

/** Minimum touch target (Apple HIG 44pt / Material 48dp). Sweaty-hands rule: use 48. */
export const touchTarget = {
  min: 44,
  comfortable: 48,
} as const;

export type Spacing = typeof spacing;
export type Radii = typeof radii;
