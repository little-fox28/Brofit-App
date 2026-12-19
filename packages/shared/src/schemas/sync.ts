import { z } from 'zod';
import { exerciseSchema, programExerciseSchema, programSchema } from './catalog';
import { epochMsSchema, uuidSchema } from './common';
import { workoutSessionSchema, workoutSetSchema } from './workout';

/**
 * Explicit sync contract (push / pull), shared by the mobile Sync Queue and the NestJS API.
 *
 * Conflict policy: Last-Write-Wins on `updatedAt` per row.
 *  - Simple, deterministic and debuggable; good fit for single-user workout logs where the same
 *    row is rarely edited concurrently on two devices.
 *  - Trade-off: a stale device can't overwrite newer server data, but concurrent field-level edits
 *    are not merged. Upgrade path: per-field clocks or CRDTs if multi-device editing becomes common.
 */
export const SYNC_ENTITIES = [
  'exercises',
  'programs',
  'programExercises',
  'workoutSessions',
  'workoutSets',
] as const;
export const syncEntitySchema = z.enum(SYNC_ENTITIES);
export type SyncEntity = z.infer<typeof syncEntitySchema>;

/** Max rows per entity per push. Keeps request bodies small on flaky gym Wi-Fi. */
export const SYNC_PUSH_BATCH_LIMIT = 200;

const batch = <T extends z.ZodType>(schema: T) =>
  z.array(schema).max(SYNC_PUSH_BATCH_LIMIT).default([]);

export const syncChangesSchema = z.object({
  exercises: batch(exerciseSchema),
  programs: batch(programSchema),
  programExercises: batch(programExerciseSchema),
  workoutSessions: batch(workoutSessionSchema),
  workoutSets: batch(workoutSetSchema),
});
export type SyncChanges = z.infer<typeof syncChangesSchema>;
export type SyncChangesInput = z.input<typeof syncChangesSchema>;

// ---------------------------------------------------------------------------- push
export const syncPushRequestSchema = z.object({
  deviceId: z.string().trim().min(1).max(128),
  changes: syncChangesSchema,
});
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;
export type SyncPushRequestInput = z.input<typeof syncPushRequestSchema>;

export const syncRowRefSchema = z.object({
  entity: syncEntitySchema,
  id: uuidSchema,
  /** The `updatedAt` the server now holds for this row. */
  updatedAt: epochMsSchema,
});
export type SyncRowRef = z.infer<typeof syncRowRefSchema>;

export const syncRejectionSchema = syncRowRefSchema.extend({
  reason: z.enum(['STALE', 'INVALID', 'FORBIDDEN']),
  message: z.string().optional(),
});
export type SyncRejection = z.infer<typeof syncRejectionSchema>;

export const syncPushResponseSchema = z.object({
  /** Rows the server stored (or already had at the same version). Mark these SYNCED. */
  accepted: z.array(syncRowRefSchema),
  /** Rows the server refused. STALE = server has a newer version (pull to resolve). */
  rejected: z.array(syncRejectionSchema),
  serverTime: epochMsSchema,
});
export type SyncPushResponse = z.infer<typeof syncPushResponseSchema>;

// ---------------------------------------------------------------------------- pull
export const syncPullQuerySchema = z.object({
  /** Server cursor from the previous pull's `serverTime`. 0 = full download. */
  since: z.coerce.number().int().nonnegative().default(0),
});
export type SyncPullQuery = z.infer<typeof syncPullQuerySchema>;

export const syncPullResponseSchema = z.object({
  changes: syncChangesSchema,
  /** Store this and send it back as `since` on the next pull. */
  serverTime: epochMsSchema,
});
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;
