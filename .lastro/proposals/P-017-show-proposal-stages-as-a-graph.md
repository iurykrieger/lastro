# See where each proposal is on a graph of its stages

A proposal's status (open, changes-requested, approved, proving, proved, applied, closed) is a badge today, which
says where it is but not what came before or what is left. Each proposal gets a graph of the stages every change goes
through, with the current stage marked, so anyone sees at a glance how far it got and what it waits for.

## The stages

Every proposal goes through five stages, in this order:

1. Proposed: the prose was read into intents and nobody has reviewed any of them yet.
2. In review: at least one intent or decision was reviewed and the review is not approved yet, including while
   changes are requested.
3. Implementing: the review is approved and no proof run has happened yet.
4. Testing: proofs were run at least once and not every proof, new and regression, has passed yet.
5. Done: every proof passed; the stage says whether the proposal is only proved or also applied.

A closed proposal shows the stage it reached and that it was closed there. When a re-extraction or a derivation sends
intents back to review, the proposal goes back to In review and the graph shows the step back.

The stage is computed from the proposal's status, its review and its proof runs by one function in the TypeScript, Go
and .NET SDKs (`proposalStage`), so the review app, the plugin's board and the CLI agree. `lastro status` shows each
proposal's stage next to its status. The status itself does not change.

## The graph

The proposal page shows the stages as a horizontal graph of connected steps at its top, drawn with the kit's graph
components: done stages filled, the current stage highlighted, later stages empty. Each stage shows when the proposal
entered it and what it holds: the intents settled out of all in review, the proofs passing out of all in testing.
Selecting a stage opens what belongs to it (the review, the proofs or the receipt). The proposals list shows a small
version of the same graph on each row. The plugin's board and the Lastro pane show the stages as a line of text with
the current one marked.

## Tests

The SDKs' tests check `proposalStage` for every status, review state and run history, identical in the three SDKs,
and a proof over a finite model of those inputs proves it. The review app's Playwright tests check the graph on
fixture proposals in each stage, a proposal sent back to review, a closed one, and the small graph in the list.
