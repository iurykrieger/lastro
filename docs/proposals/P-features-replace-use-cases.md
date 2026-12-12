# Features replace use cases

The application is its list of features. "Feature" is the word the business already uses for what a product does
for its users, so Lastro uses it everywhere it said "use case": in the files, the ids, the CLI, the SDKs' public
API, the prompts, the review app, the plugin, the board, the receipt and the docs. A feature has the same fields, the
same history and the same proofs a use case had, and every rule that held for use cases holds for features.

## What a feature is

A feature is broader than a use case and is written around the functionality itself: what the product lets its users
do, in the business's words, with the complete behavior of that functionality as the code implements it. The
extraction and survey prompts write and group features that way.

An intent is the intention to change the application: it modifies one or more existing features, adds a new one or
removes one. A modify intent names every feature it changes, and each of those features' new description combines all
the intents that change it.

## Files and ids

Each feature lives in `.lastro/features/<id>-<slug>.json` and is numbered F-001, F-002... with the next free
number, never reused. Proofs derived straight from a feature are numbered inside it (F-003.PF-01); proofs that came
from a proposal keep their proposal id. A proof file names its feature in a `feature` field. A proposal's intents
name the features they add, modify or remove, and its baseline is the hash over the canonical features.

This repository's own use cases are migrated once, as part of this change: each use case becomes the feature with
the same number (UC-003 becomes F-003), every proof and proposal that names it is rewritten with the new id, and
`.lastro/usecases/` is removed. Lastro keeps no reader for the old layout and no old names: the framework has no
users yet.

## Commands and API

`lastro derive --features`, `lastro prove --features` and every other option that took use cases take features;
`--usecases` no longer exists. In the TypeScript, Go and .NET SDKs every public type, function and field that said
use case says feature, with no aliases. The extraction and derivation prompts and their schemas say feature, and
the .NET and Go prompts are generated from the TypeScript ones as before.

## What people see

The review app, the plugin's review, the progress board and the receipt say feature and show F- ids. The docs
explain features as what the product does for its users, in the user's words, and nothing in the repository says use
case any more.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-extract-intents` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-02** modify `F-anchor-intents-to-prose` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-03** modify `F-raise-ambiguity-as-decisions` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-04** modify `F-review-intents` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-05** modify `F-approve-reviewed-intents` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-06** modify `F-carry-review-on-re-extraction` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-07** modify `F-derive-proof-plan` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-08** modify `F-render-receipt` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-09** modify `F-run-pipeline-from-cli` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-10** modify `F-use-sdk-in-typescript-dotnet-go` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-11** modify `F-share-workspace-across-sdks` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-12** modify `F-explore-in-sandbox` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-13** modify `F-gate-agent-edits-on-review` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-14** modify `F-prove-when-the-agent-stops` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-15** modify `F-show-proof-progress-board` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-16** modify `F-stream-proof-progress` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-17** modify `F-show-live-board-in-claude-code` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-18** modify `F-store-use-cases-and-proposals` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-19** modify `F-track-proposal-status` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-20** modify `F-keep-proofs-in-use-cases` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-21** modify `F-apply-proposal` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-22** modify `F-derive-proofs-from-use-cases` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I-23** modify `F-store-use-cases-and-proposals` (approved): Each of this repository's use cases becomes the feature with the same number (UC-003 becomes F-003), every proof and proposal that names it is rewritten with the new id, and .lastro/usecases/ is removed; Lastro keeps no reader for the old layout.
- **I-24** modify `F-derive-proofs-from-use-cases` (approved): Every option that took use cases takes features; --usecases is removed with no notice or alias.
- **I-25** modify `F-use-sdk-in-typescript-dotnet-go` (approved): The three SDKs rename every use-case type, function and field to feature with no deprecated aliases, and nothing in the repository says use case any more.
- **I-26** modify `F-extract-intents` (approved): The extraction and survey prompts write and group features at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior as the code implements it.
- **I-27** modify `F-extract-intents` (approved): An intent modifies one or more existing features, adds a new one or removes one; a modify intent names every feature it changes, and each changed feature's new description combines all the intents that change it.

## Applied

- modify `F-extract-intents`
- modify `F-anchor-intents-to-prose`
- modify `F-raise-ambiguity-as-decisions`
- modify `F-review-intents`
- modify `F-approve-reviewed-intents`
- modify `F-carry-review-on-re-extraction`
- modify `F-derive-proof-plan`
- modify `F-render-receipt`
- modify `F-run-pipeline-from-cli`
- modify `F-use-sdk-in-typescript-dotnet-go`
- modify `F-share-workspace-across-sdks`
- modify `F-explore-in-sandbox`
- modify `F-gate-agent-edits-on-review`
- modify `F-prove-when-the-agent-stops`
- modify `F-show-proof-progress-board`
- modify `F-stream-proof-progress`
- modify `F-show-live-board-in-claude-code`
- modify `F-store-use-cases-and-proposals`
- modify `F-track-proposal-status`
- modify `F-keep-proofs-in-use-cases`
- modify `F-apply-proposal`
- modify `F-derive-proofs-from-use-cases`

Proofs:

- `P-i-01-before-copied-from-use-case.F-extract-intents`
- `P-i-02-use-case-must-fit-the-change.F-anchor-intents-to-prose`
- `P-i-03-mixed-kinds-become-a-decision.F-raise-ambiguity-as-decisions`
- `P-i-04-amend-or-reject-stales-after.F-review-intents`
- `P-i-05-ready-when-everything-is-resolved.F-approve-reviewed-intents`
- `P-i-06-review-carried-by-change-use-case-description.F-carry-review-on-re-extraction`
- `P-i-07-supersedes-is-union-of-forward-replaces.F-derive-proof-plan`
- `P-i-08-use-case-diff.F-render-receipt`
- `P-i-09-exit-codes.F-run-pipeline-from-cli`
- `P-i-10-go-renders-the-same.F-use-sdk-in-typescript-dotnet-go`
- `P-i-11-shared-proof-layout-is-read.F-share-workspace-across-sdks`
- `P-i-12-correct-code-proved-by-both.F-explore-in-sandbox`
- `P-i-13-gate-allows-edits-while-implementing.F-gate-agent-edits-on-review`
- `P-i-14-no-proofs-no-run.F-prove-when-the-agent-stops`
- `P-i-15-proof-marks.F-show-proof-progress-board`
- `P-i-16-same-result.F-stream-proof-progress`
- `P-i-17-pane-opens-notation.F-show-live-board-in-claude-code`
- `P-i-18-next-id-above-every-id.F-store-use-cases-and-proposals`
- `P-i-19-status-lifecycle.F-track-proposal-status`
- `P-i-20-prove-runs-regression.F-keep-proofs-in-use-cases`
- `P-i-21-apply-refuses-unless-proved.F-apply-proposal`
- `P-i-22-derive-unproved-without-proposal.F-derive-proofs-from-use-cases`
- `P-i-23-next-id-is-the-next-free.F-store-use-cases-and-proposals`
- `P-i-24-proofs-numbered-in-use-case.F-derive-proofs-from-use-cases`
- `P-i-25-dotnet-renders-the-same.F-use-sdk-in-typescript-dotnet-go`
- `P-i-26-remove-replaces-every-proof.F-extract-intents`
- `P-i-27-reextraction-lists-reviewed.F-extract-intents`
