import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type SyncStoreDriver = 'postgres' | 'memory';
export type InBodyProvider = 'local_2step' | 'gemini';
/** @deprecated Legacy single-step driver retained until Wave 3B completes factory migration. */
export type InBodyVisionDriver = 'gemini' | 'local';

export interface ApiEnvConfig {
  readonly port: number;
  readonly databaseUrl: string;
  readonly syncStoreDriver: SyncStoreDriver;
  readonly inbodyProvider: InBodyProvider;
  readonly ocrServiceUrl: string;
  readonly ollamaBaseUrl: string;
  readonly ollamaModel: string;
  readonly ollamaKeepAlive: string;
  readonly geminiApiKey: string | undefined;
  readonly geminiModel: string;
  /** @deprecated Retained during Wave 2 for backward compatibility until Wave 3B factory refactor. */
  readonly inbodyVisionDriver: InBodyVisionDriver;
  /** @deprecated Retained during Wave 2 for backward compatibility until Wave 3B factory refactor. */
  readonly localAiBaseUrl: string;
  /** @deprecated Retained during Wave 2 for backward compatibility until Wave 3B factory refactor. */
  readonly localAiModel: string;
  /** @deprecated Retained during Wave 2 for backward compatibility until Wave 3B factory refactor. */
  readonly localAiApiKey: string | undefined;
}

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const API_ROOT_DIR = resolve(CURRENT_DIR, '..', '..');
const ENV_FILE_PATH = resolve(API_ROOT_DIR, '.env');
const ENV_EXAMPLE_PATH = resolve(API_ROOT_DIR, '.env.example');

let cachedProdFileDefaults: Readonly<Record<string, string>> | null = null;
let cachedEnvMtimeMs: number | null = null;
let cachedExampleDefaults: Readonly<Record<string, string>> | null = null;

function parseDotEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }
    const separatorIndex = line.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }
    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1).trim();
    }
    result[key] = value;
  }
  return result;
}

function readEnvFileIfExists(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) {
    return {};
  }
  return parseDotEnvContent(readFileSync(filePath, 'utf8'));
}

function getFileBackedDefaults(includeDotEnvFile: boolean): Readonly<Record<string, string>> {
  if (!includeDotEnvFile) {
    if (!cachedExampleDefaults) {
      cachedExampleDefaults = readEnvFileIfExists(ENV_EXAMPLE_PATH);
    }
    return cachedExampleDefaults;
  }

  const currentEnvMtimeMs = existsSync(ENV_FILE_PATH) ? statSync(ENV_FILE_PATH).mtimeMs : null;
  if (cachedProdFileDefaults && cachedEnvMtimeMs === currentEnvMtimeMs) {
    return cachedProdFileDefaults;
  }
  // Precedence for file-based values: `.env` overrides `.env.example` defaults.
  cachedEnvMtimeMs = currentEnvMtimeMs;
  cachedProdFileDefaults = {
    ...readEnvFileIfExists(ENV_EXAMPLE_PATH),
    ...readEnvFileIfExists(ENV_FILE_PATH),
  };
  return cachedProdFileDefaults;
}

function readRawValue(
  key: string,
  runtimeEnv: NodeJS.ProcessEnv,
  fileDefaults: Readonly<Record<string, string>>,
): string | undefined {
  if (Object.prototype.hasOwnProperty.call(runtimeEnv, key)) {
    return runtimeEnv[key];
  }
  return fileDefaults[key];
}

function readOptionalString(
  key: string,
  runtimeEnv: NodeJS.ProcessEnv,
  fileDefaults: Readonly<Record<string, string>>,
): string | undefined {
  const raw = readRawValue(key, runtimeEnv, fileDefaults);
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readRequiredString(
  key: string,
  runtimeEnv: NodeJS.ProcessEnv,
  fileDefaults: Readonly<Record<string, string>>,
): string {
  const value = readOptionalString(key, runtimeEnv, fileDefaults);
  if (!value) {
    throw new Error(
      `[Brofit API Env] Missing required environment variable "${key}". Check apps/api/.env or apps/api/.env.example.`,
    );
  }
  return value;
}

function readPort(
  runtimeEnv: NodeJS.ProcessEnv,
  fileDefaults: Readonly<Record<string, string>>,
): number {
  const raw = readRequiredString('PORT', runtimeEnv, fileDefaults);
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(
      `[Brofit API Env] Invalid PORT "${raw}". Expected an integer between 1 and 65535.`,
    );
  }
  return parsed;
}

