import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import type { Logger } from 'pino';

/** How long a schema migration waits for a table lock before it fails instead of queueing. */
export const SCHEMA_LOCK_TIMEOUT = '5s';

/**
 * The database URL with `lock_timeout` set for every session it opens. A blocking DDL statement
 * that waits behind a long transaction would otherwise queue every later query on that table.
 */
export function withLockTimeout(databaseUrl: string, timeout = SCHEMA_LOCK_TIMEOUT): string {
  const url = new URL(databaseUrl);
  const options = url.searchParams.get('options');
  const setting = `-c lock_timeout=${timeout}`;
  url.searchParams.set('options', options ? `${options} ${setting}` : setting);
  return url.toString();
}

/**
 * Step 1 of the container start: `prisma migrate deploy`, the committed schema migrations, with
 * `lock_timeout` set. Rejects when the CLI exits non-zero, which stops the start.
 */
export async function runSchemaMigrations(
  options: { databaseUrl: string; configPath?: string },
  log: Logger,
): Promise<void> {
  const cli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  const args = [cli, 'migrate', 'deploy'];
  if (options.configPath) args.push('--config', options.configPath);
  log.info({ msg: 'schema migrations started', lockTimeout: SCHEMA_LOCK_TIMEOUT });

  const output: string[] = [];
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, DATABASE_URL: withLockTimeout(options.databaseUrl) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (chunk: Buffer) => output.push(chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => output.push(chunk.toString()));
    child.once('error', reject);
    child.once('exit', resolve);
  });

  const text = output.join('').trim();
  if (code !== 0) {
    throw new Error(`prisma migrate deploy exited with code ${code}`, { cause: new Error(text) });
  }
  log.info({ msg: 'schema migrations applied', output: text });
}
