import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

/** Builds the app and listens on PORT. Shared by `main.ts` (app only) and `start.ts` (container). */
export async function bootstrap(): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    bufferLogs: true,
    abortOnError: false,
  });
  configureApp(app);
  app.enableShutdownHooks();
  // listen() initializes the modules first; PrismaService checks the database there.
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
  return app;
}

export function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}
