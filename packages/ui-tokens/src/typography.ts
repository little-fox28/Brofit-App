/**
 * Typography tokens.
 * `fontSize` entries use Tailwind's `[size, { lineHeight }]` tuple shape so they can be
 * passed straight into `theme.extend.fontSize`; numeric values are dp.
 */
export const fontFamily = {
  // System fonts keep Phase 1 Expo Go friendly (no font asset loading required).
  sans: ['System'],
  mono: ['Menlo', 'monospace'],
} as const;

export const fontSize = {
  xs: ['12px', { lineHeight: '16px' }],
  sm: ['14px', { lineHeight: '20px' }],
  base: ['16px', { lineHeight: '24px' }],
  lg: ['18px', { lineHeight: '26px' }],
  xl: ['20px', { lineHeight: '28px' }],
  '2xl': ['24px', { lineHeight: '32px' }],
  '3xl': ['30px', { lineHeight: '36px' }],
  // Big numeric readouts: weight / reps / rest timer.
  metric: ['40px', { lineHeight: '44px' }],
  timer: ['64px', { lineHeight: '68px' }],
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  black: '900',
} as const;

export type FontSize = typeof fontSize;
