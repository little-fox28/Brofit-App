/**
 * Brofit Design System Color Tokens (Light & Dark + Soft UI + NativeWind CSS Variables).
 *
 * Single Source of Truth consumed by Mobile (`apps/mobile`) and Web dashboards.
 * Plain data only (zero platform imports).
 */
export const palette = {
  pink: {
    light: '#FF2D55',
    dark: '#FF375F',
    tintLight: '#FFE5EA',
    tintDark: '#3D121C',
  },
  neutral: {
    white: '#FFFFFF',
    black: '#000000',
    lightBg: '#F2F2F7',
    lightSurface2: '#E5E5EA',
    lightBorder: '#D1D1D6',
    lightBorderStrong: '#C7C7CC',
    lightSecondaryLabel: '#6E6E73',
    darkSurface: '#1C1C1E',
    darkSurface2: '#2C2C2E',
    darkBorder: '#38383A',
    darkBorderStrong: '#48484A',
    darkSecondaryLabel: '#8E8E93',
  },
  activity: {
    moveLight: '#FF3B30',
    moveDark: '#FF453A',
    strengthLight: '#FF9500',
    strengthDark: '#FF9F0A',
    completedLight: '#34C759',
    completedDark: '#30D158',
    recoveryLight: '#00C7BE',
    recoveryDark: '#63E6E2',
    hydrationLight: '#32ADE6',
    hydrationDark: '#64D2FF',
    sleepLight: '#5856D6',
    sleepDark: '#5E5CE6',
  },
} as const;

export type ThemeColorScheme = 'light' | 'dark';

export interface ActivityAccentColors {
  move: string;
  strength: string;
  completed: string;
  recovery: string;
  hydration: string;
  sleep: string;
  achievements: string;
}

export interface SemanticColors {
  primary: {
    DEFAULT: string;
    on: string;
    muted: string;
  };
  brand: {
    DEFAULT: string;
    muted: string;
    contrast: string;
  };
  background: {
    DEFAULT: string;
    elevated: string;
    sunken: string;
  };
  surface: {
    DEFAULT: string;
    secondary: string;
    raised: string;
    border: string;
  };
  border: {
    DEFAULT: string;
    subtle: string;
    strong: string;
  };
  label: {
    DEFAULT: string;
    secondary: string;
    inverse: string;
  };
  content: {
    DEFAULT: string;
    secondary: string;
    muted: string;
    inverse: string;
  };
  activity: ActivityAccentColors;
  success: string;
  warning: string;
  danger: string;
  info: string;
  rpe: {
    6: string;
    7: string;
    8: string;
    9: string;
    10: string;
  };
}

export const lightColors: SemanticColors = {
  primary: {
    DEFAULT: palette.pink.light,
    on: palette.neutral.white,
    muted: palette.pink.tintLight,
  },
  brand: {
    DEFAULT: palette.pink.light,
    muted: palette.pink.tintLight,
    contrast: palette.neutral.white,
  },
  background: {
    DEFAULT: palette.neutral.lightBg,
    elevated: palette.neutral.white,
    sunken: palette.neutral.lightSurface2,
  },
  surface: {
    DEFAULT: palette.neutral.white,
    secondary: palette.neutral.lightSurface2,
    raised: palette.neutral.lightSurface2,
    border: palette.neutral.lightBorder,
  },
  border: {
    DEFAULT: palette.neutral.lightBorder,
    subtle: palette.neutral.lightSurface2,
    strong: palette.neutral.lightBorderStrong,
  },
  label: {
    DEFAULT: palette.neutral.black,
    secondary: palette.neutral.lightSecondaryLabel,
    inverse: palette.neutral.white,
  },
  content: {
    DEFAULT: palette.neutral.black,
    secondary: palette.neutral.lightSecondaryLabel,
    muted: palette.neutral.lightSecondaryLabel,
    inverse: palette.neutral.white,
  },
  activity: {
    move: palette.activity.moveLight,
    strength: palette.activity.strengthLight,
    completed: palette.activity.completedLight,
    recovery: palette.activity.recoveryLight,
    hydration: palette.activity.hydrationLight,
    sleep: palette.activity.sleepLight,
    achievements: palette.pink.light,
  },
  success: palette.activity.completedLight,
  warning: palette.activity.strengthLight,
  danger: palette.activity.moveLight,
  info: palette.activity.hydrationLight,
  rpe: {
    6: palette.activity.hydrationLight,
    7: palette.activity.completedLight,
    8: palette.activity.recoveryLight,
    9: palette.activity.strengthLight,
    10: palette.activity.moveLight,
  },
};

export const darkColors: SemanticColors = {
  primary: {
    DEFAULT: palette.pink.dark,
    on: palette.neutral.black,
    muted: palette.pink.tintDark,
  },
  brand: {
    DEFAULT: palette.pink.dark,
    muted: palette.pink.tintDark,
    contrast: palette.neutral.black,
  },
  background: {
    DEFAULT: palette.neutral.black,
    elevated: palette.neutral.darkSurface,
    sunken: palette.neutral.black,
  },
  surface: {
    DEFAULT: palette.neutral.darkSurface,
    secondary: palette.neutral.darkSurface2,
    raised: palette.neutral.darkSurface2,
    border: palette.neutral.darkBorder,
  },
  border: {
    DEFAULT: palette.neutral.darkBorder,
    subtle: palette.neutral.darkSurface2,
    strong: palette.neutral.darkBorderStrong,
  },
  label: {
    DEFAULT: palette.neutral.white,
    secondary: palette.neutral.darkSecondaryLabel,
    inverse: palette.neutral.black,
  },
  content: {
    DEFAULT: palette.neutral.white,
    secondary: palette.neutral.darkSecondaryLabel,
    muted: palette.neutral.darkSecondaryLabel,
    inverse: palette.neutral.black,
  },
  activity: {
    move: palette.activity.moveDark,
    strength: palette.activity.strengthDark,
    completed: palette.activity.completedDark,
    recovery: palette.activity.recoveryDark,
    hydration: palette.activity.hydrationDark,
    sleep: palette.activity.sleepDark,
    achievements: palette.pink.dark,
  },
  success: palette.activity.completedDark,
  warning: palette.activity.strengthDark,
  danger: palette.activity.moveDark,
  info: palette.activity.hydrationDark,
  rpe: {
    6: palette.activity.hydrationDark,
    7: palette.activity.completedDark,
    8: palette.activity.recoveryDark,
    9: palette.activity.strengthDark,
    10: palette.activity.moveDark,
  },
};

