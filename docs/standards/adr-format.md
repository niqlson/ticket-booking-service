# ADR format (MADR)

One file per decision: `docs/adr/NNNN-<kebab-title>.md`. Numbering is continuous across labs, starting at `0001`. An ADR is written for every key decision: one that is costly to reverse or that other code depends on.

## Fields, in this order

1. **Status**: `Proposed`, `Accepted`, `Deprecated` or `Superseded by NNNN`.
2. **Date**: `YYYY-MM-DD`.
3. **Context and problem statement**: what is being decided and why now.
4. **Decision drivers**: what matters for this choice.
5. **Considered options**: a numbered list.
6. **Decision outcome**: `Chosen option: X, because ...`, then **Consequences** with honest Good and Bad.
7. **Pros and cons of the options**: for every option, not only the chosen one.

## Honesty rules

- **Considered options are real.** Only options that were actually weighed. Alternatives added for show are not allowed.
- **Drivers may be personal.** "I know it well", "no time to study the alternative" and prior experience are valid drivers. State them plainly so it is visible that the decision was made without deep analysis and can be revisited.
- **Every rejection has a concrete reason.** "X is not needed" is not a reason. "Proprietary licence, no budget" or "stays the target for a later migration" is.
- **Claims are marked by source.** A benchmark someone else ran is written as "reported", not as a fact about this project.
- **Consequences include the bad.** An ADR with no downsides is not finished. Add a "Revisit if ..." line where a trigger is known.

## Lifecycle

Never delete or rewrite an accepted ADR. A changed decision gets a new ADR; the old one is marked `Superseded by NNNN`.
