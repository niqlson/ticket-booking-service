import { Module } from '@nestjs/common';
import { PrismaModule } from '../infra/prisma/prisma.module.js';
import { HealthController } from './health.controller.js';
import { HealthRepository } from './health.repository.js';
import { HealthService } from './health.service.js';
import { PrismaHealthRepository } from './prisma-health.repository.js';
import { ReadinessController } from './readiness.controller.js';
import { VersionController } from './version.controller.js';

@Module({
  imports: [PrismaModule],
  controllers: [HealthController, ReadinessController, VersionController],
  providers: [HealthService, { provide: HealthRepository, useClass: PrismaHealthRepository }],
})
export class HealthModule {}
