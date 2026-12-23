# 03. Database Schema & Shared Contracts

> **Scope:** Complete Entity-Relationship Diagram (ERD) of the on-device SQLite database (`apps/mobile/src/db/schema.ts`, migrations `0000`–`0002`), PostgreSQL server replication parity (`apps/api/src/db/schema.ts`), and the `@brofit/shared` Zod schema contract map across Mobile and API. Unimplemented components are labeled **`[Planned]`**.

---

## 1. On-Device SQLite ERD (`brofit.db` — Drizzle ORM)

All **7 domain tables** share the mandatory Offline-First audit & sync columns (`id` UUID v4, `created_at`, `updated_at`, `deleted_at` soft-delete tombstone, and device-only `sync_status` = `'PENDING' | 'SYNCED' | 'FAILED'`). Only `sync_meta` is strictly device-local and excluded from sync.

> **Database Configuration (`apps/mobile/src/db/client.ts`):** `PRAGMA journal_mode = WAL;` and `PRAGMA foreign_keys = ON;`. All multi-table writes (`createProgramWithExercises`, `commitActiveWorkoutToSqlite`, `softDeleteWorkoutSession`, `pushPendingToApi`, `pullChangesFromApi`, and `[Planned]` `saveInBodyRecordWithProfileWeightSync`) execute inside `expoDb.withTransactionAsync(...)`.

```mermaid
erDiagram
    exercises {
        text id PK "UUID v4"
        integer created_at "UTC epoch ms"
        integer updated_at "UTC epoch ms (LWW key)"
        integer deleted_at "nullable tombstone"
        text sync_status "PENDING | SYNCED | FAILED"
        text name
        text primary_muscle "MuscleGroup enum"
        text equipment "Equipment enum"
        integer is_custom "boolean (0/1)"
        text notes "nullable"
    }

    programs {
        text id PK "UUID v4"
        integer created_at
        integer updated_at
        integer deleted_at "nullable"
        text sync_status "PENDING | SYNCED | FAILED"
        text name
        text description "nullable"
    }

    program_exercises {
        text id PK "UUID v4"
        integer created_at
        integer updated_at
        integer deleted_at "nullable"
        text sync_status "PENDING | SYNCED | FAILED"
        text program_id FK
        text exercise_id FK
        integer position
        integer target_sets
        integer target_reps_min
        integer target_reps_max
        real target_rpe "nullable"
        integer rest_seconds "nullable"
    }

    workout_sessions {
        text id PK "UUID v4"
        integer created_at
        integer updated_at
        integer deleted_at "nullable"
        text sync_status "PENDING | SYNCED | FAILED"
        text program_id FK "nullable (ad-hoc allowed)"
        text name
        integer started_at "UTC epoch ms"
        integer ended_at "nullable"
        text notes "nullable"
    }

    workout_sets {
        text id PK "UUID v4"
        integer created_at
        integer updated_at
        integer deleted_at "nullable"
        text sync_status "PENDING | SYNCED | FAILED"
        text session_id FK
        text exercise_id FK
        integer set_index
        real weight_kg "canonical kg"
        integer reps
        real rpe "nullable"
        integer is_warmup "boolean (0/1)"
        integer completed_at "nullable"
    }

    user_profiles {
        text id PK "UUID v4 (single active row Phase 1)"
        integer created_at
        integer updated_at
        integer deleted_at "nullable"
        text sync_status "PENDING | SYNCED | FAILED"
        text display_name
        text goal "FitnessGoal enum"
        real height_cm "canonical cm"
        real current_weight_kg "canonical kg"
        integer weight_updated_at "nullable UTC epoch ms"
        real target_weight_kg "canonical kg"
        text experience_level "ExperienceLevel enum"
        integer weekly_target_days
        integer session_duration_min
        text equipment "TrainingEquipment enum"
    }

    inbody_records {
        text id PK "UUID v4"
        integer created_at
        integer updated_at
        integer deleted_at "nullable"
        text sync_status "PENDING | SYNCED | FAILED"
        integer measured_at "UTC epoch ms (required)"
        real weight_kg "canonical kg (required)"
        real skeletal_muscle_mass_kg "nullable kg"
        real body_fat_percentage "nullable %"
        real body_fat_mass_kg "nullable kg"
        integer visceral_fat_level "nullable 1..30"
        integer bmr_kcal "nullable"
        integer inbody_score "nullable 0..100"
        real bmi "nullable"
        real waist_hip_ratio "nullable"
        integer recommended_calorie_kcal "nullable"
        real fat_control_kg "nullable signed kg"
        real muscle_control_kg "nullable signed kg"
        text device_model "nullable e.g. InBody 270S"
    }

    sync_meta {
        text key PK "device_id | last_pull_server_time"
        text value "device-local only (never synced)"
    }

    programs ||--o{ program_exercises : "prescribes"
    exercises ||--o{ program_exercises : "referenced by"
    programs |o--o{ workout_sessions : "optional template"
    workout_sessions ||--o{ workout_sets : "contains"
    exercises ||--o{ workout_sets : "logged in"
    user_profiles ||--o{ inbody_records : "logical weight sync (Phase 1 single-user)"
```

