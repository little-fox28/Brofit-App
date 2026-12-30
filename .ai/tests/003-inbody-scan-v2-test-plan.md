# Test Plan 003 (v2): Spec-First InBody Sheet Scan & Risk Hardening (100% Pure OCR — Zero LLM)

- **Single Source of Truth:** `.ai/specs/003-inbody-scan-v2.md`
- **Global Guardrails:** `.ai/rules/brofit-global.md`
- **Methodology:** **Strict Black-Box Spec-First TDD Red** (tests authored 100% from `003-inbody-scan-v2.md`; production code in v2 Wave 2 / 3A / 3B MUST conform to these tests)
- **Automated Spec-First Test Suites:**
  - **Suite S (`@brofit/shared`):** `packages/shared/src/domain/inbody-v2-spec.test.ts` (`TC-V2-S01`..`TC-V2-S10`)
  - **Suite A (`@brofit/api`):** `apps/api/src/inbody/inbody-v2-spec.spec.ts` (`TC-V2-A01`..`TC-V2-A07`)
  - **Suite O (`services/ocr-local`):** `services/ocr-local/test_v2_spec_risks.py` (`TC-V2-O01a`..`TC-V2-O10`)
  - **Suite M (`@brofit/mobile` + Expo Go Audit):** Mobile UX, History, Duplicate Modal, `kv-store` Crash Safety & Accessibility (`TC-V2-M01`..`TC-V2-M11`)

---

## 1. Acceptance Criteria (`AC-1`..`AC-10`) Traceability Matrix

| AC | Priority | Spec Summary | Mapped Test Cases | Baseline Status |
| :--- | :---: | :--- | :--- | :---: |
| **AC-1** | `MVP` | Profile `Scan InBody` button (`44×44pt`, zero shadow), pre-capture offline check, Action Sheet, permissions, silent cancel, longest-edge `<= 1280px` JPEG `0.8` | `TC-V2-S01`, `TC-V2-S02`, `TC-V2-M01`, `TC-V2-M02` | `PASS` (Shared) |
| **AC-2** | `MVP` (+ `180°` Hardening) | `POST /api/v1/inbody/scan` → CPU `RapidOCR` + Deterministic Spatial Parser (**Zero LLM**), 14 metrics (EN 270 & VI 270S), `90°`/`180°`/`270°` auto-orientation, `lbs`→`kg`, `SMM+BFM<=Weight`, `<20` chars / `0/14` → `422 INVALID_INBODY_IMAGE` | `TC-V2-A01`, `TC-V2-A02`, `TC-V2-A03`, `TC-V2-O01a`, `TC-V2-O01b`, `TC-V2-O02` | `PASS` (`0°/90°/270°/lbs`)<br>**`RED` (`180°` — `TC-V2-O01b`)** |
| **AC-3** | `MVP` | Atomic SQLite 14-column + sync-column persistence & chronological Profile `currentWeightKg` + `weightUpdatedAt` sync | `TC-V2-S02`, `TC-V2-M03` | `PASS` |
| **AC-4** | `Hardening` | Local gym wall-clock `measuredAt` → accurate UTC ISO 8601 / epoch ms via `timezoneOffsetMinutes` (zero `+7h` shift or same-day misordering — **R3.7**) | `TC-V2-S03`, `TC-V2-S04`, `TC-V2-A06` | **`RED` (3/3 failing)** |
| **AC-5** | `Hardening` | Duplicate-scan detection (`measuredAt ±60s` AND `weightKg ±0.1 kg` on non-deleted rows) prompting **Replace Existing / Save as New / Cancel** (**R5.1**) | `TC-V2-S05`, `TC-V2-S06`, `TC-V2-M04` | **`RED` (2/2 failing)** |
| **AC-6** | `Hardening` | InBody History screen (view 14 metrics, edit, soft-delete `deleted_at`) + deterministic Profile weight reconciliation when latest record is edited/deleted (**FN-01, R5.3**) | `TC-V2-S07`, `TC-V2-S08`, `TC-V2-M05` | **`RED` (2/2 failing)** |
| **AC-7** | `Hardening` | Localized VI/EN validation error codes (**R4.5**), dirty-form discard Alert (**R7.3**), `kv-store` crash-safe draft (**R5.4**), small-screen keyboard visibility (**R7.2**) | `TC-V2-S10`, `TC-V2-M06`, `TC-V2-M07`, `TC-V2-M08`, `TC-V2-M09` | **`RED` (`TC-V2-S10` failing)** |
| **AC-8** | `Hardening` | Single-candidate `PBF`/`BMI` contradiction downgrade + warning (**R3.3**), multi-section disagreement `> 0.5` (**R3.6**), non-270/270S warning (**R2.1**), third-party brand rejection (**R2.3**), low-res `< 600px` warning (**R1.7**), uncorroborated single-section confidence cap at `'medium'` (**R7.4**) | `TC-V2-O06`, `TC-V2-O07`, `TC-V2-O08`, `TC-V2-O09`, `TC-V2-O10` | **`RED` (5/5 failing)** |
| **AC-9** | `Hardening` | `Image.MAX_IMAGE_PIXELS = 16_000_000` (**R6.3**), `asyncio.Semaphore(MAX_CONCURRENT_OCR)` (**R8.4**), diagnostic `POST /ocr` disabled outside dev (**R6.2**), non-PII metrics & zero image logging (**R6.1, R8.5**), `503 OCR_UNAVAILABLE` & `504 OCR_TIMEOUT` wire codes (**R7.1**) | `TC-V2-S09`, `TC-V2-A04`, `TC-V2-A05`, `TC-V2-A07`, `TC-V2-O03`, `TC-V2-O04`, `TC-V2-O05` | **`RED` (6/7 failing; `TC-V2-A07` PASS)** |
| **AC-10** | `Phase 2 Backlog` | JWT auth, `@nestjs/throttler` rate limiting, strict CORS (**R6.5**), `inbody_records` cloud sync (**R5.6**), extended models/thermal rolls (**R2.1, R2.2**), 4-corner warp & live camera framing overlay (**R1.1, R1.4**) | `TC-V2-P2-01`..`TC-V2-P2-04` | Deferred to Phase 2 |

