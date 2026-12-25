import { getApiEnv } from './env.js';

describe('getApiEnv (centralized .env.example / .env config)', () => {
  it('loads all default values directly from apps/api/.env.example when runtime env is empty', () => {
    const config = getApiEnv({});
    expect(config.port).toBe(3000);
    expect(config.databaseUrl).toBe('postgresql://brofit:brofit@localhost:5432/brofit');
    expect(config.syncStoreDriver).toBe('postgres');
    expect(config.inbodyVisionDriver).toBe('gemini');
    expect(config.geminiModel).toBe('gemini-2.5-flash');
    expect(config.localAiBaseUrl).toBe('http://localhost:11434/v1');
    expect(config.localAiModel).toBe('qwen2.5vl:7b');
  });

  it('prefers explicit runtime env overrides over file defaults and normalizes blank optional secrets to undefined', () => {
    const config = getApiEnv({
      PORT: '4000',
      SYNC_STORE_DRIVER: 'memory',
      INBODY_VISION_DRIVER: 'local',
      GEMINI_API_KEY: '   ',
      LOCAL_AI_MODEL: 'gemma3:12b',
      LOCAL_AI_API_KEY: '',
    });

    expect(config.port).toBe(4000);
    expect(config.syncStoreDriver).toBe('memory');
    expect(config.inbodyVisionDriver).toBe('local');
    expect(config.geminiApiKey).toBeUndefined();
    expect(config.localAiModel).toBe('gemma3:12b');
    expect(config.localAiApiKey).toBeUndefined();
  });

  it('throws clear validation errors on invalid PORT or driver values', () => {
    expect(() => getApiEnv({ PORT: 'not-a-port' })).toThrow(/Invalid PORT/);
    expect(() => getApiEnv({ SYNC_STORE_DRIVER: 'sqlite' })).toThrow(/Invalid SYNC_STORE_DRIVER/);
    expect(() => getApiEnv({ INBODY_VISION_DRIVER: 'anthropic' })).toThrow(
      /Invalid INBODY_VISION_DRIVER/,
    );
  });
});