export const themeColors: Record<ThemeColorScheme, SemanticColors> = {
  light: lightColors,
  dark: darkColors,
};

export const colors: SemanticColors = darkColors;

export function hexToRgbChannels(hex: string): string {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, received "${hex}".`);
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

function buildCssVariables(tokens: SemanticColors) {
  return {
    '--color-primary': hexToRgbChannels(tokens.primary.DEFAULT),
    '--color-primary-on': hexToRgbChannels(tokens.primary.on),
    '--color-primary-muted': hexToRgbChannels(tokens.primary.muted),
    '--color-background': hexToRgbChannels(tokens.background.DEFAULT),
    '--color-background-elevated': hexToRgbChannels(tokens.background.elevated),
    '--color-background-sunken': hexToRgbChannels(tokens.background.sunken),
    '--color-surface': hexToRgbChannels(tokens.surface.DEFAULT),
    '--color-surface-secondary': hexToRgbChannels(tokens.surface.secondary),
    '--color-surface-border': hexToRgbChannels(tokens.surface.border),
    '--color-border': hexToRgbChannels(tokens.border.DEFAULT),
    '--color-border-subtle': hexToRgbChannels(tokens.border.subtle),
    '--color-border-strong': hexToRgbChannels(tokens.border.strong),
    '--color-label': hexToRgbChannels(tokens.label.DEFAULT),
    '--color-label-secondary': hexToRgbChannels(tokens.label.secondary),
    '--color-label-inverse': hexToRgbChannels(tokens.label.inverse),
    '--color-activity-move': hexToRgbChannels(tokens.activity.move),
    '--color-activity-strength': hexToRgbChannels(tokens.activity.strength),
    '--color-activity-completed': hexToRgbChannels(tokens.activity.completed),
    '--color-activity-recovery': hexToRgbChannels(tokens.activity.recovery),
    '--color-activity-hydration': hexToRgbChannels(tokens.activity.hydration),
    '--color-activity-sleep': hexToRgbChannels(tokens.activity.sleep),
    '--color-activity-achievements': hexToRgbChannels(tokens.activity.achievements),
  } as const;
}

export type ThemeCssVariables = ReturnType<typeof buildCssVariables>;
export type ThemeCssVariableName = keyof ThemeCssVariables;

export const themeCssVariables: Record<ThemeColorScheme, ThemeCssVariables> = {
  light: buildCssVariables(lightColors),
  dark: buildCssVariables(darkColors),
};

const rgbVar = (name: ThemeCssVariableName): string => `rgb(var(${name}) / <alpha-value>)`;

export const tailwindSemanticColors = {
  primary: {
    DEFAULT: rgbVar('--color-primary'),
    on: rgbVar('--color-primary-on'),
    muted: rgbVar('--color-primary-muted'),
  },
  brand: {
    DEFAULT: rgbVar('--color-primary'),
    muted: rgbVar('--color-primary-muted'),
    contrast: rgbVar('--color-primary-on'),
  },
  background: {
    DEFAULT: rgbVar('--color-background'),
    elevated: rgbVar('--color-background-elevated'),
    sunken: rgbVar('--color-background-sunken'),
  },
  surface: {
    DEFAULT: rgbVar('--color-surface'),
    secondary: rgbVar('--color-surface-secondary'),
    raised: rgbVar('--color-surface-secondary'),
    border: rgbVar('--color-surface-border'),
  },
  border: {
    DEFAULT: rgbVar('--color-border'),
    subtle: rgbVar('--color-border-subtle'),
    strong: rgbVar('--color-border-strong'),
  },
  label: {
    DEFAULT: rgbVar('--color-label'),
    secondary: rgbVar('--color-label-secondary'),
    inverse: rgbVar('--color-label-inverse'),
  },
  content: {
    DEFAULT: rgbVar('--color-label'),
    secondary: rgbVar('--color-label-secondary'),
    muted: rgbVar('--color-label-secondary'),
    inverse: rgbVar('--color-label-inverse'),
  },
  activity: {
    move: rgbVar('--color-activity-move'),
    strength: rgbVar('--color-activity-strength'),
    completed: rgbVar('--color-activity-completed'),
    recovery: rgbVar('--color-activity-recovery'),
    hydration: rgbVar('--color-activity-hydration'),
    sleep: rgbVar('--color-activity-sleep'),
    achievements: rgbVar('--color-activity-achievements'),
  },
  success: rgbVar('--color-activity-completed'),
  warning: rgbVar('--color-activity-strength'),
  danger: rgbVar('--color-activity-move'),
  info: rgbVar('--color-activity-hydration'),
  rpe: {
    6: rgbVar('--color-activity-hydration'),
    7: rgbVar('--color-activity-completed'),
    8: rgbVar('--color-activity-recovery'),
    9: rgbVar('--color-activity-strength'),
    10: rgbVar('--color-activity-move'),
  },
} as const;

export type Palette = typeof palette;
