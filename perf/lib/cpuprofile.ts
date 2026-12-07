import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

interface CallFrame {
  functionName: string;
  url: string;
  lineNumber: number;
}

interface ProfileNode {
  id: number;
  callFrame: CallFrame;
}

/** The parts of a V8 `.cpuprofile` that are read here. */
interface CpuProfile {
  nodes: ProfileNode[];
  samples: number[];
  /** Microseconds between a sample and the one before it. */
  timeDeltas: number[];
}

export interface FunctionTime {
  name: string;
  where: string;
  selfMs: number;
  share: number;
}

export interface ProfileSummary {
  /** Sampled time in the process, ms (wall time of the profile, idle included). */
  totalMs: number;
  /** `(idle)`: the event loop had nothing to run, i.e. it was waiting. */
  idleShare: number;
  /** `(garbage collector)`. */
  gcShare: number;
  /** Self time by code area, share of busy time (idle excluded). */
  areas: { area: string; selfMs: number; share: number }[];
  /** The functions with the most self time, share of busy time (idle excluded). */
  top: FunctionTime[];
}

/** The folder a frame belongs to, e.g. `src/bookings`, `node_modules/fastify`, `node internals`. */
function areaOf(frame: CallFrame): string {
  const { url, functionName } = frame;
  if (functionName === '(garbage collector)') return 'garbage collector';
  if (functionName === '(program)') return 'native / program';
  if (url === '' || url.startsWith('node:')) return 'node internals';
  const modules = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(url);
  if (modules) return `node_modules/${modules[1]}`;
  const dist = /\/dist\/([^/]+)(?:\/([^/]+))?\//.exec(url);
  if (dist) {
    // dist/infra/prisma/x.js -> src/infra/prisma; dist/bookings/x.js -> src/bookings
    return `src/${dist[1]}${dist[2] && dist[1] === 'infra' ? `/${dist[2]}` : ''}`;
  }
  return 'other';
}

const shortWhere = (frame: CallFrame): string => {
  const file = frame.url.replace(/^file:\/\/.*?\/(dist|node_modules)\//, '$1/');
  return file === '' ? '(native)' : `${file}:${frame.lineNumber + 1}`;
};

/** Self time of every function in a `.cpuprofile`, grouped by function and by code area. */
export function summarizeProfile(file: string, topN = 15): ProfileSummary {
  const profile = JSON.parse(readFileSync(file, 'utf8')) as CpuProfile;
  const nodes = new Map(profile.nodes.map((n) => [n.id, n.callFrame]));
  const byFunction = new Map<string, FunctionTime>();
  const byArea = new Map<string, number>();
  let totalUs = 0;
  let idleUs = 0;
  let gcUs = 0;
  profile.samples.forEach((id, i) => {
    const us = profile.timeDeltas[i] ?? 0;
    const frame = nodes.get(id);
    if (!frame) return;
    totalUs += us;
    if (frame.functionName === '(idle)') {
      idleUs += us;
      return;
    }
    if (frame.functionName === '(garbage collector)') gcUs += us;
    const where = shortWhere(frame);
    const name = frame.functionName === '' ? '(anonymous)' : frame.functionName;
    const key = `${name}@${where}`;
    const entry = byFunction.get(key) ?? { name, where, selfMs: 0, share: 0 };
    entry.selfMs += us / 1000;
    byFunction.set(key, entry);
    const area = areaOf(frame);
    byArea.set(area, (byArea.get(area) ?? 0) + us / 1000);
  });
  const busyMs = (totalUs - idleUs) / 1000;
  const share = (ms: number): number => (busyMs === 0 ? 0 : ms / busyMs);
  return {
    totalMs: totalUs / 1000,
    idleShare: totalUs === 0 ? 0 : idleUs / totalUs,
    gcShare: totalUs === 0 ? 0 : gcUs / totalUs,
    areas: [...byArea]
      .map(([area, selfMs]) => ({ area, selfMs, share: share(selfMs) }))
      .sort((a, b) => b.selfMs - a.selfMs)
      .slice(0, 10),
    top: [...byFunction.values()]
      .sort((a, b) => b.selfMs - a.selfMs)
      .slice(0, topN)
      .map((f) => ({ ...f, share: share(f.selfMs) })),
  };
}

/** The `.cpuprofile` file `node --cpu-prof` wrote into a folder (there is one per process). */
export function findProfile(dir: string): string {
  const files = readdirSync(dir).filter((f) => f.endsWith('.cpuprofile'));
  const [file] = files;
  if (file === undefined) throw new Error(`no .cpuprofile in ${dir}`);
  return join(dir, file);
}
