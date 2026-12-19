import { Test, type TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { InMemorySyncStore } from './sync/in-memory-sync.store.js';
import { SYNC_STORE } from './sync/sync-store.port.js';
import { SyncService } from './sync/sync.service.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        SyncService,
        { provide: SYNC_STORE, useClass: InMemorySyncStore },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns service health metadata', () => {
    const health = appController.getHealth();
    expect(health.status).toBe('ok');
    expect(health.service).toBe('@brofit/api');
    expect(health.syncStoreDriver).toBe('in-memory');
    expect(typeof health.timestamp).toBe('number');
  });
});
