import inspector from 'node:inspector';
import { renameSync, writeFileSync } from 'node:fs';

// Preloaded into the app by `npm run profile` (`node --import`). It is the same V8 CPU profiler as
// `node --cpu-prof`, but started and stopped by a message from the runner (an IPC channel, because
// Nest's shutdown hooks already own SIGUSR2), so the warm-up run is not in the profile: `start`
// starts it, `stop` stops it and writes PERF_PROFILE_FILE.
const file = process.env.PERF_PROFILE_FILE;
if (file !== undefined) {
  const session = new inspector.Session();
  session.connect();
  session.post('Profiler.enable');
  process.on('message', (message) => {
    if (message === 'profile:start') {
      session.post('Profiler.start');
    } else if (message === 'profile:stop') {
      session.post('Profiler.stop', (error, result) => {
        if (error) throw error;
        // Written under another name first, so a reader never sees half a file.
        writeFileSync(`${file}.tmp`, JSON.stringify(result.profile));
        renameSync(`${file}.tmp`, file);
      });
    }
  });
}
