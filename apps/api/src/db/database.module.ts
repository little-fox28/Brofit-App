import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export const PG_POOL = Symbol('PG_POOL');
export const DRIZZLE_DB = Symbol('DRIZZLE_DB');

export type ApiDatabase = NodePgDatabase<typeof schema>;

const DEFAULT_DATABASE_URL = 'postgresql://brofit:brofit@localhost:5432/brofit';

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
        if (process.env.SYNC_STORE_DRIVER === 'memory') {
          return null;
        }
        return new pg.Pool({
          connectionString: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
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
