/**
 * Ports & Adapters (Hexagonal Architecture) for Hardware / OS Native Capabilities.
 *
 * Phase 1 (Expo Go): Bound to safe pure-JS / monotonic-clock fallback adapters so UI & domain
 * workflows run inside standard Expo Go without custom native binaries.
 * Phase 2 (EAS Dev Build): Swap adapter bindings in `src/services/native/index.tsx` (HealthKit /
 * Health Connect, Live Activities / foreground timer notifications, VisionCamera) with zero UI edits.
 */

export interface WorkoutHealthExportPayload {
  sessionId: string;
  workoutName: string;
  startedAt: number;
  endedAt: number;
  totalVolumeKg: number;
  estimatedCalories?: number;
}

export type HealthPermissionStatus = 'granted' | 'denied' | 'unavailable';

export interface IHealthService {
  readonly providerName: string;
  isAvailable(): Promise<boolean>;
  requestPermissions(): Promise<HealthPermissionStatus>;
  exportWorkoutSession(payload: WorkoutHealthExportPayload): Promise<{ exported: boolean; externalId?: string }>;
  getLatestBodyWeightKg(): Promise<number | null>;
}

export interface RestTimerSnapshot {
  isRunning: boolean;
  targetEndAt: number | null;
  remainingSeconds: number;
  label: string | null;
}

export type RestTimerListener = (snapshot: RestTimerSnapshot) => void;

export interface IBackgroundTimerService {
  readonly providerName: string;
  startRestTimer(durationSeconds: number, label?: string): Promise<void>;
  adjustRestTimer(deltaSeconds: number): Promise<void>;
  cancelRestTimer(): Promise<void>;
  getSnapshot(): RestTimerSnapshot;
  subscribe(listener: RestTimerListener): () => void;
}

export interface CapturedMediaAsset {
  uri: string;
  width: number;
  height: number;
  capturedAt: number;
}

export interface ICameraService {
  readonly providerName: string;
  isAvailable(): Promise<boolean>;
  captureProgressPhoto(): Promise<CapturedMediaAsset | null>;
  scanEquipmentCode(): Promise<string | null>;
}

export interface NativeServices {
  readonly health: IHealthService;
  readonly backgroundTimer: IBackgroundTimerService;
  readonly camera: ICameraService;
}
