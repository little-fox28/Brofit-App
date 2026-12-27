import { getApiEnv } from './env.js';

describe('getApiEnv (centralized .env.example / .env config)', () => {
  it('loads all default values directly from apps/api/.env.example when runtime env is empty', () => {
    const config = getApiEnv({});
    expect(config.port).toBe(3000);
    expect(config.databaseUrl).toBe('postgresql://brofit:brofit@localhost:5432/brofit');
    expect(config.syncStoreDriver).toBe('postgres');
    expect(config.inbodyProvider).toBe('gemini');
    expect(config.ocrServiceUrl).toBe('http://localhost:8001');
    expect(config.ollamaBaseUrl).toBe('http://localhost:11434');
    expect(config.ollamaModel).toBe('qwen2.5:3b');
    expect(config.ollamaKeepAlive).toBe('30m');
    expect(config.geminiModel).toBe('gemini-2.5-flash');
    expect(config.inbodyVisionDriver).toBe('gemini');
    expect(config.localAiBaseUrl).toBe('http://localhost:11434/v1');
    expect(config.localAiModel).toBe('qwen2.5vl:7b');
  });

  it('prefers explicit runtime env overrides over file defaults and normalizes blank optional secrets to undefined', () => {
    const config = getApiEnv({
      PORT: '4000',
      SYNC_STORE_DRIVER: 'memory',
      INBODY_PROVIDER: 'local_2step',
      OCR_SERVICE_URL: 'http://127.0.0.1:8002',
      OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
      OLLAMA_MODEL: 'qwen2.5:7b',
      OLLAMA_KEEP_ALIVE: '15m',
      INBODY_VISION_DRIVER: 'local',
      GEMINI_API_KEY: '   ',
      LOCAL_AI_MODEL: 'gemma3:12b',
      LOCAL_AI_API_KEY: '',
    });

    expect(config.port).toBe(4000);
    expect(config.syncStoreDriver).toBe('memory');
    expect(config.inbodyProvider).toBe('local_2step');
    expect(config.ocrServiceUrl).toBe('http://127.0.0.1:8002');
    expect(config.ollamaBaseUrl).toBe('http://127.0.0.1:11434');
    expect(config.ollamaModel).toBe('qwen2.5:7b');
    expect(config.ollamaKeepAlive).toBe('15m');
    expect(config.inbodyVisionDriver).toBe('local');
    expect(config.geminiApiKey).toBeUndefined();
    expect(config.localAiModel).toBe('gemma3:12b');
    expect(config.localAiApiKey).toBeUndefined();
  });

  it('throws clear validation errors on invalid PORT, drivers, or missing required 2-step fields', () => {
    expect(() => getApiEnv({ PORT: 'not-a-port' })).toThrow(/Invalid PORT/);
    expect(() => getApiEnv({ SYNC_STORE_DRIVER: 'sqlite' })).toThrow(/Invalid SYNC_STORE_DRIVER/);
    expect(() => getApiEnv({ INBODY_PROVIDER: 'invalid_driver' })).toThrow(
      /Invalid INBODY_PROVIDER/,
    );
    expect(() => getApiEnv({ INBODY_VISION_DRIVER: 'anthropic' })).toThrow(
      /Invalid INBODY_VISION_DRIVER/,
    );
    expect(() => getApiEnv({ OCR_SERVICE_URL: '   ' })).toThrow(/Missing required.*OCR_SERVICE_URL/);
    expect(() => getApiEnv({ OLLAMA_BASE_URL: '' })).toThrow(/Missing required.*OLLAMA_BASE_URL/);
    expect(() => getApiEnv({ OLLAMA_MODEL: '' })).toThrow(/Missing required.*OLLAMA_MODEL/);
    expect(() => getApiEnv({ OLLAMA_KEEP_ALIVE: '  ' })).toThrow(
      /Missing required.*OLLAMA_KEEP_ALIVE/,
    );
  });
});
