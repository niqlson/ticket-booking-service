import { Module } from '@nestjs/common';
import { AppLogger } from './app-logger.js';
import { PINO, createPino } from './logger.js';

@Module({
  providers: [{ provide: PINO, useFactory: () => createPino() }, AppLogger],
  exports: [AppLogger, PINO],
})
export class LoggingModule {}
