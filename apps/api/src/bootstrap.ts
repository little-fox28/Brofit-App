import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { json } from 'express';

/**
 * Shared HTTP bootstrap applied identically in production (`src/main.ts`) and Supertest e2e suites.
 *
 * - Raises the Express JSON payload limit to `6mb` (before NestJS registers its default 100kb
 *   parser during `app.init()`) so compressed base64 InBody photos are accepted cleanly.
 * - Uses NestJS 12's `StandardSchemaValidationPipe` so `@brofit/shared` Zod v4 schemas validate
 *   request bodies and query parameters directly without duplicate `class-validator` DTO classes.
 */
export function configureApp(app: INestApplication): void {
  app.use(json({ limit: '6mb' }));
  app.enableCors();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new StandardSchemaValidationPipe());
}
