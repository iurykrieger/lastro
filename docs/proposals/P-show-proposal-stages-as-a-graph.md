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

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-follow-proposal-stages` (approved): A proposal's stage is one of, in order: Proposed (intents extracted, none reviewed), In review (at least one intent or decision reviewed and not approved yet, including while changes are requested), Implementing (approved, no proof run yet), Testing (proofs run at least once and not every proof, new and regression, passed), Done (every proof passed; says whether only proved or also applied).
- **I-02** add `F-follow-proposal-stages` (approved): A closed proposal shows the stage it reached and that it was closed there.
- **I-03** add `F-follow-proposal-stages` (approved): When a re-extraction or a derivation sends intents back to review, the proposal's stage goes back to In review and the graph shows the step back.
- **I-04** add `F-follow-proposal-stages` (approved): The stage is computed from the proposal's status, its review and its proof runs by one function, proposalStage, in the TypeScript, Go and .NET SDKs, with identical results, so the review app, the board and the CLI agree; the status itself does not change.
- **I-05** modify `F-track-proposal-status` (approved): `lastro status` shows each proposal's stage next to its status.
- **I-06** add `F-follow-proposal-stages` (approved): The proposal page shows the stages as a horizontal graph of connected steps at its top, drawn with the kit's graph components: done stages filled, the current one highlighted, later ones empty; each stage shows when the proposal entered it and what it holds (intents settled out of all in review, proofs passing out of all in testing).
- **I-07** add `F-follow-proposal-stages` (approved): Selecting a stage opens what belongs to it: the review, the proofs or the receipt.
- **I-08** add `F-follow-proposal-stages` (approved): The proposals list shows a small version of the same graph on each row.
- **I-09** add `F-follow-proposal-stages` (approved): The plugin's board and the Lastro pane show the stages as a line of text with the current one marked.

## Applied

- add `F-follow-proposal-stages`
- modify `F-track-proposal-status`

Proofs:

- `P-proposed-until-reviewed.F-follow-proposal-stages`
- `P-in-review-until-approved.F-follow-proposal-stages`
- `P-implementing-until-a-run.F-follow-proposal-stages`
- `P-testing-after-a-run.F-follow-proposal-stages`
- `P-done-when-every-proof-passed.F-follow-proposal-stages`
- `P-done-says-proved-or-applied.F-follow-proposal-stages`
- `P-closed-keeps-its-stage.F-follow-proposal-stages`
- `P-closed-only-when-closed.F-follow-proposal-stages`
- `P-closed-ui-test.F-follow-proposal-stages`
- `P-sent-back-to-in-review.F-follow-proposal-stages`
- `P-step-back-ui-test.F-follow-proposal-stages`
- `P-same-in-three-sdks.F-follow-proposal-stages`
- `P-status-unchanged.F-follow-proposal-stages`
- `P-status-shows-stage.F-track-proposal-status`
- `P-graph-ui-test.F-follow-proposal-stages`
- `P-select-ui-test.F-follow-proposal-stages`
- `P-list-ui-test.F-follow-proposal-stages`
- `P-board-test.F-follow-proposal-stages`
- `P-pane-test.F-follow-proposal-stages`
