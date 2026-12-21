# Spec 000: Brofit Global Foundation

## 1. Feature Overview
Establish the core global infrastructure for the **Brofit** mobile application (`apps/mobile`) and shared contract (`packages/shared`, `packages/ui-tokens`) before implementing any fitness features. This foundation guarantees consistent Light/Dark theming, **Montserrat-only** typography, bilingual localization (VI/EN), measurement unit conversion, offline-first SQLite bootstrapping, network-aware state providers, error resilience, and a temporary Dev Sandbox screen to verify everything on Expo Go.

## 2. Functional Requirements (FN)
1. **System Theme & System UI:**
   - Support three theme modes: `system` (default), `light`, and `dark`.
   - Sync with NativeWind theme tokens (`packages/ui-tokens`) and native system appearance (`userInterfaceStyle: "automatic"`).
   - Dynamically update the StatusBar style (light/dark icons) and root background color (`expo-system-ui`) to prevent white flashes on dark mode launch.
2. **Global Fonts & Splash Screen:**
   - Preload `Montserrat` (Regular, Medium, SemiBold, Bold, ExtraBold) via `expo-font` + `@expo-google-fonts/montserrat` subpath imports.
   - Keep `expo-splash-screen` visible until fonts, preferences hydration, and SQLite migrations complete, then hide smoothly.
3. **Localization (i18n) & Formatting:**
   - Support Vietnamese (`vi`) and English (`en`) using `expo-localization`, `i18next`, and `react-i18next`.
   - On first launch, auto-detect device locale (fallback to `en` if neither `vi` nor `en`). Allow manual switching at runtime without restarting the app.
   - Provide shared `Intl`-based formatting helpers (numbers, calories, dates) respecting the active locale.
4. **Global Measurement Units:**
   - Support global preferences for weight (`kg` | `lbs`), height (`cm` | `ft`), and water (`L` | `oz`).
   - Provide pure conversion utilities in `@brofit/shared` (e.g., `kg <-> lbs`, `L <-> oz`) so all screens and Volume/1RM formulas stay consistent.
5. **Offline-First Database & Root Providers:**
   - Initialize `expo-sqlite` + **Drizzle ORM** at app startup with bundled SQL migrations (`babel-plugin-inline-import` + `metro.config.js` `.sql` support) and a base schema health check.
   - Wrap `app/_layout.tsx` with: `GestureHandlerRootView` → `SafeAreaProvider` → `GlobalErrorBoundary` → `QueryClientProvider` (TanStack Query with `onlineManager` network listener) → `ToastProvider`.
6. **Global Feedback & Resilience:**
   - Provide a `GlobalErrorBoundary` that catches unexpected runtime crashes and renders a clean recovery screen (with a "Reload App" action) using design tokens.
   - Provide a global Toast notification helper and a Haptics wrapper (`expo-haptics` light/medium/success feedback, safely no-op on unsupported devices).
