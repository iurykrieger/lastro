# Fix what the use-case proofs found

## Contradictions with clauses that always apply

The consistency check treats a clause with no if-part as applying to every input, in the TypeScript, .NET, Go and
Rust engines alike: for each input it looks for an output that satisfies every clause whose if-part holds, and every
clause with no if-part. So a clause that says y is true for every input and a clause that says y is false when x
holds come back as a contradiction for x = true, in every SDK.

## Coverage of the Rust prover

The Rust prover drops out-of-domain rows and counts missing inputs and nondeterministic rows (an input that appears
with two different outputs). It calls coverage complete when every input of the space has a row and no row is
nondeterministic or out of domain; an input repeated with the same output still counts as covered once.

## Streamed proof runs

lastro prove --stream prints one compact JSON object per line instead of the single result: start (the proposal and
the ids of the proofs it runs), progress every 100 runs of the code under proof, one proof event per proof, the
proposal's own and every use case's regression proof alike (proof, role, verdict, passed, and the counterexample when
there is one), crosscheck (enginesAgree) when the Rust prover ran, and result with the body prove prints without
--stream. Exit codes and the files written are the same as without it. The Go and .NET tests compare their stream
with the TypeScript CLI's on one workspace.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-return-contradictions-as-decisions` (approved): The consistency check treats a clause with no if-part as applying to every input, so it conflicts with any clause that demands another output for some input; the TypeScript, .NET, Go and Rust engines find the same contradiction.
- **I-02** modify `F-cross-check-with-rust-prover` (approved): The Rust prover calls coverage complete when every input of the space has a row and no row is nondeterministic or out of domain; an input repeated with the same output still counts as covered once.
- **I-03** modify `F-stream-proof-progress` (approved): prove --stream starts with a start event naming the proposal and the ids of the proofs it runs.
- **I-04** modify `F-stream-proof-progress` (approved): prove --stream prints one proof event per proof, the proposal's own and every regression proof alike, with the proof id, role, verdict, whether it passed and the counterexample when there is one, instead of clause and scenario events.

## Applied

- modify `F-return-contradictions-as-decisions`
- modify `F-cross-check-with-rust-prover`
- modify `F-stream-proof-progress`

Proofs:

- `P-unconditional-clause-conflicts.F-return-contradictions-as-decisions`
- `P-coverage-complete-rule.F-cross-check-with-rust-prover`
- `P-start-names-the-proofs.F-stream-proof-progress`
- `P-one-proof-event-per-proof.F-stream-proof-progress`

Replaced:

- `F-025.PF-01`
- `F-043.PF-02`