function readSyncStoreDriver(
  runtimeEnv: NodeJS.ProcessEnv,
  fileDefaults: Readonly<Record<string, string>>,
): SyncStoreDriver {
  const raw = readRequiredString('SYNC_STORE_DRIVER', runtimeEnv, fileDefaults);
  if (raw === 'postgres' || raw === 'memory') {
    return raw;
  }
  throw new Error(
    `[Brofit API Env] Invalid SYNC_STORE_DRIVER "${raw}". Expected "postgres" or "memory".`,
  );
}

function readInBodyProvider(
  runtimeEnv: NodeJS.ProcessEnv,
  fileDefaults: Readonly<Record<string, string>>,
): InBodyProvider {
  const raw = readRequiredString('INBODY_PROVIDER', runtimeEnv, fileDefaults);
  if (raw === 'local_2step' || raw === 'gemini') {
    return raw;
  }
  throw new Error(
    `[Brofit API Env] Invalid INBODY_PROVIDER "${raw}". Expected "local_2step" or "gemini".`,
  );
}

function readInBodyVisionDriver(
  runtimeEnv: NodeJS.ProcessEnv,
  fileDefaults: Readonly<Record<string, string>>,
): InBodyVisionDriver {
  const raw = readRequiredString('INBODY_VISION_DRIVER', runtimeEnv, fileDefaults);
  if (raw === 'gemini' || raw === 'local') {
    return raw;
  }
  throw new Error(
    `[Brofit API Env] Invalid INBODY_VISION_DRIVER "${raw}". Expected "gemini" or "local".`,
  );
}

/**
 * Centralized Single-Source-of-Truth configuration loader for `@brofit/api`.
 *
 * Resolution order (highest priority first):
 *  1. Runtime `process.env` (OS / Docker / CI / test overrides)
 *  2. `apps/api/.env` (git-ignored local secrets & overrides)
 *  3. `apps/api/.env.example` (committed non-secret defaults)
 */
export function getApiEnv(runtimeEnv: NodeJS.ProcessEnv = process.env): ApiEnvConfig {
  const fileDefaults = getFileBackedDefaults(runtimeEnv === process.env);

  return {
    port: readPort(runtimeEnv, fileDefaults),
    databaseUrl: readRequiredString('DATABASE_URL', runtimeEnv, fileDefaults),
    syncStoreDriver: readSyncStoreDriver(runtimeEnv, fileDefaults),
    inbodyProvider: readInBodyProvider(runtimeEnv, fileDefaults),
    ocrServiceUrl: readRequiredString('OCR_SERVICE_URL', runtimeEnv, fileDefaults),
    ollamaBaseUrl: readRequiredString('OLLAMA_BASE_URL', runtimeEnv, fileDefaults),
    ollamaModel: readRequiredString('OLLAMA_MODEL', runtimeEnv, fileDefaults),
    ollamaKeepAlive: readRequiredString('OLLAMA_KEEP_ALIVE', runtimeEnv, fileDefaults),
    geminiApiKey: readOptionalString('GEMINI_API_KEY', runtimeEnv, fileDefaults),
    geminiModel: readRequiredString('GEMINI_MODEL', runtimeEnv, fileDefaults),
    inbodyVisionDriver: readInBodyVisionDriver(runtimeEnv, fileDefaults),
    localAiBaseUrl: readRequiredString('LOCAL_AI_BASE_URL', runtimeEnv, fileDefaults),
    localAiModel: readRequiredString('LOCAL_AI_MODEL', runtimeEnv, fileDefaults),
    localAiApiKey: readOptionalString('LOCAL_AI_API_KEY', runtimeEnv, fileDefaults),
  };
}
