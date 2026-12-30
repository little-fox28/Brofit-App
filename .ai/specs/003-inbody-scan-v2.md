# Spec 003 (v2): InBody Sheet Scan — Ground-Up Product Requirements & Comprehensive Risk Audit (Pure OCR Engine)

> **Status:** Draft v2 (Ground-Up Requirements Refresh & Code-Verified Risk Audit)  
> **Baseline Spec:** `.ai/specs/003-inbody-scan.md` *(preserved untouched for side-by-side comparison)*  
> **Architecture Mandate:** **100% Pure OCR + Deterministic Spatial Parser** (`services/ocr-local` CPU `RapidOCR` + `apps/api` NestJS) — **Zero LLM / Zero VLM**, zero cloud AI API keys, zero GPU dependencies, zero hallucination by construction.

---

## 1. Feature Overview

### 1.1 User Goal
Enable Brofit users to capture or import a photo of a printed **InBody** body composition sheet directly from the **Profile** screen, automatically extract up to **14 canonical body-composition metrics** using a deterministic local CPU OCR pipeline, verify or edit any uncertain values in a fast human-in-the-loop Review screen, and persist records offline-first into SQLite with safe chronological syncing to the user's Profile weight.

### 1.2 Scope Boundaries

| Scope | Phase 1 (Expo Go — Current Release + Hardening) | Phase 2 (EAS Dev Build / Cloud Production) |
| :--- | :--- | :--- |
| **Supported Sheets** | **InBody 270 (English)** & **InBody 270S (Vietnamese)** A4 sheets (`kg` and `lbs`) | Additional InBody models (`120`, `370S`, `570`, `770`, `970`), thermal rolls, multi-brand detection |
| **Capture & UX** | Native Action Sheet (Camera / Library / Cancel), framing tips, EXIF normalize & `<= 1280px` JPEG `0.8`, Review/Edit screen, InBody History list + Edit/Soft-Delete | Live custom camera frame-guide overlay & real-time blur/glare meter (requires custom native camera) |
| **Extraction Engine** | Local CPU `RapidOCR` + 2D Spatial/Physics Parser (`services/ocr-local`, `POST /extract`) via `apps/api` (`POST /api/v1/inbody/scan`) | Containerized horizontal OCR workers, auth/JWT guard, per-user rate limiting, non-PII observability |
| **Persistence & Sync** | Local SQLite (`inbody_records` + `user_profiles.weight_updated_at`), duplicate detection, crash-safe review draft (`kv-store`) | Cloud sync of `inbody_records` (`PENDING` → `SYNCED`) to NestJS/Postgres + cross-device history |

### 1.3 Target Success Metrics
- **Core Field Extraction Accuracy (InBody 270 / 270S clear & rotated photos):** `>= 95%` exact match across the 8 Core metrics (`measuredAt`, `weightKg`, `skeletalMuscleMassKg`, `bodyFatPercentage`, `bodyFatMassKg`, `visceralFatLevel`, `bmrKcal`, `inbodyScore`), with `0%` silent hallucination (uncertain fields return `null` + `'low'` confidence).
- **End-to-End Time-to-Save (Happy Path):** `<= 15 seconds` from photo selection to confirmed SQLite save (`<= 4s` CPU OCR on warm worker + `< 1s` LAN/API round-trip + `<= 10s` human review).
- **Manual Fallback Completion Rate:** `>= 85%` of users who hit `OFFLINE`, `PERMISSION_DENIED`, or `INVALID_INBODY_IMAGE` successfully reach and save via the Manual Review form without app crash or dead-end states.
- **Data Integrity:** `0` silent profile weight regressions from historical scans and `0` unwarned duplicate saves of identical sheets.

---

## 2. Functional Requirements (FN)

### FN-01: Entry Point, Discoverability & InBody History Lifecycle
1. **Profile Entry Point (`apps/mobile/src/app/(tabs)/profile.tsx`):**
   - Display a trailing `[Scan Icon] Scan InBody` action button on the right of the `BODY METRICS` (`CHỈ SỐ CƠ THỂ`) section header (`doc.viewfinder` on iOS / `document_scanner` on Android, `13–14pt` medium text, minimum `44×44pt` touch target via `hitSlop`, zero drop shadow).
   - Keep tapping the 3-column Body Metrics card dedicated to quick manual Profile edit.
   - Keep the Profile Large Title clean on the top-left and Settings button on the top-right with zero overlap.
