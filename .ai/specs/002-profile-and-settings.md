# Spec 002: Profile & Settings (Phase 1 MVP — Apple HIG Standard)

## 1. Feature Overview
Replace the temporary Dev Sandbox inside the Profile tab with a production-ready **Profile** screen and a dedicated **Settings** sub-screen (`Profile → Settings`). The UI must strictly adhere to **Apple Human Interface Guidelines (HIG)** (Inset Grouped Lists, native navigation hierarchy, semantic typography, restrained accent usage, and 44pt+ touch targets) while preserving Brofit's **Soft UI** tokens and 100% **Expo Go** compatibility.

## 2. Functional Requirements (FN)

### Screen A: Profile Tab (`apps/mobile/app/(tabs)/profile.tsx`)
1. **Navigation Header (Apple HIG Large Title):**
   - Display a clean top header with Large Title `"Profile"` on the left and a circular `44x44pt` **Settings** icon button (`gearshape` SF Symbol / `settings` Material Icon) on the top-right.
   - Tapping the Settings button pushes to `/settings` (hiding the bottom floating `Navbar`).
2. **Identity Card (Inset Grouped Surface):**
   - Display user avatar (or clean initials circle), display name, and a subtle goal pill tag (e.g., `Body Recomposition`).
   - Include a compact secondary action (`Edit`) to update display name and primary fitness goal.
3. **Body Metrics Section (Inset Grouped Card):**
   - Section header outside the card: `BODY METRICS` (13pt uppercase, secondary label).
   - 3-column clean stat layout inside a single Soft UI surface card:
     - **Height** (formatted in `cm` or `ft` per global unit preference).
     - **Current Weight** (formatted in `kg` or `lbs`).
     - **Target Weight** (formatted in `kg` or `lbs`).
   - Tapping the card opens a clean modal/sheet to edit these values and persist offline.
4. **Training Profile Section (Inset Grouped Card):**
   - Section header outside the card: `TRAINING PROFILE`.
   - Standard iOS-style rows (label left, secondary value + chevron `>` right) separated by hairline inset dividers:
     - **Experience Level:** `Beginner` | `Intermediate` | `Advanced`
     - **Weekly Target:** e.g., `4 days / week • 60 min`
     - **Equipment:** `Commercial Gym` | `Home Gym` | `Bodyweight`

### Screen B: Settings Sub-Screen (`apps/mobile/app/settings.tsx`)
Uses native stack navigation with standard iOS Back button (`< Profile`) and centered title `"Settings"`. All groups use **Apple HIG Inset Grouped Lists** (section title outside the card, concise rows inside, optional short footer note below the card):

1. **Group 1 — Workout Preferences:**
   - **Default Rest Timer:** Row showing current value (`60s` / `90s` / `120s`) with chevron `>` or native picker.
   - **Timer Sound & Haptics:** Row with native Switch (`@expo/ui` / RN `Switch` tinted `#FF2D55` light / `#FF375F` dark).
2. **Group 2 — App Preferences:**
   - **Appearance (Theme):** Native-style segmented control or selection row (`System` | `Light` | `Dark`).
   - **Language:** Selection row (`Tiếng Việt` | `English`) with immediate runtime switch.
   - **Measurement Units:** Clean rows (NOT stacked bright pink pills) for:
     - Weight (`kg` / `lbs`)
     - Height (`cm` / `ft`)
     - Water (`L` / `oz`)
     - *Rule:* Use Apple-style neutral segmented controls (white elevated thumb on light gray track in Light mode; `#636366` thumb on `#1C1C1E` track in Dark mode) — **NEVER** bright pink fills for multiple segmented controls.
3. **Group 3 — Offline Data & Sync:**
   - **Database Status:** Read-only row displaying `SQLite Offline` and status badge (`READY` / `SYNCED` in semantic green `#34C759` / `#30D158`).
   - **Sync Now:** Subtle row action or single primary pill button (triggers sync queue / mock feedback in Phase 1).
