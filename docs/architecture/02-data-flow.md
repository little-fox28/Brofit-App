# 02. Data Flow & State Management

> **Scope:** Explicit, low-magic state ownership and end-to-end data flow diagrams across **Zustand (`expo-sqlite/kv-store`)**, **SQLite (`Drizzle ORM`)**, **TanStack Query**, and **NestJS**. Components not yet implemented in code are labeled **`[Planned]`**.

---

## 1. State & Persistence Matrix

Brofit intentionally avoids "magic" sync frameworks or monolithic global stores. Every piece of state has a single authoritative owner:

| Layer | Technology & Backing Store | Authoritative Data Owned | Durability & Sync Scope | Code Location |
| :--- | :--- | :--- | :--- | :--- |
| **Device-Local Preferences** | **Zustand + `persist`** backed by `expo-sqlite/kv-store` (`Storage.getItemSync` on native, async on Web) | `theme` (`system`/`light`/`dark`), `language` (`vi`/`en`), `hasManualLanguage`, `weightUnit` (`kg`/`lbs`), `heightUnit` (`cm`/`ft`), `waterUnit` (`L`/`oz`), `defaultRestTimerSec`, `hapticsEnabled` | Offline persistent (`brofit:app-preferences:v1`). **Never synced** in Phase 1. | `apps/mobile/src/lib/preferences/preferences.store.ts`, `apps/mobile/src/lib/storage/sqlite-kv.ts` |
| **Ephemeral Active Workout Draft** | **Zustand + `persist`** backed by `expo-sqlite/kv-store` | In-progress workout session (`ActiveWorkoutDraft`: blocks, sets in canonical `weightKg`, reps, RPE, completion timestamps) + `autoRestTimer` | RAM-first for instant typing; auto-persisted to `kv-store` (`brofit:active-workout-draft:v1`) for crash recovery. Committed atomically to SQLite on finish, then cleared. | `apps/mobile/src/features/workout-logger/store/active-workout.store.ts` |
| **On-Device Relational Source of Truth** | **SQLite (`expo-sqlite`) + Drizzle ORM** (`brofit.db`, `WAL` + `foreign_keys = ON`) | `exercises`, `programs`, `program_exercises`, `workout_sessions`, `workout_sets`, `user_profiles`, `inbody_records`, and device-only `sync_meta` (`device_id`, `last_pull_server_time`) | Offline-first relational truth. Every domain row carries `id`, `created_at`, `updated_at`, `deleted_at`, `sync_status` (`PENDING` / `SYNCED` / `FAILED`). | `apps/mobile/src/db/schema.ts`, `apps/mobile/src/db/client.ts`, `apps/mobile/src/features/*/*.repository.ts` |
| **Async Query & Mutation Cache** | **TanStack Query v5** (`networkMode: 'offlineFirst'`, `onlineManager` wired to `expo-network`) | Cached views of SQLite repositories (`exercises`, `programs`, `workoutHistory`, `syncSummary`, `profile`, `inbodyRecords`) + explicit mutations for SQLite writes, Push/Pull Sync, and `[Planned]` `POST /api/v1/inbody/scan` | In-memory query cache (`staleTime: 30s`, `gcTime: 30m`; `profile` uses `staleTime: Infinity` invalidated on write). | `apps/mobile/src/lib/query-client.ts`, `apps/mobile/src/features/*/use-*.ts` |
| **Server Persistence & AI Gateway** | **NestJS 12 + Drizzle ORM (`pg`)** + `ISyncStore` (`PostgresDrizzleSyncStore` / `InMemorySyncStore`) | Replicated workout/catalog rows (`exercises`, `programs`, `program_exercises`, `workout_sessions`, `workout_sets`) with `server_received_at` watermark; stateless Vision LLM proxy `[Planned]` | Cloud source of truth for multi-device Last-Write-Wins (`updatedAt`) sync. `user_profiles` & `inbody_records` server tables are `[Planned]` (Phase 2). | `apps/api/src/sync/*`, `apps/api/src/db/schema.ts`, `apps/api/src/inbody/*` `[Planned]` |

---

## 2. Core Data Flow Sequences

### Flow 1: App Bootstrapping (Zero-Flash Cold Start)

Illustrates the exact synchronous and asynchronous startup sequence in `apps/mobile/src/app/_layout.tsx`, `src/lib/i18n/index.ts`, `src/providers/app-providers.tsx`, `src/providers/theme-provider.tsx`, and `src/db/client.ts`.