2. **InBody History View, Edit & Soft-Delete *(GAP — Currently Missing on Disk)*:**
   - Provide a discoverable entry from Profile (e.g., `"InBody History"` row under Body Metrics) opening a chronological list (`FlashList`) of non-deleted `inbody_records` ordered by `measured_at DESC`.
   - Allow viewing all 14 stored metrics for any past scan (converted to the user's active `weightUnit`), editing a past record (re-validating via `InBodyRecordInputSchema`), and soft-deleting (`deleted_at = Date.now()`, `sync_status = 'PENDING'`).
   - **Profile Weight Recalculation Rule on Edit/Delete:**
     - Editing the **latest** InBody record's `weightKg` or `measuredAt` recalculates whether `user_profiles.currentWeightKg` should update.
     - Soft-deleting the **latest** InBody record prompts or deterministically reconciles Profile weight: if `user_profiles.weightUpdatedAt === deletedRecord.measuredAt`, roll back `currentWeightKg` and `weightUpdatedAt` to the next most recent non-deleted InBody record (if one exists), otherwise preserve the current manual weight and inform the user via Toast.

### FN-02: Image Capture, Framing Guidance, Retake Loop & Preprocessing
1. **Pre-Capture Offline Check:** Before opening the capture picker, check network reachability. If offline, display a clear Toast + Alert explaining that OCR scanning requires a connection to the Brofit scan service, with an immediate **"Enter Manually"** action.
2. **Source Selection:** Opening `Scan InBody` presents a native Action Sheet (iOS `ActionSheetIOS` / Android bottom sheet) with **Take Photo**, **Choose from Library**, and **Cancel**. Cancelling or dismissing the picker returns silently with zero toast and zero API call.
3. **Framing Guidance *(GAP — Currently Missing on Disk)*:** Before launching the system camera (first-time tip or concise inline sheet subtitle), show brief capture guidance: *"Hold flat in good light, include the full sheet, avoid flash glare."*
4. **Permissions:** If Camera or Photo Library permission is denied, display a non-crashing Alert offering **Open Settings** (`Linking.openSettings()`), **Enter Manually**, and **Cancel**.
5. **Pre-processing (`expo-image-manipulator`):** Normalize EXIF orientation and resize by longest edge (`<= 1280px`, never upscaling) encoded as JPEG (`quality: 0.8`, `base64: true`).
6. **Concurrency Guard:** Prevent double-tapping `Scan InBody` or source sheet buttons from launching overlapping picker/upload sessions (ref-level in-flight lock).
7. **In-Flight Loading & Cancellation:** Display a GPU-only fade loading overlay (`"Reading InBody metrics..."`) with a flat **Cancel** button wired to `AbortController`.

### FN-03: Pure OCR Extraction (`services/ocr-local`) & API Validation (`apps/api`)
1. **API Endpoint (`POST /api/v1/inbody/scan`):**
   - Validate request body against `InBodyScanRequestSchema` (`imageBase64 <= 5_500_000` chars, valid base64, `mimeType` in `image/jpeg | image/png | image/webp`) with Express JSON limit `6mb`.
   - Forward directly to `services/ocr-local` (`POST /extract`) with configurable timeout (default `60s`).
2. **Local CPU Pure OCR & Deterministic Spatial Parser (`services/ocr-local`):**
   - Decode base64 strictly in-memory (`BytesIO` + Pillow EXIF transpose + explicit pixel cap `<= 16 MP` to prevent decompression bombs).
   - Run singleton CPU-only `RapidOCR(use_cls=True)` (`CPUExecutionProvider`, `0 MB` GPU VRAM).
   - Auto-orient **90° / 270°** vertical layouts (evaluating primary + alternate rotation) and **180°** upside-down captures deterministically.
   - Apply 1D keystone deskew (`|slope| < 0.16`), XY-cut two-column gutter detection, and bar-chart ruler tick suppression.
   - Parse **InBody 270 (EN)** and **InBody 270S (VI)** layouts (handling squeezed kerning, missing Vietnamese diacritics, comma decimals `74,2`/`-5,4`, Unicode minus `−`/`–`/`—`, and tight-kerning `1280px` dates).
   - Detect `lbs` sheets and deterministically convert all 5 mass metrics (`weightKg`, `skeletalMuscleMassKg`, `bodyFatMassKg`, `fatControlKg`, `muscleControlKg`) using `1 lb = 0.45359237 kg` with a warning.
   - Enforce physiological conservation (`BFM < Weight`, `SMM < Weight`, `SMM + BFM <= Weight`) plus PBF/BMI cross-checks (downgrading confidence and adding a warning if a single-candidate PBF or BMI contradicts `100 × BFM / Weight` or `Weight / Height²` beyond tolerance).
   - Any unreadable, obscured, or physiologically contradictory field returns `null` with `confidence: 'low'`.
3. **Structured HTTP Error Contract:**
   - `400 INVALID_REQUEST`: Invalid/oversized base64 or unsupported MIME type.
   - `422 INVALID_INBODY_IMAGE`: `< 20` OCR characters detected, `0` of 14 metrics extracted, or physiological validation failure.
   - `503 OCR_UNAVAILABLE` *(currently emitted as `AI_SERVICE_UNAVAILABLE` — see Gap List)*: Local OCR service unreachable, unhealthy, or returned malformed envelope.
   - `504 OCR_TIMEOUT` *(currently emitted as `AI_TIMEOUT` — see Gap List)*: Extraction exceeded deadline.

### FN-04: Human-in-the-Loop Review & Edit Screen (`apps/mobile/src/app/inbody-review.tsx`)
1. **Apple HIG Inset Grouped Form:** Render **8 Core Metrics** and **6 Extended Optional Metrics** converted to the user's preferred `weightUnit` (`kg` / `lbs`, including signed `fatControlKg` / `muscleControlKg`).
2. **Confidence & Warning Visibility:**
   - Display a top SoftCard banner whenever any field is flagged for review (`null` or `confidence === 'low'`) or `warnings.length > 0`.
   - Highlight missing/`low`-confidence rows subtly with a `"Review"` badge; mark empty required fields (`measuredAt`, `weightKg`) with a `"Required"` badge.
3. **Localized Validation Feedback *(GAP — Currently Hardcoded English)*:**
   - All validation errors (invalid date, missing weight, physiological contradiction, out-of-bounds number) MUST be mapped to localized i18n keys (`vi` and `en`) rather than displaying raw English error strings from `@brofit/shared`.
4. **Unsaved-Changes Protection *(GAP — Currently Missing on Disk)*:**
   - If the user has edited any field on the Review screen and taps **Back**, **Cancel**, or **Retake**, prompt a confirmation Alert (`"Discard unsaved changes?"`) before clearing the draft and navigating away.
5. **Keyboard Usability:** Ensure lower fields (`fatControl`, `muscleControl`, `deviceModel`) remain visible above the software keyboard on both iOS and Android small screens.
6. **Required vs Optional Save Rules:** Only `measuredAt` and `weightKg` are strictly required to save; the remaining 12 fields may be saved as `null`.

### FN-05: Offline-First Persistence, Duplicate Handling & Profile Weight Sync
1. **Atomic Save Transaction:** Persist the validated 14-field record to `inbody_records` (`id`, `created_at`, `updated_at`, `deleted_at: null`, `sync_status: 'PENDING'`) and conditionally update `user_profiles` inside a single `expoDb.withTransactionAsync` transaction.
2. **Duplicate-Scan Detection *(GAP — Currently Missing on Disk)*:**
   - Before inserting, check for an existing non-deleted `inbody_records` row with matching `measured_at` (within `±60 seconds`) and `weight_kg` (within `±0.1 kg`).
   - If found, alert the user (*"A scan from this date and weight already exists"*) with 3 explicit options: **Replace Existing** (updates existing row, `sync_status: 'PENDING'`), **Save as New**, or **Cancel**.
3. **Out-of-Order Chronological Profile Sync:**
   - Update `user_profiles.currentWeightKg` and `weightUpdatedAt` **only if** `incomingMeasuredAtMs >= Math.max(latestRecordedMeasuredAtMs ?? 0, profileWeightUpdatedAtMs ?? 0)`.
   - Unrelated Profile edits (`displayName`, `goal`, `equipment`) MUST NOT advance `weightUpdatedAt`.
4. **Crash-Safe Review Draft *(GAP — Currently Memory-Only Zustand)*:**
   - Persist `useInBodyDraftStore` (including user's in-progress manual edits) to `expo-sqlite/kv-store` so an OS background kill or crash mid-review restores the draft instead of losing work; clear on Save or explicit Discard.

---

## 3. Non-Functional Requirements (NFN)

- **100% Expo Go Compatible (Phase 1):** Use ONLY Expo Go-compatible packages (`expo-image-picker`, `expo-image-manipulator`, `expo-network`, `expo-linking`, `expo-sqlite`, `expo-crypto`). Zero custom native camera/OCR modules on mobile.
- **Zero LLM / Zero VLM Architecture:** Extraction runs 100% deterministically on CPU via `RapidOCR` + 2D spatial/physics rules in `services/ocr-local`. Zero cloud AI API keys, zero GPU VRAM, zero LLM/VLM remnants in code or env configs.
- **Apple HIG & Soft UI Compliance:** Native System Fonts (SF Pro / Roboto), Inset Grouped Lists (`44pt+` row height, `0.5px` inset dividers), soft shadows in Light Mode / tonal layering in Dark Mode, flat shadow-free action buttons, strict contrast (`#FFFFFF` on Light `#FF2D55`, `#000000` on Dark `#FF375F`).
- **Latency SLAs:**
  - Mobile resize/compress (`1280px` JPEG `0.8`): `<= 800 ms` on mid-range iOS/Android.
  - `services/ocr-local` warm CPU extraction (upright sheet): `p50 <= 2.5 s`, `p95 <= 5.0 s`; rotated sheet (up to 2 OCR passes): `p95 <= 9.0 s`.
  - End-to-end API timeout: `60 s` (`apps/api` → `services/ocr-local`), `95 s` client hard timeout (`apps/mobile`).
  - UI interaction feedback (Review inputs, modal transitions): `60 fps`, GPU-only animations (`transform`, `opacity`).
- **CPU / RAM & Concurrency Limits (`services/ocr-local`):**
  - Bound concurrent OCR executions via an async semaphore (e.g., `MAX_CONCURRENT_OCR = 2` on Windows/dev, configurable via env) so concurrent uploads queue cleanly instead of exhausting CPU/RAM.
  - Enforce Pillow pixel cap `<= 16_000_000` pixels (`4096×4096`) and explicit memory release after decode to keep resident RSS `<= 600 MB` under load.
- **Accessibility:**
  - All interactive controls (`Scan InBody`, `Cancel`, `Save`, `Retake`, every `MetricInputRow`) MUST provide clear `accessibilityLabel` and `accessibilityRole` for VoiceOver / TalkBack.
  - Minimum `44×44pt` touch targets, support Dynamic Type scaling without clipping row labels (`numberOfLines={2}`, `flex-1 min-w-0`), and never rely on color alone to flag low-confidence fields (pair highlight tint with explicit `"Review"` / `"Required"` badge text).
- **Type Safety & Code Quality:** TypeScript `strict: true`, zero `any`, Python type annotations + Pydantic v2 schemas, Windows 11 PowerShell compatible scripts.

---

## 4. Data & State Contract

### 4.1 Canonical 14-Field Metric Contract (`@brofit/shared`)
All mass metrics are **always stored in canonical kilograms (`kg`)**; conversion to/from `lbs` happens strictly at the UI boundary (`convertInBodyMetricsToDisplay` / `parseInBodyReviewFormToMetric`) or OCR ingestion boundary (`1 lb = 0.45359237 kg`).

| # | Field Key | Group | Required on Save | Canonical Unit / Format | Physiological Bounds |
| :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | `measuredAt` | Core | **Yes** | ISO 8601 datetime (`>= 2000-01-01`, `<= now + 24h`) | Valid calendar date/time |
| 2 | `weightKg` | Core | **Yes** | `kg` (number) | `20 – 300` |
| 3 | `skeletalMuscleMassKg` | Core | No (`null`) | `kg` (number) | `5 – 120` (`< weightKg`) |
| 4 | `bodyFatPercentage` | Core | No (`null`) | `%` (number) | `2 – 70` |
| 5 | `bodyFatMassKg` | Core | No (`null`) | `kg` (number) | `1 – 200` (`< weightKg`) |
| 6 | `visceralFatLevel` | Core | No (`null`) | Level (integer) | `1 – 30` |
| 7 | `bmrKcal` | Core | No (`null`) | `kcal` (integer) | `500 – 5000` |
| 8 | `inbodyScore` | Core | No (`null`) | Points (integer) | `0 – 100` |
| 9 | `bmi` | Extended | No (`null`) | `kg/m²` (number) | `10 – 80` |
| 10 | `waistHipRatio` | Extended | No (`null`) | Ratio (number) | `0.5 – 1.5` |
| 11 | `recommendedCalorieKcal` | Extended | No (`null`) | `kcal` (integer) | `800 – 6000` |
| 12 | `fatControlKg` | Extended | No (`null`) | Signed `kg` (number) | `-150` to `+150` |
| 13 | `muscleControlKg` | Extended | No (`null`) | Signed `kg` (number) | `-50` to `+100` |
| 14 | `deviceModel` | Extended | No (`null`) | String (trimmed) | `1 – 60` chars |

- **Cross-Field Invariants:** `bodyFatMassKg < weightKg`, `skeletalMuscleMassKg < weightKg`, and `skeletalMuscleMassKg + bodyFatMassKg <= weightKg`.

### 4.2 Timezone Semantics for `measuredAt` *(Important Gap to Harden)*
- Printed InBody sheets display **local wall-clock time** (e.g., `24. 12. 2025 07:42` at a Vietnam `UTC+7` gym) with no printed timezone offset.
- **Current Behavior on Disk:** Both `services/ocr-local` (`normalize_inbody_date_string`) and `@brofit/shared` (`normalizeInBodyDateString`) append `Z` (treating wall-clock time as UTC), which shifts local gym times by the user's UTC offset (e.g., `+7h` in Vietnam) and can misorder same-day scans vs manual profile edits (`Date.now()`).
- **Target Contract:** Accept optional client `timezoneOffsetMinutes` (or interpret printed wall-clock timestamps in the user's local timezone on the mobile client before converting to UTC epoch ms), while preserving strict UTC ISO 8601 (`YYYY-MM-DDTHH:mm:ss.sssZ`) on the wire and UTC epoch ms in SQLite (`measured_at`).

### 4.3 `confidence` Semantics & `warnings` Taxonomy
- **Confidence Enum (`'high' | 'medium' | 'low'`):**
  - `'high'`: High ONNX recognition score (`>= 0.90` on a corroborated or physics-verified field, or `>= 0.78` when corroborated across `>= 2` sheet sections). Single-section uncorroborated numbers SHOULD cap at `'medium'` unless verified by physics (e.g., PBF/BMI formula match) to avoid misleading `'high'` confidence on single-digit OCR slips.
  - `'medium'`: Readable OCR score (`0.72 – 0.89`) or single-section value without cross-section corroboration.
  - `'low'`: Unreadable (`null`), low OCR score (`< 0.72`), or flagged by a physiological/consistency warning → automatically highlighted on the Review screen.
- **Warnings Taxonomy (`warnings: string[]`):** Standardized non-fatal notices rendered in the Review banner:
  - Orientation auto-correction (`90°/270°` or `180°` rotated upright).
  - Unit conversion (`imperial lbs → canonical kg`).
  - Clipped/ambiguous field discarded (e.g., clipped `inbodyScore`, physiological sanity discard, multi-section OCR disagreement, PBF/BMI formula mismatch).

### 4.4 Offline-First Persistence, Soft Delete & Privacy Boundaries
- **SQLite (`inbody_records`):** Stores all 14 metric columns (`measured_at` integer UTC epoch ms) + mandatory sync columns: `id` (UUID v4), `created_at`, `updated_at`, `deleted_at` (nullable tombstone), `sync_status` (`'PENDING' | 'SYNCED' | 'FAILED'`).
- **Draft State (`useInBodyDraftStore`):** Target to persist in `expo-sqlite/kv-store` (Phase 1 hardening) for crash recovery; cleared on Save or Discard.
- **Privacy & Zero Image Retention:**
  - Raw base64 images MUST be processed strictly **in-memory** in `apps/api` and `services/ocr-local` — NEVER written to disk, SQLite, error logs, or telemetry.
  - Sheet PII (member name, ID, phone number, gym address, age, gender) MUST NOT be parsed, returned in `InBodyExtractionSchema`, logged, or stored.

---

## 5. Comprehensive Risk Matrix & Edge Cases

> **Verification Legend:** Every `Current Coverage Status` below was verified directly against the current repository code (`services/ocr-local/ocr/*.py`, `services/ocr-local/main.py`, `apps/api/src/inbody/*.ts`, `apps/api/src/bootstrap.ts`, `apps/mobile/src/features/inbody/*.ts(x)`, `packages/shared/src/{schemas,domain}/inbody.ts`).

### Category 1: Image Capture & Quality Risks

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R1.1** | **Glare / flash reflection** on glossy or thermal InBody paper washes out printed numbers | High | High | **Missing** | Add pre-capture framing tips (*"Avoid flash glare, tilt slightly if glossy"*) + ensure washed-out fields return `null`/`'low'` for Review edit; Phase 2: glare detector. |
| **R1.2** | **Shadows, dark gym lighting, or motion blur** degrades OCR recognition | High | High | **Partial** *(returns `422` if `< 20` chars or partial `null`s; no capture tips or blur check)* | Show concise capture tips before camera; preserve partial-extraction Review fallback; Phase 2: Laplacian blur heuristic warning before upload. |
| **R1.3** | **Folded / crumpled sheets** distort row alignment | Medium | High | **Partial** *(1D keystone deskew + `0.54*med_h` line clustering handles mild creases; severe folds can split rows)* | Keep row-clustering tolerance resilient; flag multi-section disagreements as `'low'` confidence for manual verification. |
| **R1.4** | **Extreme perspective skew (`> 10°`)** when photographed at an angle | High | Medium | **Partial** *(`apply_keystone_deskew` ignores `abs(slope) >= 0.16` ≈ `9°`, no 2D homography)* | Emit a tilt/skew warning when median polygon slope exceeds `0.16` (`~9°`) and downgrade affected fields to `'low'`; Phase 2: 4-corner perspective warp. |
| **R1.5** | **Partial crop** (missing header, missing right column, or cut-off bottom) | Medium | Medium | **Covered** *(partial extraction returns `null` + `'low'` confidence; Review requires only `measuredAt` & `weightKg`)* | Maintain partial-extraction flow and ensure Review banner clearly guides user to fill missing required fields. |
| **R1.6** | **Rotated (`90°`/`270°`) or upside-down (`180°`) photos** | High | High | **Covered** *(EXIF transpose + `is_vertical_box_layout` 90°/270° auto-rotation + 180° fallback in `deterministic_parser.py`)* | Keep automated unit/integration tests for `0°`, `90°`, `180°`, `270°` orientations. |
| **R1.7** | **Low-resolution screenshots** (`< 600px`) or tiny thumbnails | Medium | Medium | **Partial** *(never upscales; `< 20` chars triggers `422`; no explicit low-res warning)* | If decoded image `max(w, h) < 600px`, attach a warning (`"Low image resolution may reduce accuracy"`) and cap confidence at `'medium'`. |
| **R1.8** | **Image format diversity** (`HEIC`, `WebP`, `PNG`, `JPEG`) | Medium | High | **Covered** *(Mobile `ImageManipulator` converts all picked formats including iOS HEIC to JPEG `0.8`; API accepts `jpeg/png/webp`)* | Keep `inbodyMimeTypeSchema` validation and EXIF transpose intact. |
| **R1.9** | **Multi-page or two sheets side-by-side in one photo** | Medium | Low | **Missing** *(could mix numbers from two sheets into `pick_consensus` without warning)* | Detect multiple `InBody` headers or `>= 2` distinct `measuredAt` timestamps in one image → emit warning & downgrade confidence (or reject as ambiguous). |

### Category 2: OCR Engine & Hardware Sheet Variants

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R2.1** | **Non-270 InBody models** (`120`, `370S`, `570`, `770`, `970`) with differing layouts | High | High | **Partial** *(header regex parses model name, but pane parsers are tuned/tested only for 270 & 270S)* | Explicitly warn user when `deviceModel` is outside `270`/`270S` (*"Sheet model not yet fully verified — please review all fields"*); expand fixtures in Phase 2. |
| **R2.2** | **Thermal receipt rolls** (narrow single-column layout) vs A4 sheets | Medium | Medium | **Missing** *(`detect_column_split` returns `None` and falls back to full-width boxes; untested)* | Document as out-of-scope for Phase 1; add explicit unsupported-layout warning when aspect ratio/single-column thermal receipt is detected (Phase 2 parser). |
| **R2.3** | **Third-party gym clones** (Accuniq, Tanita, Evolt, Omron) | Medium | Medium | **Missing** *(generic keywords like `Weight`/`BMI` could partially parse wrong values)* | Add negative brand-keyword check (`accuniq`, `tanita`, `evolt`, `omron`) → reject with `422 INVALID_INBODY_IMAGE` or explicit unsupported-device warning. |
| **R2.4** | **Handwritten notes or gym stamps** overlapping printed numbers | Medium | Medium | **Missing** | Rely on physiological sanity + confidence downgrade; warn if conflicting values appear on the same line. |
| **R2.5** | **Gym logo / watermark overlapping header** (`[InBody270S]`, date) | Low | Medium | **Partial** *(scans top 45 boxes; if obscured, `deviceModel`/`measuredAt` returns `null` + `'low'`)* | Acceptable with Review highlight; ensure missing `deviceModel` never blocks saving. |
| **R2.6** | **Tight kerning at `1280px` JPEG & missing Vietnamese diacritics** | High | High | **Covered** *(`POST_OCR_FIXES`, `fold_vn`, tight-kerning date & label regexes in `text_normalizer.py` & `section_parsers.py`)* | Expand regression fixtures whenever new real-world 270S kerning artifacts appear. |
| **R2.7** | **OCR digit/character confusion** (`0`/`O`, `1`/`l`/`I`, `5`/`S`, `6`/`8`) | High | Medium | **Partial** *(handled in `deviceModel` and a few labels; not generalized inside numeric tokens)* | Add conservative numeric-token normalization where safe (e.g., trailing `O`→`0` next to `kg`/`kcal`), paired with physics cross-checks to catch `6`/`8` slips. |
| **R2.8** | **Comma decimals (`74,2`) & Unicode minus signs (`−`, `–`, `—`)** | High | High | **Covered** *(`parse_signed_float`, `.replace(',', '.')` in Python & `@brofit/shared`)* | Maintain unit tests for all Unicode dash variants and comma decimals. |

### Category 3: Deterministic Parser & Data Integrity Risks

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R3.1** | **Matching reference ranges `(55.9~75.7)` or bar-chart ruler ticks (`55 70 85 100...`)** | High | High | **Covered** *(`_PAREN_RANGE_RE`, `~`/`∼` filter, `find_bar_ruler_ids`)* | Keep ruler/range exclusion unit tests across multiple resolutions. |
| **R3.2** | **Silent swapped fields** (`SMM` vs `BFM`, `BMI` vs `PBF`) when a row label is missed | High | Medium | **Partial** *(mitigated by section anchors + MFA/obesity ordered bar checks, but no warning on swap ambiguity)* | Cross-verify `PBF ≈ 100 × BFM / Weight` (`±2.0%`); if `SMM` and `BFM` swap would satisfy PBF while current assignment fails, flag both as `'low'` confidence + warning. |
| **R3.3** | **Cross-field physiological contradictions** (`SMM + BFM > weightKg`, `|PBF - 100*BFM/weight|`) | High | Medium | **Partial** *(`SMM`/`BFM` vs `weightKg` enforced in Python & Zod; single-candidate `PBF`/`BMI` contradiction is currently accepted silently without warning!)* | Add explicit post-parse check: if `|PBF - 100*BFM/weight| > 2.5` or `|BMI - weight/h²| > 1.5`, downgrade `confidence` to `'low'` and append a warning for user review. |
| **R3.4** | **Out-of-bounds numbers** crashing or leaking into DB | High | Low | **Covered** *(bounds enforced in `section_parsers.py`, `InBodyExtractionSchema`, and `inbodyRecordInputSchema`)* | Keep strict Zod bounds at API and Mobile boundaries. |
| **R3.5** | **Clipped giant-font digits** (`6/100` instead of `66/100` for `inbodyScore`) | Medium | Medium | **Covered** *(`0 < sc_val < 30` leaves `inbodyScore: null` + warning in `section_parsers.py`)* | Keep warning & `'low'` confidence highlight on Review screen. |
| **R3.6** | **Multi-section OCR disagreement** (e.g., Weight reads `74.2` in BCA and `79.2` in MFA) | Medium | Medium | **Partial** *(`pick_consensus` votes silently; no warning when candidates diverge > `0.5`)* | When candidates for the same metric diverge by `> 0.5`, emit a warning and downgrade field confidence to `'medium'` or `'low'`. |
| **R3.7** | **Timezone drift on `measuredAt`** (local gym wall-clock time stamped as UTC `Z`) | High | High | **Missing** *(both Python and TS append `Z` directly, shifting Vietnam scans by +7h and risking false `> now+24h` or same-day sync misordering)* | Pass device timezone offset (or convert printed wall-clock date in device local timezone on mobile before persisting UTC epoch ms) while keeping ISO 8601 UTC storage. |

### Category 4: Localization & Unit Risks

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R4.1** | **Mixed / ambiguous date formats** (`YYYY.MM.DD.`, `DD. MM. YYYY`, `MM/DD/YYYY` vs `DD/MM/YYYY`) | Medium | Medium | **Partial** *(`YYYY.MM.DD. HH:mm` & `DD. MM. YYYY HH:mm` + tight kerning covered; slash formats not parsed)* | Add slash-date parsing only when unambiguous (or guided by sheet language/device locale); flag ambiguous `05/06/2026` dates as `'low'` confidence for review. |
| **R4.2** | **Imperial `lbs` sheet with cropped/unreadable unit label** | High | Low | **Partial** *(converts when `(lbs)`/`NN lbs` detected; if cropped, `165 lbs` silently stored as `165 kg`)* | Add secondary heuristic (e.g., `ft/in` height header or `weight > 130` + `BMI` mismatch against `kg` formula → check if `weight * 0.45359` matches `BMI`) and warn user! |
| **R4.3** | **Imperial height `ft/in`** (`5ft 10.5in`) on US sheets | Low | Medium | **Missing** *(`parse_header_metadata` only parses `cm`, skipping BMI physics check on `ft/in` sheets)* | Parse `ft`/`in` header heights to `cm` (`(ft*12 + in) * 2.54`) so BMI physics validation works on US imperial sheets. |
| **R4.4** | **Vietnamese iOS/Android numeric keyboard comma vs dot** | Medium | High | **Covered** *(`parseSignedDecimalInput` normalizes `,` → `.`; signed keyboards configured per platform)* | Keep regression tests for comma decimals and negative signed control inputs on both platforms. |
| **R4.5** | **Hardcoded English validation errors in Review UI** when app is in Vietnamese | Medium | High | **Missing** *(`parseInBodyReviewFormToMetric` returns English strings rendered verbatim in `inbody-review-screen.tsx`)* | Return typed error codes (`INVALID_DATE`, `WEIGHT_REQUIRED`, `INVALID_NUMBER`, `BOUNDS_EXCEEDED`, `PHYSIOLOGICAL_MISMATCH`) from `@brofit/shared` and localize via `i18next` in VI & EN. |

### Category 5: Duplicate, History & Offline-First Sync Risks

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R5.1** | **Scanning the exact same sheet twice** (duplicate `inbody_records` rows) | High | High | **Missing** *(no duplicate check in `saveInBodyRecordAtomic`)* | Query existing non-deleted records within `±60s` of `measuredAt` and `±0.1 kg` of `weightKg`; prompt user: **Replace Existing** / **Save as New** / **Cancel**. |
| **R5.2** | **Out-of-order historical scan** (2025 sheet scanned after 2026 weight) | High | High | **Covered** *(`shouldSyncInBodyWeightToProfile` + dedicated `user_profiles.weightUpdatedAt`)* | Keep unit/integration tests covering historical scans and unrelated profile edits. |
| **R5.3** | **Editing or deleting a past InBody record** & Profile weight rollback | High | Medium | **Missing** *(no History screen, no Edit/Delete repository functions, no rollback policy)* | Build InBody History list + Edit + Soft-Delete (`deleted_at`); implement deterministic Profile weight reconciliation when the latest synced record is edited/deleted. |
| **R5.4** | **App crash / force-kill mid-scan or mid-review** loses extracted/typed draft | Medium | Medium | **Missing** *(`useInBodyDraftStore` is memory-only Zustand, not persisted to `kv-store`)* | Persist `useInBodyDraftStore` + form draft in `expo-sqlite/kv-store`; offer draft resume or clear cleanly on Save/Discard. |
| **R5.5** | **Concurrent taps on Scan / Source Sheet / Save** | Medium | Medium | **Partial** *(`openScanEntry` checks `isScanning`, Save disables while `isPending`; `pickFromSource` lacks ref mutex)* | Add a `useRef` in-flight guard inside `pickFromSource` and `handleSave` to eliminate double-invocation races. |
| **R5.6** | **Offline-first cloud sync queue** for `inbody_records` | Medium | Medium | **Partial** *(SQLite table has all sync columns `id`, `updated_at`, `deleted_at`, `sync_status: 'PENDING'`; Phase 2 API sync pending)* | Wire `inbody_records` into `sync-queue.service.ts` and NestJS sync endpoints in Phase 2. |

### Category 6: Privacy, Security & Abuse Risks

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R6.1** | **Raw biometric photo persistence or accidental logging** | High | Low | **Covered** *(in-memory `BytesIO` only; zero disk writes or base64 logs in `apps/api` and `services/ocr-local`)* | Enforce CI/review guardrail prohibiting logging `req.body` or writing uploaded images to disk. |
| **R6.2** | **PII leakage from InBody sheets** (name, member ID, phone, gym address) | High | Medium | **Covered** *(parser extracts only 14 non-PII metrics; PII fields never returned or stored)* | Disable or restrict diagnostic `POST /ocr` endpoint in production environments (since `/ocr` returns raw sheet text including header PII). |
| **R6.3** | **Decompression-bomb / high-pixel-count image DoS** | High | Low | **Partial** *(Pillow catches `DecompressionBombError` at default ~89.4MP = ~268MB RGB; still high for small hosts)* | Set explicit `Image.MAX_IMAGE_PIXELS = 16_000_000` (`4096×4096`) in `image_decoder.py` and cap FastAPI body size (`6 MB`). |
| **R6.4** | **Oversized base64 payload DoS** | High | Medium | **Covered** *(`INBODY_MAX_BASE64_LENGTH = 5_500_000` + Express `6mb` limit)* | Keep strict size cap at both NestJS and FastAPI layers. |
| **R6.5** | **Unauthenticated / unthrottled CPU-bound OCR endpoint & wildcard CORS** | High | High *(Prod)* | **Missing** *(`app.enableCors()` wildcard, no auth guard, no rate limiter in `apps/api`)* | Phase 1: bind `services/ocr-local` strictly to `127.0.0.1` (already done); Phase 2 (before staging/prod): add JWT auth guard, `@nestjs/throttler` rate limit (e.g., `10 scans/min/user`), and explicit CORS allowlist. |

### Category 7: Error Handling & UX Recovery Risks

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R7.1** | **Failure mode messaging** (`OFFLINE`, `PERMISSION_DENIED`, `INVALID_INBODY_IMAGE`, `OCR_TIMEOUT`, `OCR_UNAVAILABLE`, `CANCELLED`) | High | High | **Partial** *(all flows handled, but internal wire codes still use legacy `AI_TIMEOUT`/`AI_SERVICE_UNAVAILABLE` and `inbody-scan-overlay.tsx` JSDoc says "Vision AI")* | Clean up legacy `AI_*` error codes/comments to `OCR_TIMEOUT` / `OCR_UNAVAILABLE` (with backwards-safe mapping if needed) and verify VI/EN copy mentions OCR, not AI. |
| **R7.2** | **Keyboard covering lower input fields** on small Android phones | Medium | High | **Partial** *(`KeyboardAvoidingView` has `behavior={Platform.OS === 'ios' ? 'padding' : undefined}`)* | Test on small Android viewports and ensure `behavior="height"` (or Android `softwareKeyboardLayoutMode: "resize"` + extra bottom scroll padding) keeps lower fields accessible. |
| **R7.3** | **Accidental loss of manual edits** on Back / Retake press | Medium | High | **Missing** *(`handleCancelOrRetake` clears draft and pops immediately with no confirmation)* | Track `isDirty` state on Review form; if dirty, confirm `"Discard changes?"` before navigating back or retaking. |
| **R7.4** | **Misleading `'high'` confidence on uncorroborated single-digit OCR errors** | Medium | Medium | **Partial** *(`score_to_confidence` returns `'high'` for any score `>= 0.90` even without corroboration)* | Cap uncorroborated single-section numeric fields at `'medium'` (reserve `'high'` for multi-section consensus or physics-verified fields). |
| **R7.5** | **SQLite write failure / `STORAGE_FULL`** feedback | Low | Low | **Partial** *(caught and shown as generic save-error Toast)* | Detect storage-full / SQLite disk errors where available and preserve the user's draft (do not clear draft on save failure — already preserved in `catch`, keep it!). |

### Category 8: Operational & Deployment Risks

| Risk ID | Risk Description | Severity | Likelihood | Current Coverage Status | Required Mitigation / Requirement |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **R8.1** | **Cold start of `services/ocr-local`** racing `apps/api` startup | Medium | High | **Partial** *(`lifespan` warms ONNX once on startup; `GET /health` exists; `apps/api` does not wait/retry on cold start)* | Ensure `scripts/run-services.mjs` checks `/health` readiness and surface a clear `"OCR engine starting up — retry in a moment"` hint on `503`. |
| **R8.2** | **Windows Firewall / LAN IP changes** breaking Expo Go on physical devices | Medium | High | **Partial** *(dynamic Metro host derivation in `ENV.apiUrl`, no dev troubleshooting hint on network failure)* | In `__DEV__` mode, include a concise hint in the unavailable alert/log pointing to LAN IP / Windows Firewall / `pnpm dev:services`. |
| **R8.3** | **`OCR_SERVICE_URL` / timeout misconfiguration** | Medium | Medium | **Covered** *(`getApiEnv` fails fast at startup if `OCR_SERVICE_URL` is missing; `DEFAULT_OCR_TIMEOUT_MS = 60_000`)* | Optionally expose `OCR_TIMEOUT_MS` in `env.ts` with safe bounds (`5000–120000`). |
| **R8.4** | **CPU/RAM growth under concurrent OCR scans** | High | Medium | **Missing** *(FastAPI default 40-thread pool has no concurrency cap)* | Add an `asyncio.Semaphore(MAX_CONCURRENT_OCR)` (default `2`) in `services/ocr-local/main.py` to bound peak RAM and CPU contention. |
| **R8.5** | **Observability & monitoring** without logging PII/images | Medium | Medium | **Missing** *(no structured latency/accuracy/error metrics logged)* | Emit structured non-PII metrics per `/extract` call: `durationMs`, `rotationApplied`, `extractedFieldCount`, `warningCount`, `isValidInBodySheet`, `httpStatus` (zero image/text/PII logging). |

---

## 6. Prioritized Acceptance Criteria (AC) & Gap Action List

### 6.1 Acceptance Criteria
- [ ] **AC-1 `[MVP / Already Covered]`:** `Scan InBody` button renders cleanly on Profile (`44×44pt` hit target, zero drop shadow), checks offline status first, opens native Action Sheet (Camera / Library / Cancel), handles permission denial & silent cancel, and compresses images by longest edge `<= 1280px` at JPEG `0.8`.
- [ ] **AC-2 `[MVP / Already Covered]`:** `POST /api/v1/inbody/scan` delegates to local CPU `RapidOCR` + Deterministic Spatial Parser (`services/ocr-local`, **Zero LLM / Zero VLM**), extracts 14 canonical metrics from InBody 270 (EN) & 270S (VI), auto-orients `90°`/`180°`/`270°` photos, converts `lbs` → `kg`, enforces `SMM`/`BFM` physiological bounds, and rejects `< 20` OCR chars or `0/14` metrics with `422 INVALID_INBODY_IMAGE`.
- [ ] **AC-3 `[MVP / Already Covered]`:** Atomic SQLite save persists all 14 columns + sync columns (`id`, `created_at`, `updated_at`, `deleted_at`, `sync_status: 'PENDING'`) and updates `user_profiles.currentWeightKg` + `weightUpdatedAt` ONLY when `incomingMeasuredAtMs >= Math.max(latestRecordedMeasuredAtMs, profileWeightUpdatedAtMs)`.
- [ ] **AC-4 `[Hardening Needed]`:** `measuredAt` timezone handling accurately maps local gym wall-clock timestamps to UTC epoch ms without `+7h` / UTC-offset drift or false same-day misordering (**R3.7**).
- [ ] **AC-5 `[Hardening Needed]`:** Scanning an already-saved sheet (matching `measuredAt ±60s` and `weightKg ±0.1 kg`) prompts **Replace Existing / Save as New / Cancel** instead of silently creating duplicates (**R5.1**).
- [ ] **AC-6 `[Hardening Needed]`:** InBody History screen allows viewing past scans, editing records, and soft-deleting (`deleted_at`) with deterministic Profile weight reconciliation when the latest record is edited or deleted (**FN-01, R5.3**).
- [ ] **AC-7 `[Hardening Needed]`:** Review screen localizes all validation errors in VI & EN (**R4.5**), prompts before discarding dirty manual edits (**R7.3**), persists in-progress drafts to `kv-store` for crash recovery (**R5.4**), and keeps lower fields visible above Android/iOS keyboards (**R7.2**).
- [ ] **AC-8 `[Hardening Needed]`:** Deterministic parser flags single-candidate `PBF`/`BMI` contradictions (**R3.3**), multi-section disagreements `> 0.5` (**R3.6**), non-270/270S models (**R2.1**), unsupported third-party brands (**R2.3**), low-res `< 600px` images (**R1.7**), and caps uncorroborated single-section numeric confidence at `'medium'` (**R7.4**).
- [ ] **AC-9 `[Hardening Needed]`:** `services/ocr-local` enforces `Image.MAX_IMAGE_PIXELS = 16_000_000` (**R6.3**), bounds concurrent OCR with `asyncio.Semaphore` (**R8.4**), gates diagnostic `POST /ocr` outside dev (**R6.2**), and logs non-PII operational metrics (**R8.5**); legacy `AI_TIMEOUT`/`AI_SERVICE_UNAVAILABLE` codes & Vision AI comments are cleaned up (**R7.1**).
- [ ] **AC-10 `[Future / Phase 2]`:** Cloud production security (JWT auth, `@nestjs/throttler` rate limiting, strict CORS allowlist — **R6.5**), `inbody_records` cloud sync queue (**R5.6**), extended InBody model/thermal layouts (**R2.1, R2.2**), and 4-corner perspective warp / live camera framing guide (**R1.1, R1.4**).

### 6.2 Gap Action List (Ready for Orchestrator Dispatch)

#### Must-Fix Now — Phase 1 Hardening (High & Medium Impact Gaps)
1. **Parser & Data Integrity Hardening (`services/ocr-local` + `@brofit/shared`):**
   - Fix `measuredAt` local-timezone → UTC conversion (**R3.7**).
   - Add single-candidate `PBF`/`BMI` contradiction warnings (**R3.3**), multi-section divergence warnings (**R3.6**), `SMM`/`BFM` swap sanity check (**R3.2**), uncorroborated confidence cap at `'medium'` (**R7.4**), `ft/in` height parsing (**R4.3**), cropped-`lbs` BMI heuristic (**R4.2**), low-res `< 600px` warning (**R1.7**), non-270/270S model notice (**R2.1**), and third-party brand rejection (**R2.3**).
   - Return typed validation error codes from `parseInBodyReviewFormToMetric` for full VI/EN localization (**R4.5**).
2. **Backend & OCR Service Resilience (`services/ocr-local` + `apps/api`):**
   - Enforce `Image.MAX_IMAGE_PIXELS = 16_000_000` (**R6.3**) + `asyncio.Semaphore` concurrency limit (**R8.4**).
   - Gate `POST /ocr` behind dev-only env flag to prevent raw PII text exposure in prod (**R6.2**).
   - Emit structured non-PII latency/extraction metrics (**R8.5**).
   - Rename legacy `AI_TIMEOUT`/`AI_SERVICE_UNAVAILABLE` error codes & stale `"Vision AI"` comments to Pure OCR naming (**R7.1**).
3. **Mobile UX, History & Offline Durability (`apps/mobile`):**
   - Implement **InBody History** screen (view / edit / soft-delete + Profile weight rollback rule) (**FN-01, R5.3**).
   - Add **Duplicate-Scan Detection** (`Replace / Save as New / Cancel`) (**R5.1**).
   - Persist `useInBodyDraftStore` to `expo-sqlite/kv-store` (**R5.4**), add dirty-form discard confirmation (**R7.3**), add `pickFromSource` ref mutex (**R5.5**), add pre-camera capture tips (**R1.1, R1.2**), and verify Android small-screen keyboard scrolling (**R7.2**).

#### Phase 2 / Future (EAS Dev Build & Cloud Production)
1. **Security & Cloud Sync:** JWT authentication, per-user rate limiting on `POST /api/v1/inbody/scan`, strict CORS allowlist (**R6.5**), and `inbody_records` cloud sync pipeline (**R5.6**).
2. **Advanced Capture & Hardware Expansion:** Custom live camera framing/blur/glare overlay (**R1.1, R1.2**), 2D homography perspective deskew for `> 10°` skew (**R1.4**), multi-sheet photo splitting/rejection (**R1.9**), and verified layout parsers for InBody `120` / `370S` / `570` / `770` / `970` & thermal receipts (**R2.1, R2.2**).