---

## 2. Risk Matrix (`Category 1` – `Category 8`) Traceability

| Category | Risk IDs & Required Mitigation | Priority | Test Case IDs |
| :--- | :--- | :---: | :--- |
| **Cat 1: Image Capture & Quality** | **R1.1/R1.2** Pre-camera framing tips & partial `null`/`'low'` fallback; **R1.3/R1.4** Deskew & slope `> 0.16` skew warning; **R1.5** Partial crop flow; **R1.6** `0°/90°/180°/270°` auto-orientation; **R1.7** `< 600px` low-res warning & `'medium'` cap; **R1.8** HEIC/PNG/WebP → JPEG `0.8`; **R1.9** Multi-sheet header ambiguity *(Phase 2 / Hardening)* | `MVP` + `Hardening` | `TC-V2-S01`, `TC-V2-S02`, `TC-V2-O01a`, `TC-V2-O01b`, `TC-V2-O09`, `TC-V2-M02` |
| **Cat 2: OCR Engine & Sheet Variants** | **R2.1** Non-270/270S model warning; **R2.2** Thermal roll out-of-scope notice *(Phase 2)*; **R2.3** Negative brand check (`accuniq`, `tanita`, `evolt`, `omron`); **R2.4/R2.5** Stamp/watermark resilience; **R2.6/R2.7/R2.8** Tight kerning, missing VI diacritics, comma decimals & Unicode minus | `Hardening` | `TC-V2-O10`, `TC-V2-S01`, `TC-V2-P2-03` |
| **Cat 3: Parser & Data Integrity** | **R3.1** Ruler/range exclusion; **R3.2/R3.3** `SMM+BFM<=Weight` & single-candidate `PBF`/`BMI` physics contradiction downgrade + warning; **R3.4** Bounds validation; **R3.5** Clipped `inbodyScore`; **R3.6** Multi-section divergence `> 0.5`; **R3.7** Wall-clock timezone → UTC | `Hardening` | `TC-V2-S01`, `TC-V2-S03`, `TC-V2-S04`, `TC-V2-A06`, `TC-V2-O06`, `TC-V2-O07` |
| **Cat 4: Localization & Units** | **R4.1** Mixed `YYYY.MM.DD.` & `DD. MM. YYYY` dates; **R4.2/R4.3** `lbs` → `kg` (`1 lb = 0.45359237 kg`) & `ft/in` height support; **R4.4** Comma decimal inputs; **R4.5** Typed `errorCode` localized in VI & EN | `Hardening` | `TC-V2-S02`, `TC-V2-S10`, `TC-V2-O02`, `TC-V2-M06` |
| **Cat 5: Duplicate, History & Sync** | **R5.1** Duplicate check (`±60s` & `±0.1 kg`); **R5.2** Out-of-order historical scan protection; **R5.3** History list + edit + soft-delete + Profile rollback; **R5.4** `kv-store` crash-safe draft; **R5.5** Concurrency ref-lock; **R5.6** Cloud sync *(Phase 2)* | `Hardening` | `TC-V2-S02`, `TC-V2-S05`..`TC-V2-S08`, `TC-V2-M04`, `TC-V2-M05`, `TC-V2-M08`, `TC-V2-M10` |
| **Cat 6: Privacy, Security & Abuse** | **R6.1** Zero raw base64/image persistence or logging; **R6.2** Gate diagnostic `POST /ocr` outside dev; **R6.3** `Image.MAX_IMAGE_PIXELS = 16_000_000`; **R6.4** `5_500_000` base64 cap + `6mb` Express limit; **R6.5** JWT/throttler/CORS *(Phase 2)* | `Hardening` | `TC-V2-A01`, `TC-V2-A02`, `TC-V2-A07`, `TC-V2-O03`, `TC-V2-O05`, `TC-V2-P2-01` |
| **Cat 7: Error Handling & UX Recovery** | **R7.1** `OCR_TIMEOUT` & `OCR_UNAVAILABLE` wire codes (purge `AI_*`); **R7.2** Small-screen Android/iOS keyboard scrolling; **R7.3** Dirty-form discard confirmation Alert; **R7.4** Uncorroborated single-section confidence cap at `'medium'`; **R7.5** Preserve draft on SQLite write error | `Hardening` | `TC-V2-S09`, `TC-V2-A04`, `TC-V2-A05`, `TC-V2-O08`, `TC-V2-M07`, `TC-V2-M09` |
| **Cat 8: Operational & Deployment** | **R8.1/R8.2/R8.3** `/health` readiness, dev LAN hint, `OCR_SERVICE_URL` startup validation; **R8.4** `asyncio.Semaphore(MAX_CONCURRENT_OCR)` (`<= 2` dev default); **R8.5** Non-PII operational metrics | `Hardening` | `TC-V2-O04`, `TC-V2-A04`, `TC-V2-A07` |

