# Test Plan 003: InBody Sheet Scan & Health Metrics Extraction (TDD Red Phase)

**Spec Reference:** `.ai/specs/003-inbody-scan.md`  
**Phase:** Phase 2 — Tester + Business Analyst Collaboration (TDD Red Phase)  
**Real-World Reference Sheets:** **InBody 270 (English)** & **InBody 270S (Vietnamese)**  
**Target Suites:**
- Suite A: `packages/shared/src/schemas/inbody.test.ts` (14-field Zod schemas, physiological bounds & cross-field sanity)
- Suite B: `packages/shared/src/domain/inbody.test.ts` (Mixed InBody 270 / 270S date normalization & Profile `currentWeightKg` sync logic)
- Suite C: `packages/shared/src/domain/inbody-workflow.test.ts` (Offline fallback, partial extraction, 90° rotated image resize, error mapping & signed `kg`/`lbs` + comma decimal round-trip)
- Suite D: `apps/api/src/inbody/inbody.controller.spec.ts` (NestJS `POST /api/v1/inbody/scan` controller, date normalization, bilingual EN/VI & rotated sheet extraction, pipe validation & error codes)
- Suite E: Manual / Expo Go On-Device & Apple HIG Visual Audit Checklist

---

## 1. Finalized 14-Field Data Contract & Real-World Edge Cases

| Category | Fields & Bounds |
|---|---|
| **8 Core Metrics** | `measuredAt` (ISO 8601, required on save), `weightKg` (`20–300`, required on save), `skeletalMuscleMassKg` (`5–120`), `bodyFatPercentage` (`2–70`), `bodyFatMassKg` (`1–200`), `visceralFatLevel` (int `1–30`), `bmrKcal` (int `500–5000`), `inbodyScore` (int `0–100`) |
| **6 Extended Optional / Nullable Fields** | `bmi` (`10–80`), `waistHipRatio` (`0.5–1.5`), `recommendedCalorieKcal` (int `800–6000`), `fatControlKg` (signed `-150` to `+150` kg), `muscleControlKg` (signed `-50` to `+100` kg), `deviceModel` (trimmed `1–60` chars, e.g., `InBody 270`, `InBody 270S`) |
| **Mixed Date Formats** | `YYYY.MM.DD. HH:mm` (e.g., `2026.11.28. 21:03` → `2026-11-28T21:03:00.000Z`) and `DD. MM. YYYY HH:mm` (e.g., `24. 12. 2025 07:42` → `2025-12-24T07:42:00.000Z`), plus standard ISO 8601 |
| **Bilingual & Rotated Sheets** | English (InBody 270) + Vietnamese (InBody 270S, including comma decimals like `74,2`, `-5,4`), 90°/270° rotated photos resized by longest edge `<= 1280px` |
| **Out-of-Order Historical Scan** | Scanning a 2025 sheet (`24. 12. 2025 07:42`) when a 2026 weight (`2026.11.28. 21:03`) already exists saves to `inbody_records` WITHOUT overwriting Profile `currentWeightKg` |
| **API Infrastructure Guardrails** | Global prefix `POST /api/v1/inbody/scan`; Express JSON body limit raised to `6mb` (vs default `100kb`); structured error codes `400`/`422`/`503`/`504` |

---

## 2. Requirements & Edge Case Traceability Matrix

| Requirement / Edge Case | Test Case IDs | Verification Type |
|---|---|---|
| **AC-1** Profile trailing `Scan InBody` button + stray gear cleanup | TC-035, TC-036 | Manual / Expo Go + Static Audit |
| **AC-2** Action Sheet, cancel, permissions, longest-edge resize (`<= 1280px`, `0.8`, 90° rotated) | TC-025, TC-037, TC-038 | Automated (Suite C) + Manual Expo Go |
| **AC-3** `POST /api/v1/inbody/scan` validation, 14-field JSON, mixed dates, bilingual EN/VI, rotated, errors | TC-001..TC-011, TC-028..TC-034 | Automated (Suites A & D) |
| **AC-4** Review screen HIG Inset Grouped, 14 fields, signed `kg`/`lbs` & comma decimals, highlights, contrast | TC-020..TC-027, TC-040, TC-041 | Automated (Suite C) + Manual HIG Audit |
| **AC-5** Atomic SQLite 14-field persistence + `currentWeightKg` sync by `measuredAt` (2025 vs 2026) | TC-012..TC-019, TC-042 | Automated (Suites A & B) + Manual |
| **AC-6** Offline fallback, permission denial, partial extraction, invalid image, timeout/abort | TC-020..TC-024, TC-030..TC-033, TC-038..TC-039 | Automated (Suites C & D) + Manual |
| **AC-7** All TDD tests + `tsc --noEmit` green | All automated suites + `pnpm -r run typecheck` | Automated CI / Local |

