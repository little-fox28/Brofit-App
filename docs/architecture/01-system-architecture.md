# 01. System Architecture

> **Scope:** Technical architecture of the **Brofit** monorepo grounded in the current codebase (`apps/mobile`, `apps/api`, `packages/shared`, `packages/ui-tokens`, `.ai/rules/brofit-global.md`, and `.ai/specs/000–003`). Components specified in `.ai/specs/` that are not yet implemented in source code are explicitly labeled **`[Planned]`**.

---

## 1. Monorepo Topology & Dependency Boundaries

Brofit uses a **`pnpm` (`v12.30.1`) + `Turborepo` (`v2.11.17`)** monorepo running natively on **Windows 11 (PowerShell)** with TypeScript `strict: true` (`~6.0.3`) and zero `any` types.

```text
Brofit/
├── apps/
│   ├── mobile/          # @brofit/mobile — Expo SDK 58 (RN 0.88.2, React 19.3, Expo Router, NativeWind v4)
│   └── api/             # @brofit/api    — NestJS 12 (Express, Drizzle ORM + PostgreSQL, StandardSchemaValidationPipe)
├── packages/
│   ├── shared/          # @brofit/shared    — Zod v4 schemas, DTOs, sync contracts, pure fitness & unit domain logic
│   └── ui-tokens/       # @brofit/ui-tokens — Light/Dark semantic tokens, CSS vars, Soft UI shadows, Apple HIG type scale
├── docs/architecture/   # Architecture documentation & ADRs
├── scripts/             # Windows 11 environment diagnostics (setup-windows.ps1)
├── docker-compose.yml   # Local PostgreSQL 17 & Redis 7 containers (backend services only)
├── pnpm-workspace.yaml  # Workspace globs & nodeLinker: hoisted (Metro compatibility on Windows)
└── turbo.json           # Build, typecheck, lint, test, dev task graph
```

### Package Dependency Graph

```mermaid
flowchart TD
    Mobile["@brofit/mobile (apps/mobile)\nExpo SDK 58 + Hermes + Expo Router"]
    Api["@brofit/api (apps/api)\nNestJS 12 + Drizzle ORM (pg)"]
    Shared["@brofit/shared (packages/shared)\nZod v4 Schemas + Pure Domain Logic"]
    Tokens["@brofit/ui-tokens (packages/ui-tokens)\nSemantic Colors + Shadows + Typography"]

    Mobile --> Shared
    Mobile --> Tokens
    Api --> Shared
```

### Strict Dependency Boundaries

