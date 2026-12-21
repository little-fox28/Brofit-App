import { palette, tailwindSemanticColors } from './colors';
import { componentSizes, radii, spacing, touchTarget } from './spacing';
import { fontSize, fontWeight, letterSpacing } from './typography';

export {
  colors,
  darkColors,
  hexToRgbChannels,
  lightColors,
  palette,
  tailwindSemanticColors,
  themeColors,
  themeCssVariables,
} from './colors';
export { motionTokens, softElevation } from './shadows';
export { componentSizes, floatingNavbar, iconSize, radii, spacing, touchTarget } from './spacing';
export { fontFamily, fontSize, fontWeight, letterSpacing } from './typography';
export type {
  ActivityAccentColors,
  Palette,
  SemanticColors,
  ThemeColorScheme,
  ThemeCssVariableName,
  ThemeCssVariables,
} from './colors';
export type { MotionTokens, SoftElevationSet, SoftElevationStyle } from './shadows';
export type { ComponentSizes, FloatingNavbarTokens, IconSize, Radii, Spacing } from './spacing';
export type { FontFamily, FontSize, FontWeight, LetterSpacing } from './typography';

function toPx<T extends Record<string | number, number>>(scale: T): Record<keyof T, string> {
  const out = {} as Record<keyof T, string>;
  for (const key of Object.keys(scale) as (keyof T)[]) {
    out[key] = `${scale[key]}px`;
  }
  return out;
}

const sizePx = toPx(componentSizes);

/**
 * Ready-made object for `tailwind.config.js` → `theme.extend`.
 * Deliberately omits custom `fontFamily` overrides so React Native defaults to native OS fonts
 * (`SF Pro` on iOS, `Roboto` on Android) with standard `font-normal` / `font-medium` / `font-semibold` / `font-bold` weights.
 */
export const tailwindTheme = {
  colors: { ...tailwindSemanticColors, palette },
  spacing: toPx(spacing),
  borderRadius: toPx(radii),
  height: sizePx,
  width: {
    chip: sizePx.chip,
    'chart-bar': sizePx['chart-bar-width'],
  },
  minHeight: {
    touch: `${touchTarget.comfortable}px`,
    button: sizePx.button,
    'button-lg': sizePx['button-lg'],
    'chart-bar': sizePx['chart-bar-min'],
  },
  minWidth: {
    touch: `${touchTarget.comfortable}px`,
    chip: sizePx.chip,
  },
  fontSize,
  fontWeight,
  letterSpacing,
} as const;
