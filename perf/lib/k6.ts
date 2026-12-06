import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);

export const K6_IMAGE = process.env.K6_IMAGE ?? 'grafana/k6:2.4.0';

interface Trend {
  avg: number;
  med: number;
  'p(95)': number;
  'p(99)': number;
  max: number;
}

/** The parts of `k6 --summary-export` that the runner reads. */
interface K6Export {
  metrics: Record<string, Partial<Trend> & { count?: number; rate?: number; value?: number }>;
}

export interface Latency {
  p50: number;
  p95: number;
  p99: number;
  avg: number;
  max: number;
}

export interface K6Run {
  /** Latency of all requests, then of each named request (`seat_map`, `hold`, ...), in ms. */
  latency: Record<string, Latency>;
  requests: number;
  requestsPerSecond: number;
  /** Share of responses that were not an expected status. */
  failedRate: number;
  droppedIterations: number;
  /** k6 exits with 99 when a threshold is crossed. */
  thresholdsCrossed: boolean;
}

export interface K6Options {
  scenario: string;
  baseUrl: string;
  duration: string;
  rate?: number;
  /** A folder that exists; the export is written to `<outDir>/<exportName>`. */
  outDir: string;
  exportName: string;
}

/** Runs one scenario in the k6 image, against an app on the host's network. */
export async function runK6(options: K6Options): Promise<K6Run> {
  mkdirSync(options.outDir, { recursive: true });
  const uid = process.getuid?.() ?? 1000;
  const gid = process.getgid?.() ?? 1000;
  const env = [
    `SCENARIO=${options.scenario}`,
    `BASE_URL=${options.baseUrl}`,
    `DURATION=${options.duration}`,
    ...(options.rate === undefined ? [] : [`RATE=${options.rate}`]),
    ...(process.env.L1_MIX ? [`L1_MIX=${process.env.L1_MIX}`] : []),
  ].flatMap((pair) => ['-e', pair]);
  const args = [
    'run',
    '--rm',
    '--network=host',
    `--user=${uid}:${gid}`,
    '-v',
    `${process.cwd()}/perf/k6:/scripts:ro`,
    '-v',
    `${options.outDir}:/out`,
    ...env,
    K6_IMAGE,
    'run',
    '--quiet',
    `--summary-export=/out/${options.exportName}`,
    '/scripts/load.js',
  ];
  let thresholdsCrossed = false;
  try {
    await run('docker', args, { maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 99) throw error;
    thresholdsCrossed = true;
  }
  return { ...parse(`${options.outDir}/${options.exportName}`), thresholdsCrossed };
}

function parse(file: string): Omit<K6Run, 'thresholdsCrossed'> {
  const { metrics } = JSON.parse(readFileSync(file, 'utf8')) as K6Export;
  const latency: Record<string, Latency> = {};
  for (const [key, trend] of Object.entries(metrics)) {
    const match = /^http_req_duration(?:\{name:(\w+)\})?$/.exec(key);
    if (!match || trend['p(99)'] === undefined) continue;
    // A threshold declared for a request this scenario never sends exports all zeros.
    if (trend.avg === 0 && trend.max === 0) continue;
    latency[match[1] ?? 'all'] = {
      p50: trend.med ?? 0,
      p95: trend['p(95)'] ?? 0,
      p99: trend['p(99)'],
      avg: trend.avg ?? 0,
      max: trend.max ?? 0,
    };
  }
  return {
    latency,
    requests: metrics.http_reqs?.count ?? 0,
    requestsPerSecond: metrics.http_reqs?.rate ?? 0,
    failedRate: metrics.http_req_failed?.value ?? 0,
    droppedIterations: metrics.dropped_iterations?.count ?? 0,
  };
}