---

## 3. Detailed Test Cases

### Suite A — 14-Field Zod Schemas & Physiological Bounds (`packages/shared/src/schemas/inbody.test.ts`)

| ID | Scenario | Input / Action | Expected Result |
|---|---|---|---|
| **TC-001** | Valid scan request payload | Valid base64 JPEG/PNG/WebP under `5_500_000` chars | `inbodyScanRequestSchema.safeParse` succeeds |
| **TC-002** | Invalid scan request payloads | Empty base64, corrupted base64, `application/pdf`, or `> 5_500_000` chars | Rejected by `inbodyScanRequestSchema` |
| **TC-003** | Metric key exports & full 14-field extraction | `INBODY_CORE_METRIC_KEYS` (8), `INBODY_EXTENDED_METRIC_KEYS` (6), `INBODY_METRIC_KEYS` (14); full InBody 270 EN & InBody 270S VI extraction | All 14 fields + 14 confidence flags pass `InBodyExtractionSchema` |
| **TC-004** | Partial extraction & invalid confidence | Unreadable optional fields (`null`, `confidence: 'low'`); invalid enum `'certain'` | Partial passes; invalid confidence rejected |
| **TC-005** | Full 14-field & minimal 2-field `InBodyRecordInputSchema` / `InBodyRecordSchema` | All 14 fields present; minimal (`measuredAt` + `weightKg`, other 12 `null`); syncable entity (`id`, `createdAt`, `updatedAt`, `deletedAt`) | Succeeds |
| **TC-006** | Missing required `measuredAt` or `weightKg` | `measuredAt: null` or `weightKg: null` on save | Rejected by `inbodyRecordInputSchema` |
| **TC-007** | Signed `fatControlKg` & `muscleControlKg` | Negative (`-5.4`, `-1.5`), zero (`0`), and positive (`+2.1`, `+4.2`) values | All valid signed values pass |
| **TC-008** | Date guardrails | Impossible calendar date (`2026-02-30`), pre-2000 (`1999-12-31`), future (`> now + 24h`) | Rejected |
| **TC-009** | Core 8-metric physiological bounds | Out-of-bounds `weightKg`, `skeletalMuscleMassKg`, `bodyFatPercentage`, `bodyFatMassKg`, `visceralFatLevel`, `bmrKcal`, `inbodyScore` (and non-integers) | Every violation rejected |
| **TC-010** | Extended 6-field bounds | Out-of-bounds `bmi` (`9.9`/`80.1`), `waistHipRatio` (`0.49`/`1.51`), `recommendedCalorieKcal` (`799`/`6001`/`2150.5`), `fatControlKg` (`-150.1`/`150.1`), `muscleControlKg` (`-50.1`/`100.1`), `deviceModel` (`''`, 61 chars) | Every violation rejected |
| **TC-011** | Cross-field physiological sanity | `BFM >= weight`, `SMM >= weight`, or `SMM + BFM > weight` | Rejected by `superRefine` |

### Suite B — Mixed Date Normalization & `currentWeightKg` Sync (`packages/shared/src/domain/inbody.test.ts`)

