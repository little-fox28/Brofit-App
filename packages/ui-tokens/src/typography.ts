/**
 * Brofit Design System Typography Tokens — Native System Fonts & Apple HIG Type Scale.
 *
 * Mobile omits custom `fontFamily` overrides so React Native defaults directly to the native
 * OS system font (`SF Pro` on iOS, `Roboto` on Android) with authentic optical sizing and weights.
 */
export const fontFamily = {
  sans: [
    'System',
    '-apple-system',
    'BlinkMacSystemFont',
    'Roboto',
    'Helvetica Neue',
    'sans-serif',
  ],
  mono: ['Menlo', 'monospace'],
} as const;

export const fontSize = {
  // Apple HIG Large Title ("Profile"): 28px–32px, bold (700), tight -0.5px tracking
  title: ['30px', { lineHeight: '36px', letterSpacing: '-0.5px' }],
  // Large hero workout / timer figures (bold 700, never ExtraBold/Black)
  headline: ['40px', { lineHeight: '46px', letterSpacing: '-0.8px' }],
  timer: ['40px', { lineHeight: '46px', letterSpacing: '-0.8px' }],
  metric: ['26px', { lineHeight: '32px', letterSpacing: '-0.4px' }],
  // Card Titles & Key Metrics ("Brofit Athlete", "175 cm"): 17px–19px, semibold (600)
  'card-title': ['18px', { lineHeight: '24px', letterSpacing: '-0.2px' }],
  // Buttons & Active Navbar Pill: 15px–16px, semibold (600)
  button: ['16px', { lineHeight: '20px', letterSpacing: '-0.2px' }],
  subhead: ['15px', { lineHeight: '20px', letterSpacing: '-0.15px' }],
  // Body & List Row Labels ("Experience Level"): 15px–16px, regular (400) / medium (500)
  body: ['16px', { lineHeight: '22px' }],
  // Subtitles / Helper Captions: 13px, regular (400)
  caption: ['13px', { lineHeight: '18px' }],
  // Section Headers ("BODY METRICS"): 12px–13px, medium (500), uppercase
  section: ['12px', { lineHeight: '16px', letterSpacing: '0.4px' }],
  // Standard Tailwind utility scale aligned to Apple HIG
  xs: ['12px', { lineHeight: '16px' }],
  sm: ['14px', { lineHeight: '20px' }],
  base: ['16px', { lineHeight: '22px' }],
  lg: ['18px', { lineHeight: '24px', letterSpacing: '-0.2px' }],
  xl: ['20px', { lineHeight: '26px', letterSpacing: '-0.3px' }],
  '2xl': ['24px', { lineHeight: '30px', letterSpacing: '-0.4px' }],
  '3xl': ['30px', { lineHeight: '36px', letterSpacing: '-0.5px' }],
} as const;

export const fontWeight = {
  normal: '400',
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export const letterSpacing = {
  tighter: '-0.8px',
  tight: '-0.5px',
  snug: '-0.2px',
  normal: '0px',
  wide: '0.4px',
} as const;

export type FontFamily = typeof fontFamily;
export type FontSize = typeof fontSize;
export type FontWeight = typeof fontWeight;
export type LetterSpacing = typeof letterSpacing;
