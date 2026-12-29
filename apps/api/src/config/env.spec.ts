import { getApiEnv } from './env.js';

describe('getApiEnv (centralized .env.example / .env config — Pure OCR)', () => {
  it('loads minimal default config from apps/api/.env.example with zero LLM fields', () => {
    const config = getApiEnv({});
    expect(config).toEqual({
      port: 3000,
      databaseUrl: 'postgresql://brofit:brofit@localhost:5432/brofit',
      syncStoreDriver: 'postgres',
      ocrServiceUrl: 'http://127.0.0.1:8001',
    });
    expect(Object.keys(config).sort()).toEqual([
      'databaseUrl',
      'ocrServiceUrl',
      'port',
      'syncStoreDriver',
    ]);
  });

  it('prefers explicit runtime env overrides over file defaults', () => {
    const config = getApiEnv({
      PORT: '4000',
      DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/brofit_test',
      SYNC_STORE_DRIVER: 'memory',
      OCR_SERVICE_URL: 'http://127.0.0.1:8002',
    });

    expect(config).toEqual({
      port: 4000,
      databaseUrl: 'postgresql://user:pass@127.0.0.1:5432/brofit_test',
      syncStoreDriver: 'memory',
      ocrServiceUrl: 'http://127.0.0.1:8002',
    });
  });

  it('throws clear validation errors on invalid PORT, SYNC_STORE_DRIVER, or blank OCR_SERVICE_URL', () => {
    expect(() => getApiEnv({ PORT: 'not-a-port' })).toThrow(/Invalid PORT/);
    expect(() => getApiEnv({ PORT: '70000' })).toThrow(/Invalid PORT/);
    expect(() => getApiEnv({ SYNC_STORE_DRIVER: 'sqlite' })).toThrow(/Invalid SYNC_STORE_DRIVER/);
    expect(() => getApiEnv({ DATABASE_URL: '   ' })).toThrow(/Missing required.*DATABASE_URL/);
    expect(() => getApiEnv({ OCR_SERVICE_URL: '   ' })).toThrow(
      /Missing required.*OCR_SERVICE_URL/,
    );
  });
});
