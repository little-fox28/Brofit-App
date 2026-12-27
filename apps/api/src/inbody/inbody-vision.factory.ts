import type { ApiEnvConfig } from '../config/env.js';
import type { InBodyVisionProvider } from './inbody-vision.port.js';
import { GeminiInBodyVisionAdapter } from './providers/gemini-inbody-vision.adapter.js';
import { LocalOpenAiCompatibleVisionAdapter } from './providers/local-vision.adapter.js';

export const INBODY_VISION_DRIVERS = ['gemini', 'local'] as const;
export type InBodyVisionDriver = (typeof INBODY_VISION_DRIVERS)[number];

export type InBodyVisionEnv = Partial<Record<string, string | undefined>>;

/**
 * Factory creating the concrete `InBodyVisionProvider` implementation from environment
 * configuration (`INBODY_VISION_DRIVER`: `'gemini'` default | `'local'`).
 */
export class InBodyVisionProviderFactory {
  public static fromApiEnv(apiEnv: ApiEnvConfig): InBodyVisionProvider {
    if (apiEnv.inbodyVisionDriver === 'local') {
      return new LocalOpenAiCompatibleVisionAdapter({
        baseUrl: apiEnv.localAiBaseUrl,
        model: apiEnv.localAiModel,
        apiKey: apiEnv.localAiApiKey,
      });
    }

    return new GeminiInBodyVisionAdapter({
      apiKey: apiEnv.geminiApiKey,
      model: apiEnv.geminiModel,
    });
  }

  public static create(env: InBodyVisionEnv = process.env): InBodyVisionProvider {
    const rawDriver = env.INBODY_VISION_DRIVER?.trim().toLowerCase();
    const driver = rawDriver && rawDriver.length > 0 ? rawDriver : 'gemini';
    const timeoutMs = this.parseTimeoutMs(env.INBODY_VISION_TIMEOUT_MS);

    switch (driver) {
      case 'gemini':
        return new GeminiInBodyVisionAdapter({
          apiKey: env.GEMINI_API_KEY,
          model: env.GEMINI_MODEL,
          timeoutMs,
        });

      case 'local':
        return new LocalOpenAiCompatibleVisionAdapter({
          baseUrl: env.LOCAL_AI_BASE_URL,
          model: env.LOCAL_AI_MODEL,
          apiKey: env.LOCAL_AI_API_KEY,
          timeoutMs,
        });

      default:
        throw new Error(
          `Unsupported INBODY_VISION_DRIVER "${rawDriver}". Expected one of: ${INBODY_VISION_DRIVERS.join(', ')}.`,
        );
    }
  }

  private static parseTimeoutMs(raw: string | undefined): number | undefined {
    if (!raw) {
      return undefined;
    }
    const parsed = Number.parseInt(raw.trim(), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return undefined;
    }
    return parsed;
  }
}