---

## 3. Concrete Spec-First Test Cases

### 3.1 Suite S — Shared Domain & Contract Specifications (`packages/shared/src/domain/inbody-v2-spec.test.ts`)

| ID | Priority | AC / Risk | Input Fixture / Precondition | Expected Output / Contract |
| :--- | :---: | :--- | :--- | :--- |
| **TC-V2-S01** | `MVP` | `AC-1`, `AC-2`, `R3.4`, `R6.4` | 14 metric keys (`8` core + `6` extended); valid/empty `InBodyScanRequestSchema`; `InBodyRecordInputSchema` with `SMM (50) + BFM (35) > weightKg (75)`; partial `InBodyExtractionSchema` with 12 `null` optional fields | Valid request & partial extraction pass; empty base64 & conservation violation fail `safeParse()`. |
| **TC-V2-S02** | `MVP` | `AC-1`, `AC-3`, `R1.6`, `R5.2` | `computeInBodyResizeTarget` on `3024×4032`, `4032×3024`, `800×1100`; `shouldSyncInBodyWeightToProfile` with `2025` scan vs `2026` weight; `convertInBodyMetricsToDisplay` in `'lbs'` with signed `-5.4` / `+4.2` | `{ height: 1280 }`, `{ width: 1280 }`, `null` (no upscale); returns `false` (2026 preserved); preserves negative/positive signs in `lbs`. |
| **TC-V2-S03** | `Hardening` | `AC-4`, `R3.7`, Sec 4.2 | `normalizeInBodyDateString('24. 12. 2025 07:42', nowMs, -420)` (Vietnam `UTC+7`), `'2026.11.28. 21:03'` (`-420`), and `'2026.11.28. 21:03'` (`+300` US EST `UTC-5`) | Returns `'2025-12-24T00:42:00.000Z'`, `'2026-11-28T14:03:00.000Z'`, and `'2026-11-29T02:03:00.000Z'`. |
| **TC-V2-S04** | `Hardening` | `AC-4`, `R3.7` | Vietnam (`-420`): gym sheet printed `28. 12. 2026 07:42` (`00:42 UTC`) scanned after user manually updated Profile weight at `08:00` local (`01:00 UTC`) | `parseInBodyMeasuredAtMs` returns `00:42 UTC`; `shouldSyncInBodyWeightToProfile` returns `false` (newer `08:00` local manual weight preserved). |
| **TC-V2-S05** | `Hardening` | `AC-5`, `FN-05.2`, `R5.1` | `findDuplicateInBodyRecord` with active record `(T, 79.2 kg)` vs incoming `(T, 79.2 kg)` and boundary `(T + 60_000ms, 79.1 kg)` | Both return matching duplicate record `'rec-active-1'`. |
| **TC-V2-S06** | `Hardening` | `AC-5`, `FN-05.2`, `R5.1` | Incoming `(T + 61_000ms, 79.2 kg)`, `(T + 15_000ms, 79.4 kg)`, or exact timestamp/weight match against a soft-deleted row (`deletedAt !== null`) | Returns `null` for all 3 cases (saves cleanly as new). |
| **TC-V2-S07** | `Hardening` | `AC-6`, `FN-01.2`, `R5.3` | `reconcileProfileWeightAfterInBodyMutation` when soft-deleting latest `Dec 2026` scan (`77.5 kg`) with remaining active `Nov 2026` (`79.2 kg`) & `Dec 2025` (`82.0 kg`) records | Returns `{ action: 'update_profile', currentWeightKg: 79.2, weightUpdatedAt: T_2026_NOV }`. |
| **TC-V2-S08** | `Hardening` | `AC-6`, `FN-01.2`, `R5.3` | (a) Soft-deleting the last remaining InBody record (`remainingRecords: []`); (b) Editing latest record weight `77.5 → 76.8 kg` | (a) `{ action: 'preserve_manual' }`; (b) `{ action: 'update_profile', currentWeightKg: 76.8, weightUpdatedAt: T_2026_DEC }`. |
| **TC-V2-S09** | `Hardening` | `AC-9`, `FN-03.3`, `R7.1` | `mapInBodyScanError` given `TimeoutError`, `{ code: 'OCR_TIMEOUT' }`, `{ code: 'OCR_UNAVAILABLE' }`, and `TypeError('Network request failed')` | Emits `'OCR_TIMEOUT'` and `'OCR_UNAVAILABLE'` (`allowRetake: true`, `allowManualEntry: true`) — never legacy `'AI_TIMEOUT'` / `'AI_SERVICE_UNAVAILABLE'`. |
| **TC-V2-S10** | `Hardening` | `AC-7`, `FN-04.3`, `R4.5` | `parseInBodyReviewFormToMetric` with blank weight, invalid date `2026.02.30`, non-numeric `'abc'`, `weight: '450'`, and `SMM (45) + BFM (30) > Weight (70)` | Returns `{ ok: false, errorCode }` matching `'WEIGHT_REQUIRED'`, `'INVALID_DATE'`, `'INVALID_NUMBER'`, `'BOUNDS_EXCEEDED'`, `'PHYSIOLOGICAL_MISMATCH'`. |

