# 02. Data Flow & State Management

> **Scope:** Explicit, low-magic state ownership and end-to-end data flow diagrams across **Zustand (`expo-sqlite/kv-store`)**, **SQLite (`Drizzle ORM`)**, **TanStack Query**, **NestJS**, and the **100% Pure OCR + Deterministic Spatial InBody Microservice** (`services/ocr-local` — **Zero LLM / Zero VLM**), updated for **Spec 003 v2**. Components undergoing Wave 3A/3B v2 hardening are annotated **`[v2 Wave 3A]`** / **`[v2 Wave 3B]`**, and Phase 2 roadmap items as **`[Planned]`**.

---

## 1. State & Persistence Matrix

Brofit intentionally avoids "magic" sync frameworks or monolithic global stores. Every piece of state has a single authoritative owner:

| Layer | Technology & Backing Store | Authoritative Data Owned | Durability & Sync Scope | Code Location |
| :--- | :--- | :--- | :--- | :--- |
| **Device-Local Preferences** | **Zustand + `persist`** backed by `expo-sqlite/kv-store` (`Storage.getItemSync` on native, async on Web) | `theme` (`system`/`light`/`dark`), `language` (`vi`/`en`), `hasManualLanguage`, `weightUnit` (`kg`/`lbs`), `heightUnit` (`cm`/`ft`), `waterUnit` (`L`/`oz`), `defaultRestTimerSec`, `hapticsEnabled` | Offline persistent (`brofit:app-preferences:v1`). **Never synced** in Phase 1. | `apps/mobile/src/lib/preferences/preferences.store.ts`, `apps/mobile/src/lib/storage/sqlite-kv.ts` |
| **Crash-Safe Active Workout & InBody Review Drafts** | **Zustand + `persist`** backed by `expo-sqlite/kv-store` | In-progress workout session (`ActiveWorkoutDraft` in canonical `weightKg`) and InBody Review draft (`InBodyReviewDraft` validated by `inbodyReviewDraftSchema` `[v2 Wave 3A]`) | Persisted to `brofit:active-workout-draft:v1` & `brofit:inbody-review-draft:v2` for OS-kill/crash recovery; cleared atomically on Save or explicit Discard. | `apps/mobile/src/features/workout-logger/store/active-workout.store.ts`, `apps/mobile/src/features/inbody/inbody-draft.store.ts` |
| **On-Device Relational Source of Truth** | **SQLite (`expo-sqlite`) + Drizzle ORM** (`brofit.db`, `WAL` + `foreign_keys = ON`) | `exercises`, `programs`, `program_exercises`, `workout_sessions`, `workout_sets`, `user_profiles`, `inbody_records`, and device-only `sync_meta` (`device_id`, `last_pull_server_time`) | Offline-first relational truth. Every domain row carries `id`, `created_at`, `updated_at`, `deleted_at`, `sync_status` (`PENDING` / `SYNCED` / `FAILED`). | `apps/mobile/src/db/schema.ts`, `apps/mobile/src/db/client.ts`, `apps/mobile/src/features/*/*.repository.ts` |
| **Async Query & Mutation Cache** | **TanStack Query v5** (`networkMode: 'offlineFirst'`, `onlineManager` wired to `expo-network`) | Cached views of SQLite repositories (`exercises`, `programs`, `workoutHistory`, `syncSummary`, `profile`, `inbodyRecords`) + explicit mutations for SQLite writes, Push/Pull Sync, and `POST /api/v1/inbody/scan` (`95s` client hard timeout + `AbortController`) | In-memory query cache (`staleTime: 30s`, `gcTime: 30m`; `profile` uses `staleTime: Infinity` invalidated on write). | `apps/mobile/src/lib/query-client.ts`, `apps/mobile/src/features/*/use-*.ts` |
| **Server Persistence & Pure-OCR Gateway** | **NestJS 12 + Drizzle ORM (`pg`)** + `ISyncStore` + `InBodyOcrExtractor` (`LocalOcrInBodyExtractor`) → `services/ocr-local` | Replicated workout/catalog rows (`exercises`, `programs`, `program_exercises`, `workout_sessions`, `workout_sets`) with `server_received_at` watermark; stateless single-hop Pure-OCR proxy (`60s` timeout) to CPU `services/ocr-local` (`POST /extract`) | Cloud source of truth for multi-device Last-Write-Wins (`updatedAt`) sync. `user_profiles` & `inbody_records` server sync tables are `[Planned]` (Phase 2). Zero LLM/VLM services. | `apps/api/src/sync/*`, `apps/api/src/db/schema.ts`, `apps/api/src/inbody/*`, `services/ocr-local/` |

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
        Repo->>SQLite: UPDATE user_profiles SET current_weight_kg=?, weight_updated_at=?, updated_at=?, sync_status='PENDING'
        SQLite-->>Repo: Updated UserProfileRow
        Repo-->>TQ: Return updated row
        TQ->>TQ: setQueryData(queryKeys.profile) & invalidateQueries
        TQ-->>ProfileUI: Render updated metrics + haptic & toast feedback
    end
