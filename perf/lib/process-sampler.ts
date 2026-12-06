import { readFileSync } from 'node:fs';

// Linux only: reads /proc/<pid>/stat for CPU time and /proc/<pid>/status for memory.
const TICKS_PER_SECOND = 100; // sysconf(_SC_CLK_TCK) is 100 on every common Linux

export interface ProcessSample {
  /** Seconds since the sampler started. */
  at: number;
  /** User and system CPU time used so far, seconds. */
  cpuUser: number;
  cpuSystem: number;
  rssMb: number;
}

export interface ProcessUsage {
  wallSeconds: number;
  cpuUserSeconds: number;
  cpuSystemSeconds: number;
  /** CPU time over wall time, in percent of one core (100 = one core fully busy). */
  cpuPercentOfOneCore: number;
  peakRssMb: number;
  avgRssMb: number;
  samples: number;
}

function read(pid: number): { user: number; system: number; rssMb: number } {
  // Field 2 (the command) may contain spaces, so count fields after the closing parenthesis.
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  const status = readFileSync(`/proc/${pid}/status`, 'utf8');
  const rssKb = Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0);
  return {
    user: Number(fields[11]) / TICKS_PER_SECOND,
    system: Number(fields[12]) / TICKS_PER_SECOND,
    rssMb: rssKb / 1024,
  };
}

/** Samples a process once a second until `stop()`; then reports its CPU and memory use. */
export function sampleProcess(pid: number): { stop(): ProcessUsage } {
  const startedAt = Date.now();
  const first = read(pid);
  const samples: ProcessSample[] = [];
  let last = first;
  const take = (): void => {
    try {
      last = read(pid);
      samples.push({
        at: (Date.now() - startedAt) / 1000,
        cpuUser: last.user - first.user,
        cpuSystem: last.system - first.system,
        rssMb: last.rssMb,
      });
    } catch {
      // the process is gone
    }
  };
  const timer = setInterval(take, 1000);
  return {
    stop() {
      clearInterval(timer);
      take();
      const wall = (Date.now() - startedAt) / 1000;
      const user = last.user - first.user;
      const system = last.system - first.system;
      const rss = samples.map((s) => s.rssMb);
      return {
        wallSeconds: wall,
        cpuUserSeconds: user,
        cpuSystemSeconds: system,
        cpuPercentOfOneCore: wall === 0 ? 0 : ((user + system) / wall) * 100,
        peakRssMb: Math.max(...rss),
        avgRssMb: rss.reduce((a, b) => a + b, 0) / Math.max(rss.length, 1),
        samples: samples.length,
      };
    },
  };
}
