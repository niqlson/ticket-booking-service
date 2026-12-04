import { PrismaClient } from '../../generated/prisma/client.js';
import { createPgAdapter } from './pg-adapter.js';
import { seedFixture } from './seed-fixture.js';

// Entry point of `npm run db:seed` (prisma db seed runs the compiled file).
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is not set');

const prisma = new PrismaClient({ adapter: createPgAdapter(connectionString) });
try {
  await seedFixture(prisma);
  console.log(`Seeded ${await prisma.event.count()} events and ${await prisma.seat.count()} seats`);
} finally {
  await prisma.$disconnect();
}