---

### 3.2 Suite A — NestJS `POST /api/v1/inbody/scan` Black-Box Contract (`apps/api/src/inbody/inbody-v2-spec.spec.ts`)

| ID | Priority | AC / Risk | Input / Upstream Mock | Expected HTTP Status & Payload |
| :--- | :---: | :--- | :--- | :--- |
| **TC-V2-A01** | `MVP` | `AC-2`, `FN-03.1`, `R6.4` | `> 100kb` (`160 KB` raw → `213 KB` base64) valid JPEG; mocked `POST /extract` returns 14-field JSON | HTTP `200` matching `InBodyExtractionSchema`; **strictly 1 outbound HTTP call** to `${OCR_SERVICE_URL}/extract`. |
| **TC-V2-A02** | `MVP` | `FN-03.3`, `R6.4` | Empty `imageBase64`, `mimeType: 'application/pdf'`, or malformed base64 `'%%%not-valid-base64%%%'` | HTTP `400`; `fetch` is **never** called. |
| **TC-V2-A03** | `MVP` | `AC-2`, `FN-03.3` | Mocked `POST /extract` returns `{ isValidInBodySheet: false, reason: '...' }` | HTTP `422` with `{ code: 'INVALID_INBODY_IMAGE' }`. |
| **TC-V2-A04** | `Hardening` | `AC-9`, `FN-03.3`, `R7.1` | Upstream `fetch` throws `ECONNREFUSED` or returns HTTP `503` | HTTP `503` with `{ code: 'OCR_UNAVAILABLE' }` (NOT `'AI_SERVICE_UNAVAILABLE'`). |
| **TC-V2-A05** | `Hardening` | `AC-9`, `FN-03.3`, `R7.1` | Upstream `fetch` rejects with `TimeoutError` | HTTP `504` with `{ code: 'OCR_TIMEOUT' }` (NOT `'AI_TIMEOUT'`). |
| **TC-V2-A06** | `Hardening` | `AC-4`, Sec 4.2, `R3.7` | Request `{ imageBase64, mimeType: 'image/jpeg', timezoneOffsetMinutes: -420 }`; upstream returns printed `'24. 12. 2025 07:42'` | HTTP `200` with `metrics.measuredAt === '2025-12-24T00:42:00.000Z'`. |
| **TC-V2-A07** | `Hardening` | `AC-9`, Sec 4.4, `R6.1`, `R8.5` | Request containing distinctive `SENSITIVE_BIOMETRIC_INBODY_PHOTO_PAYLOAD_DO_NOT_LOG` marker triggering error | HTTP `503`; console / stdout / stderr logs contain **zero** occurrences of raw or base64 image data. |

