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

Id: P22

## Intents

- **I1** modify `extract-intents` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I2** modify `anchor-intents-to-prose` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I3** modify `raise-ambiguity-as-decisions` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I4** modify `review-intents` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I5** modify `approve-reviewed-intents` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I6** modify `carry-review-on-re-extraction` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I7** modify `derive-proof-plan` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I8** modify `render-receipt` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I9** modify `run-pipeline-from-cli` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I10** modify `use-sdk-in-typescript-dotnet-go` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I11** modify `share-workspace-across-sdks` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I12** modify `explore-in-sandbox` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I13** modify `gate-agent-edits-on-review` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I14** modify `prove-when-the-agent-stops` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I15** modify `show-proof-progress-board` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I16** modify `stream-proof-progress` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I17** modify `show-live-board-in-claude-code` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I18** modify `store-use-cases-and-proposals` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I19** modify `track-proposal-status` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I20** modify `keep-proofs-in-use-cases` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I21** modify `apply-proposal` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I22** modify `derive-proofs-from-use-cases` (approved): Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **I23** modify `store-use-cases-and-proposals` (approved): Each of this repository's use cases becomes the feature with the same number (UC-003 becomes F-003), every proof and proposal that names it is rewritten with the new id, and .lastro/usecases/ is removed; Lastro keeps no reader for the old layout.
- **I24** modify `derive-proofs-from-use-cases` (approved): Every option that took use cases takes features; --usecases is removed with no notice or alias.
- **I25** modify `use-sdk-in-typescript-dotnet-go` (approved): The three SDKs rename every use-case type, function and field to feature with no deprecated aliases, and nothing in the repository says use case any more.
- **I26** modify `extract-intents` (approved): The extraction and survey prompts write and group features at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior as the code implements it.
- **I27** modify `extract-intents` (approved): An intent modifies one or more existing features, adds a new one or removes one; a modify intent names every feature it changes, and each changed feature's new description combines all the intents that change it.

## Applied

- modify `extract-intents`
- modify `anchor-intents-to-prose`
- modify `raise-ambiguity-as-decisions`
- modify `review-intents`
- modify `approve-reviewed-intents`
- modify `carry-review-on-re-extraction`
- modify `derive-proof-plan`
- modify `render-receipt`
- modify `run-pipeline-from-cli`
- modify `use-sdk-in-typescript-dotnet-go`
- modify `share-workspace-across-sdks`
- modify `explore-in-sandbox`
- modify `gate-agent-edits-on-review`
- modify `prove-when-the-agent-stops`
- modify `show-proof-progress-board`
- modify `stream-proof-progress`
- modify `show-live-board-in-claude-code`
- modify `store-use-cases-and-proposals`
- modify `track-proposal-status`
- modify `keep-proofs-in-use-cases`
- modify `apply-proposal`
- modify `derive-proofs-from-use-cases`

Proofs:

- `i-01-before-copied-from-use-case`
- `i-02-use-case-must-fit-the-change`
- `i-03-mixed-kinds-become-a-decision`
- `i-04-amend-or-reject-stales-after`
- `i-05-ready-when-everything-is-resolved`
- `i-06-review-carried-by-change-use-case-description`
- `i-07-supersedes-is-union-of-forward-replaces`
- `i-08-use-case-diff`
- `i-09-exit-codes`
- `i-10-go-renders-the-same`
- `i-11-shared-proof-layout-is-read`
- `i-12-correct-code-proved-by-both`
- `i-13-gate-allows-edits-while-implementing`
- `i-14-no-proofs-no-run`
- `i-15-proof-marks`
- `i-16-same-result`
- `i-17-pane-opens-notation`
- `i-18-next-id-above-every-id`
- `i-19-status-lifecycle`
- `i-20-prove-runs-regression`
- `i-21-apply-refuses-unless-proved`
- `i-22-derive-unproved-without-proposal`
- `i-23-next-id-is-the-next-free`
- `i-24-proofs-numbered-in-use-case`
- `i-25-dotnet-renders-the-same`
- `i-26-remove-replaces-every-proof`
- `i-27-reextraction-lists-reviewed`