```mermaid
sequenceDiagram
    autonumber
    participant OS as "iOS / Android Runtime"
    participant Layout as "src/app/_layout.tsx"
    participant KV as "expo-sqlite/kv-store (Sync JSI)"
    participant I18n as "src/lib/i18n/index.ts"
    participant Prefs as "usePreferencesStore (Zustand)"
    participant Theme as "ThemeProvider + NativeWind"
    participant DB as "useDatabaseInit (brofit.db)"
    participant Tabs as "Expo Router Stack / Tabs"

    OS->>Layout: Load entry module
    Layout->>Layout: Import global.css & enableFreeze(true)
    Layout->>OS: SplashScreen.preventAutoHideAsync()
    Layout->>I18n: Side-effect import @/lib/i18n (once)
    I18n->>KV: readKvJsonSync("brofit:app-preferences:v1")
    KV-->>I18n: Persisted JSON (or null on first launch)
    I18n->>I18n: parseUserPreferences() + expo-localization fallback
    I18n->>I18n: i18n.init(initAsync: false) synchronously
    I18n->>Prefs: Subscribe to language changes

    Layout->>Theme: Mount AppProviders -> ThemeProvider
    Prefs->>KV: Synchronous Zustand persist hydration
    KV-->>Prefs: Validated UserPreferences (Zod safeParse)
    Theme->>OS: Appearance.getColorScheme() + change listener
    Theme->>Theme: Resolve light/dark + apply vars(themeCssVariables)
    Theme->>OS: SystemUI.setBackgroundColorAsync(bg) & StatusBar style

    Layout->>DB: useDatabaseInit()
    DB->>DB: openDatabaseSync("brofit.db") + PRAGMA WAL & FK
    DB->>DB: useMigrations(db, migrations 0000..0002)
    DB->>DB: seedStarterCatalogIfEmpty() + seedDefaultProfileIfEmpty()
    DB-->>Layout: status = "READY" (or "ERROR" fallback card)

    Layout->>OS: SplashScreen.hideAsync()
    Layout->>Tabs: Render Stack -> (tabs) with lazy & freezeOnBlur
```

---

### Flow 2: Offline-First Profile & Settings Mutation (Metric Base + Runtime Conversion)

Illustrates how **Settings** changes (`usePreferencesStore`) update unit rendering instantaneously without touching SQLite, while **Profile** edits convert user input from the active display unit (`kg`/`lbs`, `cm`/`ft`) back into canonical metric (`kg`, `cm`) before persisting to SQLite with `sync_status = 'PENDING'`.

```mermaid
sequenceDiagram
    autonumber
    participant User as "User"
    participant SettingsUI as "SettingsScreen (/settings)"
    participant Prefs as "usePreferencesStore"
    participant KV as "expo-sqlite/kv-store"
    participant ProfileUI as "ProfileScreen (/(tabs)/profile)"
    participant Shared as "@brofit/shared (units + profileSchema)"
    participant TQ as "TanStack Query (queryKeys.profile)"
    participant Repo as "profile.repository.ts"
    participant SQLite as "expo-sqlite (user_profiles)"

    rect rgb(245, 247, 250)
        Note over User,ProfileUI: A. Settings Toggle (e.g. Weight Unit kg -> lbs, Theme, Language)
        User->>SettingsUI: Select weightUnit = "lbs" (or theme / language)
        SettingsUI->>Prefs: setWeightUnit("lbs")
        Prefs->>KV: Storage.setItemSync("brofit:app-preferences:v1", json)
        Prefs-->>ProfileUI: Reactive selector re-render (< 50ms)
        ProfileUI->>Shared: formatWeight(profile.currentWeightKg, "lbs", language)
        Shared-->>ProfileUI: Formatted display string (stored kg untouched)
    end

    rect rgb(245, 250, 245)
        Note over User,SQLite: B. Profile Body Metrics Edit (Offline-First Metric Write)
        User->>ProfileUI: Tap Body Metrics card, input "165" (while unit = "lbs") & Save
        ProfileUI->>Shared: parseWeightInput("165", "lbs") -> lbsToKg (4-decimal precision)
        Shared-->>ProfileUI: canonicalKg = 74.8427
        ProfileUI->>TQ: updateProfileMutation.mutate({ currentWeightKg: 74.8427 })
        TQ->>Repo: updateUserProfile(patch)
        Repo->>Shared: userProfileFieldsSchema.parse(mergedFields)
        Shared-->>Repo: Validated metric fields
        Repo->>SQLite: UPDATE user_profiles SET current_weight_kg=?, updated_at=?, sync_status='PENDING'
        Note right of SQLite: Setting weight_updated_at on weight edit only [Planned for Spec 003]
        SQLite-->>Repo: Updated UserProfileRow
        Repo-->>TQ: Return updated row
        TQ->>TQ: setQueryData(queryKeys.profile) & invalidateQueries
        TQ-->>ProfileUI: Render updated metrics + haptic & toast feedback
    end
```

---

### Flow 3: InBody Sheet Scan Flow (`[Planned]` End-to-End Orchestration)

