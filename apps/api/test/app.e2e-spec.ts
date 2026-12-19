import { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { InMemorySyncStore } from '../src/sync/in-memory-sync.store.js';
import { SYNC_STORE } from '../src/sync/sync-store.port.js';

describe('Brofit Sync API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    process.env.SYNC_STORE_DRIVER = 'memory';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SYNC_STORE)
      .useClass(InMemorySyncStore)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/v1/health reports ok', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('@brofit/api');
  });

  it('POST /api/v1/sync/push rejects invalid Zod payloads with 400', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/sync/push')
      .send({ deviceId: '', changes: {} })
      .expect(400);
  });

  it('pushes offline workouts, pulls incrementally, enforces LWW STALE rejections, and syncs soft deletes', async () => {
    const exerciseId = '11111111-1111-4111-8111-111111111101';
    const sessionId = '44444444-4444-4444-8444-444444444401';
    const setId = '55555555-5555-4555-8555-555555555501';

    // 1. Initial offline workout push from Device A
    const push1 = await request(app.getHttpServer())
      .post('/api/v1/sync/push')
      .send({
        deviceId: 'device-a',
        changes: {
          exercises: [
            {
              id: exerciseId,
              name: 'Barbell Bench Press',
              primaryMuscle: 'chest',
              equipment: 'barbell',
              isCustom: false,
              notes: null,
              createdAt: 1_700_000_000_000,
              updatedAt: 1_700_000_000_500,
              deletedAt: null,
            },
          ],
          workoutSessions: [
            {
              id: sessionId,
              programId: null,
              name: 'Chest Day',
              startedAt: 1_700_000_001_000,
              endedAt: 1_700_000_003_600,
              notes: 'Felt strong',
              createdAt: 1_700_000_001_000,
              updatedAt: 1_700_000_003_600,
              deletedAt: null,
            },
          ],
          workoutSets: [
            {
              id: setId,
              sessionId,
              exerciseId,
              setIndex: 0,
              weightKg: 100,
              reps: 5,
              rpe: 8,
              isWarmup: false,
              completedAt: 1_700_000_002_000,
              createdAt: 1_700_000_002_000,
              updatedAt: 1_700_000_003_600,
              deletedAt: null,
            },
          ],
        },
      })
      .expect(200);

    expect(push1.body.accepted).toHaveLength(3);
    expect(push1.body.rejected).toHaveLength(0);

    // 2. Device B performs full pull (`since=0`)
    const pull1 = await request(app.getHttpServer()).get('/api/v1/sync/pull?since=0').expect(200);
    expect(pull1.body.changes.exercises).toHaveLength(1);
    expect(pull1.body.changes.workoutSessions).toHaveLength(1);
    expect(pull1.body.changes.workoutSets).toHaveLength(1);
    const cursorAfterPull1: number = pull1.body.serverTime;

    // 3. Pulling again at `cursorAfterPull1` returns zero delta rows
    const pullEmpty = await request(app.getHttpServer())
      .get(`/api/v1/sync/pull?since=${cursorAfterPull1}`)
      .expect(200);
    expect(pullEmpty.body.changes.workoutSessions).toHaveLength(0);

    // 4. Stale edit from an older offline clock (`updatedAt < 1_700_000_003_600`) is rejected as STALE
    const stalePush = await request(app.getHttpServer())
      .post('/api/v1/sync/push')
      .send({
        deviceId: 'device-b',
        changes: {
          workoutSessions: [
            {
              id: sessionId,
              programId: null,
              name: 'Outdated Title',
              startedAt: 1_700_000_001_000,
              endedAt: 1_700_000_003_600,
              notes: null,
              createdAt: 1_700_000_001_000,
              updatedAt: 1_700_000_002_000,
              deletedAt: null,
            },
          ],
        },
      })
      .expect(200);
    expect(stalePush.body.accepted).toHaveLength(0);
    expect(stalePush.body.rejected).toEqual([
      expect.objectContaining({ entity: 'workoutSessions', id: sessionId, reason: 'STALE' }),
    ]);

    // 5. Soft-delete tombstone with newer `updatedAt` propagates on incremental pull
    await request(app.getHttpServer())
      .post('/api/v1/sync/push')
      .send({
        deviceId: 'device-a',
        changes: {
          workoutSessions: [
            {
              id: sessionId,
              programId: null,
              name: 'Chest Day',
              startedAt: 1_700_000_001_000,
              endedAt: 1_700_000_003_600,
              notes: 'Felt strong',
              createdAt: 1_700_000_001_000,
              updatedAt: 1_700_000_009_000,
              deletedAt: 1_700_000_009_000,
            },
          ],
        },
      })
      .expect(200);

    const pullTombstone = await request(app.getHttpServer())
      .get(`/api/v1/sync/pull?since=${cursorAfterPull1}`)
      .expect(200);
    expect(pullTombstone.body.changes.workoutSessions).toHaveLength(1);
    expect(pullTombstone.body.changes.workoutSessions[0].deletedAt).toBe(1_700_000_009_000);
  });
});
