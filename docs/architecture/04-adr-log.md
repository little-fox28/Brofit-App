# 04. Architecture Decision Records (ADR Log)

> **Purpose:** Concise log of the foundational technical decisions governing the **Brofit** monorepo, derived from `.ai/roles/02-solution-architect.md`, `.ai/rules/brofit-global.md`, `.ai/specs/000–003`, and the implemented codebase.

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
- **Trade-offs:** Native HealthKit sync and OS-level Live Activities remain mocked/fallback until Phase 2 EAS Dev Builds; synchronous `expo-sqlite/kv-store` is marginally slower than C++ MMKV in microbenchmarks, though imperceptible for preference and workout-draft payloads.

---

## ADR-002: Offline-First SQLite + Metric-Only Storage Strategy

- **Status:** Accepted (Implemented)
- **Date:** Phase 1 Foundation (extended in Spec 002 & Spec 003)

### Context
Strength training happens in basement gyms and locker rooms with unreliable or absent cellular reception. Users also toggle freely between metric (`kg`, `cm`, `L`) and imperial (`lbs`, `ft`, `oz`) units and may scan historical InBody sheets out of chronological order.

### Decision
1. **SQLite as On-Device Source of Truth:** Persist all workout, catalog, profile, and InBody records locally in `expo-sqlite` (`brofit.db`, `WAL` + `foreign_keys = ON`) via Drizzle ORM. Every syncable table includes `id` (client UUID v4), `created_at`, `updated_at` (UTC epoch ms for deterministic Last-Write-Wins), `deleted_at` (soft-delete tombstone), and device-only `sync_status` (`PENDING` | `SYNCED` | `FAILED`).
2. **Explicit Two-Phase Sync Queue:** Use TanStack Query (`networkMode: 'offlineFirst'`, `onlineManager` wired to `expo-network`) to trigger explicit push-then-pull sync (`apps/mobile/src/features/sync/sync-queue.service.ts`) with Compare-And-Swap (`id` + `updatedAt`) acknowledgement rather than opaque background sync magic.
3. **Canonical Metric Storage Only:** Store every mass (`weight_kg`, `current_weight_kg`, `target_weight_kg`, `skeletal_muscle_mass_kg`, `body_fat_mass_kg`, `fat_control_kg`, `muscle_control_kg`), height (`height_cm`), and volume measurement strictly in metric units (`kg`, `cm`, `L`). Convert to imperial only at the UI boundary via pure functions in `@brofit/shared/domain/units.ts` and `@brofit/shared/domain/inbody.ts`, retaining 4 decimal places on `lbs → kg` input (`lbsToKg`) so round-tripping (e.g. `225 lbs → 102.0583 kg → 225 lbs`) never drifts.
4. **Independent Weight Timestamp (`weight_updated_at`):** Track `user_profiles.weight_updated_at` separately from `updated_at` so editing non-weight profile fields (`displayName`, `equipment`) never blocks newer InBody scans, and scanning older historical sheets never overwrites a newer Profile weight.

### Consequences
- **Positive:** 100% of core logging, profile, settings, and InBody persistence works in Airplane Mode; switching units instantaneously re-renders the UI without running database migrations or accumulating floating-point rounding drift; LWW sync behavior is transparent and debuggable.
- **Trade-offs:** LWW resolves conflicts at the row level (not field-level CRDT merges); `user_profiles` and `inbody_records` server-side sync endpoints are deferred to Phase 2 (`[Planned]`).

---

## ADR-003: Apple HIG + Soft UI & Native System Fonts (`SF Pro` / `Roboto`)

