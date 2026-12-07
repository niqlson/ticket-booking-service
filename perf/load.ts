import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadavg } from 'node:os';
import { readVersion, startApp } from './lib/app-process.ts';
import { cleanLoadData, connect, rowCounts, type RowCounts } from './lib/database.ts';
import { describeEnvironment, type Environment } from './lib/environment.ts';
import { K6_IMAGE, runK6, type K6Run } from './lib/k6.ts';
import { fixed, spread, type Spread } from './lib/stats.ts';

// `npm run load` (docs/lab-5/spec.md, AC2): L1-L3 against the built app on the perf database.
// Per scenario: one app process, one warm-up run, then LOAD_RUNS measured runs. Between runs the
// bookings the load made are deleted. Raw k6 exports and summary.json go to
// docs/lab-5/runs/<LOAD_LABEL>/ (label `local` is not committed).
//   LOAD_LABEL=baseline LOAD_RUNS=5 LOAD_DURATION=30s LOAD_SCENARIOS=L1,L2,L3 RATE_L1=150 ...

const label = process.env.LOAD_LABEL ?? 'local';
const runs = Number(process.env.LOAD_RUNS ?? 5);
const warmups = Number(process.env.LOAD_WARMUPS ?? 1);
const duration = process.env.LOAD_DURATION ?? '30s';
const scenarios = (process.env.LOAD_SCENARIOS ?? 'L1,L2,L3').split(',');
const outDir = resolve('docs/lab-5/runs', label);
mkdirSync(outDir, { recursive: true });

interface ScenarioResult {
  rate: number | 'default';
  /** Per request name (`all`, `seat_map`, ...): the spread over the measured runs. */
  latency: Record<string, { p50: Spread; p95: Spread; p99: Spread }>;
  requestsPerSecond: Spread;
  failedRate: Spread;
  droppedIterations: number[];
  thresholdsCrossed: boolean;
  loadAvgBefore: number[];
}

const pool = connect();
const environment = await describeEnvironment(pool, K6_IMAGE);
const counts = await rowCounts(pool);
if (counts.events === 0) throw new Error('the perf database is empty: run `npm run perf:seed`');

const results: Record<string, ScenarioResult> = {};
for (const scenario of scenarios) results[scenario] = await measure(scenario);
await pool.end();

writeFileSync(
  `${outDir}/summary.json`,
  JSON.stringify({ label, duration, runs, warmups, environment, counts, results }, null, 2),
);
print(environment, counts);
if (Object.values(results).some((r) => r.thresholdsCrossed)) {
  console.error('A k6 threshold was crossed: see the runs above.');
  process.exitCode = 1;
}

async function measure(scenario: string): Promise<ScenarioResult> {
  const rate = process.env[`RATE_${scenario}`];
  const app = await startApp({
    gitSha: environment.sha,
    logFile: `perf/out/${label}/app-${scenario}.log`,
  });
  const measured: K6Run[] = [];
  const loadAvgBefore: number[] = [];
  try {
    const version = await readVersion(app.baseUrl);
    if (version !== environment.sha)
      throw new Error(`/version is ${version}, not the checked-out commit`);
    for (let i = 0; i < warmups + runs; i++) {
      const warm = i < warmups;
      await cleanLoadData(pool);
      loadAvgBefore.push(loadavg()[0] ?? 0);
      const run = await runK6({
        scenario,
        baseUrl: app.baseUrl,
        duration,
        rate: rate === undefined ? undefined : Number(rate),
        outDir,
        exportName: warm
          ? `${scenario}-warmup${i + 1}.json`
          : `${scenario}-run${i + 1 - warmups}.json`,
      });
      const all = run.latency.all;
      console.log(
        `${scenario} ${warm ? 'warm-up' : `run ${i + 1 - warmups}`}: ${fixed(run.requestsPerSecond)} req/s, ` +
          `p50 ${fixed(all?.p50 ?? 0)} p95 ${fixed(all?.p95 ?? 0)} p99 ${fixed(all?.p99 ?? 0)} ms, ` +
          `failed ${fixed(run.failedRate * 100, 2)}%, dropped ${run.droppedIterations}` +
          (run.thresholdsCrossed ? ', THRESHOLD CROSSED' : ''),
      );
      if (!warm) measured.push(run);
    }
  } finally {
    await app.stop();
  }

  const names = Object.keys(measured[0]?.latency ?? {}).sort((a, b) =>
    a === 'all' ? -1 : b === 'all' ? 1 : a.localeCompare(b),
  );
  const latency: ScenarioResult['latency'] = {};
  for (const name of names) {
    const of = (pick: 'p50' | 'p95' | 'p99'): Spread =>
      spread(measured.map((r) => r.latency[name]?.[pick] ?? 0));
    latency[name] = { p50: of('p50'), p95: of('p95'), p99: of('p99') };
  }
  return {
    rate: rate === undefined ? 'default' : Number(rate),
    latency,
    requestsPerSecond: spread(measured.map((r) => r.requestsPerSecond)),
    failedRate: spread(measured.map((r) => r.failedRate)),
    droppedIterations: measured.map((r) => r.droppedIterations),
    thresholdsCrossed: measured.some((r) => r.thresholdsCrossed),
    loadAvgBefore,
  };
}

function print(env: Environment, data: RowCounts): void {
  console.log(
    `\ncommit ${env.sha}${env.dirty ? ' (uncommitted changes)' : ''}, ${env.cpu} x${env.cores}, ${env.memoryGb} GB, ${env.postgres}, power: ${env.power}, governor: ${env.governor}`,
  );
  console.log(`data: ${JSON.stringify(data)}`);
  console.log(`${runs} runs of ${duration} after ${warmups} warm-up; median [min-max] in ms\n`);
  console.log('scenario  request     p50                 p95                 p99');
  const cell = (s: Spread): string =>
    `${fixed(s.median, 2)} [${fixed(s.min, 2)}-${fixed(s.max, 2)}]`.padEnd(20);
  for (const [scenario, result] of Object.entries(results)) {
    for (const [name, l] of Object.entries(result.latency)) {
      console.log(
        `${scenario.padEnd(10)}${name.padEnd(12)}${cell(l.p50)}${cell(l.p95)}${cell(l.p99)}`,
      );
    }
    console.log(
      `${''.padEnd(10)}${'rate'.padEnd(12)}${fixed(result.requestsPerSecond.median)} req/s, failed ${fixed(result.failedRate.median * 100, 2)}%, dropped ${result.droppedIterations.join('/')}\n`,
    );
  }
}
