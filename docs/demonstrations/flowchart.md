# Flowchart

**Use it** for a rule with branches, a pipeline of steps (extraction, derivation, the proof run), and the global
demonstration of a feature whose intents are rules rather than screens.

**Files:** one Mermaid file per side, `<intent>-<flow>-before.mmd` and `-after.mmd`. Each file starts with
`flowchart LR` or `flowchart TD`.

## In this repository

1. Read the code path, not only the intent. The pipeline steps live in `sdks/typescript/src`:
   - `proposal.ts` and `llm/proposal.ts`: extraction, review, derivation and the proof run;
   - `usecase-proofs.ts`: proofs derived from the use cases;
   - `verify/engine.ts`: the engine;
   - `demonstrate.ts`: demonstrations.

   For the before, read the same files at the before commit:
   `git show <commit>:sdks/typescript/src/proposal.ts`.
2. Draw one node per step or decision and label each edge with its condition. Use the names the code and the docs
   use (proposal, intent, proof, receipt), never internal function names.
3. Keep the before and after drawings the same where the flow did not change, so the unified view shows only what
   moved.

```mermaid
flowchart LR
  prose["Proposal prose"] --> extract["Extraction (LLM)"]
  extract --> check{"Sentences copied verbatim?"}
  check -- no --> refuse["Answer refused"]
  check -- yes --> intent["Intent and its hash"]
```

A flowchart is a reading of the code, not a run. Say so in its `steps` ("Read proposal.ts before and after").
