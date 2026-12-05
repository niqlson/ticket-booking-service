/** Data access for readiness. The Prisma implementation is `PrismaHealthRepository`. */
export abstract class HealthRepository {
  /** Resolves when the database answers a query; rejects otherwise. */
  abstract ping(): Promise<void>;
}
