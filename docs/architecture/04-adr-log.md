# 04. Architecture Decision Records (ADR Log)

> **Purpose:** Concise log of the foundational technical decisions governing the **Brofit** monorepo, derived from `.ai/roles/02-solution-architect.md`, `.ai/rules/brofit-global.md`, `.ai/specs/000–003 (v2)`, and the implemented codebase.

---

## ADR-001: Expo Go First (Phase 1) & Native-Safe Package Boundary

- **Status:** Accepted (Implemented)
- **Date:** Phase 1 Foundation

### Context
Brofit is developed natively on **Windows 11 (PowerShell)** without requiring local macOS/Xcode or Android Studio native build toolchains for day-to-day UI and domain iteration. At the same time, Phase 2 will require native device integrations (Apple HealthKit / Android Health Connect, background rest-timer Live Activities, and custom camera pipelines).

### Decision
1. **Strict Expo Go Compatibility in Phase 1:** Only install packages bundled with **Expo Go SDK 58** (New Architecture + Hermes), always via `npx expo install`. Strictly forbid custom native modules (`react-native-mmkv`, `op-sqlite`, `react-native-health`, VisionCamera, custom Bluetooth modules) during Phase 1.
2. **Use Expo Built-In Equivalents:** Replace `react-native-mmkv` with synchronous `expo-sqlite/kv-store`, use `expo-sqlite` + Drizzle ORM for relational data, and use `expo-image-picker` + `expo-image-manipulator` for InBody photo capture/compression.
3. **Hexagonal Ports & Adapters for Future Hardware (`apps/mobile/src/services/native/`):** Define explicit TypeScript ports (`IHealthService`, `IBackgroundTimerService`, `ICameraService`) bound to safe Expo Go fallback adapters (`expo-go.adapters.ts`), alongside pre-configured `app.config.ts` variants and `eas.json` build profiles (`development`, `preview`, `production`).

### Consequences
- **Positive:** Instant QR-code testing on physical iOS and Android devices from Windows 11 with zero native compile latency; seamless Phase 2 transition to EAS Development Builds by swapping adapter implementations in `src/services/native/index.tsx` without touching UI or domain code.
- **Trade-offs:** Native HealthKit sync and OS-level Live Activities remain mocked/fallback until Phase 2 EAS Dev Builds; synchronous `expo-sqlite/kv-store` is marginally slower than C++ MMKV in microbenchmarks, though imperceptible for preference and draft payloads.

---

## ADR-002: Offline-First SQLite + Metric-Only Storage Strategy

- **Status:** Accepted (Implemented)
- **Date:** Phase 1 Foundation (extended in Spec 002 & Spec 003 v2)

### Context
Strength training happens in basement gyms and locker rooms with unreliable or absent cellular reception. Users also toggle freely between metric (`kg`, `cm`, `L`) and imperial (`lbs`, `ft`, `oz`) units and may scan, edit, or delete historical InBody sheets out of chronological order.

### Decision
1. **SQLite as On-Device Source of Truth:** Persist all workout, catalog, profile, and InBody records locally in `expo-sqlite` (`brofit.db`, `WAL` + `foreign_keys = ON`) via Drizzle ORM. Every syncable table includes `id` (client UUID v4), `created_at`, `updated_at` (UTC epoch ms for deterministic Last-Write-Wins), `deleted_at` (soft-delete tombstone), and device-only `sync_status` (`PENDING` | `SYNCED` | `FAILED`).
2. **Explicit Two-Phase Sync Queue:** Use TanStack Query (`networkMode: 'offlineFirst'`, `onlineManager` wired to `expo-network`) to trigger explicit push-then-pull sync (`apps/mobile/src/features/sync/sync-queue.service.ts`) with Compare-And-Swap (`id` + `updatedAt`) acknowledgement rather than opaque background sync magic.
3. **Canonical Metric Storage Only:** Store every mass (`weight_kg`, `current_weight_kg`, `target_weight_kg`, `skeletal_muscle_mass_kg`, `body_fat_mass_kg`, `fat_control_kg`, `muscle_control_kg`), height (`height_cm`), and volume measurement strictly in metric units (`kg`, `cm`, `L`). Convert to imperial only at the UI boundary via pure functions in `@brofit/shared/domain/units.ts` and `@brofit/shared/domain/inbody.ts`, retaining 4 decimal places on `lbs → kg` input (`lbsToKg`) so round-tripping never drifts.
4. **Independent Weight Timestamp & Deterministic Reconciliation (`weight_updated_at`):** Track `user_profiles.weight_updated_at` separately from `updated_at` so editing non-weight profile fields never blocks newer InBody scans, historical scans never overwrite newer Profile weights (`shouldSyncInBodyWeightToProfile`), and editing or soft-deleting the latest InBody scan deterministically rolls back or preserves manual weight (`reconcileProfileWeightAfterInBodyMutation`).

