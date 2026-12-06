import { spawn, type ChildProcess } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import { perfDatabaseUrl } from './config.ts';

export interface RunningApp {
  pid: number;
  baseUrl: string;
  child: ChildProcess;
  /** Sends SIGTERM (Nest shuts down, Node writes a --cpu-prof file) and waits for the exit. */
  stop(): Promise<void>;
}

export interface StartOptions {
  /** Arguments for `node` before `dist/main.js`, such as `--cpu-prof`. */
  nodeArgs?: string[];
  gitSha: string;
  /** Where the app's stdout and stderr go. A file, so a slow reader can never throttle the app. */
  logFile: string;
  /** Extra environment variables of the app process. */
  extraEnv?: Record<string, string>;
}

export const APP_PORT = Number(process.env.PERF_APP_PORT ?? 3100);

/** Starts the built app (`dist/main.js`) on the perf database and waits until `/health` answers. */
export async function startApp({
  nodeArgs = [],
  gitSha,
  logFile,
  extraEnv = {},
}: StartOptions): Promise<RunningApp> {
  mkdirSync(dirname(logFile), { recursive: true });
  const log = openSync(logFile, 'w');
  const child = spawn('node', [...nodeArgs, 'dist/main.js'], {
    env: {
      ...process.env,
      ...extraEnv,
      DATABASE_URL: perfDatabaseUrl(),
      PORT: String(APP_PORT),
      GIT_SHA: gitSha,
      // The real default is `info`, which logs every request and response: keep it unless asked.
      LOG_LEVEL: process.env.PERF_LOG_LEVEL ?? 'info',
    },
    stdio: ['ignore', log, log, 'ipc'],
  });
  closeSync(log);
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const baseUrl = `http://127.0.0.1:${APP_PORT}`;

  const deadline = Date.now() + 30_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`the app exited at start, see ${logFile}`);
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) break;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) {
      child.kill('SIGKILL');
      throw new Error(`the app did not answer /health within 30 s, see ${logFile}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  return {
    pid: child.pid ?? 0,
    baseUrl,
    child,
    async stop() {
      if (child.exitCode !== null) return;
      child.kill('SIGTERM');
      const killer = setTimeout(() => child.kill('SIGKILL'), 15_000);
      await exited;
      clearTimeout(killer);
    },
  };
}

/** The commit the app reports on `GET /version`. */
export async function readVersion(baseUrl: string): Promise<string> {
  const body = (await (await fetch(`${baseUrl}/version`)).json()) as { sha: string };
  return body.sha;
}