### SQLite ↔ PostgreSQL Parity Matrix

| Table | Mobile SQLite (`apps/mobile/src/db/schema.ts`) | API PostgreSQL (`apps/api/src/db/schema.ts`) | Included in `/api/v1/sync` (`SYNC_ENTITIES`) |
| :--- | :--- | :--- | :--- |
| `exercises` | Implemented (`0000`) | Implemented (`0000`, adds `server_received_at`, `last_device_id`) | Yes |
| `programs` | Implemented (`0000`) | Implemented (`0000`, adds `server_received_at`, `last_device_id`) | Yes |
| `program_exercises` | Implemented (`0000`) | Implemented (`0000`, adds `server_received_at`, `last_device_id`) | Yes |
| `workout_sessions` | Implemented (`0000`) | Implemented (`0000`, adds `server_received_at`, `last_device_id`) | Yes |
| `workout_sets` | Implemented (`0000`) | Implemented (`0000`, adds `server_received_at`, `last_device_id`) | Yes |
| `user_profiles` | Implemented (`0001` + `0002` `weight_updated_at`) | **`[Planned]`** (Phase 2 Auth/Profile) | **`[Planned]`** (Phase 2) |
| `inbody_records` | Implemented (`0002`, all 14 metrics) | **`[Planned]`** (Phase 2 Sync) | **`[Planned]`** (Phase 2) |
| `sync_meta` | Implemented (`0000`, device-only) | N/A (device-local only) | Never |

> **SQLite Indexes (`apps/mobile/src/db/schema.ts`):** Every syncable table carries a composite `(sync_status, updated_at)` index for O(log n) `PENDING` queue scans, plus query-hot indexes on `exercises(primary_muscle)`, `program_exercises(program_id, position)`, `workout_sessions(started_at)`, `workout_sets(session_id, set_index)`, `workout_sets(exercise_id)`, and `inbody_records(measured_at)`.

---

## 2. `@brofit/shared` Zod Schemas & Consumer Mapping

All schemas live in `packages/shared/src/schemas/` and are re-exported from `packages/shared/src/index.ts`. NestJS 12 validates incoming payloads directly using `StandardSchemaValidationPipe` (`apps/api/src/bootstrap.ts`), eliminating duplicate `class-validator` DTO classes.

