# InBody Sheet Scan Architecture (Spec 003)

> **Living Architecture Document:** Kept strictly in sync with `packages/shared/src/schemas/inbody.ts`, `packages/shared/src/domain/inbody.ts`, `apps/mobile/src/db/schema.ts`, and `apps/api/src/inbody/`. Concrete Vision LLM adapters (`GeminiInBodyVisionAdapter`, `LocalOpenAiCompatibleVisionAdapter`, `InBodyVisionProviderFactory`) and the Mobile capture/review UI (`inbody-review.tsx`) are scheduled in Wave 3 and labeled **`[Wave 3]`**.

---

## 1. 14-Field InBody Data Contract

All schemas live in `@brofit/shared` (`packages/shared/src/schemas/inbody.ts`) and are shared directly across NestJS (`StandardSchemaValidationPipe`) and Mobile (Zod validation + unit conversion).

### Request Contract — `POST /api/v1/inbody/scan`

- **Express Payload Limit (`apps/api/src/bootstrap.ts`):** `json({ limit: '6mb' })` registered prior to `app.init()` so compressed base64 images are accepted without hitting Express's `100kb` default.
- **Validation Schema:** `InBodyScanRequestSchema` (`inbodyScanRequestSchema`):
  - `imageBase64`: non-empty valid base64 string, max length `5_500_000` chars (~4 MB decoded).
  - `mimeType`: `'image/jpeg' | 'image/png' | 'image/webp'`.

### 14 Extracted Metrics (8 Core + 6 Extended)

| Group | Field (`@brofit/shared`) | SQLite Column (`inbody_records`) | Bounds & Type | Save Requirement |
| :--- | :--- | :--- | :--- | :--- |
| **Core (1)** | `measuredAt` | `measured_at` (`integer` UTC epoch ms) | Valid ISO 8601 UTC (`2000-01-01` .. `now + 24h`), normalized from `YYYY.MM.DD. HH:mm` (InBody 270) & `DD. MM. YYYY HH:mm` (InBody 270S) | **Required** |
| **Core (2)** | `weightKg` | `weight_kg` (`real`) | `20..300` kg | **Required** |
| **Core (3)** | `skeletalMuscleMassKg` | `skeletal_muscle_mass_kg` (`real`) | `5..120` kg | Nullable |
| **Core (4)** | `bodyFatPercentage` | `body_fat_percentage` (`real`) | `2..70` % | Nullable |
| **Core (5)** | `bodyFatMassKg` | `body_fat_mass_kg` (`real`) | `1..200` kg | Nullable |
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
- **Extraction Envelope (`InBodyExtractionSchema`):** `{ metrics, confidence: Record<InBodyMetricKey, 'high' | 'medium' | 'low'>, warnings: string[] }`.
- **HTTP Error Contract:**

| HTTP Status | Error Code | Trigger |
| :--- | :--- | :--- |
| `400` | `BadRequestException` | Invalid/empty base64, unsupported MIME (`application/pdf`), or payload `> 5_500_000` chars (rejected by `StandardSchemaValidationPipe` before calling Vision provider). |
| `422` | `INVALID_INBODY_IMAGE` | Vision provider returns `isValidInBodySheet: false`, all 14 extracted fields are `null`, or extracted metrics fail physiological validation. |
| `503` | `AI_SERVICE_UNAVAILABLE` | Provider unconfigured (`UnconfiguredInBodyVisionProvider`), missing API key, upstream outage, or malformed non-JSON model output (`InBodyVisionUnavailableError`). |
| `504` | `AI_TIMEOUT` | Vision provider exceeds `timeoutMs` (`25_000ms`) or raises `TimeoutError` / `AbortError` (`InBodyVisionTimeoutError`). |

---

## 2. OOP Vision Provider Architecture (`apps/api/src/inbody/`)

Uses **Dependency Inversion (DIP)** via `INBODY_VISION_PROVIDER` and the **Template Method Pattern** in `BaseInBodyVisionAdapter` so Gemini 2.5 Flash and OpenAI-compatible local Vision models (Ollama, LM Studio, vLLM) share prompt engineering, JSON Schema generation, timeout handling, markdown fence stripping, and defensive JSON parsing.

