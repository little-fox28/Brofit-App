# 02. Data Flow & State Management

> **Scope:** Explicit, low-magic state ownership and end-to-end data flow diagrams across **Zustand (`expo-sqlite/kv-store`)**, **SQLite (`Drizzle ORM`)**, **TanStack Query**, **NestJS**, and the **2-Step Local InBody Extraction Pipeline** (CPU RapidOCR + Ollama `qwen2.5:3b`). Components still scheduled for Wave 3 implementation are labeled **`[Wave 3A]`** / **`[Wave 3B]`** / **`[Wave 3C]`**, and Phase 2 items as **`[Planned]`**.

---

## 1. State & Persistence Matrix

Brofit intentionally avoids "magic" sync frameworks or monolithic global stores. Every piece of state has a single authoritative owner:

| Layer | Technology & Backing Store | Authoritative Data Owned | Durability & Sync Scope | Code Location |
| :--- | :--- | :--- | :--- | :--- |
| **Device-Local Preferences** | **Zustand + `persist`** backed by `expo-sqlite/kv-store` (`Storage.getItemSync` on native, async on Web) | `theme` (`system`/`light`/`dark`), `language` (`vi`/`en`), `hasManualLanguage`, `weightUnit` (`kg`/`lbs`), `heightUnit` (`cm`/`ft`), `waterUnit` (`L`/`oz`), `defaultRestTimerSec`, `hapticsEnabled` | Offline persistent (`brofit:app-preferences:v1`). **Never synced** in Phase 1. | `apps/mobile/src/lib/preferences/preferences.store.ts`, `apps/mobile/src/lib/storage/sqlite-kv.ts` |
| **Ephemeral Active Workout Draft** | **Zustand + `persist`** backed by `expo-sqlite/kv-store` | In-progress workout session (`ActiveWorkoutDraft`: blocks, sets in canonical `weightKg`, reps, RPE, completion timestamps) + `autoRestTimer` | RAM-first for instant typing; auto-persisted to `kv-store` (`brofit:active-workout-draft:v1`) for crash recovery. Committed atomically to SQLite on finish, then cleared. | `apps/mobile/src/features/workout-logger/store/active-workout.store.ts` |
| **On-Device Relational Source of Truth** | **SQLite (`expo-sqlite`) + Drizzle ORM** (`brofit.db`, `WAL` + `foreign_keys = ON`) | `exercises`, `programs`, `program_exercises`, `workout_sessions`, `workout_sets`, `user_profiles`, `inbody_records`, and device-only `sync_meta` (`device_id`, `last_pull_server_time`) | Offline-first relational truth. Every domain row carries `id`, `created_at`, `updated_at`, `deleted_at`, `sync_status` (`PENDING` / `SYNCED` / `FAILED`). | `apps/mobile/src/db/schema.ts`, `apps/mobile/src/db/client.ts`, `apps/mobile/src/features/*/*.repository.ts` |
| **Async Query & Mutation Cache** | **TanStack Query v5** (`networkMode: 'offlineFirst'`, `onlineManager` wired to `expo-network`) | Cached views of SQLite repositories (`exercises`, `programs`, `workoutHistory`, `syncSummary`, `profile`, `inbodyRecords`) + explicit mutations for SQLite writes, Push/Pull Sync, and `POST /api/v1/inbody/scan` (`30000ms` timeout `[Wave 3C]`) | In-memory query cache (`staleTime: 30s`, `gcTime: 30m`; `profile` uses `staleTime: Infinity` invalidated on write). | `apps/mobile/src/lib/query-client.ts`, `apps/mobile/src/features/*/use-*.ts` |
| **Server Persistence & AI Gateway** | **NestJS 12 + Drizzle ORM (`pg`)** + `ISyncStore` (`PostgresDrizzleSyncStore` / `InMemorySyncStore`) + `InBodyExtractorProvider` | Replicated workout/catalog rows (`exercises`, `programs`, `program_exercises`, `workout_sessions`, `workout_sets`) with `server_received_at` watermark; stateless InBody extraction gateway (`gemini` prod / `local_2step` `[Wave 3A/3B]` local dev) | Cloud source of truth for multi-device Last-Write-Wins (`updatedAt`) sync. `user_profiles` & `inbody_records` server tables are `[Planned]` (Phase 2). | `apps/api/src/sync/*`, `apps/api/src/db/schema.ts`, `apps/api/src/inbody/*`, `services/ocr-local/` `[Wave 3A]` |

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

### Flow 3: InBody Sheet Scan Flow (Unified `InBodyExtractorProvider` — `local_2step` & `gemini`)

Illustrates the Spec 003 InBody Scan pipeline across **Mobile** (`apps/mobile/src/features/inbody/`, `inbody-review.tsx`, `30000ms` client timeout `[Wave 3C]`), **NestJS** (`POST /api/v1/inbody/scan`, `6mb` Express JSON limit, `InBodyController`, `InBodyService`), and the swappable `InBodyExtractorProvider` DI boundary (`INBODY_PROVIDER=local_2step` for GTX 1660 Ti local dev `[Wave 3A/3B]` vs. `INBODY_PROVIDER=gemini` for Production).

