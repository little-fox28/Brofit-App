# Spec 001: Brofit Design System Foundation & Floating Glass `Navbar`

## 1. Feature Overview
Establish the unified **Brofit Design System** across **iOS** and **Android** (100% **Expo Go** compatible), featuring **Montserrat-only** typography, Light/Dark CSS variable tokens (`packages/ui-tokens` + NativeWind), **Soft UI Visual Language**, Core UI Components, and a floating glass 4-tab **`Navbar`** (`Home`, `Workout`, `Progress`, `Profile`) with a single sliding & expanding pink pill driven by `react-native-reanimated` and `expo-blur`.

## 2. Functional Requirements (FN)

### FN-01: Typography (`Montserrat` Exclusively)
- Use **Montserrat** across the entire app (no other font family permitted):
  - **Display (`font-display`):** `Montserrat_800ExtraBold` (`headline`: `64`, `title`: `40`, `timer`: `64`, uppercase).
  - **Text (`Montserrat`):** `Regular` (`400`), `Medium` (`500`), `SemiBold` (`600`), `Bold` (`700`), `ExtraBold` (`800`) for body (`16`), button (`18` bold), and caption (`13` bold uppercase secondary label).
- Load all 5 weights via subpath imports (`@expo-google-fonts/montserrat/*`) to minimize bundle size.

### FN-02: Light / Dark Color Tokens & Soft UI Elevation
- Light mode: background `#F2F2F7`, surface `#FFFFFF`, surface-2 `#E5E5EA`, label `#000000`, secondary `#6E6E73`, primary `#FF2D55` (`on`: `#FFFFFF`).
- Dark mode: background `#000000`, surface `#1C1C1E`, surface-2 `#2C2C2E`, label `#FFFFFF`, secondary `#8E8E93`, primary `#FF375F` (`on`: `#000000`).
- Activity accents (category tags & charts only, never buttons): Move, Strength, Completed, Recovery, Hydration, Sleep, Achievements.
- Soft UI Elevation: diffused shadows without harsh `1px` borders in Light mode; tonal layering + subtle translucent border in Dark mode; tinted pink glow on primary controls and active pill; `0.97` Reanimated spring press scale + `expo-haptics`.

### FN-03: Spacing, Radii & Floating `Navbar` Clearance
- Spacing scale: `8`, `16`, `24`, `32`.
- Radii: chips/tiles `16–20`, cards `24pt` iOS / `20dp` Android, buttons/progress/navbar pills `9999`.
- Floating navbar metrics exported via `floatingNavbar` in `@brofit/ui-tokens` (`bottomOffset: 12`, `horizontalMargin: 16`, `innerPadding: 8`, `pillHeight: 48`, `contentClearance: 104`).
- All `(tabs)` screens apply bottom padding (`insets.bottom + floatingNavbar.contentClearance`) so scrollable or centered content is never obscured behind the floating glass bar.

### FN-04: Floating Glass Sliding Pill `Navbar` (`apps/mobile/src/components/navigation/navbar.tsx`)
- 4 tabs: `Home`, `Workout`, `Progress`, `Profile`.
- Floating fully-rounded pill (`position: 'absolute'`, `bottom: insets.bottom + 12`, `left/right: 16`) using `BlurView` (`expo-blur`, adaptive Light/Dark tint), subtle translucent border (`rgba(255,255,255,0.14)` Dark / `rgba(0,0,0,0.08)` Light), and diffused elevation.
- Inactive tabs show only outline platform icons (SF Symbols iOS / Material Symbols Android via `expo-symbols`) in secondary label color.
- Measure each tab's `{ x, width }` via `onLayout` and slide a single background `Animated.View` pink pill (`translateX` + `width` via `useSharedValue` + `withSpring`) between tabs.
- Reveal the active bold Montserrat label (`#FFFFFF` Light / `#000000` Dark) with Reanimated `FadeIn`/`FadeOut` and light haptic feedback (`expo-haptics`).

## 3. Non-Functional Requirements (NFN)
- 100% Expo Go SDK 58 compatible (New Architecture + Hermes).
- Zero hard-coded colors or arbitrary sizes in UI code; strictly consume `@brofit/ui-tokens`.
- TypeScript `strict: true`, zero `any`, zero emojis as icons, zero gradients.
- All Windows 11 PowerShell checks (`build`, `typecheck`, `lint`, `test`, `test:e2e`, Android Metro export) pass cleanly.