### Consequences
- **Positive:** 100% of core logging, profile, settings, and InBody persistence/history works in Airplane Mode; switching units instantaneously re-renders the UI without running database migrations or accumulating rounding drift.
- **Trade-offs:** LWW resolves conflicts at the row level (not field-level CRDT merges); `user_profiles` and `inbody_records` server-side sync endpoints are deferred to Phase 2 (`[Planned]`).

---

## ADR-003: Apple HIG + Soft UI & Native System Fonts (`SF Pro` / `Roboto`)

- **Status:** Accepted (Implemented; supersedes Spec 001's original Montserrat-only typography)
- **Date:** Spec 001 → Spec 002 / `.ai/rules/brofit-global.md` refinement

### Context
Early Design System drafts (`001-design-system.md`) specified bundling `@expo-google-fonts/montserrat` across all text. During Profile & Settings polish (`002-profile-and-settings.md` and `.ai/rules/brofit-global.md`), adopting **Apple Human Interface Guidelines (HIG)** Inset Grouped Lists and optimizing cold-start/scroll performance highlighted that native system fonts deliver superior optical legibility (especially for Vietnamese diacritics and tabular metrics) and instant boot without blocking on font asset loading.

### Decision
1. **Native System Fonts:** Omit custom `fontFamily` overrides in `packages/ui-tokens/src/index.ts` (`tailwindTheme`) so React Native renders **SF Pro** on iOS and **Roboto** on Android with standard `400`/`500`/`600`/`700` weights and Apple HIG scale (`30px` Large Title, `18px` Card Title, `16px` Body, `12px–13px` Uppercase Section Header).
2. **Soft UI + Apple HIG Restraint:** Combine diffused Light-mode shadows (`softElevation.light.card`) and Dark-mode OLED tonal layering (`#000000` → `#1C1C1E` → `#2C2C2E` + `rgba(255,255,255,0.06)` border) with Apple HIG Inset Grouped geometry (`44pt+` touch targets, `0.5px` inset dividers, neutral segmented controls, zero gradients, zero emojis, flat shadow-free buttons, and max 1 primary pink element per viewport).
3. **Near-Native Motion & Rendering:** Enforce GPU-only Reanimated 4 animations (`transform`/`opacity`), UI-thread `Gesture.Tap()` + `scheduleOnRN`, `enableFreeze(true)` + `freezeOnBlur: true`, and iOS-only `BlurView` (solid translucent Soft UI fallback on Android).

### Consequences
- **Positive:** Eliminates font-loading flicker on startup, improves Vietnamese text rendering and numeric readability, avoids Android blur GPU overdraw, and yields consistent 60/120fps native feel across both platforms.
- **Trade-offs:** Slightly different visual typography between iOS (`SF Pro`) and Android (`Roboto`) by design.

---

## ADR-004: Human-in-the-Loop Extraction & Review Pipeline for InBody Sheets

- **Status:** Partially Superseded by **ADR-006** *(Human-in-the-Loop Review `inbody-review.tsx`, 14-field `@brofit/shared` Zod contracts, offline manual fallback, and atomic SQLite save remain active; Vision LLM backend retired by ADR-006)*
- **Date:** Spec 003

### Context & Retained Decisions
- **Retained:** Client-side `<= 1280px` JPEG `0.8` compression (`expo-image-manipulator`), mandatory Human-in-the-Loop Review (`inbody-review.tsx`) highlighting `null` and `'low'`-confidence fields (requiring only `measuredAt` and `weightKg` to save), offline manual-entry degradation (`resolveInBodyScanAvailability`), and single-transaction SQLite persistence (`expoDb.withTransactionAsync`).
- **Retired by ADR-006:** Cloud Vision LLM extraction providers and `AI_*` wire codes.

---

## ADR-005: 2-Step Local InBody Extraction Pipeline (CPU RapidOCR + Local Text LLM)

- **Status:** Superseded by **ADR-006**
- **Date:** Spec 003 Refactor (Intermediate)

### Context & Retirement
Introduced as an intermediate step to avoid 6GB GPU VRAM OOM from local Vision LLMs by pairing CPU `rapidocr-onnxruntime` with a small GPU text LLM fallback. Retired completely in **ADR-006** once deterministic 2D spatial/physics parsing + CPU `0°/90°/180°/270°` auto-orientation proved faster, hallucination-free, and 100% GPU-independent.

---

## ADR-006: 100% Pure OCR + Deterministic Spatial Parser & Spec 003 v2 Risk Hardening (Zero LLM / Zero VLM)

- **Status:** Accepted (`@brofit/shared` v2 Contracts & Port Locked in v2 Wave 2; Mobile UX & Backend/OCR Hardening in v2 Wave 3A/3B)
- **Date:** Spec 003 Pivot & Spec 003 v2 Hardening

### Context
Cloud and local LLM/VLM stages introduced API key management, GPU VRAM dependencies, latency spikes, and non-deterministic hallucination risks on structured InBody 270 / 270S sheets. Furthermore, a comprehensive v2 product & security audit (`.ai/specs/003-inbody-scan-v2.md`) identified concrete production edge cases: local gym wall-clock timezone drift (`R3.7`), duplicate sheet scans (`R5.1`), missing History edit/soft-delete weight rollback (`R5.3`), crash-vulnerable in-memory review drafts (`R5.4`), hardcoded English validation errors (`R4.5`), uncorroborated `'high'` OCR confidence & silent `PBF`/`BMI` physics contradictions (`R3.3`, `R7.4`), `180°` upside-down photos (`R1.6`), decompression-bomb DoS (`R6.3`), unbounded OCR worker concurrency (`R8.4`), and raw header PII exposure on diagnostic `/ocr` (`R6.2`).

### Decision
1. **100% Pure CPU OCR + Deterministic Spatial Parser (`services/ocr-local` + `apps/api`):**
   - Route `POST /api/v1/inbody/scan` strictly through `INBODY_OCR_EXTRACTOR` (`LocalOcrInBodyExtractor`) making **1 local HTTP call** to `POST ${OCR_SERVICE_URL}/extract` (`CPUExecutionProvider`, `0 MB` GPU VRAM, zero LLM/VLM code or env vars).
   - Emit Pure-OCR wire error codes (`400 INVALID_REQUEST`, `422 INVALID_INBODY_IMAGE`, `503 OCR_UNAVAILABLE`, `504 OCR_TIMEOUT`).
2. **Wall-Clock Timezone Accuracy (`timezoneOffsetMinutes`):**
   - Accept optional `timezoneOffsetMinutes` (`-840..840`, JS `Date.prototype.getTimezoneOffset()` semantics) on `InBodyScanRequestSchema` and `normalizeInBodyDateString` / `parseInBodyMeasuredAtMs` so local gym timestamps (`24. 12. 2025 07:42` in `UTC+7` = `-420`) normalize to exact UTC (`2025-12-24T00:42:00.000Z`) without double-shifting strings that already carry `Z` or `[+-]HH:MM`.
3. **Parser Accuracy, Confidence & Security Hardening (`services/ocr-local`):**
   - Enforce `PIL.Image.MAX_IMAGE_PIXELS = 16_000_000`, `asyncio.Semaphore(MAX_CONCURRENT_OCR)` (default `2`), zero disk/log image retention, and disable diagnostic `POST /ocr` (`403`/`404`) in production unless `ENABLE_DIAGNOSTIC_OCR=true`.
   - Support full `0°`/`90°`/`180°`/`270°` auto-orientation, cap uncorroborated single-section numeric confidence at `'medium'`, downgrade & warn on single-candidate `PBF`/`BMI` physics contradictions or multi-section divergence `> 0.5`, warn on `< 600px` images and non-270/270S InBody models, and reject competitor brands (`ACCUNIQ`, `TANITA`, `EVOLT`, `OMRON`).
4. **Offline-First Lifecycle, Duplicate Guard & Crash Recovery (`@brofit/shared` + `apps/mobile`):**
   - Detect duplicate scans within `±60s` AND `±0.1 kg` (`findDuplicateInBodyRecord` with `1e-6` float epsilon, ignoring soft-deleted rows) for **Replace Existing / Save as New / Cancel** UX.
   - Support InBody History viewing, editing, and soft-deleting with deterministic Profile weight rollback (`reconcileProfileWeightAfterInBodyMutation` — never wiping manual Profile weight to `null`).
   - Persist Review drafts to `expo-sqlite/kv-store` (`INBODY_REVIEW_DRAFT_STORAGE_KEY = 'brofit:inbody-review-draft:v2'`, `inbodyReviewDraftSchema`) and return typed `InBodyReviewValidationErrorCode` values for full VI/EN localization.

### Consequences
- **Positive:** `$0` cloud AI cost, `0 MB` GPU VRAM, zero hallucination by construction, accurate same-day chronological weight ordering across timezones, crash-resilient review UX, bounded server RAM/CPU under concurrent uploads, and zero raw PII leakage in production.
- **Trade-offs:** Non-270/270S InBody templates or heavily damaged paper sheets rely on partial extraction (`null` + `'low'` confidence) completed by the user on the Human-in-the-Loop Review screen (`inbody-review.tsx`); JWT authentication and cloud sync of `inbody_records` remain scheduled for Phase 2 (`AC-10`).
