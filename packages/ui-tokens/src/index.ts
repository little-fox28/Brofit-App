import { colors, palette } from './colors';
import { radii, spacing, touchTarget } from './spacing';
import { fontFamily, fontSize, fontWeight } from './typography';

export { colors, palette } from './colors';
export { radii, spacing, touchTarget } from './spacing';
export { fontFamily, fontSize, fontWeight } from './typography';
export type { Palette, SemanticColors } from './colors';
export type { Radii, Spacing } from './spacing';
export type { FontSize } from './typography';

/** Converts a numeric dp map into Tailwind's string-valued `px` map. */
function toPx<T extends Record<string | number, number>>(scale: T): Record<keyof T, string> {
  const out = {} as Record<keyof T, string>;
  for (const key of Object.keys(scale) as (keyof T)[]) {
    out[key] = `${scale[key]}px`;
  }
  return out;
}

/**
 * Ready-made object for `tailwind.config.js` → `theme.extend`.
 * Kept as plain data so it works for NativeWind (mobile) and Tailwind (future web dashboard).
 */
export const tailwindTheme = {
  colors: { ...colors, palette },
  spacing: toPx(spacing),
  borderRadius: toPx(radii),
  fontFamily: {
    sans: [...fontFamily.sans],
    mono: [...fontFamily.mono],
  },
  fontSize,
  fontWeight,
  minHeight: { touch: `${touchTarget.comfortable}px` },
  minWidth: { touch: `${touchTarget.comfortable}px` },
} as const;
