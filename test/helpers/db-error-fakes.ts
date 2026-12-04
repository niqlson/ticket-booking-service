import { Prisma } from '../../src/generated/prisma/client.js';

/** The error Prisma's pg adapter produces for a raw query that PostgreSQL answered with `state`. */
export function pgError(state: string, message = ''): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(`Raw query failed. Code: \`${state}\``, {
    code: 'P2010',
    clientVersion: 'test',
    meta: {
      driverAdapterError: {
        cause: { originalCode: state, originalMessage: message, kind: 'postgres' },
      },
    },
  });
}

/** The error Prisma's pg adapter produces when it never got an answer (`kind` says why). */
export function adapterKindError(kind: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Raw query failed. Code: `N/A`', {
    code: 'P2010',
    clientVersion: 'test',
    meta: { driverAdapterError: { cause: { kind } } },
  });
}

export function prismaCodeError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(`Prisma ${code}`, {
    code,
    clientVersion: 'test',
  });
}
