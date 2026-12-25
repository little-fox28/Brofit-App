import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import { getApiEnv } from './config/env.js';

async function bootstrap(): Promise<void> {
  const env = getApiEnv();
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(env.port, '0.0.0.0');
}

await bootstrap();