```mermaid
classDiagram
    class InBodyController {
        -inBodyService: InBodyService
        +scan(body: InBodyScanRequest) Promise~InBodyExtractionDto~
    }

    class InBodyService {
        -visionProvider: InBodyVisionProvider
        +scan(request: InBodyScanRequest) Promise~InBodyExtractionDto~
        -invokeVisionProvider(request) Promise~VisionExtractionResult~
        -normalizeExtraction(extraction) InBodyExtractionDto
    }

    class InBodyVisionProvider {
        <<interface>>
        +extractFromImage(request: InBodyScanRequest) Promise~VisionExtractionResult~
    }

    class BaseInBodyVisionAdapter {
        <<abstract>>
        #providerName: string*
        #timeoutMs: number
        +extractFromImage(request: InBodyScanRequest) Promise~VisionExtractionResult~
        #buildSystemPrompt() string
        #buildJsonSchema() Record~string, unknown~
        #stripMarkdownFences(rawText: string) string
        #parseRawResponse(rawText: string) VisionExtractionResult
        #assertConfigured()* void
        #callModel(request: InBodyScanRequest, signal: AbortSignal)* Promise~string~
    }

    class UnconfiguredInBodyVisionProvider {
        +extractFromImage(request: InBodyScanRequest) Promise~VisionExtractionResult~
    }

    class GeminiInBodyVisionAdapter {
        <<Wave 3>>
        #providerName: string
        #assertConfigured() void
        #callModel(request, signal) Promise~string~
    }

    class LocalOpenAiCompatibleVisionAdapter {
        <<Wave 3>>
        #providerName: string
        #assertConfigured() void
        #callModel(request, signal) Promise~string~
    }

    class InBodyVisionProviderFactory {
        <<Wave 3>>
        +create(env) InBodyVisionProvider
    }

    class InBodyVisionTimeoutError {
        +name: "InBodyVisionTimeoutError"
    }

    class InBodyVisionUnavailableError {
        +name: "InBodyVisionUnavailableError"
    }

    InBodyController --> InBodyService : delegates
    InBodyService --> InBodyVisionProvider : injects via INBODY_VISION_PROVIDER
    InBodyVisionProvider <|.. BaseInBodyVisionAdapter : implements
    InBodyVisionProvider <|.. UnconfiguredInBodyVisionProvider : Wave 2 safe fallback
    BaseInBodyVisionAdapter <|-- GeminiInBodyVisionAdapter : extends
    BaseInBodyVisionAdapter <|-- LocalOpenAiCompatibleVisionAdapter : extends
    InBodyVisionProviderFactory ..> GeminiInBodyVisionAdapter : instantiates
    InBodyVisionProviderFactory ..> LocalOpenAiCompatibleVisionAdapter : instantiates
    BaseInBodyVisionAdapter ..> InBodyVisionTimeoutError : throws on timeout
    BaseInBodyVisionAdapter ..> InBodyVisionUnavailableError : throws on failure
```

---

## 3. On-Device SQLite Schema (`apps/mobile/src/db/schema.ts`)

Both `inbody_records` and `user_profiles.weight_updated_at` are implemented in SQLite migration `0002_misty_invaders.sql`.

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

    user_profiles ||--o{ inbody_records : "conditional current_weight_kg sync via weight_updated_at"
```

---

## 4. End-to-End InBody Scan & Atomic Save Sequence

```mermaid
sequenceDiagram
    autonumber
    participant User as "User"
    participant Profile as "ProfileScreen [Wave 3 UI]"
    participant Media as "expo-image-picker & expo-image-manipulator"
    participant Controller as "InBodyController (POST /api/v1/inbody/scan)"
    participant Service as "InBodyService"
    participant Adapter as "BaseInBodyVisionAdapter -> Vision LLM [Wave 3]"
    participant Review as "inbody-review.tsx [Wave 3 UI]"
    participant SQLite as "expo-sqlite (brofit.db)"

    User->>Profile: Tap "Scan InBody" on BODY METRICS header
    alt Offline (resolveInBodyScanAvailability)
        Profile->>User: Show Toast + "Enter Manually" -> open empty Review form
    else Online
        User->>Media: Take Photo or Choose from Library
        Media->>Media: computeInBodyResizeTarget(<= 1280px longest edge) + JPEG 0.8 + base64
        Media->>Controller: POST /api/v1/inbody/scan (6mb Express JSON limit, AbortController)
        Controller->>Controller: StandardSchemaValidationPipe (InBodyScanRequestSchema)
        Controller->>Service: scan(body)
        Service->>Adapter: extractFromImage(request)
        Adapter->>Adapter: assertConfigured() -> AbortSignal.timeout(25s) -> callModel() -> stripMarkdownFences()
        Adapter-->>Service: VisionExtractionResult
        Service->>Service: normalizeInBodyDateString() + evaluateInBodyExtraction() + InBodyExtractionSchema.safeParse()
        alt Invalid Image / 14-Null / Timeout / Outage
            Service-->>Profile: HTTP 422 INVALID_INBODY_IMAGE | 504 AI_TIMEOUT | 503 AI_SERVICE_UNAVAILABLE
            Profile->>User: Offer Retake or Enter Manually
        else Valid Extraction (Full or Partial)
            Service-->>Review: HTTP 200 InBodyExtractionDto (14 metrics + confidence + warnings)
        end
    end

    Review->>Review: evaluateInBodyExtraction() + convertInBodyMetricsToDisplay(weightUnit)
    User->>Review: Inspect highlighted null/low fields, edit if needed, tap "Save"
    Review->>Review: parseInBodyReviewFormToMetric(form, weightUnit) -> InBodyRecordInput
    Review->>SQLite: Begin expoDb.withTransactionAsync()
    SQLite->>SQLite: INSERT INTO inbody_records (...14 columns, sync_status='PENDING')
    Review->>Review: buildProfileWeightSyncPatch(incomingMs, latestRecordMs, profile.weightUpdatedAt)
    opt incomingMs >= max(latestRecordMs, profile.weightUpdatedAt)
        SQLite->>SQLite: UPDATE user_profiles SET current_weight_kg=?, weight_updated_at=?, sync_status='PENDING'
    end
    SQLite-->>Review: Commit atomic transaction & invalidate TanStack Query caches
```
