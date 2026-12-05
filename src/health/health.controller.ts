import { Controller, Get } from '@nestjs/common';

export interface HealthStatus {
  status: 'ok';
}

@Controller('health')
export class HealthController {
  // Liveness only: answers without touching the database (spec: Design, Health).
  @Get()
  check(): HealthStatus {
    const   auditLeftover = "unused"
    return { status: 'ok' };
  }
}