| ID | Scenario | Input / Action | Expected Result |
|---|---|---|---|
| **TC-012** | InBody 270 EN date (`YYYY.MM.DD. HH:mm`) | `'2026.11.28. 21:03'` | `normalizeInBodyDateString` → `'2026-11-28T21:03:00.000Z'` |
| **TC-013** | InBody 270S VI date (`DD. MM. YYYY HH:mm`) | `'24. 12. 2025 07:42'` | `normalizeInBodyDateString` → `'2025-12-24T07:42:00.000Z'` |
| **TC-014** | Standard ISO 8601 date & datetime | `'2026-12-20'` and `'2026-12-20T08:30:00.000Z'` | Normalized deterministically to UTC ISO 8601 & epoch ms |
| **TC-015** | Invalid mixed / ISO dates & times | `'2026.02.30. 10:00'`, `'31. 04. 2025 08:00'`, `'2026.11.28. 25:99'`, `'1999-12-31'`, future `> now + 24h` | Returns `null` |
| **TC-016** | First-ever scan & newer scan sync | No prior timestamps (`null`/`null`); or 2026 sheet (`2026.11.28. 21:03`) over 2025 record (`24. 12. 2025 07:42`) | `shouldSyncInBodyWeightToProfile` → `true`; `buildProfileWeightSyncPatch` returns `{ currentWeightKg, weightUpdatedAt }` |
| **TC-017** | Equal timestamp boundary (`>=`) | `incomingMeasuredAtMs === latestRecordedMeasuredAtMs` | Returns `true` |
| **TC-018** | Out-of-order 2025 historical scan vs existing 2026 weight | Scanning `'24. 12. 2025 07:42'` when `'2026.11.28. 21:03'` exists on Profile / `inbody_records` | Returns `false`; `buildProfileWeightSyncPatch` → `null` (Profile `currentWeightKg` NOT overwritten) |
| **TC-019** | Manual weight newer vs unrelated profile edit | Manual `profileWeightUpdatedAtMs > incoming` → `false`; unrelated Profile `updatedAt` change while `profileWeightUpdatedAtMs < incoming` → `true` | Respects `weightUpdatedAt` independently of unrelated edits |

### Suite C — Offline, Partial Extraction, Rotated Resize & Units (`packages/shared/src/domain/inbody-workflow.test.ts`)

| ID | Scenario | Input / Action | Expected Result |
|---|---|---|---|
| **TC-020** | Online vs Offline scan availability | `{ isOnline: true }` vs `{ isOnline: false }` | Online → `ai_scan`; Offline → `manual_fallback` (`reason: 'OFFLINE'`) |
| **TC-021** | Full 14-field high-confidence extraction | All 14 fields present & `'high'` | `status: 'ready'`, `highlightedFields: []`, `canSaveDirectly: true` |
| **TC-022** | Partial extraction & low-confidence highlight | Optional fields `null` or non-null `'low'` confidence | `status: 'partial'`, flagged in `highlightedFields`, `canSaveDirectly: true` |
| **TC-023** | Missing required field (`weightKg` / `measuredAt`) | `weightKg: null` | `missingRequiredFields: ['weightKg']`, `canSaveDirectly: false` |
| **TC-024** | All-14-null extraction | All 14 fields `null` | `{ status: 'invalid_image', errorCode: 'INVALID_INBODY_IMAGE' }` |
| **TC-025** | 90°-rotated landscape & portrait resize calculation | Portrait `3024x4032`, 90°-rotated `4032x3024`, small `800x1100` (`maxDimension: 1280`) | Portrait → `{ height: 1280 }`, Landscape → `{ width: 1280 }`, Small → `null` (no upscale) |
| **TC-026** | Error mapping | `INVALID_INBODY_IMAGE`, `AI_TIMEOUT`, `AbortError` (`CANCELLED`), `OFFLINE`, `AI_SERVICE_UNAVAILABLE` | Correct recovery flags (`allowRetake`, `allowManualEntry`) |
| **TC-027** | Signed `kg`/`lbs` & Vietnamese comma decimal round-trip | Convert `weightKg: 74.2`, `fatControlKg: -5.4`, `muscleControlKg: 4.2`, `bmi: 23.4`, `waistHipRatio: 0.86`, `recommendedCalorieKcal: 2150`, `deviceModel: 'InBody 270S'` to `lbs` & parse back (including comma decimals `'74,2'`, `'-5,4'`) | Preserves negative/positive signs and metric accuracy (`±0.1 kg`) without drifting unitless fields |

### Suite D — NestJS `InBodyController` Unit & Validation Tests (`apps/api/src/inbody/inbody.controller.spec.ts`)

