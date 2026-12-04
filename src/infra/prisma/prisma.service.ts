import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '../../generated/prisma/client.js';
import { createPgAdapter } from './pg-adapter.js';

// Does not connect at startup: the pg pool opens a connection on the first query,
// so the app (and GET /health) runs without a database.
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: createPgAdapter(process.env.DATABASE_URL) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
