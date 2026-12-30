# InBody Sheet Scan Architecture (Spec 003 v2 — 100% Pure OCR)

> **Living Architecture Document:** Synchronized with `.ai/specs/003-inbody-scan-v2.md`, `packages/shared/src/schemas/inbody.ts`, `packages/shared/src/domain/inbody.ts`, `apps/mobile/src/db/schema.ts`, `apps/api/src/inbody/inbody-ocr.port.ts`, and `services/ocr-local/README.md`. **Zero LLM / Zero VLM** — all extraction executes deterministically on CPU (`0 MB` GPU VRAM). Mobile UX and Backend/OCR hardening items in progress during v2 Wave 3 are annotated **`[v2 Wave 3A]`** / **`[v2 Wave 3B]`**.

---

## 1. 14-Field InBody Data & Timezone Contract (`@brofit/shared`)

All schemas and pure helpers live in `packages/shared/src/schemas/inbody.ts` and `packages/shared/src/domain/inbody.ts`, locked in v2 Wave 2 and shared directly across Mobile and NestJS (`StandardSchemaValidationPipe`).

### Request Contract — `POST /api/v1/inbody/scan`

- **Express Payload Limit (`apps/api/src/bootstrap.ts`):** `json({ limit: '6mb' })` registered prior to `app.init()`.
- **Validation Schema (`InBodyScanRequestSchema`):**
  - `imageBase64`: non-empty valid base64 string, max length `5_500_000` chars (~4 MB decoded).
  - `mimeType`: `'image/jpeg' | 'image/png' | 'image/webp'`.
  - `timezoneOffsetMinutes` *(optional int, `-840..840`)*: Matches JS `new Date().getTimezoneOffset()` (`utcMs = localWallClockAsUtcMs + timezoneOffsetMinutes * 60_000`; e.g., Vietnam `UTC+7` = `-420`, US EST `UTC-5` = `+300`). Strings already carrying an explicit `Z` or `[+-]HH:MM` suffix are parsed directly without double-shifting.

### 14 Extracted Metrics (8 Core + 6 Extended)

| Group | Field (`@brofit/shared`) | SQLite Column (`inbody_records`) | Bounds & Type | Save Requirement |
| :--- | :--- | :--- | :--- | :--- |
| **Core (1)** | `measuredAt` | `measured_at` (`integer` UTC epoch ms) | Valid ISO 8601 UTC (`2000-01-01` .. `now + 24h`), normalized from local wall-clock `YYYY.MM.DD. HH:mm` (270) & `DD. MM. YYYY HH:mm` (270S) via `timezoneOffsetMinutes` | **Required** |
| **Core (2)** | `weightKg` | `weight_kg` (`real`) | `20..300` kg | **Required** |
| **Core (3)** | `skeletalMuscleMassKg` | `skeletal_muscle_mass_kg` (`real`) | `5..120` kg (`< weightKg`) | Nullable |
| **Core (4)** | `bodyFatPercentage` | `body_fat_percentage` (`real`) | `2..70` % | Nullable |
| **Core (5)** | `bodyFatMassKg` | `body_fat_mass_kg` (`real`) | `1..200` kg (`< weightKg`) | Nullable |
| **Core (6)** | `visceralFatLevel` | `visceral_fat_level` (`integer`) | int `1..30` | Nullable |
| **Core (7)** | `bmrKcal` | `bmr_kcal` (`integer`) | int `500..5000` kcal | Nullable |
| **Core (8)** | `inbodyScore` | `inbody_score` (`integer`) | int `0..100` | Nullable |
| **Extended (9)** | `bmi` | `bmi` (`real`) | `10..80` kg/m² | Nullable |
| **Extended (10)** | `waistHipRatio` | `waist_hip_ratio` (`real`) | `0.5..1.5` | Nullable |
| **Extended (11)** | `recommendedCalorieKcal` | `recommended_calorie_kcal` (`integer`) | int `800..6000` kcal | Nullable |
| **Extended (12)** | `fatControlKg` | `fat_control_kg` (`real`) | signed `-150..+150` kg | Nullable |
| **Extended (13)** | `muscleControlKg` | `muscle_control_kg` (`real`) | signed `-50..+100` kg | Nullable |
| **Extended (14)** | `deviceModel` | `device_model` (`text`) | trimmed string `1..60` chars (e.g. `InBody 270`, `InBody 270S`) | Nullable |