---

### 3.3 Suite O — Python CPU RapidOCR & Deterministic Risk Hardening (`services/ocr-local/test_v2_spec_risks.py`)

| ID | Priority | AC / Risk | Input Fixture / Precondition | Expected Output / Behavior |
| :--- | :---: | :--- | :--- | :--- |
| **TC-V2-O01a** | `MVP` | `AC-2`, `R1.6` | `90°` clockwise and `270°` clockwise rotated `905×1280` 2-column InBody 270 JPEG submitted to `POST /extract` | HTTP `200`, `isValidInBodySheet: True`, `weightKg ≈ 79.2`, `skeletalMuscleMassKg ≈ 34.5`, `inbodyScore == 77`. |
| **TC-V2-O01b** | `Hardening` | `AC-2`, Sec 4.3, `R1.6` | `180°` upside-down `905×1280` 2-column InBody 270 JPEG submitted to `POST /extract` | Deterministically detects upside-down 2D layout, re-orients `180°`, extracts `weightKg ≈ 79.2`, `skeletalMuscleMassKg ≈ 34.5`, `inbodyScore == 77`, and emits an orientation auto-correction warning. |
| **TC-V2-O02** | `MVP` | `AC-2`, `FN-03.2` | 2-column `lbs` InBody 270 boxes (`176.4 lbs`, `77.2 lbs`, `35.3 lbs`, `-11.0 lbs`, `+4.4 lbs`, `BMI 25.8`, `PBF 20.0`) | All 5 mass metrics convert via `* 0.45359237`; non-mass fields stay untouched; `warnings` notes `lbs`→`kg` conversion. |
| **TC-V2-O03** | `Hardening` | `AC-9`, `NFN`, `R6.3` | Check `PIL.Image.MAX_IMAGE_PIXELS` & submit `4500×4000` (`18,000,000` px > `16 MP`) compressed PNG to `POST /extract` | `Image.MAX_IMAGE_PIXELS <= 16_000_000`; `POST /extract` rejects with HTTP `400` / `413` / `422` without OOM. |
| **TC-V2-O04** | `Hardening` | `AC-9`, `NFN`, `R8.4` | Fire `5` concurrent `POST /extract` requests via `httpx.AsyncClient` (`asyncio.gather`) against instrumented `0.08s` stub engine | All `5` requests complete with HTTP `200`, and `peak_workers <= 2` (`MAX_CONCURRENT_OCR` semaphore). |
| **TC-V2-O05** | `Hardening` | `AC-9`, `R6.2` | Set `NODE_ENV=production`, `APP_ENV=production`, `OCR_ENV=production`; call `POST /ocr`, `GET /health`, `POST /extract` | Diagnostic `POST /ocr` returns HTTP `403` or `404` (preventing raw header PII exposure); `/health` and `/extract` return `200`. |
| **TC-V2-O06** | `Hardening` | `AC-8`, `FN-03.2`, `R3.3` | `173cm`, `Weight=80.0`, `BFM=16.0` (`true PBF=20.0%`, `true BMI=26.73`), single OCR `PBF=38.0%` & `BMI=34.0` (`conf=0.97`) | `confidence["bodyFatPercentage"] == 'low'`, `confidence["bmi"] == 'low'`, and `warnings` flags both PBF and BMI physics contradictions. |
| **TC-V2-O07** | `Hardening` | `AC-8`, `R3.6` | `Weight` reads `74.2` in BCA (`conf=0.97`) and `79.2` in MFA (`conf=0.96`) — divergence `5.0 > 0.5` | `confidence["weightKg"]` downgraded to `'medium'` or `'low'` (never `'high'`) and `warnings` flags multi-section divergence. |
| **TC-V2-O08** | `Hardening` | `AC-8`, Sec 4.3, `R7.4` | Single-section right-pane numbers (`inbodyScore`, `visceralFatLevel`, `bmrKcal`, `recommendedCalorieKcal`, `waistHipRatio`, `fatControlKg`, `muscleControlKg`) with ONNX score `0.98` | Every uncorroborated single-section numeric field caps at `'medium'` (or `'low'`), never `'high'`. |
| **TC-V2-O09** | `Hardening` | `AC-8`, `R1.7` | Valid 2-column sheet scaled to `380×540` (`max(w, h) = 540 < 600px`) | Emits low-resolution warning (`< 600px`) and caps all field confidences at `'medium'` / `'low'`. |
| **TC-V2-O10** | `Hardening` | `AC-8`, `R2.1`, `R2.3` | (a) Header `[InBody770]`; (b) Competitor headers `ACCUNIQ BC380` and `TANITA MC-780MA` with generic Weight/BMI rows | (a) `isValidInBodySheet: True` + unverified-model review warning; (b) `isValidInBodySheet: False` (negative brand check). |

