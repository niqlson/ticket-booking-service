import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { AppModule } from '../src/app.module.js';
import { DbUnavailableError } from '../src/common/errors/domain.errors.js';
import { createTestApp } from './helpers/create-app.js';

const run = promisify(execFile);
// Nothing listens on port 1, so connecting is refused at once.
const NO_DATABASE = 'postgresql://postgres:postgres@127.0.0.1:1/none';

// AC8: with the database down at start-up the app does not start.
describe('start-up with no database', () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.DATABASE_URL;
    process.env.DATABASE_URL = NO_DATABASE;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
  });

  it('fails app.init() with DbUnavailableError (the real PrismaService)', async () => {
    await expect(createTestApp({ imports: [AppModule] })).rejects.toBeInstanceOf(
      DbUnavailableError,
    );
  });

  // The real entry point, built with tsc into a folder under node_modules so it resolves packages.
  it('exits the process with a non-zero code and logs the failure', async () => {
    const out = join(process.cwd(), 'node_modules/.cache/startup-failure-build');
    const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
    // booking-core is a package: the app resolves its build, so it is built first, as `npm run build` does.
    await run(process.execPath, [tsc, '-p', 'packages/booking-core/tsconfig.json']);
    await run(process.execPath, [tsc, '-p', 'tsconfig.build.json', '--outDir', out]);

    const result = await run(process.execPath, [join(out, 'main.js')], {
      env: { ...process.env, DATABASE_URL: NO_DATABASE, PORT: '0' },
      timeout: 30_000,
    }).then(
      (ok) => ({ code: 0, stdout: ok.stdout }),
      (failure: { code?: number; stdout: string }) => ({
        code: failure.code,
        stdout: failure.stdout,
      }),
    );

    expect(result.code).toBe(1);
    const lines = result.stdout
      .split('\n')
      .filter((l) => l.trim() !== '')
      .map((l) => JSON.parse(l) as { level: number; msg: string; reason?: string });
    const fatal = lines.find((l) => l.msg === 'startup failed');
    expect(fatal).toMatchObject({ level: 60 });
    expect(fatal?.reason).toContain('The database is unavailable');
  }, 120_000);
});
