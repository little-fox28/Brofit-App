/**
 * Brofit Design System Spacing, Radii & Component Sizing Tokens.
 *
 * Spacing scale: 8, 16, 24, 32 (plus 0).
 * Radii: >= 16px chips/tiles, 24pt iOS / 20dp Android cards, 9999px pill buttons/progress/tabs.
 */
export const spacing = {
  0: 0,
  2: 8,
  4: 16,
  6: 24,
  8: 32,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radii = {
  none: 0,
  sm: 8,
  chip: 16,
  tile: 20,
  'card-android': 20,
  'card-ios': 24,
  md: 16,
  lg: 20,
  xl: 24,
  pill: 9999,
  full: 9999,
} as const;

export const componentSizes = {
  button: 56,
  'button-lg': 60,
  progress: 8,
  'progress-lg': 10,
  'tabbar-ios': 96,
  'tabbar-android': 80,
  'tab-pill': 48,
  chip: 32,
  'chart-area': 160,
  'chart-bar-min': 8,
  'chart-bar-width': 24,
} as const;

export const floatingNavbar = {
  bottomOffset: 12,
  horizontalMargin: 16,
  innerPadding: 8,
  pillHeight: 48,
  contentClearance: 120,
} as const;

export const iconSize = {
  sm: 16,
  md: 22,
  lg: 24,
} as const;

export const touchTarget = {
  min: 44,
  comfortable: 48,
} as const;

export type Spacing = typeof spacing;
export type Radii = typeof radii;
export type ComponentSizes = typeof componentSizes;
export type FloatingNavbarTokens = typeof floatingNavbar;
export type IconSize = typeof iconSize;