---

### 3.4 Suite M — Mobile UX, History, Duplicate Modal, Crash Recovery & Accessibility (`apps/mobile`)

| ID | Priority | AC / Risk | Precondition / User Action | Expected Behavior |
| :--- | :---: | :--- | :--- | :--- |
| **TC-V2-M01** | `MVP` | `AC-1`, `FN-01.1`, `FN-02.1` | Tap `Scan InBody` on Profile (`44×44pt`, zero drop shadow) in Airplane Mode vs Online | Offline shows Toast + Alert with immediate **Enter Manually** action; Online opens native Action Sheet (`Take Photo`, `Choose from Library`, `Cancel`). |
| **TC-V2-M02** | `Hardening` | `FN-02.3`, `R1.1`, `R1.2` | Select **Take Photo** (or view Action Sheet subtitle / first-time tip) | Displays concise framing guidance (*"Hold flat in good light, include the full sheet, avoid flash glare"*) before camera capture. |
| **TC-V2-M03** | `MVP` | `AC-3`, `FN-05.1` | Tap **Save** on valid Review form | Single `expoDb.withTransactionAsync` inserts 14-metric row (`sync_status: 'PENDING'`) and conditionally updates `user_profiles.currentWeightKg` + `weightUpdatedAt`. |
| **TC-V2-M04** | `Hardening` | `AC-5`, `FN-05.2`, `R5.1` | Save a scan whose `measuredAt` (`±60s`) and `weightKg` (`±0.1 kg`) match an existing non-deleted row | Presents Alert with **Replace Existing** (updates existing row in-place, `sync_status: 'PENDING'`), **Save as New** (inserts new UUID row), and **Cancel**. |
| **TC-V2-M05** | `Hardening` | `AC-6`, `FN-01.2`, `R5.3` | Open **InBody History** from Profile → view `FlashList` ordered by `measured_at DESC` → edit or soft-delete (`deleted_at`) latest record | Displays all 14 metrics in active `weightUnit`; editing/soft-deleting latest record deterministically reconciles `user_profiles.currentWeightKg` & `weightUpdatedAt` via `reconcileProfileWeightAfterInBodyMutation`. |
| **TC-V2-M06** | `Hardening` | `AC-7`, `FN-04.3`, `R4.5` | Switch app language to **Tiếng Việt (`vi`)** → submit invalid date, empty weight, or `SMM + BFM > Weight` on Review screen | Renders localized Vietnamese error copy via `i18next` keys mapped from `errorCode` — zero raw English strings. |
| **TC-V2-M07** | `Hardening` | `AC-7`, `FN-04.4`, `R7.3` | Edit any field on Review screen (`isDirty === true`) → tap **Back**, **Cancel**, or **Retake** | Prompts `"Discard unsaved changes?"` confirmation Alert before clearing draft or navigating away (clean unmodified form navigates immediately). |
| **TC-V2-M08** | `Hardening` | `AC-7`, `FN-05.4`, `R5.4` | Edit fields on Review screen → simulate OS background kill / cold restart → reopen app; then Save or Discard | `useInBodyDraftStore` hydrates in-progress draft & edits from `expo-sqlite/kv-store`; clears cleanly from `kv-store` on Save or explicit Discard. |
| **TC-V2-M09** | `Hardening` | `AC-7`, `FN-04.5`, `R7.2` | Focus lower inputs (`fatControl`, `muscleControl`, `deviceModel`) on small Android & iOS screens with software keyboard open | Focused row scrolls cleanly above the keyboard with full label & value visibility (`60 fps`, GPU-only animations). |
| **TC-V2-M10** | `Hardening` | `FN-02.6`, `R5.5` | Rapidly double-tap `Scan InBody`, source sheet option, or `Save` button (`< 100ms` apart) | Ref-level in-flight mutex (`useRef`) guarantees at most 1 picker session, 1 `/api/v1/inbody/scan` request, and 1 SQLite save transaction. |
| **TC-V2-M11** | `Hardening` | `NFN Accessibility` | Inspect `Scan InBody`, `Cancel`, `Save`, `Retake`, and every `MetricInputRow` under VoiceOver / TalkBack & large Dynamic Type | Explicit `accessibilityLabel` + `accessibilityRole`, `>= 44×44pt` touch targets, `numberOfLines={2}` unclipped labels, and explicit `"Review"` / `"Required"` text badges paired with tint (never color alone). |

