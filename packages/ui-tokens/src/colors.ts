/**
 * Brofit color tokens.
 *
 * Plain hex values only (no platform APIs) so the same object can feed:
 *  - NativeWind / Tailwind (`tailwind.config.js` → theme.extend.colors)
 *  - imperative styles (Reanimated, @expo/ui `textStyle`, charts)
 *  - a future web dashboard
 */
export const palette = {
  // Brand: high-energy lime on a near-black canvas (gym-floor legible, OLED friendly).
  lime: {
    50: '#F7FEE7',
    100: '#ECFCCB',
    200: '#D9F99D',
    300: '#BEF264',
    400: '#A3E635',
    500: '#84CC16',
    600: '#65A30D',
    700: '#4D7C0F',
    800: '#3F6212',
    900: '#365314',
  },
  slate: {
    50: '#F8FAFC',
    100: '#F1F5F9',
    200: '#E2E8F0',
    300: '#CBD5E1',
    400: '#94A3B8',
    500: '#64748B',
    600: '#475569',
    700: '#334155',
    800: '#1E293B',
    900: '#0F172A',
    950: '#0B0F17',
  },
  red: { 400: '#F87171', 500: '#EF4444', 600: '#DC2626' },
  amber: { 400: '#FBBF24', 500: '#F59E0B', 600: '#D97706' },
  emerald: { 400: '#34D399', 500: '#10B981', 600: '#059669' },
  sky: { 400: '#38BDF8', 500: '#0EA5E9', 600: '#0284C7' },
  white: '#FFFFFF',
  black: '#000000',
} as const;

/** Semantic aliases. UI code should prefer these over raw palette values. */
export const colors = {
  brand: {
    DEFAULT: palette.lime[400],
    muted: palette.lime[700],
    contrast: palette.slate[950],
  },
  background: {
    DEFAULT: palette.slate[950],
    elevated: palette.slate[900],
    sunken: palette.black,
  },
  surface: {
    DEFAULT: palette.slate[900],
    raised: palette.slate[800],
    border: palette.slate[700],
  },
  content: {
    DEFAULT: palette.slate[50],
    secondary: palette.slate[300],
    muted: palette.slate[400],
    inverse: palette.slate[950],
  },
  success: palette.emerald[500],
  warning: palette.amber[500],
  danger: palette.red[500],
  info: palette.sky[500],
  /** RPE heat scale (RPE 6 → 10). Used by set rows and charts. */
  rpe: {
    6: palette.sky[400],
    7: palette.emerald[400],
    8: palette.lime[400],
    9: palette.amber[400],
    10: palette.red[400],
  },
} as const;

export type Palette = typeof palette;
export type SemanticColors = typeof colors;
