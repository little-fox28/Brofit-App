# Brofit Project Global Rules

## Environment & Monorepo
- **OS:** Windows 11 Native (PowerShell). All CLI commands and scripts must be 100% Windows-compatible.
- **Stack:** `pnpm` + `Turborepo` monorepo (`apps/mobile`, `apps/api`, `packages/shared`, `packages/ui-tokens`).
- **Mobile Runtime:** Expo (New Architecture + Hermes). Must remain **100% Expo Go compatible** during Phase 1.

## Soft UI Visual Language (Mandatory)
- **Soft Elevation & Shadows (Light Mode):**
  - Never divide cards or sections with harsh `1px` solid borders. Separate surfaces using **soft, diffused shadows** and generous whitespace.
  - **Cards / Tiles:** Soft neutral diffused shadow (`boxShadow: '0px 10px 24px rgba(15, 23, 42, 0.06)'` or platform-matched soft elevation on Android + iOS).
  - **Active Tab Pill (Navbar Only):** Subtle tinted glow shadow using the primary color (`rgba(255, 45, 85, 0.28)`), creating a soft floating feel on the active navigation tab pill only. Standard action buttons (`Button`) remain flat and shadow-free.
- **Soft Depth (Dark Mode):**
  - Since dark shadows disappear on `#000000`, express Soft UI depth using **tonal layering** (`#000000` bg → `#1C1C1E` surface → `#2C2C2E` surface 2) combined with an ultra-subtle translucent inner highlight border (`rgba(255, 255, 255, 0.06)`).
- **Generous Shapes & Airy Spacing:**
  - Never use sharp corners. Minimum radius is `16px` for chips/tiles, `24pt` (iOS) / `20dp` (Android) for cards, and `9999px` (full pill) for buttons and progress bars.
  - Keep layouts airy: generous internal card padding (`16px`–`24px`) and breathing room (`16px`–`24px`) between stacked cards.
- **Tactile Soft Motion (Reanimated):**
  - Buttons, cards, and tab pills must have a gentle tactile press response: smooth scale down to `0.97` (`withSpring` or `200ms–300ms` ease-out) paired with `expo-haptics` light impact.
- **Strict Restraint:** Maintain zero gradients, zero emojis as icons, and max 3 accent colors per screen.
- **Typography (Native System Fonts + Apple HIG Scale):** Use **Native System Fonts** (`SF Pro` on iOS / `Roboto` on Android — let React Native default to the OS system font without loading custom UI font families). Follow a crisp Apple HIG weight & size hierarchy: Screen Large Titles `28px–32px` `font-bold` (700, tight `-0.5px` tracking — never ExtraBold/Black), Card Titles & Key Metrics `17px–19px` `font-semibold` (600), Body & List Row Labels `15px–16px` `font-normal` (400) or `font-medium` (500), Section Headers `12px–13px` `font-medium` (500) uppercase in secondary label color, Subtitles/Helper Captions `13px` `font-normal` (400) in secondary label color, and Buttons & Active Navbar Pill `15px–16px` `font-semibold` (600).

## Near-Native Performance Guardrails (Mandatory)
- **GPU-Only Animations (Zero Layout Thrashing):** Strictly animate ONLY GPU-accelerated properties (`transform`: `translateX`, `translateY`, `scale`, `scaleX`, and `opacity`) on the UI Thread via Reanimated `useSharedValue` + `useAnimatedStyle`. **FORBIDDEN:** Never animate `width`, `height`, `padding`, `margin`, or heavy `LinearTransition` layout shifts during high-frequency interactions.
- **UI-Thread Interactions:** Use `Gesture.Tap()` + `GestureDetector` from `react-native-gesture-handler` paired with Reanimated worklets (`scheduleOnRN` from `react-native-worklets` for JS callbacks and non-blocking async haptics) for tactile press feedback (`scale: 0.97`). Never drive press animations with React `useState` or read SharedValue `.value` on the JS thread.
- **Screen Freezing & Memoization:** Enable `enableFreeze(true)` from `react-native-screens` at app startup (`apps/mobile/src/app/_layout.tsx`), configure `<Tabs>` with `lazy: true` and `freezeOnBlur: true`, and wrap tab bar items and heavy list rows/cards in `React.memo` with stable callbacks.
- **Android Blur Optimization:** Use `BlurView` (`expo-blur`) on **iOS only** (`Platform.OS === 'ios'`, native `UIVisualEffectView`). On Android/Web, fall back to a high-performance semi-transparent Soft UI surface (`rgba` token) with subtle border and elevation to eliminate GPU overdraw lag.

## Strict Technical Guardrails
- **FORBIDDEN Libraries (Phase 1):** Do NOT install packages that break Expo Go (e.g., `react-native-mmkv`, `op-sqlite`, `react-native-health`, custom native Bluetooth/Camera modules).
- **Approved Core Stack:** `@expo/ui`, `nativewind`, `expo-router`, `expo-sqlite` + Drizzle ORM, `expo-sqlite/kv-store`, `zustand`, `@tanstack/react-query`, `@shopify/flash-list`, `expo-image`, `expo-blur`, `expo-symbols`, `react-native-reanimated`, `zod`.
- **Offline-First Rule:** Every workout/fitness database table MUST include `id` (UUID), `updated_at`, `deleted_at` (soft delete), and `sync_status` (`PENDING` | `SYNCED` | `FAILED`).
- **Code Quality:** TypeScript `strict: true`. Never use `any`. Favor explicit, low-magic, readable code over clever abstractions.
- **Living Architecture Docs:** Whenever the Solution Architect adds or modifies a SQLite/Drizzle table, `@brofit/shared` Zod schema, or NestJS API endpoint, they MUST automatically update the corresponding files and Mermaid diagrams in `docs/architecture/` in the same turn to keep documentation strictly in sync with the codebase.