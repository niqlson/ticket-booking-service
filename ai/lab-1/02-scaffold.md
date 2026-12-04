# 02 — Scaffold

## Step goal
Create the runnable app skeleton from `docs/lab-1/spec.md`. Covers **AC2** (Fastify app, `GET /health`, smoke test) and **AC3** (three-table Prisma schema). Also gives a first `npm run check` (typecheck, `prisma validate`, tests, build) for **AC1**. Lint, format, dependency-cruiser and hooks come in the next step.

## My input (verbatim)
> Yes, scaffold

## AI questions and my answers
None asked. The AI made these version decisions while implementing and reported them:
- NestJS 12 is ESM-only, so the app is ESM (`"type": "module"`, `module: nodenext`), and Jest runs in ESM mode (`--experimental-vm-modules`, ts-jest `useESM`).
- TypeScript is pinned to `~6.0.3`, not 7.0.2: ts-jest needs `<7` and typescript-eslint needs `<6.1`.
- Prisma is 7.10.1, the latest stable release. The npm `latest` tag points to `8.0.0-rc.40`, a release candidate.
- `isolatedModules: true` because ts-jest requires it with `nodenext`. Type checking stays with `tsc --noEmit`.
- Assumptions not in the spec: ids are UUID (`@db.Uuid`); tables and columns map to snake_case (`events`, `seats`, `bookings`, `expires_at`, ...); `@nestjs/testing` is not used, and the smoke test boots `AppModule` with `NestFactory`, which keeps dependencies down.

## AI result
Commit `96104a5` (`feat(infra): scaffold NestJS on Fastify with Prisma and GET /health`):
- `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `jest.config.js`, `.env.example`, `.gitignore` (+ `src/generated/`)
- `prisma/schema.prisma`, `prisma.config.ts` (the generated client goes to `src/generated/prisma` via `postinstall`)
- `src/main.ts`, `src/app.module.ts`, `src/health/*`, `src/infra/prisma/*`, `src/events/events.module.ts`, `src/bookings/bookings.module.ts`
- `test/health.smoke.spec.ts`

Verification:
- `env -u DATABASE_URL npm run check` exits 0: the schema is valid, 1 test passes, the build succeeds.
- `PORT=3999 node dist/main.js` then `curl /health` returns `HTTP/1.1 200` with `{"status":"ok"}`, with no database.
- Noted for the audit (AC9): `npm audit` reports 3 high-severity findings in `effect` through `prisma → @prisma/config`. The only fix npm offers is downgrading to Prisma 6.12. ~~This is Prisma's CLI config loader, not app runtime code.~~ **Wrong, corrected below:** `effect` is in the production install (see feedback 2).

## My feedback (verbatim)
> I accept all scaffold choices. Move prisma into dependencies. Migrations wont work in production without prisma cli.
> The audit note about effect is wrong. The effect package  ends up in production, but not directly, so npm audit --omit=dev still flags it.

| # | What was wrong | Fix | Commit |
| - | -------------- | --- | ------ |
| 1 | `prisma` was in `devDependencies`, so a production install without dev deps has no Prisma CLI and `prisma migrate deploy` cannot run (a later lab, but the dependency placement is decided now) | Moved to `dependencies` | `1579e77` |
| 2 | My audit note said `effect` was CLI-only, not runtime. Checked with `npm ls --omit=dev effect`: it is a transitive production dependency (`@prisma/client → prisma → @prisma/config → effect`), which is why `npm audit --omit=dev` flags it. The 3 high findings count for the production audit in AC9. | Note corrected here; the dependency stays because it is part of Prisma 7.10.1 | this log commit |
