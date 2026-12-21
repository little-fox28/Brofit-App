import type { ThemeColorScheme } from './colors';

/**
 * Soft UI Visual Language Elevation & Tactile Motion Tokens.
 *
 * - Light mode: soft diffused shadows (`boxShadow`) with zero harsh 1px solid borders.
 * - Dark mode: tonal surface layering plus an ultra-subtle translucent inner highlight border
 *   (`rgba(255, 255, 255, 0.06)`), plus soft tinted primary glow on active pink controls.
 * - Floating Glass Navbar: translucent glass tint + subtle border + diffused floating shadow.
 * - Tactile motion: gentle press scale (`0.97`) with crisp Reanimated springs.
 */
export interface SoftElevationStyle {
  readonly boxShadow?: string;
  readonly borderWidth?: number;
  readonly borderColor?: string;
  readonly borderTopWidth?: number;
  readonly borderTopColor?: string;
  readonly backgroundColor?: string;
}

export interface SoftElevationSet {
  readonly card: SoftElevationStyle;
  readonly tabBar: SoftElevationStyle;
  readonly floatingNavShadow: SoftElevationStyle;
  readonly floatingNavGlass: SoftElevationStyle;
  readonly floatingNavAndroid: SoftElevationStyle;
  readonly hairlineDivider: SoftElevationStyle;
  readonly segmentedTrack: SoftElevationStyle;
  readonly segmentedThumb: SoftElevationStyle;
  readonly modalBackdrop: SoftElevationStyle;
  readonly primaryGlow: SoftElevationStyle;
  readonly toast: SoftElevationStyle;
}

export const softElevation: Record<ThemeColorScheme, SoftElevationSet> = {
  light: {
    card: {
      boxShadow: '0px 10px 24px rgba(15, 23, 42, 0.06)',
    },
    tabBar: {
      boxShadow: '0px -6px 20px rgba(15, 23, 42, 0.05)',
    },
    floatingNavShadow: {
      boxShadow: '0px 12px 32px rgba(15, 23, 42, 0.12)',
    },
    floatingNavGlass: {
      borderWidth: 1,
      borderColor: 'rgba(0, 0, 0, 0.08)',
      backgroundColor: 'rgba(255, 255, 255, 0.72)',
    },
    floatingNavAndroid: {
      borderWidth: 1,
      borderColor: 'rgba(0, 0, 0, 0.08)',
      backgroundColor: 'rgba(255, 255, 255, 0.94)',
    },
    hairlineDivider: {
      backgroundColor: 'rgba(60, 60, 67, 0.12)',
    },
    segmentedTrack: {
      backgroundColor: 'rgba(118, 118, 128, 0.12)',
    },
    segmentedThumb: {
      backgroundColor: '#FFFFFF',
      boxShadow: '0px 2px 6px rgba(0, 0, 0, 0.10)',
    },
    modalBackdrop: {
      backgroundColor: 'rgba(0, 0, 0, 0.36)',
    },
    primaryGlow: {
      boxShadow: '0px 8px 20px rgba(255, 45, 85, 0.28)',
    },
    toast: {
      boxShadow: '0px 12px 28px rgba(15, 23, 42, 0.12)',
    },
  },
  dark: {
    card: {
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.06)',
    },
    tabBar: {
      borderTopWidth: 1,
      borderTopColor: 'rgba(255, 255, 255, 0.06)',
    },
    floatingNavShadow: {
      boxShadow: '0px 12px 32px rgba(0, 0, 0, 0.45)',
    },
    floatingNavGlass: {
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.14)',
      backgroundColor: 'rgba(28, 28, 30, 0.72)',
    },
    floatingNavAndroid: {
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.14)',
      backgroundColor: 'rgba(28, 28, 30, 0.94)',
    },
    hairlineDivider: {
      backgroundColor: 'rgba(255, 255, 255, 0.12)',
    },
    segmentedTrack: {
      backgroundColor: '#1C1C1E',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.10)',
    },
    segmentedThumb: {
      backgroundColor: '#636366',
      boxShadow: '0px 2px 6px rgba(0, 0, 0, 0.35)',
    },
    modalBackdrop: {
      backgroundColor: 'rgba(0, 0, 0, 0.64)',
    },
    primaryGlow: {
      boxShadow: '0px 8px 20px rgba(255, 55, 95, 0.28)',
    },
    toast: {
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.08)',
    },
  },
};

export const motionTokens = {
  pressScale: 0.97,
  rowPressScale: 0.98,
  spring: { damping: 18, stiffness: 280 },
  pillSpring: { damping: 20, stiffness: 240 },
  fadeInMs: 180,
  fadeOutMs: 100,
  progressDurationMs: 320,
} as const;

export type MotionTokens = typeof motionTokens;
