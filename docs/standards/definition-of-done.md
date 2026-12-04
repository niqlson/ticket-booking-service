# Definition of Done

Two levels: a **step** (one commit-sized piece of work) and a **lab**. "Done" means the evidence exists in the repository, not that it was said.

## A step is done when

- [ ] It covers named acceptance criteria from the lab spec, and the spec was committed first.
- [ ] Each covered criterion was verified by running its command, and the real output was read.
- [ ] `npm run check` exits 0 on the committed state.
- [ ] The change is committed as a logical step that works on its own, with a Conventional Commit message and the AI trailer. The first version is committed as it came out; fixes are separate commits.
- [ ] The step is logged in `ai/lab-<N>/NN-<step>.md` (goal, prompts, questions, result with SHA).
- [ ] `docs/ARCHITECTURE.md` is updated if modules, dependencies or data changed.

## A lab is done when

- [ ] Every acceptance criterion in `docs/lab-<N>/spec.md` is ticked `[x]` and has a verification in the log.
- [ ] Key decisions have an ADR (see [adr-format.md](adr-format.md)).
- [ ] The audit lists the top-3 discrepancies or dependency findings, each with evidence and, if fixed, the commits that fixed them.
- [ ] Every discrepancy found in review was fixed through the spec first, with the trail in the `ai/` log.
- [ ] `docs/lab-<N>/DEFENSE.md` exists. The author writes it; the AI does not.
- [ ] The repository is clean: no `node_modules/`, `dist/`, `.env`, generated code or exported PDFs in git.
- [ ] History was never rewritten (no amend, rebase or force-push after anything was shown).
- [ ] One branch holds one lab. Nothing was pushed, merged or opened as a PR unless the author asked.

## Never

- Loosen an acceptance criterion to get green.
- Mark something done on the strength of "the AI said so". The author can explain every line.
- Skip a hook (`--no-verify`) to commit.
