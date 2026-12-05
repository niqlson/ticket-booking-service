import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const cli = join(
  createRequire(import.meta.url).resolve('@commitlint/cli/package.json'),
  '..',
  'cli.js',
);

/** Runs commitlint on one message, as the `commit-msg` hook and the CI job do. */
function lint(message: string): { code: number | null; output: string } {
  const result = spawnSync(process.execPath, [cli], { input: message, encoding: 'utf8' });
  return { code: result.status, output: result.stdout + result.stderr };
}

// AC2: commitlint rejects bad messages and accepts the project's types and scopes.
describe('commitlint config', () => {
  it.each([
    ['no type', 'bad message'],
    ['unknown type', 'feature: add a thing'],
    ['unknown scope', 'fix(api): handle a thing'],
    ['lab scope without a number', 'docs(lab-x): add the spec'],
  ])('rejects a message with %s', (_case, message) => {
    const { code, output } = lint(message);
    expect(code).not.toBe(0);
    expect(output).toMatch(/✖/);
  });

  it.each([
    'docs(lab-4): x',
    'fix(infra): x',
    'docs(adr): add the CI decision',
    'ci: run the checks on pull requests',
    'feat(bookings): hold a seat',
  ])('accepts %s', (message) => {
    expect(lint(message)).toMatchObject({ code: 0 });
  });
});
