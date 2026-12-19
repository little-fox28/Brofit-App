import type {
  CapturedMediaAsset,
  HealthPermissionStatus,
  IBackgroundTimerService,
  ICameraService,
  IHealthService,
  RestTimerListener,
  RestTimerSnapshot,
  WorkoutHealthExportPayload,
} from './ports';

/**
 * Expo Go fallback for Apple HealthKit / Android Health Connect.
 * Records calls deterministically in memory during dev without requiring custom native permissions.
 */
export class ExpoGoHealthService implements IHealthService {
  readonly providerName = 'ExpoGoMockHealthAdapter';
  private exportedCount = 0;

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async requestPermissions(): Promise<HealthPermissionStatus> {
    return 'unavailable';
  }

  async exportWorkoutSession(
    payload: WorkoutHealthExportPayload,
  ): Promise<{ exported: boolean; externalId?: string }> {
    this.exportedCount += 1;
    if (__DEV__) {
      console.info(
        `[${this.providerName}] Skipped OS Health export in Expo Go for session ${payload.sessionId} (${payload.totalVolumeKg} kg).`,
      );
    }
    return { exported: false, externalId: `mock-health-${this.exportedCount}` };
  }

  async getLatestBodyWeightKg(): Promise<number | null> {
    return null;
  }
}

/**
 * Expo Go fallback rest timer.
 *
 * Trade-off: Expo Go cannot spawn custom iOS Live Activities or Android foreground-service timers.
 * By storing an absolute monotonic wall-clock `targetEndAt` timestamp (`Date.now() + ms`) instead
 * of decrementing a counter, the remaining rest time stays accurate even if the OS suspends JS
 * timers while the user switches apps between sets.
 */
export class ExpoGoBackgroundTimerService implements IBackgroundTimerService {
  readonly providerName = 'ExpoGoWallClockTimerAdapter';
  private targetEndAt: number | null = null;
  private label: string | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<RestTimerListener>();

  async startRestTimer(durationSeconds: number, label?: string): Promise<void> {
    const safeSeconds = Math.max(1, Math.round(durationSeconds));
    this.targetEndAt = Date.now() + safeSeconds * 1000;
    this.label = label ?? 'Rest';
    this.ensureTicker();
    this.emit();
  }

  async adjustRestTimer(deltaSeconds: number): Promise<void> {
    if (this.targetEndAt === null) return;
    const nextEndAt = this.targetEndAt + Math.round(deltaSeconds) * 1000;
    if (nextEndAt <= Date.now()) {
      await this.cancelRestTimer();
      return;
    }
    this.targetEndAt = nextEndAt;
    this.emit();
  }

  async cancelRestTimer(): Promise<void> {
    this.targetEndAt = null;
    this.label = null;
    this.clearTicker();
    this.emit();
  }

  getSnapshot(): RestTimerSnapshot {
    if (this.targetEndAt === null) {
      return { isRunning: false, targetEndAt: null, remainingSeconds: 0, label: null };
    }
    const remainingMs = this.targetEndAt - Date.now();
    if (remainingMs <= 0) {
      return { isRunning: false, targetEndAt: null, remainingSeconds: 0, label: null };
    }
    return {
      isRunning: true,
      targetEndAt: this.targetEndAt,
      remainingSeconds: Math.ceil(remainingMs / 1000),
      label: this.label,
    };
  }

  subscribe(listener: RestTimerListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private ensureTicker(): void {
    this.clearTicker();
    this.intervalId = setInterval(() => {
      const snap = this.getSnapshot();
      if (!snap.isRunning) {
        this.targetEndAt = null;
        this.label = null;
        this.clearTicker();
      }
      this.emit();
    }, 500);
  }

  private clearTicker(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

/**
 * Expo Go fallback for custom VisionCamera / form-check & barcode pipelines.
 */
export class ExpoGoCameraService implements ICameraService {
  readonly providerName = 'ExpoGoMockCameraAdapter';

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async captureProgressPhoto(): Promise<CapturedMediaAsset | null> {
    if (__DEV__) {
      console.info(`[${this.providerName}] Camera capture requires EAS Development Build (Phase 2).`);
    }
    return null;
  }

  async scanEquipmentCode(): Promise<string | null> {
    return null;
  }
}
