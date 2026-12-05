import type { TestingModuleBuilder } from '@nestjs/testing';
import { PrismaService } from '../../src/infra/prisma/prisma.service.js';

/** Stands in for PrismaService where no database exists: it neither connects nor queries. */
export class StubPrismaService {
  onModuleInit(): void {}
  onModuleDestroy(): void {}
}

export function withStubPrisma(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder.overrideProvider(PrismaService).useClass(StubPrismaService);
}
