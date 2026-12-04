# Spec format

One spec per lab: `docs/lab-<N>/spec.md`. It is the task given to the AI, not documentation written afterwards.

## Rules

- **Max one page.** If it does not fit, the lab is too big or the design belongs in `docs/ARCHITECTURE.md` (link it).
- **Written from the author's input only.** The author writes an intent paragraph and answers the AI's clarifying questions (each asked with a suggested default). The AI formats those answers; it does not invent requirements. The paragraph and answers are logged verbatim in `ai/lab-<N>/`.
- **Committed before any code,** and approved by the author. A criterion that exists only in chat or in DEFENSE does not exist.
- **English only.**

## Sections, in this order

1. **Goal**: 1–3 sentences.
2. **Scenarios**: `F1`, `F2`, ... One line each, from the user's point of view.
3. **Design**: only what this lab asks for. Stack, modules, data, interfaces. Link to `docs/ARCHITECTURE.md` for diagrams.
4. **Acceptance criteria**: `- [ ] **AC1** ...`
5. **Non-goals**: what is deliberately not done, and which later lab covers it.

## Acceptance criteria

- Each one is verifiable by a command or an observable behavior. If you cannot say how to check it, rewrite it.
- New criteria get the next number. Never renumber, never reuse a number.
- A criterion is never loosened to make code compile or pass checks. Fix the implementation. If the criterion itself is wrong, change it in a separate spec commit first.
- Ticked `[x]` only after the check was run and its output seen.

## Fixing a discrepancy

A discrepancy between spec and result is fixed by changing the input (a new or sharper criterion, committed) so the next generation is right. A hand patch of the output without a spec change is not a fix. Log it in the lab's `ai/` file with both commit SHAs.