- **Cross-Field Physiological Sanity (`superRefine`):** When present, `bodyFatMassKg < weightKg`, `skeletalMuscleMassKg < weightKg`, and `skeletalMuscleMassKg + bodyFatMassKg <= weightKg`.
- **Typed Review Form Error Codes (`InBodyReviewValidationErrorCode`):** `'INVALID_DATE' | 'WEIGHT_REQUIRED' | 'INVALID_NUMBER' | 'BOUNDS_EXCEEDED' | 'PHYSIOLOGICAL_MISMATCH'` mapped to localized VI/EN `i18next` strings on Mobile.
- **Pure-OCR HTTP Error Contract (`InBodyApiErrorCode`):**

| HTTP Status | Error Code (`code`) | Trigger |
| :--- | :--- | :--- |
| `400` | `INVALID_REQUEST` | Invalid/empty base64, unsupported MIME (`application/pdf`), out-of-range `timezoneOffsetMinutes`, or payload `> 5_500_000` chars (rejected by `StandardSchemaValidationPipe` before calling `services/ocr-local`). |
| `422` | `INVALID_INBODY_IMAGE` | `services/ocr-local` returns `isValidInBodySheet: false` (`< 20` OCR chars, `0/14` metrics, or third-party brand like `ACCUNIQ`/`TANITA`), all 14 fields `null`, or physiological conservation failure. |
| `503` | `OCR_UNAVAILABLE` | `services/ocr-local` unreachable (`ECONNREFUSED`), unhealthy (`5xx`), or returns malformed non-JSON output (`InBodyOcrUnavailableError`). |
| `504` | `OCR_TIMEOUT` | `services/ocr-local` exceeds `ocrTimeoutMs` (`60_000ms`), returns HTTP `504`, or raises `TimeoutError` / `AbortError` (`InBodyOcrTimeoutError`). |

---

## 2. Pure-OCR Component Architecture (`apps/api` + `services/ocr-local`)

Uses **Dependency Inversion (DIP)** via `INBODY_OCR_EXTRACTOR` (`apps/api/src/inbody/inbody-ocr.port.ts`) bound to the single-hop `LocalOcrInBodyExtractor` calling `POST http://127.0.0.1:8001/extract`.

### `services/ocr-local` v2 Hardening Invariants (`[v2 Wave 3B]`)
- **Memory & Concurrency Safety:** `PIL.Image.MAX_IMAGE_PIXELS = 16_000_000` (`4096×4096`), `asyncio.Semaphore(MAX_CONCURRENT_OCR)` (default `2`), strictly in-memory `BytesIO` processing, and zero raw image/text logging.
- **PII Protection:** Diagnostic `POST /ocr` returns `403`/`404` when `NODE_ENV` / `APP_ENV` / `OCR_ENV` is `production` unless `ENABLE_DIAGNOSTIC_OCR=true`.
- **Orientation & Confidence Calibration:** Full `0°`/`90°`/`180°`/`270°` CPU auto-orientation; single-section uncorroborated numeric fields capped at `'medium'`; single-candidate `PBF`/`BMI` physics contradictions downgraded to `'low'` + warning; multi-section divergence `> 0.5` downgraded + warning; `< 600px` low-res warning; non-270/270S model warning; negative brand rejection (`accuniq`, `tanita`, `evolt`, `omron`).

