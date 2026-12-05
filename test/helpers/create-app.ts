import 'reflect-metadata';
import type { ModuleMetadata } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { configureApp } from '../../src/app.setup.js';
import { PINO, createPino } from '../../src/infra/logging/logger.js';
import { LogCapture } from './log-capture.js';

/**
 * Boots a Nest app on Fastify with the same setup as main.ts; `override` swaps providers. Log
 * lines go to `logs` (a fresh capture by default, so tests print nothing).
 */
export async function createTestApp(
  metadata: ModuleMetadata,
  override: (builder: TestingModuleBuilder) => TestingModuleBuilder = (builder) => builder,
  logs: LogCapture = new LogCapture(),
): Promise<NestFastifyApplication> {
  const moduleRef = await override(Test.createTestingModule(metadata))
    .overrideProvider(PINO)
    .useValue(createPino(logs.stream, 'debug'))
    .compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), {
    bufferLogs: true,
  });
  configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