4. **Footer:** Centered caption displaying app version (`Brofit v1.0.0`).

## 3. Non-Functional Requirements (NFN) — Apple HIG Compliance
- **Color Restraint & Contrast (Strict):**
  - Maximum **1 primary pink element** visible per viewport.
  - Text on Light Primary (`#FF2D55`) MUST be `#FFFFFF` (Bold). Text on Dark Primary (`#FF375F`) MUST be `#000000` (Bold).
  - Segmented controls must follow iOS HIG neutral styling (elevated surface thumb with soft shadow, black/white text) instead of solid pink pills.
- **Inset Grouped List Geometry:**
  - Horizontal screen margin: `16px`.
  - Section headers sit **outside** the card (`marginLeft: 16`, `marginBottom: 8`, 13pt uppercase, secondary color).
  - Every interactive row has minimum height `44pt` (`min-h-[48px]`), `16px` horizontal padding, and `0.5px` inset hairline separators (`rgba(60,60,67,0.12)` Light / `rgba(255,255,255,0.12)` Dark).
- **Safe Area & Scroll Clearance:**
  - `Profile` ScrollView MUST include `contentContainerStyle={{ paddingBottom: 120 }}` (or dynamic `navbarHeight + insets.bottom + 24`) so the bottom content is never clipped by the floating `Navbar`.
- **Platform Native Feel & Expo Go Compatibility:**
  - Use `@expo/ui` primitives where supported in Expo Go, `Montserrat` exclusively, `expo-haptics` light impact on toggles/selections, and `react-native-reanimated` GPU-only press feedback (`scale: 0.98`).

## 4. Data & State Contract
- **Shared Schemas (`packages/shared`):**
  - Extend `UserPreferencesSchema` with `defaultRestTimerSec: z.number().default(90)` and `hapticsEnabled: z.boolean().default(true)`.
  - Add `UserProfileSchema`: `displayName`, `goal`, `heightCm`, `currentWeightKg`, `targetWeightKg`, `experienceLevel`, `weeklyTargetDays`, `sessionDurationMin`, `equipment`.
- **Persistence (`apps/mobile`):**
  - Store `UserPreferences` in `usePreferencesStore` (Zustand + `expo-sqlite/kv-store`).
  - Store `UserProfile` in `expo-sqlite` via Drizzle ORM (with `id`, `updated_at`, `deleted_at`, `sync_status`) so it is offline-first and ready to sync with NestJS.

## 5. Edge Cases
- **Unit Conversion Display:** Base values are always stored in metric (`kg`, `cm`, `L`); switching units in Settings immediately converts displayed Body Metrics on the Profile tab without mutating stored base values.
- **Long Display Names / Translations:** Vietnamese labels (e.g., *"Thời gian nghỉ mặc định"*) must never wrap awkwardly or overlap right-aligned values/switches.
- **Cold Restart:** All Profile edits and Settings toggles persist across force-closing and reopening Expo Go.

## 6. Acceptance Criteria (AC)
- [ ] Profile tab displays Identity, Body Metrics, and Training Profile in clean Apple HIG Inset Grouped cards with a top-right Settings gear button.
- [ ] Tapping the Settings gear button pushes smoothly to the Settings screen without the bottom Navbar.
- [ ] Zero stacked bright-pink segmented controls; all segmented controls use neutral iOS HIG styling with high contrast.
- [ ] Text on pink primary elements uses `#FFFFFF` in Light Mode and `#000000` in Dark Mode.
- [ ] All interactive rows meet the minimum `44pt` touch target and use `0.5px` inset dividers.
- [ ] Bottom content on Profile scrolls cleanly above the floating Navbar with zero clipping.
- [ ] All edits (Profile metrics, Theme, Language, Units, Rest Timer, Haptics) persist offline after app restart.
- [ ] `tsc --noEmit` passes with zero errors and 100% Expo Go compatibility.