# Spec 003: InBody Sheet Scan & Health Metrics Extraction

## 1. Feature Overview
Enable Brofit users to upload or photograph an InBody body composition sheet (including **InBody 270** English and **InBody 270S** Vietnamese sheets) directly from the **Profile** screen's Body Metrics section, extract core and extended health metrics via a NestJS Vision AI endpoint, review/edit the extracted values (human-in-the-loop), and save them offline-first into SQLite while automatically syncing the latest weight to the user's Profile.

## 2. Functional Requirements (FN)
1. **Entry Point on Profile (`apps/mobile/src/app/(tabs)/profile.tsx`):**
   - Place a trailing action button `[Scan Icon] Scan InBody` on the right side of the `BODY METRICS` (`CHỈ SỐ CƠ THỂ`) section header row (`doc.viewfinder` SF Symbol on iOS / `document_scanner` Material Icon on Android, `13–14pt` medium text, minimum `44x44pt` touch target via `hitSlop`, zero drop shadow).
   - Keep tapping the 3-column Body Metrics card dedicated to quick manual edit.
   - **Cleanup:** Remove any stray grey Settings gear icon overlapping the top-left `"Profile"` / `"Hồ sơ"` header title, ensuring the Large Title sits cleanly on the left and the Settings button sits cleanly on the top-right with zero overlap.
2. **Image Capture & Pre-processing:**
   - Tapping `Scan InBody` opens a native Action Sheet with 3 options: **Take Photo**, **Choose from Library**, and **Cancel**.
   - Use `expo-image-picker` and `expo-image-manipulator` (100% Expo Go compatible) to normalize EXIF orientation and resize the image by longest edge (`<= 1280px`, never upscaling, JPEG quality `0.8`) before upload so both portrait and 90°-rotated landscape photos remain legible.
3. **AI Extraction (`apps/api` — NestJS):**
   - Expose `@Controller('inbody')` + `@Post('scan')` under the global API prefix (`POST /api/v1/inbody/scan`), accepting the compressed image (`imageBase64` + `mimeType`) validated by `InBodyScanRequestSchema`. Raise Express JSON payload limit (e.g. `6mb`) in `bootstrap.ts` / `main.ts` so compressed base64 images are not rejected by Express's `100kb` default.
   - Call Vision LLM with Structured Output strictly matching `InBodyExtractionSchema` (`@brofit/shared`) to extract **14 metrics** (**8 core + 6 extended optional/nullable**), handling bilingual **English (InBody 270)** and **Vietnamese (InBody 270S)** labels, 90°/270° rotated sheets, comma decimals (`74,2`, `-5,4`), mixed printed date formats (`YYYY.MM.DD. HH:mm` and `DD. MM. YYYY HH:mm` normalized to strict ISO 8601), and `lbs` → `kg` normalization:
     - **8 Core Metrics:**
       1. `measuredAt` (strict ISO 8601 UTC timestamp string)
       2. `weightKg` (Weight / Cân nặng, kg)
       3. `skeletalMuscleMassKg` (SMM / Khối lượng cơ xương, kg)
       4. `bodyFatPercentage` (PBF / Phần trăm mỡ cơ thể, %)
       5. `bodyFatMassKg` (BFM / Khối lượng mỡ cơ thể, kg)
       6. `visceralFatLevel` (Visceral Fat Level / Cấp độ mỡ nội tạng, integer)
       7. `bmrKcal` (Basal Metabolic Rate / Tỷ lệ trao đổi chất cơ bản, integer kcal)
       8. `inbodyScore` (InBody Score / Điểm InBody, integer)
     - **6 Extended Optional / Nullable Fields:**
       9. `bmi` (BMI / Chỉ số khối cơ thể, kg/m²)
       10. `waistHipRatio` (WHR / Tỷ lệ eo-hông)
       11. `recommendedCalorieKcal` (Recommended calorie intake / Lượng calo khuyến nghị, integer kcal)
       12. `fatControlKg` (Fat Control / Kiểm soát mỡ, signed kg — negative/zero/positive)
       13. `muscleControlKg` (Muscle Control / Kiểm soát cơ, signed kg — negative/zero/positive)
       14. `deviceModel` (InBody model identifier, e.g., `'InBody 270'`, `'InBody 270S'`)
   - Return per-field `confidence` flags (`'high' | 'medium' | 'low'`) for all 14 keys and `null` for unreadable fields instead of hallucinating values.
   - Return structured HTTP errors: `400` (`INVALID_REQUEST`), `422` (`INVALID_INBODY_IMAGE`), `503` (`AI_SERVICE_UNAVAILABLE`), `504` (`AI_TIMEOUT`).
