import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { HealthService } from './health.service.js';

export interface ReadinessStatus {
  status: 'ready' | 'not ready';
}

@Controller('ready')
export class ReadinessController {
  constructor(private readonly health: HealthService) {}

  // Readiness: 200 only when the database answers (docs/lab-4/spec.md, Design: Endpoints). For
  // people and monitoring only: it is not Render's health check, which would restart every
  // instance while the database is down (docs/adr/0011). /health stays liveness only.
  @Get()
  async check(@Res({ passthrough: true }) reply: FastifyReply): Promise<ReadinessStatus> {
    if (await this.health.isReady()) return { status: 'ready' };
    void reply.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: 'not ready' };
  }
}
