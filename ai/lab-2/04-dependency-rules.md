# 04 — Dependency rules proven, module-boundary on every folder

## Step goal
AC10: dependency-cruiser fires each rule on fixture files that break it, and `module-boundary` covers every folder under `src/`, not a hard-coded list. This is the item Lab 1 deferred to Lab 2.

## My input (verbatim)
> Yes, continue

(The earlier turn asked: "Should I continue with the AC10 dependency-rule proof tests?" and the Lab 2 spec carries the requirement and your extra: "module-boundary must cover every module folder, not a hard-coded list.")

## AI questions and my answers (verbatim)
None. The step follows the approved spec.

## AI result
- `47af188` `test`: `test/dependency-rules.spec.ts` runs the project's own `.dependency-cruiser.cjs` through the dependency-cruiser CLI on a throwaway project in a temp directory (JSON report). A clean control project reports 0 violations. A second project adds one violating file per rule: controller → repository, service → controller, repository → service, generated Prisma client and `PrismaService` used in a service, `PrismaService` used in a module file, a service and a shared folder importing another module's repository, a cycle, an unresolvable import, a devDependency. A last test reads the rule names from the config and fails if any rule has no violating file. The same commit changes `.dependency-cruiser.cjs`: `module-boundary` now applies to every folder under `src/` except `common`, `infra`, `fixtures`, `generated` (`SHARED_FOLDERS`).
- `cc4bbc7` `docs`: coding standards, checks and architecture describe the new coverage and the proof test; the "proof is a Lab 2 task" line is removed.

Evidence: `npm run check` exits 0 on `47af188` (62 tests, 0 violations on the real code). The new test was red before the config change: 8 of 9 rule kinds fired, `module-boundary` did not fire for the made-up folders `gamma` and `common`, which showed the old rule only knew `events`, `bookings` and `health`. After the change it is green. Three mutations of the config each fail the test: a controller rule that matches nothing (2 tests), the module-file Prisma rule that matches nothing (1), an added rule with no fixture (1).

Decisions I made that the spec does not state, to confirm at review:
- The shared folders (`common`, `infra`, `fixtures`, `generated`) are an explicit list, so the exemptions are hard-coded but the module list is not: a new folder is a module by default, and a new shared folder must be added to `SHARED_FOLDERS`, otherwise `npm run check` reports imports from it. I chose this default because forgetting to list a shared folder fails loudly, while forgetting to list a module (the old way) was silent.
- The rule now also stops shared folders from importing a feature module's non-service, non-module files.
- The test uses the CLI in a temp project, not fixture files in the repository, so the broken files are not linted, type-checked or formatted as part of the project. A run takes about 2 seconds.

## My feedback (verbatim)
(none yet)
