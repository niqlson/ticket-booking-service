import { execFileSync } from 'node:child_process';
import os from 'node:os';
import type pg from 'pg';

export interface Environment {
  sha: string;
  dirty: boolean;
  node: string;
  os: string;
  cpu: string;
  cores: number;
  memoryGb: number;
  postgres: string;
  k6Image: string;
}

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' }).trim();

export function gitSha(): string {
  return git('rev-parse', 'HEAD');
}

/** What the numbers were measured on, so a reader can judge them (and repeat them). */
export async function describeEnvironment(pool: pg.Pool, k6Image: string): Promise<Environment> {
  const version = await pool.query<{ version: string }>('SELECT version()');
  return {
    sha: gitSha(),
    dirty: git('status', '--porcelain').length > 0,
    node: process.version,
    os: `${os.type()} ${os.release()}`,
    cpu: os.cpus()[0]?.model ?? 'unknown',
    cores: os.cpus().length,
    memoryGb: Math.round(os.totalmem() / 2 ** 30),
    postgres: version.rows[0]?.version.split(' on ')[0] ?? 'unknown',
    k6Image,
  };
}