---

### 3.5 Phase 2 Backlog (`AC-10` — Deferred to EAS Dev Build / Cloud Production)
- **`TC-V2-P2-01` (`R6.5`):** JWT auth guard, `@nestjs/throttler` (`10 scans/min/user`), and strict CORS allowlist on `POST /api/v1/inbody/scan`.
- **`TC-V2-P2-02` (`R5.6`):** Two-phase push/pull cloud sync of `inbody_records` (`PENDING` → `SYNCED`) and soft-delete tombstones.
- **`TC-V2-P2-03` (`R2.1, R2.2`):** Verified layout parsers & golden fixtures for InBody `120`, `370S`, `570`, `770`, `970` and single-column thermal rolls.
- **`TC-V2-P2-04` (`R1.1, R1.4, R1.9`):** Custom camera framing/glare/blur overlay, 4-corner homography perspective warp (`> 10°` skew), and multi-sheet detection.

---

## 4. Baseline Red Run Results (v2 Wave 1 — Zero Production Code Modified)

All 3 spec-first suites compile cleanly (`pnpm -r run typecheck` → **Exit `0` across all 4 workspaces**, `strict: true`, zero `any`; `pnpm --filter @brofit/api lint` → **`0` warnings, `0` errors**).

| Suite | Command | Total | `PASS` (MVP / Covered) | `FAIL` (TDD RED — Hardening Gaps) |
| :--- | :--- | :---: | :---: | :---: |
| **Suite S (`@brofit/shared`)** | `pnpm --filter @brofit/shared test -- src/domain/inbody-v2-spec.test.ts` | `10` | **`2`** (`TC-V2-S01..S02`) | **`8` RED** (`TC-V2-S03..S10`) |
| **Suite A (`@brofit/api`)** | `pnpm --filter @brofit/api test -- src/inbody/inbody-v2-spec.spec.ts` | `7` | **`4`** (`TC-V2-A01..A03`, `A07`) | **`3` RED** (`TC-V2-A04..A06`) |
| **Suite O (`services/ocr-local`)** | `services\ocr-local\.venv\Scripts\pytest.exe services/ocr-local/test_v2_spec_risks.py -v` | `11` | **`2`** (`TC-V2-O01a`, `O02`) | **`9` RED** (`TC-V2-O01b`, `O03..O10`) |
| **Combined Baseline** | — | **`28`** | **`8 PASSED`** | **`20 FAILED (TDD RED)`** |

### Exact Failing Assertions Driving Wave 2 / Wave 3A / Wave 3B

