# State machine

**Use it** for an intent that changes the states something goes through:
- a proposal's status and stages: Proposed, In review, Implementing, Testing, Done;
- an intent's review: to review, approved, amended, rejected;
- a demonstration: built, failed, skipped, stale;
- a thread: open, resolved.

**Files:** one Mermaid file per side, `<intent>-<machine>-before.mmd` and `-after.mmd`, starting with
`stateDiagram-v2`.

## In this repository

1. Read the states and moves from the code that decides them, not from the screens:
   - `sdks/typescript/src/proposal.ts` for proposals, stages, intents and threads;
   - `workspace.ts` for what is stored, such as the stages log;
   - `demonstrate.ts` for demonstrations.
2. For a model the proofs already check, the SDK draws the chart itself: `mermaidStatechart` in
   `sdks/typescript/src/machine.ts`. The review app's Proofs tab shows it with the counterexample path. Reuse it rather than
   drawing by hand.
3. Label each transition with the command or action that causes it (`lastro review approve`, `lastro apply`,
   `Request changes`).
4. Mark states that should be unreachable with `classDef forbidden`, as the SDK does.

```mermaid
stateDiagram-v2
  [*] --> built
  [*] --> failed
  failed --> built: Try again
  failed --> skipped: Skip
  built --> stale: an intent's demonstration changes
```