```mermaid
classDiagram
    class InBodyController {
        -inBodyService: InBodyService
        +scan(body: InBodyScanRequest) Promise~InBodyExtractionDto~
    }

    class InBodyService {
        -ocrExtractor: InBodyOcrExtractor
        +scan(request: InBodyScanRequest) Promise~InBodyExtractionDto~
    }

    class InBodyOcrExtractor {
        <<interface>>
        +extractFromImage(request: InBodyScanRequest) Promise~InBodyOcrExtractionResult~
    }

    class LocalOcrInBodyExtractor {
        -ocrServiceUrl: string
        -ocrTimeoutMs: number
        -fetchFn: typeof fetch
        +extractFromImage(request: InBodyScanRequest) Promise~InBodyOcrExtractionResult~
    }

    class OcrLocalFastApiService {
        <<Python FastAPI :8001 — CPU Only, Semaphore<=2>>
        +GET_health() HealthResponse
        +POST_extract(OcrExtractServiceRequest) OcrExtractServiceResponse
        +POST_ocr_devOnly(OcrExtractServiceRequest) OcrRawResponse
    }

    class DeterministicSpatialParser {
        <<services/ocr-local/ocr>>
        +decodeImageWith16MpCap(imageBase64)
        +autoOrient0_90_180_270(rgbImage, detections)
        +deskewAndSplitXYCut(detections)
        +parseBilingualMetricsAndPhysics(detections, imgShape)
    }

    class InBodyOcrTimeoutError {
        +name: "InBodyOcrTimeoutError"
    }

    class InBodyOcrUnavailableError {
        +name: "InBodyOcrUnavailableError"
    }

    InBodyController --> InBodyService : delegates
    InBodyService --> InBodyOcrExtractor : injects via INBODY_OCR_EXTRACTOR
    InBodyOcrExtractor <|.. LocalOcrInBodyExtractor : implements
    LocalOcrInBodyExtractor --> OcrLocalFastApiService : single HTTP POST /extract
    OcrLocalFastApiService --> DeterministicSpatialParser : executes in CPU threadpool
    LocalOcrInBodyExtractor ..> InBodyOcrTimeoutError : throws -> 504 OCR_TIMEOUT
    LocalOcrInBodyExtractor ..> InBodyOcrUnavailableError : throws -> 503 OCR_UNAVAILABLE
```

---

## 3. On-Device SQLite & `kv-store` Persistence (`apps/mobile`)

- **Relational Tables (`brofit.db`):** `inbody_records` (14 metric columns + `id`, `created_at`, `updated_at`, `deleted_at`, `sync_status`) and `user_profiles` (with independent `weight_updated_at`).
- **Crash-Safe Draft (`expo-sqlite/kv-store`):** `INBODY_REVIEW_DRAFT_STORAGE_KEY = 'brofit:inbody-review-draft:v2'` validated by `inbodyReviewDraftSchema`.
- **Duplicate Guard & History Reconciliation (`@brofit/shared`):**
  - `findDuplicateInBodyRecord`: flags active records within `±60_000ms` AND `±0.1 kg` (`+ 1e-6` float epsilon) → prompts **Replace Existing / Save as New / Cancel**.
  - `reconcileProfileWeightAfterInBodyMutation`: rolls back `user_profiles.currentWeightKg` & `weightUpdatedAt` to the next newest active scan when the latest record is edited or soft-deleted, or returns `preserve_manual` when `0` active scans remain (never wiping Profile weight to `null`).

```mermaid
erDiagram
    user_profiles {
        text id PK "UUID v4"
        integer created_at "UTC epoch ms"
        integer updated_at "UTC epoch ms"
        integer deleted_at "nullable tombstone"
        text sync_status "PENDING | SYNCED | FAILED"
        text display_name
        text goal "FitnessGoal"
        real height_cm "canonical cm"
        real current_weight_kg "canonical kg"
        integer weight_updated_at "nullable UTC epoch ms (independent of non-weight edits)"
        real target_weight_kg "canonical kg"
        text experience_level "ExperienceLevel"
        integer weekly_target_days
        integer session_duration_min
        text equipment "TrainingEquipment"
    }

    inbody_records {
        text id PK "UUID v4"
        integer created_at "UTC epoch ms"
        integer updated_at "UTC epoch ms"
        integer deleted_at "nullable tombstone"
        text sync_status "PENDING | SYNCED | FAILED"
        integer measured_at "UTC epoch ms (indexed)"
        real weight_kg "canonical kg"
        real skeletal_muscle_mass_kg "nullable kg"
        real body_fat_percentage "nullable %"
        real body_fat_mass_kg "nullable kg"
        integer visceral_fat_level "nullable 1..30"
        integer bmr_kcal "nullable kcal"
        integer inbody_score "nullable 0..100"
        real bmi "nullable"
        real waist_hip_ratio "nullable"
        integer recommended_calorie_kcal "nullable kcal"
        real fat_control_kg "nullable signed kg"
        real muscle_control_kg "nullable signed kg"
        text device_model "nullable e.g. InBody 270S"
    }

    user_profiles ||--o{ inbody_records : "chronological sync & history edit/delete rollback"
```

