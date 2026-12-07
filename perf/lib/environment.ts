import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
  /** Where the machine got its power from while measuring: a laptop on battery is slower and noisier. */
  power: 'AC' | 'battery' | 'unknown';
  /** CPU frequency governor of the first core (Linux), or 'unknown'. */
  governor: string;
}

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' }).trim();

export function gitSha(): string {
  return git('rev-parse', 'HEAD');
}

const POWER = '/sys/class/power_supply';

function powerSource(): Environment['power'] {
  if (!existsSync(POWER)) return 'unknown';
  const read = (dir: string, file: string): string => {
    try {
      return readFileSync(`${POWER}/${dir}/${file}`, 'utf8').trim();
    } catch {
      return '';
    }
  };
  const supplies = readdirSync(POWER);
  const mains = supplies.filter((dir) => read(dir, 'type') === 'Mains');
  if (mains.some((dir) => read(dir, 'online') === '1')) return 'AC';
  return supplies.some((dir) => read(dir, 'type') === 'Battery') ? 'battery' : 'unknown';
}

function governor(): string {
  try {
    return readFileSync('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor', 'utf8').trim();
  } catch {
    return 'unknown';
  }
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
    power: powerSource(),
    governor: governor(),
  };
}