```

---

### Flow 3: InBody Sheet Scan, Duplicate Guard & History Lifecycle (Spec 003 v2 — Pure OCR)

Illustrates the complete Spec 003 v2 lifecycle:
1. **Capture & Timezone-Aware Upload:** Mobile compresses the photo (`<= 1280px` JPEG `0.8`), attaches `timezoneOffsetMinutes: new Date().getTimezoneOffset()`, and posts to `POST /api/v1/inbody/scan`.
2. **Single-Hop Pure-OCR Extraction:** NestJS validates via `InBodyScanRequestSchema` and forwards once to `services/ocr-local` (`POST /extract`, guarded by `MAX_CONCURRENT_OCR=2` semaphore and `Image.MAX_IMAGE_PIXELS = 16_000_000`), returning Pure-OCR error codes (`400 INVALID_REQUEST`, `422 INVALID_INBODY_IMAGE`, `503 OCR_UNAVAILABLE`, `504 OCR_TIMEOUT`).
3. **Crash-Safe Review & Duplicate Detection:** `useInBodyDraftStore` persists in-progress edits to `kv-store` (`brofit:inbody-review-draft:v2`), localizes validation errors via `InBodyReviewValidationErrorCode`, checks `findDuplicateInBodyRecord` (`±60s` & `±0.1 kg`), and commits atomically to SQLite.
4. **History Edit & Soft-Delete Reconciliation:** Editing or soft-deleting a record in InBody History reconciles `user_profiles.currentWeightKg` & `weightUpdatedAt` deterministically via `reconcileProfileWeightAfterInBodyMutation`.

```mermaid
sequenceDiagram
    autonumber
    participant User as "User"
    participant ProfileUI as "ProfileScreen & InBodyHistory [v2 Wave 3A]"
    participant Media as "expo-image-picker & expo-image-manipulator"
    participant API as "NestJS POST /api/v1/inbody/scan (6mb JSON)"
    participant OCR as "services/ocr-local:8001 POST /extract (CPU RapidOCR)"
    participant ReviewUI as "inbody-review.tsx + kv-store Draft [v2 Wave 3A]"
    participant Shared as "@brofit/shared (inbody v2 contracts)"
    participant SQLite as "expo-sqlite (inbody_records & user_profiles)"

    User->>ProfileUI: Tap "Scan InBody" (framing tips + ref mutex)
    alt Device is Offline (resolveInBodyScanAvailability)
        ProfileUI->>User: Show Toast + "Enter Manually" -> open Review form
    else Device is Online
        User->>Media: Capture or select InBody 270 / 270S photo
        Media->>Media: computeInBodyResizeTarget(<= 1280px) + JPEG 0.8 + base64
        Media->>API: POST /api/v1/inbody/scan { imageBase64, mimeType, timezoneOffsetMinutes }
        API->>OCR: Single HTTP POST /extract (Semaphore<=2, 16MP cap, 60s timeout)
        OCR->>OCR: EXIF transpose -> CPU RapidOCR(use_cls=True) -> 0/90/180/270 auto-orient
        OCR->>OCR: 2-col XY-Cut + EN/VI + lbs->kg + physics/confidence cap + brand guard
        OCR-->>API: OcrExtractServiceResponse { isValidInBodySheet, extraction | reason }
        API->>Shared: normalizeInBodyDateString(raw, nowMs, timezoneOffsetMinutes) + InBodyExtractionSchema
        alt Invalid (< 20 chars / 0 metrics / competitor brand) or Upstream Error
            API-->>ProfileUI: 422 INVALID_INBODY_IMAGE | 503 OCR_UNAVAILABLE | 504 OCR_TIMEOUT
            ProfileUI->>Shared: mapInBodyScanError() -> Retake or Enter Manually
        else Valid Extraction (Full or Partial)
            API-->>ReviewUI: 200 InBodyExtractionDto -> persist draft to kv-store (v2)
        end
    end

    User->>ReviewUI: Edit highlighted null/low fields (dirty-discard guard active), tap "Save"
    ReviewUI->>Shared: parseInBodyReviewFormToMetric(form, weightUnit, nowMs, timezoneOffsetMinutes)
    alt Validation Fails
        Shared-->>ReviewUI: { ok: false, errorCode } -> localized VI/EN i18next message
    else Valid InBodyRecordInput
        ReviewUI->>SQLite: Query active inbody_records
        ReviewUI->>Shared: findDuplicateInBodyRecord(incoming, existingRecords, +-60s, +-0.1kg)
        opt Duplicate Found
            ReviewUI->>User: Prompt "Replace Existing" / "Save as New" / "Cancel"
        end
        ReviewUI->>SQLite: expoDb.withTransactionAsync() -> INSERT/UPDATE inbody_records + buildProfileWeightSyncPatch()
        ReviewUI->>ReviewUI: Clear kv-store draft & invalidate TanStack Query caches
    end

    opt History Edit or Soft-Delete [v2 Wave 3A]
        User->>ProfileUI: Edit or Soft-Delete record in InBody History
        ProfileUI->>Shared: reconcileProfileWeightAfterInBodyMutation(remainingRecords, affectedPreviousMs)
        ProfileUI->>SQLite: Atomic UPDATE inbody_records + conditional UPDATE user_profiles (or preserve_manual)
    end
```
