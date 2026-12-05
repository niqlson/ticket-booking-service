import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    bufferLogs: true,
    abortOnError: false,
  });
  configureApp(app);
  app.enableShutdownHooks();
  // listen() initializes the modules first; PrismaService checks the database there.
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}

function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}

// A start-up failure (such as no database) is logged as one JSON line and the process exits with 1.
bootstrap().catch((error: unknown) => {
  new Logger('Bootstrap').fatal(
    { msg: 'startup failed', reason: describeFailure(error) },
    error instanceof Error ? error.stack : undefined,
  );
  process.exit(1);
});
