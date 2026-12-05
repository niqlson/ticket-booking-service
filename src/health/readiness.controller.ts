import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { HealthService } from './health.service.js';

export interface ReadinessStatus {
  status: 'ready' | 'not ready';
}

@Controller('ready')
export class ReadinessController {
  constructor(private readonly health: HealthService) {}

  // Readiness: 200 only when the database answers, so Render routes no traffic to a new instance
  // before then (docs/lab-4/spec.md, Design: Endpoints). /health stays liveness only.
  @Get()
  async check(@Res({ passthrough: true }) reply: FastifyReply): Promise<ReadinessStatus> {
    if (await this.health.isReady()) return { status: 'ready' };
    void reply.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: 'not ready' };
  }
}
