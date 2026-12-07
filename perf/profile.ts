import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readVersion, startApp } from './lib/app-process.ts';
import { summarizeProfile, type ProfileSummary } from './lib/cpuprofile.ts';
import {
  cleanLoadData,
  connect,
  resetStatements,
  statementSummary,
  type StatementSummary,
} from './lib/database.ts';
import { describeEnvironment } from './lib/environment.ts';
import { K6_IMAGE, runK6, type K6Run } from './lib/k6.ts';
import { sampleProcess, type ProcessUsage } from './lib/process-sampler.ts';
import { fixed } from './lib/stats.ts';

// `npm run profile` (docs/lab-5/spec.md, AC3): the same scenarios as `npm run load`, once each, with
// the V8 CPU profiler on the app, the app's CPU time and memory sampled every second, and the time
// PostgreSQL spent (pg_stat_statements). A short warm-up run goes first and is not measured.
// Output: docs/lab-5/runs/<PROFILE_LABEL>/profile.json; the .cpuprofile files stay in perf/out/.
//   PROFILE_LABEL=baseline PROFILE_DURATION=30s LOAD_SCENARIOS=L1,L2,L3 RATE_L1=150 ...

const label = process.env.PROFILE_LABEL ?? 'local';
const duration = process.env.PROFILE_DURATION ?? '30s';
const scenarios = (process.env.LOAD_SCENARIOS ?? 'L1,L2,L3').split(',');
const outDir = resolve('docs/lab-5/runs', label);
const scratch = resolve('perf/out', label);
mkdirSync(outDir, { recursive: true });
mkdirSync(scratch, { recursive: true });

interface ScenarioProfile {
  rate: number | 'default';
  load: Pick<K6Run, 'latency' | 'requestsPerSecond' | 'failedRate' | 'droppedIterations'>;
  process: ProcessUsage;
  cpu: ProfileSummary;
  /** Event-loop delay over the window, ms: how long a ready callback waited for the loop. */
  eventLoopDelay: { p50: number; p90: number; p99: number; max: number };
  database: StatementSummary;
  /** PostgreSQL execution time over wall time: average busy connections. */
  databaseBusy: number;
}

const pool = connect();
const environment = await describeEnvironment(pool, K6_IMAGE);
const results: Record<string, ScenarioProfile> = {};
for (const scenario of scenarios) results[scenario] = await profile(scenario);
await pool.end();
writeFileSync(
  `${outDir}/profile.json`,
  JSON.stringify({ label, duration, environment, results }, null, 2),
);
print();

async function profile(scenario: string): Promise<ScenarioProfile> {
  const rate = process.env[`RATE_${scenario}`];
  const profileFile = `${scratch}/${scenario}.cpuprofile`;
  rmSync(profileFile, { force: true });
  rmSync(`${profileFile}.loop.json`, { force: true });
  const app = await startApp({
    nodeArgs: ['--import=./perf/lib/profiler-preload.ts'],
    gitSha: environment.sha,
    logFile: `${scratch}/app-${scenario}.log`,
    extraEnv: { PERF_PROFILE_FILE: profileFile },
  });
  try {
    const version = await readVersion(app.baseUrl);
    if (version !== environment.sha)
      throw new Error(`/version is ${version}, not the checked-out commit`);
    const k6 = (name: string, runDuration: string): Promise<K6Run> =>
      runK6({
        scenario,
        baseUrl: app.baseUrl,
        duration: runDuration,
        rate: rate === undefined ? undefined : Number(rate),
        outDir,
        exportName: `${scenario}-profile-${name}.json`,
      });

    await cleanLoadData(pool);
    await k6('warmup', '10s');

    await cleanLoadData(pool);
    await resetStatements(pool);
    app.child.send('profile:start');
    const usage = sampleProcess(app.pid);
    const run = await k6('run', duration);
    const process_ = usage.stop();
    app.child.send('profile:stop');
    await waitForFile(profileFile);

    const database = await statementSummary(pool);
    const load = {
      latency: run.latency,
      requestsPerSecond: run.requestsPerSecond,
      failedRate: run.failedRate,
      droppedIterations: run.droppedIterations,
    };
    return {
      rate: rate === undefined ? 'default' : Number(rate),
      load,
      process: process_,
      cpu: summarizeProfile(profileFile),
      eventLoopDelay: JSON.parse(
        readFileSync(`${profileFile}.loop.json`, 'utf8'),
      ) as ScenarioProfile['eventLoopDelay'],
      database,
      databaseBusy: database.totalMs / 1000 / process_.wallSeconds,
    };
  } finally {
    await app.stop();
  }
}

async function waitForFile(file: string): Promise<void> {
  for (let i = 0; i < 150; i++) {
    if (existsSync(file)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`the CPU profile ${file} was not written`);
}

function print(): void {
  console.log(
    `\ncommit ${environment.sha}${environment.dirty ? ' (uncommitted changes)' : ''}, ${environment.cpu} x${environment.cores}, power: ${environment.power}\n`,
  );
  for (const [scenario, r] of Object.entries(results)) {
    const all = r.load.latency.all;
    console.log(
      `== ${scenario}: ${fixed(r.load.requestsPerSecond)} req/s, p50 ${fixed(all?.p50 ?? 0)} p95 ${fixed(all?.p95 ?? 0)} p99 ${fixed(all?.p99 ?? 0)} ms`,
    );
    console.log(
      `app process: CPU ${fixed(r.process.cpuUserSeconds + r.process.cpuSystemSeconds)} s (user ${fixed(r.process.cpuUserSeconds)}, system ${fixed(r.process.cpuSystemSeconds)}) over ${fixed(r.process.wallSeconds)} s wall = ${fixed(r.process.cpuPercentOfOneCore, 0)}% of one core; event loop idle ${fixed(r.cpu.idleShare * 100, 0)}%, GC ${fixed(r.cpu.gcShare * 100, 1)}%`,
    );
    console.log(
      `memory: peak RSS ${fixed(r.process.peakRssMb, 0)} MB, mean ${fixed(r.process.avgRssMb, 0)} MB`,
    );
    console.log(
      `database: ${fixed(r.database.totalMs / 1000)} s executing over ${fixed(r.process.wallSeconds)} s wall (${fixed(r.databaseBusy, 2)} connections busy on average), ${r.database.calls} calls`,
    );
    console.log('CPU time by area (share of busy time):');
    for (const a of r.cpu.areas.slice(0, 6))
      console.log(`  ${fixed(a.share * 100, 1).padStart(5)}%  ${a.area}`);
    console.log('top functions by self time:');
    for (const f of r.cpu.top.slice(0, 8))
      console.log(`  ${fixed(f.share * 100, 1).padStart(5)}%  ${f.name}  ${f.where}`);
    console.log('top statements by total time:');
    for (const s of r.database.top.slice(0, 5))
      console.log(
        `  ${fixed(s.totalMs).padStart(9)} ms  ${String(s.calls).padStart(7)} calls  ${fixed(s.meanMs, 3)} ms avg  ${s.query.slice(0, 110)}`,
      );
    console.log('');
  }
}
