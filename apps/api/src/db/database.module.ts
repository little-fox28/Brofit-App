import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { getApiEnv } from '../config/env.js';
import * as schema from './schema.js';

export const PG_POOL = Symbol('PG_POOL');
export const DRIZZLE_DB = Symbol('DRIZZLE_DB');

export type ApiDatabase = NodePgDatabase<typeof schema>;

@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool | null) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useFactory: (): pg.Pool | null => {
        const env = getApiEnv();
        if (env.syncStoreDriver === 'memory') {
          return null;
        }
        return new pg.Pool({
          connectionString: env.databaseUrl,
          max: 10,
        });
      },
    },
    {
      provide: DRIZZLE_DB,
      inject: [PG_POOL],
      useFactory: (pool: pg.Pool | null): ApiDatabase | null => {
        if (!pool) return null;
        return drizzle(pool, { schema });
      },
    },
    DatabaseLifecycle,
  ],
  exports: [PG_POOL, DRIZZLE_DB],
})
export class DatabaseModule {}