| Workspace | Allowed Internal Dependencies | Responsibility & Boundary Rules |
| :--- | :--- | :--- |
| **`@brofit/shared`** (`packages/shared`) | None (`zod` only) | Pure TypeScript + Zod v4 schemas, DTO types, sync contracts, fitness formulas (Volume, 1RM, RPE), metric/imperial unit converters, and InBody pure validation/workflow helpers. **Zero** React Native, DOM, or NestJS imports. |
| **`@brofit/ui-tokens`** (`packages/ui-tokens`) | None (plain TS data only) | Single Source of Truth for Light/Dark semantic colors, RGB CSS variables (`themeCssVariables`), `tailwindTheme`, Soft UI elevation tokens (`softElevation`), motion tokens (`motionTokens`), Apple HIG typography scale, and floating navbar clearance (`floatingNavbar`). **Zero** platform runtime imports. |
| **`@brofit/mobile`** (`apps/mobile`) | `@brofit/shared`, `@brofit/ui-tokens` | Offline-first Expo client (`Expo Go` Phase 1). Owns on-device SQLite (`brofit.db`), `expo-sqlite/kv-store`, Zustand stores, TanStack Query cache, Expo Router navigation, and hardware Ports & Adapters (`src/services/native/`). Never imports from `apps/api`. |
| **`@brofit/api`** (`apps/api`) | `@brofit/shared` | NestJS 12 REST API (`/api/v1`). Validates all inputs directly via NestJS 12 `StandardSchemaValidationPipe` using `@brofit/shared` Zod v4 schemas. Owns PostgreSQL persistence (`Drizzle ORM`), Sync Push/Pull endpoints, and `[Planned]` Vision LLM orchestration. Never imports from `apps/mobile` or `@brofit/ui-tokens`. |

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Device["Mobile Device — @brofit/mobile (Expo Go + RN New Arch + Hermes)"]
        UI["UI Layer (Expo Router + NativeWind v4 + Reanimated 4)\nTabs: Home, Workout, Progress, Profile + Stack: Settings, InBody Review [Planned]"]
        Providers["Root Providers (apps/mobile/src/providers/app-providers.tsx)\nGestureHandler -> SafeArea -> i18n -> Theme -> ErrorBoundary -> QueryClient -> NativeServices -> Toast"]
        Zustand["Zustand + Persist\nusePreferencesStore & useActiveWorkoutStore"]
        TQ["TanStack Query (networkMode: offlineFirst)\nonlineManager wired to expo-network"]
        Repos["Repositories & Services\nexercises, programs, workout-logger, profile, sync-queue, inbody [Planned]"]
        Ports["Native Service Ports (src/services/native/)\nIHealthService, IBackgroundTimerService, ICameraService (Expo Go Adapters)"]
        Media["Media Capture & Resize (Expo Go)\nexpo-image-picker + expo-image-manipulator [Planned UI flow]"]

        subgraph LocalStore["On-Device Local Storage (100% Offline)"]
            SQLite["expo-sqlite + Drizzle ORM (brofit.db, WAL mode)\n8 tables: exercises, programs, program_exercises, workout_sessions,\nworkout_sets, user_profiles, inbody_records, sync_meta"]
            KV["expo-sqlite/kv-store (Synchronous JSI on iOS/Android)\nbrofit:app-preferences:v1 | brofit:active-workout-draft:v1"]
        end

        UI --> Providers
        UI --> Zustand
        UI --> TQ
        UI --> Media
        Zustand <--> KV
        TQ <--> Repos
        Repos <--> SQLite
        Repos --> Ports
    end

    subgraph Backend["Backend — @brofit/api (NestJS 12 on Node.js + Express)"]
        Pipe["StandardSchemaValidationPipe (@brofit/shared Zod v4)\nGlobal Prefix: /api/v1"]
        HealthCtrl["AppController\nGET /api/v1/health"]
        SyncCtrl["SyncController & SyncService\nPOST /api/v1/sync/push | GET /api/v1/sync/pull"]
        SyncStore["ISyncStore Port\nPostgresDrizzleSyncStore | InMemorySyncStore"]
        InBodyCtrl["InBodyController & InBodyService [Planned]\nPOST /api/v1/inbody/scan (TDD spec exists)"]
        VisionPort["InBodyVisionProvider Port [Planned]"]

        Pipe --> HealthCtrl
        Pipe --> SyncCtrl
        SyncCtrl --> SyncStore
        Pipe --> InBodyCtrl
        InBodyCtrl --> VisionPort
    end

    subgraph Infra["Local / Cloud Infrastructure (Docker Compose locally)"]
        PG[("PostgreSQL 17 (Drizzle ORM)\n5 synced workout/catalog tables\nuser_profiles & inbody_records [Planned]")]
        Redis[("Redis 7 [Planned Consumer]\nProvisioned in docker-compose.yml")]
    end

    subgraph ExternalAI["External AI Services [Planned]"]
        VisionLLM["Vision LLM Provider [Planned]\nStructured Output -> InBodyExtractionSchema (14 metrics)"]
    end

    Repos -- "HTTPS JSON (Explicit Push/Pull Sync)" --> Pipe
    Media -- "POST /api/v1/inbody/scan (Base64 JPEG <= 1280px) [Planned]" --> Pipe
    SyncStore <--> PG
    VisionPort -- "Image + Structured Output Schema [Planned]" --> VisionLLM
```

### Current Implementation vs. Planned Status

| Subsystem | Current Status | Source of Truth |
| :--- | :--- | :--- |
| Monorepo (`pnpm`, `Turborepo`, Windows 11 Metro) | **Implemented** | `pnpm-workspace.yaml`, `turbo.json`, `apps/mobile/metro.config.js` |
| Design System (`@brofit/ui-tokens`, Soft UI, NativeWind CSS Vars) | **Implemented** | `packages/ui-tokens/src/*`, `apps/mobile/global.css`, `apps/mobile/src/components/ui/*` |
| Navigation (`(tabs)` floating glass `Navbar` + `/settings` stack) | **Implemented** | `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/(tabs)/_layout.tsx` |
| Offline SQLite (`brofit.db`, 8 tables incl. `user_profiles`, `inbody_records`) | **Implemented** | `apps/mobile/src/db/schema.ts`, `apps/mobile/drizzle/0000–0002` |
| Preferences (`kv-store`), i18n (`vi`/`en`), Profile & Settings screens | **Implemented** | `apps/mobile/src/lib/preferences/`, `apps/mobile/src/lib/i18n/`, `apps/mobile/src/features/profile/`, `apps/mobile/src/features/settings/` |
| Explicit Sync Queue (5 workout/catalog tables ↔ NestJS + Postgres) | **Implemented** | `apps/mobile/src/features/sync/sync-queue.service.ts`, `apps/api/src/sync/*` |
| InBody Shared Schemas, Date Parser & Pure Workflow Logic | **Implemented** | `packages/shared/src/schemas/inbody.ts`, `packages/shared/src/domain/inbody.ts` |
| InBody Backend Endpoint (`POST /api/v1/inbody/scan` + Vision LLM) | **`[Planned]`** (TDD spec written) | `apps/api/src/inbody/inbody.controller.spec.ts`, `.ai/specs/003-inbody-scan.md` |
| InBody Mobile Capture Flow, Review Screen & Atomic Sync Repo | **`[Planned]`** (packages & SQLite table ready) | `.ai/specs/003-inbody-scan.md` (`apps/mobile/src/app/inbody-review.tsx` `[Planned]`) |
| Server Sync for `user_profiles` & `inbody_records` + Auth + Redis | **`[Planned]`** (Phase 2) | `.ai/specs/000-global-foundation.md`, `docker-compose.yml` |

---

## 3. Core Technical Guardrails

### 3.1 Windows 11 Native Compatibility
- **Hoisted `node_modules`:** Both `pnpm-workspace.yaml` (`nodeLinker: hoisted`) and `.npmrc` (`node-linker=hoisted`) enforce a flat layout so Metro Bundler on Windows never fails on deep pnpm symlink chains.
- **POSIX Globs & Metro Paths:** `apps/mobile/metro.config.js` passes `'./global.css'` (forward slashes) to `withNativeWind`, watches the monorepo root (`watchFolders`), and enables `.sql` inline bundling via `babel-plugin-inline-import`. `apps/mobile/tailwind.config.js` uses forward-slash POSIX globs (`'./src/**/*.{js,jsx,ts,tsx}'`).
- **Native Runtime + Docker Services Only:** Node.js, Expo Metro, and NestJS run natively in Windows 11 PowerShell; `docker-compose.yml` is strictly for stateful local services (`postgres:17-alpine`, `redis:7-alpine`).

