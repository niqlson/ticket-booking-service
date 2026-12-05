# Project Rules & Workflow

## Context & Scope
- I will specify the current lab number and branch in my first message (e.g., Lab 1, branch feat/lab1).
- We follow the course Definition of Done (AI variant). Course materials and task files live outside the repository and must never be copied into the repo.
- Outside this repository, read only the files I explicitly mention in the session.
- All requirements and architectural decisions come from me.
- Keep all repository docs, code, and commit messages in English.
- Check existing docs/ (specs, ARCHITECTURE.md, ADRs) for context before starting. Once docs/standards/ exists, its conventions override the formats below.

## Git & Commits
- End every commit message with Co-Authored-By: Claude <noreply@anthropic.com>.
- Use Conventional Commits:
    - Types: feat, fix, refactor, test, docs, chore, ci, perf.
    - Scopes: events, bookings, infra, ai, deps, hooks, adr, lab-<N> (skip the scope for root-level changes). commitlint enforces them (commitlint.config.js).
- Never amend or rewrite git history. Only add new commits or use git revert.
- Keep changes minimal and strictly scoped to the current lab and spec.md.
- Do not push, merge, or open PRs unless I ask.
- One commit per logical step that works on its own (e.g. one tool with its config, scripts and the fixes it needs). Every commit passes npm run check.

## Working Process
- Start with the spec: Ask clarifying questions first (each with a suggested default) and wait for my answers. Write docs/lab-<N>/spec.md (max 1 page) strictly from my input and commit it before writing any code.
- Build incrementally: Implement step by step and commit your first version of each step as-is before I review. Any fixes go into separate commits driven by updated spec items or my feedback.
- Never loosen an acceptance criterion just to make code compile or pass checks. Fix the implementation instead.
- Run npm run check before marking any step done (once the script exists after scaffolding).
- Log key interactions in ai/lab-<N>/NN-<step>.md (keep only substantive prompts and feedback, skip small talk).
- Leave docs/lab-<N>/DEFENSE.md to me. I write it myself.

## Document Formats (until docs/standards/ exists)
- Layout: docs/standards/, docs/adr/, docs/ARCHITECTURE.md, docs/lab-<N>/ (spec.md, DEFENSE.md, and lab reports like mutation-report.md or perf-report.md), ai/lab-<N>/. Keep Mermaid diagrams in Markdown rather than PDFs or rendered images.
- **docs/lab-<N>/spec.md (max 1 page):**
    - Goal (1-3 sentences)
    - Scenarios (F1, F2, ...)
    - Design (only what the current lab asks for)
    - Acceptance criteria (- [ ] **AC1** ..., each verifiable via a command or observable behavior; new criteria get the next number, never renumber)
    - Non-goals (note which future lab covers them)
- **docs/adr/NNNN-<kebab-title>.md (MADR format, continuous numbering across labs):**
    - Status, Date, Context and problem statement, Decision drivers, Considered options (only genuinely considered options), Decision outcome (Chosen option: X, because ...), Consequences (honest good and bad), Pros and cons of each option.
- **docs/ARCHITECTURE.md:**
    - Overview, Modules (table: module, responsibility, depends on), Interaction (Mermaid), Principles (layer rules and how they are enforced), Data model (Mermaid ER), State updates per scenario, Decisions (links to ADRs). Update whenever structure changes.
- **ai/lab-<N>/NN-<step>.md:**
    - Step goal (which ACs it covers)
    - My input (hand-written prompts verbatim)
    - AI questions and my answers (verbatim)
    - AI result (files changed and commit SHA)
    - My feedback (verbatim: what was wrong against which AC, how it was fixed, fix commit SHA)
- **docs/lab-<N>/DEFENSE.md (reference only, written by me):**
    - AI use declaration linking to ai/lab-<N>/; 1. What I asked the AI for (1-2 sentences, link to spec); 2. Top-3 discrepancies table (what was wrong against which spec item | my trail | fix commit); 3. Key decision with alternatives and ADR link; 4. Verification (command, result, commit SHA; from lab 4: GET /version).