Illustrates the Spec 003 InBody Scan pipeline. Shared contracts (`@brofit/shared/schemas/inbody.ts`, `@brofit/shared/domain/inbody.ts`), Expo Go media packages (`expo-image-picker`, `expo-image-manipulator`, `expo-network`), and the SQLite schema (`inbody_records` + `user_profiles.weight_updated_at`) are **already implemented**; the UI screen (`inbody-review.tsx`), mobile InBody repository/hook, and NestJS `POST /api/v1/inbody/scan` runtime controller/service are **`[Planned]`** (backed by the existing TDD spec at `apps/api/src/inbody/inbody.controller.spec.ts`).

```mermaid
sequenceDiagram
    autonumber
    participant User as "User"
    participant ProfileUI as "ProfileScreen [Planned button]"
    participant Net as "expo-network + resolveInBodyScanAvailability"
    participant Media as "expo-image-picker + expo-image-manipulator"
    participant TQ as "TanStack Query useMutation [Planned]"
    participant API as "NestJS POST /api/v1/inbody/scan [Planned]"
    participant LLM as "Vision LLM Provider [Planned]"
    participant ReviewUI as "inbody-review.tsx [Planned]"
    participant Shared as "@brofit/shared (inbody domain)"
    participant SQLite as "expo-sqlite (brofit.db)"

    User->>ProfileUI: Tap "Scan InBody" on BODY METRICS header
    ProfileUI->>Net: Check connectivity (isOnline)
    alt Device is Offline
        Net-->>ProfileUI: mode = "manual_fallback" (OFFLINE)
        ProfileUI->>User: Show Toast + "Enter Manually" -> open empty Review form
    else Device is Online
        ProfileUI->>User: Open Native Action Sheet (Take Photo / Choose from Library / Cancel)
        User->>Media: Capture or select InBody 270 / 270S photo
        Media->>Shared: computeInBodyResizeTarget(width, height, 1280)
        Shared-->>Media: Longest-edge resize target (90-deg rotation safe, no upscale)
        Media->>Media: Compress JPEG (quality 0.8) & encode base64

        Media->>TQ: mutate({ imageBase64, mimeType }, { signal: AbortController })
        TQ->>API: POST /api/v1/inbody/scan (JSON limit 6mb [Planned])
        API->>API: StandardSchemaValidationPipe (InBodyScanRequestSchema)
        API->>LLM: Send image + Structured Output prompt (EN 270 / VI 270S)
        LLM-->>API: Raw 14 metrics + confidence map + warnings
        API->>Shared: normalizeInBodyDateString() & InBodyExtractionSchema.parse()
        alt Unreadable / Non-InBody / All 14 Null
            API-->>TQ: HTTP 422 INVALID_INBODY_IMAGE (or 503/504)
            TQ->>Shared: mapInBodyScanError(err) -> allowRetake / allowManualEntry
            TQ-->>ProfileUI: Prompt Retake or Enter Manually
        else Valid Extraction (Full or Partial)
            API-->>TQ: HTTP 200 InBodyExtractionDto (14 fields + confidence)
            TQ->>ReviewUI: Navigate to /inbody-review with extraction payload
        end
    end

    ReviewUI->>Shared: evaluateInBodyExtraction() & convertInBodyMetricsToDisplay(weightUnit)
    Shared-->>ReviewUI: Highlight null / low-confidence fields + unit-converted inputs
    User->>ReviewUI: Review, correct any fields, tap "Save"
    ReviewUI->>Shared: parseInBodyReviewFormToMetric(form, weightUnit)
    Shared-->>ReviewUI: Validated canonical metric InBodyRecordInput (measuredAt + weightKg required)

    ReviewUI->>SQLite: Begin expoDb.withTransactionAsync() [Planned repo]
    SQLite->>SQLite: INSERT INTO inbody_records (...14 metrics, sync_status='PENDING')
    SQLite->>SQLite: Query MAX(measured_at) & user_profiles.weight_updated_at
    ReviewUI->>Shared: buildProfileWeightSyncPatch(incoming, latestRecord, profileWeightUpdatedAt)
    alt Incoming measuredAt >= latestKnownMs
        Shared-->>ReviewUI: Patch { currentWeightKg, weightUpdatedAt }
        SQLite->>SQLite: UPDATE user_profiles SET current_weight_kg=?, weight_updated_at=?, sync_status='PENDING'
    else Historical scan older than latest known weight
        Shared-->>ReviewUI: null (skip Profile weight overwrite)
    end
    SQLite-->>ReviewUI: Commit transaction
    ReviewUI->>TQ: Invalidate queryKeys.inbodyRecords & queryKeys.profile
    ReviewUI-->>ProfileUI: Return to Profile with refreshed Body Metrics
```