| ID | Scenario | Input / Action | Expected Result |
|---|---|---|---|
| **TC-028** | Happy path (InBody 270 EN, 14 fields) | Valid base64 JPEG + mocked `INBODY_VISION_PROVIDER` | Returns 14-field JSON matching `InBodyExtractionSchema` |
| **TC-029** | Mixed date normalization in controller response | Vision provider returns raw `'2026.11.28. 21:03'` (InBody 270) and `'24. 12. 2025 07:42'` (InBody 270S) | Controller normalizes `metrics.measuredAt` to `'2026-11-28T21:03:00.000Z'` and `'2025-12-24T07:42:00.000Z'` |
| **TC-030** | Bilingual InBody 270S (Vietnamese) & 90°-rotated photo | Vietnamese sheet with `deviceModel: 'InBody 270S'` + rotated photo warning | Returns valid 14-field `InBodyExtractionSchema` without false rejection |
| **TC-031** | Partial extraction without hallucination | Vision provider returns `null` optional fields with `'low'` confidence | Preserves exact `null`s and `'low'` flags |
| **TC-032** | Invalid / blurry / all-14-null image | Vision provider returns `isValidInBodySheet: false` or all 14 fields `null` | Throws `UnprocessableEntityException` (`422`, `code: 'INVALID_INBODY_IMAGE'`) |
| **TC-033** | Vision LLM timeout & outage | Timeout error / upstream error | Throws `GatewayTimeoutException` (`504`, `AI_TIMEOUT`) / `ServiceUnavailableException` (`503`, `AI_SERVICE_UNAVAILABLE`) |
| **TC-034** | `StandardSchemaValidationPipe` request validation | Empty base64, `application/pdf`, or oversized payload (`> 5_500_000` chars) | Throws `BadRequestException` (`400`) without invoking `INBODY_VISION_PROVIDER` |

### Suite E — Manual / On-Device Expo Go & Apple HIG Audit Checklist

| ID | Check | Acceptance Requirement |
|---|---|---|
| **TC-035** | Profile Header Cleanup | Top-left Large Title `"Profile"` / `"Hồ sơ"` has zero overlapping grey gear icon; top-right Settings button sits cleanly without overlap. |
| **TC-036** | `BODY METRICS` Trailing Scan Action | `[doc.viewfinder / document_scanner] Scan InBody` sits right-aligned on the `BODY METRICS` header, `13–14pt` medium, `>= 44x44pt` hit target via `hitSlop`, zero drop shadow. Tapping the 3-column card still opens quick manual edit. |
| **TC-037** | Action Sheet, Bilingual & 90°-Rotated Photo Compression | Native Action Sheet (Take Photo / Choose from Library / Cancel). Cancel returns silently. Tested with real **InBody 270 (EN)**, **InBody 270S (VI)**, and 90°-rotated sideways photo; resized `<= 1280px` longest edge at JPEG `0.8`. |
| **TC-038** | Permission Denied Recovery | Denying Camera or Library shows non-crashing alert with "Open Settings" + "Enter Manually" fallback. |
| **TC-039** | Offline & Loading Overlay Cancel | Airplane mode triggers Toast + immediate "Enter Manually" route. Online scan shows `"Reading InBody metrics..."` overlay with working Cancel (`AbortController`). |
| **TC-040** | Review Screen Apple HIG Layout (14 Fields) | Inset Grouped rows (`>= 44pt`, `0.5px` dividers), Native System Fonts (SF Pro / Roboto), 8 core + 6 extended optional fields (including signed Fat/Muscle Control & Device Model), `null`/`low` fields subtly highlighted, flat shadow-free Save button. |
| **TC-041** | Strict Color Contrast | Primary Save button renders `#FFFFFF` bold text on `#FF2D55` in Light Mode and `#000000` bold text on `#FF375F` in Dark Mode; max 1 primary pink element per viewport. |
| **TC-042** | Cold-Restart SQLite Persistence & 2025-vs-2026 Order | Force-closing and reopening Expo Go retains all 14 columns in `inbody_records`; scanning a 2025 InBody 270S sheet after a 2026 InBody 270 scan saves history WITHOUT overwriting Profile's 2026 `currentWeightKg`. |
