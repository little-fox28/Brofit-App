import { defineConfig } from 'drizzle-kit';
import { getApiEnv } from './src/config/env.js';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: getApiEnv().databaseUrl,
  },
});
