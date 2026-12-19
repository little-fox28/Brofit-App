import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';

/**
 * Shared HTTP bootstrap applied identically in production (`src/main.ts`) and Supertest e2e suites.
 * Uses NestJS 12's `StandardSchemaValidationPipe` so `@brofit/shared` Zod v4 schemas validate
 * request bodies and query parameters directly without duplicate `class-validator` DTO classes.
 */
export function configureApp(app: INestApplication): void {
  app.enableCors();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new StandardSchemaValidationPipe());
}