4. **Review & Confirm Screen (`apps/mobile/src/app/inbody-review.tsx`):**
   - Display an **Apple HIG Inset Grouped** form pre-filled with extracted core + extended metrics (mass fields including signed `fatControlKg`/`muscleControlKg` converted to the user's preferred `weightUnit` `kg`/`lbs`, always stored in canonical metric).
   - Highlight any `null` or `confidence === 'low'` fields subtly so the user can manually fill or correct them before saving.
   - Require `measuredAt` and `weightKg` before saving; allow all other 12 fields to remain empty (`null`).
   - Include a flat Primary `"Save"` button (zero shadow) and a `"Retake"` / `"Cancel"` action.
5. **Offline Persistence & Profile Sync:**
   - On `"Save"`, run a single atomic SQLite transaction (`expoDb.withTransactionAsync`) that inserts a new record into `inbody_records` (Drizzle ORM) with all 14 metric columns (`measured_at` integer UTC epoch ms) + `id` (UUID), `created_at`, `updated_at`, `deleted_at: null`, and `sync_status: 'PENDING'`.
   - Track `weight_updated_at` on `user_profiles` independently of unrelated profile edits (`displayName`, `goal`, `equipment`). Automatically update `currentWeightKg` and `weightUpdatedAt` on Profile **only if** `incomingMeasuredAtMs >= Math.max(latestRecordedMeasuredAtMs ?? 0, profileWeightUpdatedAtMs ?? 0)`, and immediately reflect the update on the Body Metrics card.

## 3. Non-Functional Requirements (NFN)
- **100% Expo Go Compatible:** Use ONLY `expo-image-picker` and `expo-image-manipulator`. No custom native camera/OCR modules.
- **Apple HIG & Soft UI Compliance:** Use Native System Fonts (SF Pro / Roboto), Inset Grouped Lists (`44pt+` row height, `0.5px` inset dividers), zero shadows on buttons, and strict color contrast (`#FFFFFF` on Light `#FF2D55`, `#000000` on Dark `#FF375F`).
- **Performance:** Image compression happens off the main interaction path; show a clean loading overlay (`"Reading InBody metrics..."`) during the API call with a timeout/cancel option (`AbortController`).
- **Type Safety:** TypeScript `strict: true`, zero `any` types.

## 4. Data & State Contract
- **`packages/shared`:**
  - `INBODY_CORE_METRIC_KEYS` (8 keys), `INBODY_EXTENDED_METRIC_KEYS` (6 keys), `INBODY_METRIC_KEYS` (all 14 keys).
  - `InBodyScanRequestSchema` (`inbodyScanRequestSchema`): validates non-empty valid base64 `imageBase64` (`<= 5_500_000` chars) and `mimeType` (`'image/jpeg' | 'image/png' | 'image/webp'`).
  - `InBodyExtractionSchema` (`inbodyExtractionSchema`): `{ metrics: { ...14 nullable fields }, confidence: Record<InBodyMetricKey, 'high' | 'medium' | 'low'>, warnings: string[] }`.
  - `InBodyRecordInputSchema` & `InBodyRecordSchema` (`inbodyRecordSchema`, extending `syncableEntitySchema`): validates realistic physiological bounds for all 14 fields:
    - `measuredAt`: valid ISO 8601 date/datetime (or normalized from `YYYY.MM.DD. HH:mm` / `DD. MM. YYYY HH:mm`), `>= 2000-01-01`, `<= now + 24h` (rejects invalid calendar dates like `2026-02-30` or `31. 04. 2025`). Strictly **required** on save.
    - `weightKg`: `20–300` kg. Strictly **required** on save.
    - `skeletalMuscleMassKg`: `5–120` kg (optional/nullable).
    - `bodyFatPercentage`: `2–70` % (optional/nullable).
    - `bodyFatMassKg`: `1–200` kg (optional/nullable).
    - `visceralFatLevel`: integer `1–30` (optional/nullable).
    - `bmrKcal`: integer `500–5000` kcal (optional/nullable).
    - `inbodyScore`: integer `0–100` (optional/nullable).
    - `bmi`: `10–80` (optional/nullable).
    - `waistHipRatio`: `0.5–1.5` (optional/nullable).
    - `recommendedCalorieKcal`: integer `800–6000` kcal (optional/nullable).
    - `fatControlKg`: signed `-150` to `+150` kg (optional/nullable).
    - `muscleControlKg`: signed `-50` to `+100` kg (optional/nullable).
    - `deviceModel`: trimmed string `1–60` chars (optional/nullable).
    - Cross-field physiological sanity: `bodyFatMassKg < weightKg`, `skeletalMuscleMassKg < weightKg`, and `skeletalMuscleMassKg + bodyFatMassKg <= weightKg` when present.
  - Pure domain helpers in `@brofit/shared`: `normalizeInBodyDateString`, `parseInBodyMeasuredAtMs`, `shouldSyncInBodyWeightToProfile`, `buildProfileWeightSyncPatch`, `computeInBodyResizeTarget`, `resolveInBodyScanAvailability`, `evaluateInBodyExtraction`, `mapInBodyScanError`, `convertInBodyMetricsToDisplay`, `parseInBodyReviewFormToMetric`.
- **`apps/mobile/src/db` (Drizzle SQLite):**
  - New table `inbody_records` with all 14 metric columns (`measured_at` integer UTC epoch ms, `weight_kg`, `skeletal_muscle_mass_kg`, `body_fat_percentage`, `body_fat_mass_kg`, `visceral_fat_level`, `bmr_kcal`, `inbody_score`, `bmi`, `waist_hip_ratio`, `recommended_calorie_kcal`, `fat_control_kg`, `muscle_control_kg`, `device_model`) + `id`, `created_at`, `updated_at`, `deleted_at`, `sync_status`.
  - Extend `user_profiles` with nullable `weight_updated_at` (integer UTC epoch ms) via Drizzle migration.
- **`apps/mobile` Server State:**
  - TanStack Query `useMutation` for `POST /api/v1/inbody/scan` with `AbortController` cancellation support.

## 5. Edge Cases
1. **Offline Mode:** If the device has no internet connection when tapping `Scan InBody`, show a clear Toast explaining AI scan requires internet and offer an immediate **"Enter Manually"** fallback to open the empty Review form.
2. **Invalid / Blurry Image:** If the backend cannot detect an InBody sheet, return a structured `422` error (`INVALID_INBODY_IMAGE`) and prompt the user to retake or enter manually.
3. **All-Null Extraction:** If Vision AI returns 0 readable metrics across all 14 fields, treat the result as `INVALID_INBODY_IMAGE` (`422`).
4. **Permission Denied:** If Camera or Photo Library permission is denied, display a non-crashing alert guiding the user to OS Settings (`Linking.openSettings()`) plus an **"Enter Manually"** option.
5. **Action Sheet / Picker Cancelled:** If the user taps Cancel or dismisses the Camera/Library picker (`result.canceled === true`), return silently to Profile with zero error toast and zero API call.
6. **Partial Extraction:** If some fields are unreadable (`null`) or flagged `confidence: 'low'`, highlight those fields subtly on the Review screen and allow the user to fill them in or save with optional fields empty (only `measuredAt` and `weightKg` are strictly required to save).
7. **Mixed InBody 270 / 270S Date Formats:** Normalize both `YYYY.MM.DD. HH:mm` (e.g., `2026.11.28. 21:03` on InBody 270) and `DD. MM. YYYY HH:mm` (e.g., `24. 12. 2025 07:42` on InBody 270S) into strict ISO 8601 (`2026-11-28T21:03:00.000Z`, `2025-12-24T07:42:00.000Z`). Reject impossible calendar dates (`2026.02.30. 10:00`, `31. 04. 2025 08:00`), invalid hours/minutes (`25:99`), pre-2000 dates, and future dates `> now + 24h`.
8. **Bilingual Sheets (English InBody 270 & Vietnamese InBody 270S):** Accurately extract both Vietnamese and English printed labels, comma decimal separators (`74,2`, `-5,4`), signed control values (`-5.4 kg`, `+4.2 kg`), and `deviceModel` (`InBody 270` / `InBody 270S`).
9. **90-Degree Rotated Photos:** Resize by longest edge (`<= 1280px`, never upscaling) and normalize orientation so 90°/270° rotated photos remain sharp and extract cleanly without false `INVALID_INBODY_IMAGE` errors.
10. **Out-of-Order Historical Scan & Manual Weight Independence:** Scanning an older historical sheet (e.g., a 2025 sheet `24. 12. 2025 07:42` when a 2026 weight `2026.11.28. 21:03` already exists) or a sheet older than Profile's manual `weightUpdatedAt` MUST save to `inbody_records` WITHOUT overwriting Profile's newer `currentWeightKg`. Editing unrelated Profile fields (`displayName`, `equipment`) must NOT advance `weightUpdatedAt`.
11. **InBody Sheet Printed in Imperial (`lbs`):** Vision AI normalizes all mass metrics (including `fatControlKg` and `muscleControlKg`) into canonical `kg` with a warning note; Review UI converts signed mass metrics cleanly between `kg` and `lbs`.
12. **Oversized / Invalid Upload Payload:** Reject empty base64, corrupted base64, non-image MIME (`application/pdf`), and oversized payloads (`> 5_500_000` chars) with `400 INVALID_REQUEST` before invoking the Vision provider.
13. **Request Timeout / User Abort Mid-Scan:** Support cancelling an in-flight scan via `AbortController` (`CANCELLED`) and handle Vision LLM timeouts (`504 AI_TIMEOUT`) or provider outages (`503 AI_SERVICE_UNAVAILABLE`) with Retake / Enter Manually recovery.
14. **Atomic Save Failure Resilience:** Saving to `inbody_records` and syncing `user_profiles.currentWeightKg` executes inside a single SQLite transaction so a failure leaves no partial write.

## 6. Acceptance Criteria (AC)
- [ ] **AC-1:** `Scan InBody` trailing button renders cleanly next to the `BODY METRICS` header on Profile (`44x44pt` touch target via `hitSlop`, zero drop shadow), and any stray/overlapping top-left gear icon is removed.
- [ ] **AC-2:** Tapping `Scan InBody` opens the native Action Sheet (Take Photo / Choose from Library / Cancel), handles silent cancel & permission denial gracefully, and resizes selected images (including 90°-rotated landscape photos) by longest edge `<= 1280px` at JPEG `0.8` before upload.
- [ ] **AC-3:** `POST /api/v1/inbody/scan` validates payloads via `InBodyScanRequestSchema`, supports bilingual **InBody 270 (EN)** / **InBody 270S (VI)** and 90°-rotated sheets, normalizes `YYYY.MM.DD. HH:mm` and `DD. MM. YYYY HH:mm` dates into strict ISO 8601, and returns structured 14-field JSON matching `InBodyExtractionSchema` (or structured `400`/`422`/`503`/`504` errors).
- [ ] **AC-4:** Review screen (`inbody-review.tsx`) displays core + optional extended metrics in Apple HIG Inset Grouped format (converted to user's `weightUnit` including signed `fatControlKg`/`muscleControlKg`, highlighting `null` and `'low'` confidence fields, flat shadow-free buttons, `#FFFFFF` on Light `#FF2D55` / `#000000` on Dark `#FF375F`), allowing edits before saving.
- [ ] **AC-5:** Saving atomically persists all 14 metric columns to SQLite (`inbody_records` with `id`, `measured_at`, `updated_at`, `deleted_at`, `sync_status: 'PENDING'`) and updates Profile's `currentWeightKg` + `weightUpdatedAt` ONLY if `measuredAt` is newer than or equal to the latest known weight timestamp (e.g., scanning a 2025 sheet never overwrites a 2026 weight).
- [ ] **AC-6:** Offline fallback (Toast + "Enter Manually"), permission denial, partial extraction, invalid image, timeout/abort, bilingual sheets, rotated photos, and out-of-order date edge cases work without crashing Expo Go.
- [ ] **AC-7:** All TDD unit/integration tests and `tsc --noEmit` pass with zero errors.
