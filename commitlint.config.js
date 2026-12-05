// Conventional Commits with this project's types and scopes (docs/lab-4/spec.md, Design: Commits).
// Run by `.githooks/commit-msg` locally and by the `commitlint` CI job on every commit of a PR.

const TYPES = ['feat', 'fix', 'refactor', 'test', 'docs', 'chore', 'ci', 'perf'];
const SCOPES = ['events', 'bookings', 'infra', 'ai', 'deps', 'hooks', 'adr'];
const LAB_SCOPE = /^lab-[1-9][0-9]*$/;

/** `scope-enum` takes fixed names only, so the `lab-<N>` pattern needs a rule of its own. */
function scopeAllowed({ scope }) {
  if (!scope) return [true];
  const ok = SCOPES.includes(scope) || LAB_SCOPE.test(scope);
  return [ok, `scope must be one of ${SCOPES.join(', ')} or lab-<N>`];
}

export default {
  extends: ['@commitlint/config-conventional'],
  plugins: [{ rules: { 'scope-allowed': scopeAllowed } }],
  rules: {
    'type-enum': [2, 'always', TYPES],
    'scope-enum': [0],
    'scope-allowed': [2, 'always'],
  },
};