1. **`TC-V2-S03` & `TC-V2-S04` & `TC-V2-A06` — Wall-Clock Timezone Drift (`AC-4`, `R3.7`):**
   - `AssertionError: expected '2025-12-24T07:42:00.000Z' to be '2025-12-24T00:42:00.000Z'` (`normalizeInBodyDateString`, `parseInBodyMeasuredAtMs`, and `POST /api/v1/inbody/scan` currently stamp local gym wall-clock time directly as UTC `Z`, ignoring `timezoneOffsetMinutes = -420`).
2. **`TC-V2-S05` & `TC-V2-S06` — Missing Duplicate-Scan Detector (`AC-5`, `R5.1`):**
   - `Error: Spec 003 v2 (FN-05.2 / AC-5): Expected findDuplicateInBodyRecord to be exported from @brofit/shared`.
3. **`TC-V2-S07` & `TC-V2-S08` — Missing History Edit/Soft-Delete Profile Weight Reconciliation (`AC-6`, `R5.3`):**
   - `Error: Spec 003 v2 (FN-01.2 / AC-6): Expected reconcileProfileWeightAfterInBodyMutation to be exported from @brofit/shared`.
4. **`TC-V2-S09` & `TC-V2-A04` & `TC-V2-A05` — Legacy `AI_*` Error Codes Still Emitted (`AC-9`, `FN-03.3`, `R7.1`):**
   - `AssertionError: expected 'AI_TIMEOUT' to be 'OCR_TIMEOUT'` and `AssertionError: expected 'AI_SERVICE_UNAVAILABLE' to be 'OCR_UNAVAILABLE'`.
5. **`TC-V2-S10` — Untyped English Validation Strings (`AC-7`, `FN-04.3`, `R4.5`):**
   - `AssertionError: expected undefined to be 'WEIGHT_REQUIRED'` (`parseInBodyReviewFormToMetric` lacks typed `errorCode` for VI/EN `i18next` translation).
6. **`TC-V2-O01b` — `180°` Upside-Down Sheet Fails 2D Spatial Extraction (`AC-2`, `R1.6`):**
   - `AssertionError: assert None == 79.2 ± 0.15` (upside-down `180°` sheet matches `measuredAt` in inverted coordinates so `isValidInBodySheet=True`, leaving `weightKg=None` instead of triggering `180°` re-orientation + orientation warning).
7. **`TC-V2-O03` — Missing `16 MP` Decompression Bomb Pixel Cap (`AC-9`, `R6.3`):**
   - `AssertionError: Expected Image.MAX_IMAGE_PIXELS <= 16_000_000 (4096x4096), got 89478485`.
8. **`TC-V2-O04` — Unbounded Concurrent OCR Thread Execution (`AC-9`, `R8.4`):**
   - `AssertionError: Expected MAX_CONCURRENT_OCR semaphore to bound concurrent workers to <= 2, observed 5`.
9. **`TC-V2-O05` — Raw-PII Diagnostic `POST /ocr` Exposed in Production Mode (`AC-9`, `R6.2`):**
   - `AssertionError: Diagnostic POST /ocr leaks raw header PII and MUST return 403/404 in production, got 200`.
10. **`TC-V2-O06` — Single-Candidate `PBF`/`BMI` Physics Contradiction Accepted Silently as `'high'` (`AC-8`, `R3.3`):**
    - `AssertionError: assert 'high' == 'low'` (when `Weight=80, BFM=16` implies `PBF=20%`, misread `PBF=38%` is returned with `'high'` confidence and `warnings=[]`).
11. **`TC-V2-O07` — Multi-Section OCR Divergence (`74.2` vs `79.2`) Voted Silently as `'high'` (`AC-8`, `R3.6`):**
    - `AssertionError: Expected divergent multi-section weightKg confidence to downgrade from 'high', got 'high'`.
12. **`TC-V2-O08` — Uncorroborated Single-Section Numbers Marked `'high'` Instead of `'medium'` Cap (`AC-8`, `R7.4`):**
    - `AssertionError: Uncorroborated single-section metric 'inbodyScore' must cap at 'medium', got 'high'`.
13. **`TC-V2-O09` — Low-Resolution `< 600px` Image Missing Warning & Confidence Cap (`AC-8`, `R1.7`):**
    - `AssertionError: Expected low-resolution (< 600px) warning, got []`.
14. **`TC-V2-O10` — Non-270/270S Model (`InBody 770`) Missing Warning & Competitor Brands (`ACCUNIQ`/`TANITA`) Not Rejected (`AC-8`, `R2.1, R2.3`):**
    - `AssertionError: Expected unverified-model warning for InBody 770, got []`.
