import type {
  ExerciseDto,
  ProgramDto,
  ProgramExerciseDto,
  SyncEntity,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  SyncRejection,
  SyncRowRef,
  WorkoutSessionDto,
  WorkoutSetDto,
} from '@brofit/shared';
import type { ISyncStore } from './sync-store.port.js';

interface StoredRecord<T> {
  dto: T;
  serverReceivedAt: number;
  lastDeviceId: string;
}

/**
 * Deterministic in-memory Last-Write-Wins sync store used by unit/e2e test suites and local dev
 * when `SYNC_STORE_DRIVER=memory` (no Docker required).
 */
export class InMemorySyncStore implements ISyncStore {
  readonly driverName = 'in-memory' as const;
  private lastWatermark = 0;

  private readonly exercises = new Map<string, StoredRecord<ExerciseDto>>();
  private readonly programs = new Map<string, StoredRecord<ProgramDto>>();
  private readonly programExercises = new Map<string, StoredRecord<ProgramExerciseDto>>();
  private readonly workoutSessions = new Map<string, StoredRecord<WorkoutSessionDto>>();
  private readonly workoutSets = new Map<string, StoredRecord<WorkoutSetDto>>();

  private nextWatermark(): number {
    this.lastWatermark = Math.max(Date.now(), this.lastWatermark + 1);
    return this.lastWatermark;
  }

  async pushChanges(request: SyncPushRequest): Promise<SyncPushResponse> {
    const serverTime = this.nextWatermark();
    const accepted: SyncRowRef[] = [];
    const rejected: SyncRejection[] = [];

    const applyBatch = <T extends { id: string; updatedAt: number }>(
      entity: SyncEntity,
      map: Map<string, StoredRecord<T>>,
      rows: T[],
    ) => {
      for (const incoming of rows) {
        const existing = map.get(incoming.id);
        if (existing && existing.dto.updatedAt > incoming.updatedAt) {
          rejected.push({
            entity,
            id: incoming.id,
            updatedAt: existing.dto.updatedAt,
            reason: 'STALE',
            message: 'Server holds a newer updatedAt timestamp.',
          });
          continue;
        }
        map.set(incoming.id, {
          dto: incoming,
          serverReceivedAt: serverTime,
          lastDeviceId: request.deviceId,
        });
        accepted.push({
          entity,
          id: incoming.id,
          updatedAt: incoming.updatedAt,
        });
      }
    };

    applyBatch('exercises', this.exercises, request.changes.exercises);
    applyBatch('programs', this.programs, request.changes.programs);
    applyBatch('programExercises', this.programExercises, request.changes.programExercises);
    applyBatch('workoutSessions', this.workoutSessions, request.changes.workoutSessions);
    applyBatch('workoutSets', this.workoutSets, request.changes.workoutSets);

    return { accepted, rejected, serverTime };
  }

  async pullChanges(since: number): Promise<SyncPullResponse> {
    const serverTime = this.nextWatermark();
    const collect = <T>(map: Map<string, StoredRecord<T>>): T[] => {
      const out: T[] = [];
      for (const record of map.values()) {
        if (record.serverReceivedAt > since) {
          out.push(record.dto);
        }
      }
      return out;
    };

    return {
      changes: {
        exercises: collect(this.exercises),
        programs: collect(this.programs),
        programExercises: collect(this.programExercises),
        workoutSessions: collect(this.workoutSessions),
        workoutSets: collect(this.workoutSets),
      },
      serverTime,
    };
  }
}