---

## 4. End-to-End Scan, Duplicate Check & History Reconciliation Sequence

```mermaid
sequenceDiagram
    autonumber
    participant User as "User"
    participant Profile as "ProfileScreen & History [v2 Wave 3A]"
    participant Media as "expo-image-picker & expo-image-manipulator"
    participant Controller as "InBodyController (POST /api/v1/inbody/scan)"
    participant Service as "InBodyService + LocalOcrInBodyExtractor [v2 Wave 3B]"
    participant OcrLocal as "services/ocr-local:8001 POST /extract [v2 Wave 3B]"
    participant Review as "inbody-review.tsx + kv-store Draft [v2 Wave 3A]"
    participant SQLite as "expo-sqlite (brofit.db)"

    User->>Profile: Tap "Scan InBody" (pre-camera framing tips)
    alt Offline (resolveInBodyScanAvailability)
        Profile->>User: Show Toast + "Enter Manually" -> open empty Review form
    else Online
        User->>Media: Take Photo or Choose from Library
        Media->>Media: computeInBodyResizeTarget(<= 1280px) + JPEG 0.8 + base64
        Media->>Controller: POST /api/v1/inbody/scan { imageBase64, mimeType, timezoneOffsetMinutes }
        Controller->>Service: StandardSchemaValidationPipe -> scan(body)
        Service->>OcrLocal: Single HTTP POST /extract (Semaphore<=2, 16MP cap, 60s timeout)
        OcrLocal->>OcrLocal: Pillow EXIF -> CPU RapidOCR -> 0/90/180/270 Auto-Orient
        OcrLocal->>OcrLocal: 2-Col XY-Cut + EN/VI + lbs->kg + Physics & Confidence Cap + Brand Guard
        OcrLocal-->>Service: OcrExtractServiceResponse
        Service->>Service: normalizeInBodyDateString(..., timezoneOffsetMinutes) + InBodyExtractionSchema
        alt Invalid Sheet / Timeout / Outage
            Service-->>Profile: 422 INVALID_INBODY_IMAGE | 504 OCR_TIMEOUT | 503 OCR_UNAVAILABLE
            Profile->>User: Offer Retake or Enter Manually
        else Valid Extraction
            Service-->>Review: 200 InBodyExtractionDto -> persist kv-store draft
        end
    end

    User->>Review: Edit highlighted null/low fields, tap "Save"
    Review->>Review: parseInBodyReviewFormToMetric() -> localized VI/EN errorCode if invalid
    Review->>SQLite: Check findDuplicateInBodyRecord(+-60s, +-0.1kg) on active rows
    opt Duplicate Detected
        Review->>User: Alert "Replace Existing" / "Save as New" / "Cancel"
    end
    Review->>SQLite: expoDb.withTransactionAsync() -> INSERT/UPDATE inbody_records + buildProfileWeightSyncPatch()
    SQLite-->>Review: Commit, clear kv-store draft & invalidate TanStack Query caches

    opt Edit or Soft-Delete in InBody History
        User->>Profile: Edit or Soft-Delete past scan
        Profile->>SQLite: expoDb.withTransactionAsync() -> UPDATE inbody_records + reconcileProfileWeightAfterInBodyMutation()
    end
```