7. **Environment Validation:**
   - Validate public environment variables (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_APP_ENV`: `dev` | `staging` | `prod`) at startup using Zod, failing fast with a clear message if invalid.
8. **4-Tab Shell, Floating Glass `Navbar` & Dev Sandbox (in Profile tab):**
   - Initialize the 4-tab structure in `apps/mobile/src/app/(tabs)/`: `index.tsx` (Home placeholder), `workout.tsx` (Workout placeholder), `progress.tsx` (Progress placeholder), and `profile.tsx` (Profile).
   - Build a custom floating glass **`Navbar`** (`apps/mobile/src/components/navigation/navbar.tsx`) using `expo-blur`, `react-native-reanimated` (`useSharedValue` + `withSpring` sliding background pill + `FadeIn`/`FadeOut` label), and `expo-haptics` (100% Expo Go compatible): icon-only when inactive (SF Symbols iOS / Material Symbols Android via `expo-symbols`), single sliding pink pill (`#FF2D55` Light / `#FF375F` Dark) with icon + bold Montserrat label (`#FFFFFF` Light / `#000000` Dark) on the active tab, floating at `insets.bottom + 12` with `16px` horizontal margin and screen bottom clearance.
   - Host the full **Dev Sandbox** inside `profile.tsx` (Theme `system` / `light` / `dark`, Language `vi` / `en`, Units `kg`/`lbs`, `cm`/`ft`, `L`/`oz`, Toast + Haptic trigger, Error Boundary crash/recovery test, SQLite `READY` status, Montserrat font verification, and Soft UI Core Components preview).
   - Wrap all screens in `SafeAreaView` so content never overlaps the Status Bar, and enforce **Soft UI Visual Language** (`.ai/rules/brofit-global.md`).

## 3. Non-Functional Requirements (NFN)
- **100% Expo Go Compatible (Phase 1):** Use ONLY Expo Go-supported packages (`expo-sqlite`, `expo-localization`, `expo-font`, `expo-splash-screen`, `expo-system-ui`, `expo-haptics`, `react-native-gesture-handler`, `react-native-safe-area-context`). No custom native modules.
- **Windows 11 Native Safe:** All scripts, Babel/Metro configs, and Drizzle commands must execute cleanly in Windows 11 PowerShell (`pnpm` with `node-linker=hoisted`).
- **Startup Performance:** Splash screen must dismiss promptly once fonts and local SQLite migrations finish; no blocking network requests on app boot.
- **Design System Discipline:** Zero hard-coded hex colors or font names in UI; strictly reference `packages/ui-tokens` (Light bg `#F2F2F7`, Dark bg `#000000`, Primary pink `#FF2D55` / `#FF375F`, Montserrat only).
- **Type Safety:** TypeScript `strict: true`, zero `any` types across all packages.

## 4. Data & State Contract
- **Shared Schemas (`packages/shared`):**
  - `UserPreferencesSchema` (Zod):
    - `theme`: `'system' | 'light' | 'dark'` (default: `'system'`)
    - `language`: `'vi' | 'en'` (default: detected device locale)
    - `weightUnit`: `'kg' | 'lbs'` (default: `'kg'`)
    - `heightUnit`: `'cm' | 'ft'` (default: `'cm'`)
    - `waterUnit`: `'L' | 'oz'` (default: `'L'`)
- **Persistent Client State (`apps/mobile`):**
  - `usePreferencesStore` (Zustand + `persist` middleware backed by `expo-sqlite/kv-store`) stores and rehydrates `UserPreferences` synchronously/immediately on launch.
- **Offline SQLite (`apps/mobile/src/db`):**
  - Configured with Drizzle ORM (`drizzle.config.ts` with `dialect: 'sqlite'`, `driver: 'expo'`).
  - Include an initial metadata/health table or base audit columns helper (`id` UUID, `updated_at`, `deleted_at`, `sync_status`) ready for feature tables.
- **Server State:**
  - `QueryClient` configured with offline-friendly defaults (`networkMode: 'offlineFirst'`, reasonable retry/staleTime).

## 5. Edge Cases
- **Unsupported Device Locale:** If device language is e.g. Japanese (`ja`), default cleanly to `en` without crashing `i18next`.
- **Cold Restart Persistence:** Closing Expo Go completely and reopening must restore the user's manually selected Theme, Language, and Units from `expo-sqlite/kv-store`.
- **Missing `.env` File:** Missing `EXPO_PUBLIC_API_URL` in local dev should either fall back safely to a documented dev default or throw a readable Zod validation error (never silent `undefined` fetches).
- **SQLite Migration Error:** If a local migration fails, display a clear error state instead of hanging indefinitely on the Splash Screen.
- **Haptics on Unsupported Hardware:** Calling haptic feedback on emulators or devices without haptic engines must fail silently without throwing exceptions.

## 6. Acceptance Criteria (AC)
- [ ] App boots cleanly on **Expo Go** (Windows 11 PowerShell `pnpm dev`) with zero Metro or symlink errors.
- [ ] All 4 tabs (`index`, `workout`, `progress`, `profile`) render with `SafeAreaView`, bottom clearance, and the floating glass sliding pill `Navbar` (`expo-blur` + Reanimated `translateX`/`width` + `FadeIn`/`FadeOut`, `expo-haptics`, SF/Material Symbols — zero emojis).
- [ ] All Core Components, Dev Sandbox cards, and floating glass `Navbar` strictly follow **Soft UI Visual Language** (diffused shadows without harsh `1px` borders in Light mode, tonal layering + subtle translucent highlight in Dark mode, tinted pink glow on primary CTA/active pill, `0.97` Reanimated spring press feedback).
- [ ] `Montserrat` weights (Regular, Medium, SemiBold, Bold, ExtraBold) render visibly inside `profile.tsx` Dev Sandbox with no font-flicker on startup.
- [ ] Switching Theme (`system` / `light` / `dark`) updates background, surface, text colors, and StatusBar immediately, and persists after force-closing and reopening the app.
- [ ] Switching Language (`vi` / `en`) translates all labels on the Dev Sandbox screen immediately and persists across restarts.
- [ ] Switching Weight Unit (`kg` / `lbs`) updates displayed sample weight using `@brofit/shared` conversion helpers and persists across restarts.
- [ ] Drizzle ORM + `expo-sqlite` initializes and reports migration status `READY` on startup.
- [ ] Triggering Toast, Haptics, and the Error Boundary recovery flow works without crashing Expo Go.
- [ ] `tsc --noEmit` passes across the entire monorepo (`apps/mobile`, `apps/api`, `packages/shared`, `packages/ui-tokens`) with zero `any` types.