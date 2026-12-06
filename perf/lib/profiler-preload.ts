import inspector from 'node:inspector';
import { renameSync, writeFileSync } from 'node:fs';
import { monitorEventLoopDelay } from 'node:perf_hooks';

// Preloaded into the app by `npm run profile` (`node --import`). It is the same V8 CPU profiler as
// `node --cpu-prof`, but started and stopped by a message from the runner (an IPC channel, because
// Nest's shutdown hooks already own SIGUSR2), so the warm-up run is not in the profile: `start`
// starts it, `stop` stops it and writes PERF_PROFILE_FILE.
const file = process.env.PERF_PROFILE_FILE;
if (file !== undefined) {
  const session = new inspector.Session();
  session.connect();
  session.post('Profiler.enable');
  // How late the event loop runs its timers, 1 ms resolution: the time a request waits for the
  // loop while other work runs. Recorded over the same window as the CPU profile.
  const loopDelay = monitorEventLoopDelay({ resolution: 1 });
  process.on('message', (message) => {
    if (message === 'profile:start') {
      loopDelay.reset();
      loopDelay.enable();
      session.post('Profiler.start');
    } else if (message === 'profile:stop') {
      loopDelay.disable();
      const ms = (ns: number): number => ns / 1e6;
      writeFileSync(
        `${file}.loop.json`,
        JSON.stringify({
          p50: ms(loopDelay.percentile(50)),
          p90: ms(loopDelay.percentile(90)),
          p99: ms(loopDelay.percentile(99)),
          max: ms(loopDelay.max),
        }),
      );
      session.post('Profiler.stop', (error, result) => {
        if (error) throw error;
        // Written under another name first, so a reader never sees half a file.
        writeFileSync(`${file}.tmp`, JSON.stringify(result.profile));
        renameSync(`${file}.tmp`, file);
      });
    }
  });
}