- **Status:** Accepted (Implemented; supersedes Spec 001's original Montserrat-only typography)
- **Date:** Spec 001 → Spec 002 / `.ai/rules/brofit-global.md` refinement

### Context
Early Design System drafts (`001-design-system.md`) specified bundling `@expo-google-fonts/montserrat` across all text. During Profile & Settings polish (`002-profile-and-settings.md` and `.ai/rules/brofit-global.md`), adopting **Apple Human Interface Guidelines (HIG)** Inset Grouped Lists and optimizing cold-start/scroll performance highlighted that native system fonts deliver superior optical legibility (especially for Vietnamese diacritics and tabular metrics) and instant boot without blocking on font asset loading.

### Decision
1. **Native System Fonts:** Omit custom `fontFamily` overrides in `packages/ui-tokens/src/index.ts` (`tailwindTheme`) so React Native renders **SF Pro** on iOS and **Roboto** on Android with standard `400`/`500`/`600`/`700` weights and Apple HIG scale (`30px` Large Title, `18px` Card Title, `16px` Body, `12px–13px` Uppercase Section Header). `apps/mobile/src/lib/fonts/use-brofit-fonts.ts` returns `{ fontsLoaded: true, fontError: null }` synchronously with zero asset load delay. *(Note: `@expo-google-fonts/montserrat` and `expo-font` remain in `apps/mobile/package.json` as unused legacy dependencies pending cleanup.)*
2. **Soft UI + Apple HIG Restraint:** Combine diffused Light-mode shadows (`softElevation.light.card`) and Dark-mode OLED tonal layering (`#000000` → `#1C1C1E` → `#2C2C2E` + `rgba(255,255,255,0.06)` border) with Apple HIG Inset Grouped geometry (`44pt+` touch targets, `0.5px` inset dividers, neutral segmented controls, zero gradients, zero emojis, flat shadow-free buttons, and max 1 primary pink element per viewport).
3. **Near-Native Motion & Rendering:** Enforce GPU-only Reanimated 4 animations (`transform`/`opacity`), UI-thread `Gesture.Tap()` + `scheduleOnRN`, `enableFreeze(true)` + `freezeOnBlur: true`, and iOS-only `BlurView` (solid translucent Soft UI fallback on Android).

### Consequences
- **Positive:** Eliminates font-loading flicker on startup, improves Vietnamese text rendering and numeric readability, avoids Android blur GPU overdraw, and yields consistent 60/120fps native feel across both platforms.
- **Trade-offs:** Slightly different visual typography between iOS (`SF Pro`) and Android (`Roboto`) by design; `001-design-system.md` retains historical Montserrat wording while `.ai/rules/brofit-global.md` and `packages/ui-tokens` serve as the authoritative runtime standard.

---

## ADR-004: Human-in-the-Loop Vision LLM Pipeline for InBody Extraction

- **Status:** Accepted (Implemented; local dev execution extended by **ADR-005**)
- **Date:** Spec 003

### Context
InBody body composition sheets vary widely across gym models and regions — notably **InBody 270 (English, `YYYY.MM.DD. HH:mm`)** and **InBody 270S (Vietnamese, `DD. MM. YYYY HH:mm`, comma decimals)** — and user photos frequently suffer from 90°/270° rotation, glare, or creases. On-device OCR libraries that require native binaries would violate Phase 1 Expo Go compatibility and struggle with multi-column bilingual tables, while blindly persisting Vision LLM output risks storing hallucinated health metrics.

### Decision
1. **Server-Side Extraction behind a Hexagonal Port (`InBodyExtractorProvider`):** Compress photos client-side in Expo Go (`expo-image-manipulator`, longest edge `<= 1280px` via `computeInBodyResizeTarget`, JPEG `0.8`, never upscaling) and upload base64 to NestJS `POST /api/v1/inbody/scan` (`InBodyScanRequestSchema`, Express JSON limit raised to `6mb`). NestJS delegates extraction through `INBODY_EXTRACTOR_PROVIDER` (`INBODY_VISION_PROVIDER` alias) enforcing Structured Output against `InBodyExtractionSchema` (`@brofit/shared`) for **14 metrics (8 core + 6 extended)** plus per-field `confidence` (`high` | `medium` | `low`).
2. **Zero-Hallucination & Strict Domain Validation:** Unreadable fields must return `null` (if all 14 are `null`, reject with `422 INVALID_INBODY_IMAGE`). Dates are normalized deterministically by `normalizeInBodyDateString()` in `@brofit/shared`; physiological bounds and cross-field invariants (`SMM + BFM <= weightKg`) are enforced by `InBodyRecordInputSchema`.
3. **Mandatory Human-in-the-Loop Review (`inbody-review.tsx`):** Never auto-save AI output. Present all extracted fields in an Apple HIG Inset Grouped form converted to the user's `weightUnit`, subtly highlighting `null` and `'low'`-confidence fields (`evaluateInBodyExtraction`), requiring only `measuredAt` and `weightKg` to save.
4. **Offline-First Graceful Degradation & Atomic Commit:** When offline (`resolveInBodyScanAvailability`), bypass the API and offer immediate manual entry into the same Review form. On Save, insert into `inbody_records` and conditionally sync `user_profiles.current_weight_kg` (`buildProfileWeightSyncPatch`) inside a single atomic SQLite transaction (`expoDb.withTransactionAsync`).

### Consequences
- **Positive:** Keeps API keys off the mobile client, preserves 100% Expo Go compatibility, supports bilingual EN/VI and rotated sheets without fragile regex-only OCR, prevents hallucinated medical/body data from entering SQLite, and gracefully handles offline mode or provider timeouts (`503`/`504`/`AbortController`).
- **Trade-offs:** AI extraction requires internet connectivity (mitigated by manual-entry fallback) and incurs per-scan LLM latency/cost (mitigated by `<= 1280px` JPEG compression, cancellation support, and the local 2-step dev pipeline in ADR-005).

---

## ADR-005: 2-Step Local InBody Extraction Pipeline (CPU RapidOCR + Ollama `qwen2.5:3b`)

- **Status:** Accepted (Contracts, Env Config & Blueprint Implemented in Wave 2; Python Sidecar & NestJS Adapter in Wave 3A/3B)
- **Date:** Spec 003 Refactor

### Context
During local development on an **NVIDIA GTX 1660 Ti (6GB VRAM)** on Windows 11 Native, single-step local Vision LLMs such as `qwen2.5vl:7b` saturate or exceed 6GB VRAM once image vision-encoder tokens and KV cache are allocated. This triggers PCIe CPU/RAM offloading and produces **60–95 second** latencies that trip mobile request timeouts and degrade local iteration speed.

### Decision
Split local extraction behind the unified `InBodyExtractorProvider` DI contract (`INBODY_PROVIDER=local_2step`) into two lightweight, resource-isolated stages while keeping `INBODY_PROVIDER=gemini` (`GeminiInBodyVisionAdapter`) unchanged for Production and keeping `POST /api/v1/inbody/scan` + `InBodyExtractionSchema` 100% unchanged for the Expo Go client:

1. **Step 1 — CPU-Only RapidOCR Microservice (`services/ocr-local`, Port `8001`):**
   - Run `rapidocr-onnxruntime` strictly on **CPU (`CPUExecutionProvider`, `0 MB` GPU VRAM)** with singleton initialization and `use_cls=True` so 90°/270°-rotated smartphone photos are angle-classified accurately.
   - Cluster and sort detected text bounding boxes into deterministic `(y, x)` reading order (dynamic row tolerance `0.5 * median_box_height`, top-to-bottom rows, left-to-right within each row) so table labels stay paired with their numeric values.
2. **Fail-Fast Gate (`minOcrChars = 20`):**
   - If the trimmed OCR text returned by Step 1 is shorter than `20` characters (blank image, non-document photo, unreadable blur), `LocalTwoStepExtractorProvider` immediately returns `{ isValidInBodySheet: false }` (mapped by `InBodyService` to HTTP `422 INVALID_INBODY_IMAGE`) **without calling Ollama**.
3. **Step 2 — GPU Text-Only Structuring (`Ollama /api/chat`, `qwen2.5:3b`):**
   - Send the sorted OCR text to `POST ${OLLAMA_BASE_URL}/api/chat` using `qwen2.5:3b` (~2.2GB VRAM footprint, fitting comfortably inside 6GB VRAM with zero CPU offloading), `stream: false`, `keep_alive: "30m"` (eliminating repeated cold loads), `options: { temperature: 0 }`, and Ollama Structured Output `format` JSON Schema derived from `InBodyExtractionSchema`.
   - Tolerate Vietnamese diacritic OCR noise (`Can nang`, `Khoi luong co xuong`, `Mo noi tang`) and comma decimals (`79,2`, `-7,7`), normalize printed dates (`YYYY.MM.DD. HH:mm` & `DD. MM. YYYY HH:mm`) via `normalizeInBodyDateString`, and validate the final payload with `InBodyExtractionSchema.safeParse()`.

### Consequences
- **Positive:** Reduces warm local extraction latency from 60–95s down to ~5–10s on a 6GB GTX 1660 Ti; eliminates GPU VRAM contention (`0 MB` OCR + ~2.2GB LLM); rejects invalid/blank images in milliseconds before touching the LLM; keeps Mobile and Production Gemini paths completely decoupled behind `InBodyExtractorProvider`.
- **Trade-offs:** Local development with `INBODY_PROVIDER=local_2step` requires running two local processes (`services/ocr-local` Python FastAPI sidecar on port `8001` + Ollama on port `11434`); multi-column table accuracy depends on the `(y, x)` row-clustering heuristic and text-LLM robustness to minor Vietnamese diacritic OCR noise (covered by `TC-OCR-01..06` and `TC-L1..L6`).