### 3.2 Phase 1 "Expo Go First, EAS Ready" Compatibility
- **100% Expo Go Safe Dependencies:** Phase 1 installs only packages bundled with Expo Go SDK 58 (`expo-router`, `expo-sqlite`, `expo-sqlite/kv-store`, `expo-image`, `expo-image-picker`, `expo-image-manipulator`, `expo-blur`, `expo-haptics`, `expo-localization`, `expo-network`, `expo-splash-screen`, `expo-symbols`, `expo-system-ui`, `@expo/ui`, `nativewind`, `react-native-reanimated`, `react-native-gesture-handler`, `@shopify/flash-list`).
- **Strictly Forbidden in Phase 1:** No custom native modules that break Expo Go (`react-native-mmkv`, `op-sqlite`, `react-native-health`, custom VisionCamera/Bluetooth native modules).
- **EAS Ready & Hexagonal Hardware Ports:** `apps/mobile/app.config.ts` supports `development` / `staging` / `production` variants via `APP_ENV`, `apps/mobile/eas.json` defines `development`, `preview`, and `production` profiles, and `apps/mobile/src/services/native/ports.ts` isolates `IHealthService`, `IBackgroundTimerService`, and `ICameraService` behind swappable adapters.

### 3.3 Apple HIG + Soft UI Visual Language
- **Native System Fonts:** Mobile omits custom font-family overrides in `packages/ui-tokens/src/index.ts`, rendering native **SF Pro (iOS)** and **Roboto (Android)** with Apple HIG hierarchy (`30px` Bold Large Title, `18px` SemiBold Card Titles/Metrics, `16px` Regular/Medium Body, `12px–13px` Uppercase Section Headers).
- **Soft Elevation vs. Tonal Layering:** Light Mode separates surfaces with diffused shadows (`0px 10px 24px rgba(15, 23, 42, 0.06)`) and zero harsh `1px` borders; Dark Mode uses OLED `#000000` → `#1C1C1E` → `#2C2C2E` tonal layering with `rgba(255, 255, 255, 0.06)` hairline highlights.
- **Strict Restraint & Contrast:** Zero gradients, zero emojis as icons (`PlatformIcon` uses `expo-symbols` / Material icons), maximum 1 primary pink CTA (`#FF2D55` Light with `#FFFFFF` text; `#FF375F` Dark with `#000000` text) per viewport, neutral Apple HIG segmented controls, flat shadow-free buttons, and tinted pink glow reserved strictly for the floating `Navbar` active pill.
- **Inset Grouped Lists & Clearance:** Minimum `44pt` (`min-h-[48px]`) touch targets, `0.5px` inset hairline dividers, and `insets.bottom + floatingNavbar.contentClearance` (`104px`) bottom padding on tab screens.

### 3.4 Near-Native Performance Guardrails
- **GPU-Only Animations:** Reanimated 4 animations strictly mutate `transform` (`translateX`, `translateY`, `scale`, `scaleX`) and `opacity` via `useSharedValue` + `useAnimatedStyle` on the UI thread; animating `width`, `height`, `padding`, or `margin` during high-frequency interactions is forbidden.
- **UI-Thread Gestures:** Interactive cards, buttons, and tabs use `Gesture.Tap()` + `GestureDetector` (`react-native-gesture-handler`) with worklet springs (`scale: 0.97` / `0.98`) and `scheduleOnRN` (`react-native-worklets`) for JS callbacks and non-blocking `expo-haptics`.
- **Screen Freezing & Memoization:** `enableFreeze(true)` (`react-native-screens`) is executed at module top in `apps/mobile/src/app/_layout.tsx`; `<Tabs>` sets `lazy: true` and `freezeOnBlur: true`; interactive components and tab items use `React.memo` with stable callbacks.
- **Android Blur Optimization:** `BlurView` (`expo-blur`) renders on **iOS only** (`Platform.OS === 'ios'`); Android/Web fall back to `softElevation[theme].floatingNavAndroid` (semi-transparent surface without GPU blur overdraw).