| Schema / Export (`@brofit/shared`) | Source File | Purpose & Validation Rules | Mobile Consumers (`apps/mobile`) | API Consumers (`apps/api`) |
| :--- | :--- | :--- | :--- | :--- |
| `syncStatusSchema`, `uuidSchema`, `epochMsSchema`, `syncableEntitySchema` | `schemas/common.ts` | Shared UUID v4, UTC epoch ms, soft-delete `deletedAt`, and `SyncStatus` (`PENDING` / `SYNCED` / `FAILED`) primitives | `src/db/schema.ts` (`SyncStatus` type), indirect via entity DTOs | Indirect via `sync` & entity schemas |
| `exerciseSchema`, `programSchema`, `programExerciseSchema`, `muscleGroupSchema`, `equipmentSchema` | `schemas/catalog.ts` | Catalog entities (`MuscleGroup`, `Equipment`, program slots with `targetSets`, `targetRepsMin/Max`, `targetRpe`, `restSeconds`) | `src/db/schema.ts`, `src/features/exercises/exercises.repository.ts`, `src/features/sync/sync-queue.service.ts` | `src/db/schema.ts`, `src/sync/postgres-drizzle-sync.store.ts`, `src/sync/in-memory-sync.store.ts` |
| `workoutSessionSchema`, `workoutSetSchema` | `schemas/workout.ts` | Workout sessions & sets (`weightKg`: `0..1000`, `reps`: `0..1000`, `rpe`: `1..10` step `0.5`, `isWarmup`, `completedAt`) | `src/features/sync/sync-queue.service.ts`, `src/features/workout-logger/` | `src/sync/postgres-drizzle-sync.store.ts`, `src/sync/in-memory-sync.store.ts` |
| `syncPushRequestSchema`, `syncPushResponseSchema`, `syncPullQuerySchema`, `syncPullResponseSchema`, `syncChangesSchema`, `SYNC_ENTITIES` | `schemas/sync.ts` | Push/Pull wire contract (`SYNC_PUSH_BATCH_LIMIT = 200`), LWW rejection reasons (`STALE` / `INVALID` / `FORBIDDEN`), monotonic `serverTime` cursor | `src/features/sync/sync-queue.service.ts` (`POST /api/v1/sync/push`, `GET /api/v1/sync/pull`) | `src/sync/sync.controller.ts` (`@Body` / `@Query` validation), `src/sync/sync.service.ts`, `src/sync/sync-store.port.ts` |
| `UserPreferencesSchema` (`userPreferencesSchema`), `themeModeSchema`, `languageSchema`, `weightUnitSchema`, `heightUnitSchema`, `waterUnitSchema`, `parseUserPreferences` | `schemas/preferences.ts` | Device-local settings (`theme`, `language`, `hasManualLanguage`, `weightUnit`, `heightUnit`, `waterUnit`, `defaultRestTimerSec` `15..600`, `hapticsEnabled`) with corruption-safe fallback | `src/lib/preferences/preferences.store.ts`, `src/lib/i18n/index.ts`, `src/providers/theme-provider.tsx`, `src/features/settings/components/settings-screen.tsx` | None in Phase 1 (`[Planned]` optional profile sync in Phase 2) |
| `UserProfileSchema` (`userProfileSchema`), `userProfileFieldsSchema`, `fitnessGoalSchema`, `experienceLevelSchema`, `trainingEquipmentSchema` | `schemas/profile.ts` | Athlete profile (`displayName`, `goal`, `heightCm` `80..260`, `currentWeightKg` `20..400`, `targetWeightKg` `20..400`, `experienceLevel`, `weeklyTargetDays` `1..7`, `sessionDurationMin` `15..180`, `equipment`) | `src/db/schema.ts`, `src/db/seed.ts`, `src/features/profile/profile.repository.ts`, `src/features/profile/use-profile.ts`, `src/features/profile/components/profile-screen.tsx` | **`[Planned]`** (Phase 2 Profile sync) |
| `InBodyScanRequestSchema` (`inbodyScanRequestSchema`), `inbodyMimeTypeSchema` | `schemas/inbody.ts` | Validates Vision scan upload (`imageBase64` regex & `<= 5_500_000` chars, `mimeType`: `image/jpeg` \| `image/png` \| `image/webp`) | **`[Planned]`** `src/features/inbody/` scan mutation | `src/inbody/inbody.controller.spec.ts` (TDD spec); **`[Planned]`** `src/inbody/inbody.controller.ts` |
| `InBodyExtractionSchema` (`inbodyExtractionSchema`), `inbodyExtractionMetricsSchema`, `inbodyConfidenceMapSchema` | `schemas/inbody.ts` | Structured Vision LLM output contract: 14 nullable metrics (8 core + 6 extended) with physiological cross-field checks (`SMM + BFM <= weightKg`), per-field `confidence` (`high`/`medium`/`low`), and `warnings[]` | **`[Planned]`** `src/app/inbody-review.tsx`, `src/features/inbody/` | `src/inbody/inbody.controller.spec.ts` (TDD spec); **`[Planned]`** `src/inbody/inbody.service.ts` |
| `InBodyRecordInputSchema` (`inbodyRecordInputSchema`), `InBodyRecordSchema` (`inbodyRecordSchema`), `normalizeInBodyDateString`, `parseInBodyMeasuredAtMs` | `schemas/inbody.ts` | Validates final human-reviewed InBody record (`measuredAt` ISO 8601 `2000-01-01..now+24h` & `weightKg` `20..300` required; 12 other metrics nullable with physiological bounds + cross-field sanity) | **`[Planned]`** `src/app/inbody-review.tsx` & `src/features/inbody/` repository | **`[Planned]`** (Phase 2 InBody sync) |

### Pure Shared Domain Helpers (`packages/shared/src/domain/`)

| Module | Key Exports | Primary Consumers |
| :--- | :--- | :--- |
| `domain/volume.ts` | `setVolume`, `totalVolume`, `hardSetCount`, `roundTo` | `apps/mobile/src/features/workout-logger/services/commit-workout.ts`, `packages/shared/src/domain/units.ts`, `domain/inbody.ts` |
| `domain/one-rep-max.ts` | `estimateOneRepMax` (Epley/Brzycki/Lombardi), `bestEstimatedOneRepMax` | `apps/mobile/src/features/workout-logger/services/commit-workout.ts` |
| `domain/rpe.ts` | `rpeToRir`, `percentOfOneRepMax`, `estimateOneRepMaxFromRpe`, `targetWeightForRpe` | Workout logger & progression analytics |
| `domain/units.ts` | `kgToLbs`, `lbsToKg`, `formatWeight`, `parseWeightInput`, `cmToFeetInches`, `feetInchesToCm`, `formatHeight`, `litersToOz`, `ozToLiters`, `formatWater`, `formatLocaleNumber`, `formatCalories`, `formatLocaleDate` | `apps/mobile/src/features/profile/components/profile-screen.tsx`, UI display/input boundaries |
| `domain/inbody.ts` | `shouldSyncInBodyWeightToProfile`, `buildProfileWeightSyncPatch`, `computeInBodyResizeTarget`, `resolveInBodyScanAvailability`, `evaluateInBodyExtraction`, `mapInBodyScanError`, `convertInBodyMetricsToDisplay`, `parseInBodyReviewFormToMetric` | Tested in `domain/inbody.test.ts` & `domain/inbody-workflow.test.ts`; **`[Planned]`** consumers in `apps/mobile/src/features/inbody/` & `apps/mobile/src/app/inbody-review.tsx` |