- **Local Dev (`INBODY_PROVIDER=local_2step` `[Wave 3A/3B]`):**
  1. **Step 1 (`POST http://localhost:8001/ocr`):** CPU-only `rapidocr-onnxruntime` (`services/ocr-local`, `0 MB` GPU VRAM) with `use_cls=True` for 90°/270° rotation and dynamic row-clustered `(y, x)` reading-order sorting.
  2. **Fail-Fast Gate (`< 20` trimmed chars):** Rejects blank/non-document photos immediately with `{ isValidInBodySheet: false }` → HTTP `422 INVALID_INBODY_IMAGE` without invoking Ollama.
  3. **Step 2 (`POST http://localhost:11434/api/chat`):** GPU text-only `qwen2.5:3b` (~2.2GB VRAM) with `stream: false`, `keep_alive: "30m"`, `options.temperature: 0`, and Structured Output `format` JSON Schema derived from `InBodyExtractionSchema`.
- **Production (`INBODY_PROVIDER=gemini`):** Single-step `GeminiInBodyVisionAdapter` calling Gemini 2.5 Flash Structured Output.

```mermaid
sequenceDiagram
    autonumber
    participant User as "User"
    participant ProfileUI as "ProfileScreen + useInBodyScanner"
    participant Media as "expo-image-picker & expo-image-manipulator"
    participant TQ as "TanStack Query (30000ms timeout + AbortController)"
    participant API as "NestJS POST /api/v1/inbody/scan (6mb JSON)"
    participant OCR as "services/ocr-local:8001 (CPU RapidOCR) [Wave 3A]"
    participant Ollama as "Ollama:11434 /api/chat (qwen2.5:3b) [Wave 3B]"
    participant Gemini as "Gemini 2.5 Flash (Production)"
    participant ReviewUI as "inbody-review.tsx (Human-in-the-Loop)"
    participant SQLite as "expo-sqlite (inbody_records & user_profiles)"

    User->>ProfileUI: Tap "Scan InBody" on BODY METRICS header
    alt Device is Offline (resolveInBodyScanAvailability)
        ProfileUI->>User: Show Toast + "Enter Manually" -> open empty Review form
    else Device is Online
        User->>Media: Capture or select InBody 270 / 270S photo
        Media->>Media: computeInBodyResizeTarget(<= 1280px longest edge) + JPEG 0.8 + base64
        Media->>TQ: mutate({ imageBase64, mimeType }, 30000ms AbortController)
        TQ->>API: POST /api/v1/inbody/scan (StandardSchemaValidationPipe)

        alt INBODY_PROVIDER = "local_2step" [Wave 3A/3B]
            API->>OCR: Step 1: POST /ocr (CPU RapidOCR, use_cls=True, (y, x) row sort)
            OCR-->>API: OcrServiceResponse { text, lines }
            alt Trimmed OCR text < 20 chars (Fail-Fast Gate)
                API-->>TQ: HTTP 422 INVALID_INBODY_IMAGE (Ollama skipped)
            else Trimmed OCR text >= 20 chars
                API->>Ollama: Step 2: POST /api/chat (qwen2.5:3b, keep_alive="30m", temp=0, format=JSON Schema)
                Ollama-->>API: Structured 14-metric JSON + confidence + warnings
            end
        else INBODY_PROVIDER = "gemini" (Production)
            API->>Gemini: generateContent (inline_data + responseSchema, temp=0)
            Gemini-->>API: Structured 14-metric JSON + confidence + warnings
        end

        API->>API: normalizeInBodyDateString() + evaluateInBodyExtraction() + InBodyExtractionSchema.safeParse()
        alt Unreadable / 14-Null / Timeout / Provider Failure
            API-->>TQ: HTTP 422 INVALID_INBODY_IMAGE | 504 AI_TIMEOUT | 503 AI_SERVICE_UNAVAILABLE
            TQ-->>ProfileUI: mapInBodyScanError() -> prompt Retake or Enter Manually
        else Valid Extraction (Full or Partial)
            API-->>TQ: HTTP 200 InBodyExtractionDto (14 metrics + confidence)
            TQ->>ReviewUI: Navigate to /inbody-review with extraction payload
        end
    end

    ReviewUI->>ReviewUI: evaluateInBodyExtraction() & convertInBodyMetricsToDisplay(weightUnit)
    User->>ReviewUI: Review highlighted null/low fields, edit if needed, tap "Save"
    ReviewUI->>ReviewUI: parseInBodyReviewFormToMetric(form, weightUnit) -> InBodyRecordInput

    ReviewUI->>SQLite: Begin expoDb.withTransactionAsync()
    SQLite->>SQLite: INSERT INTO inbody_records (...14 metrics, sync_status='PENDING')
    SQLite->>SQLite: Query MAX(measured_at) & user_profiles.weight_updated_at
    opt incomingMeasuredAtMs >= max(latestRecordMs, profile.weightUpdatedAt)
        SQLite->>SQLite: UPDATE user_profiles SET current_weight_kg=?, weight_updated_at=?, sync_status='PENDING'
    end
    SQLite-->>ReviewUI: Commit transaction & invalidate queryKeys.inbodyRecords + queryKeys.profile
    ReviewUI-->>ProfileUI: Return to Profile with refreshed Body Metrics
```
