# Keep each feature in its own folder, with its regression proofs inside it

Features and their proofs live in two separate folders today: a feature's file in `.lastro/features/` and its proofs
spread over `.lastro/proof/`, linked only by a field inside each proof. To see what protects a feature, a person has
to search the whole proof folder. Each feature becomes a folder instead, holding the feature and the proofs that guard
it as regression tests, so the folder is the feature's whole record.

## A folder per feature

Each feature lives in `.lastro/features/<id>-<slug>/`. The folder holds `feature.json` (id, slug, name, description
and history, as the feature file holds today) and a `proofs/` folder with one file per regression proof,
`proofs/<proof-id>-<slug>.json`, with the same fields a proof file has today. A proof belongs to the feature whose
folder holds it. Features stay flat: a feature folder never holds another feature. `.lastro/proof/` is no longer used.

## Proofs join the feature only once approved and implemented

A proof joins its feature's folder only when the intent it came from was approved and implemented: when `lastro apply`
runs on a proposal whose proofs, new and regression, all pass. Until then the proposal's proofs stay inside the
proposal, as today, and never run as regression tests. Apply writes each new proof into its feature's `proofs/`
folder, deletes the files of the proofs the proposal supersedes, creates the folder of an added feature and deletes
the folder of a removed one. Proofs derived straight from a feature (`lastro derive --features`) are written into its
folder as pending and run as regression tests only once they pass, as today.

## Moving the existing workspace

This repository's workspace is moved once, as part of this change: every feature file becomes its folder's
`feature.json` and every proof in `.lastro/proof/` moves into the folder of the feature it names. Lastro keeps no
reader for the old layout, since the framework has no users yet. Every SDK, the CLIs, the review app, the plugin and
the docs read and write the new layout, and the three SDKs keep producing identical files and hashes.

## Tests

The SDKs' tests check that apply writes proofs into the feature's folder only after every proof passes, that a
superseded proof's file and a removed feature's folder are deleted, that a failing run writes nothing, that regression
runs read the proofs from the feature folders, and that the three SDKs write the same files.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-store-use-cases-and-proposals` (approved): Each feature lives in `.lastro/features/<id>-<slug>/`, which holds `feature.json` with the id, slug, name, description and history the feature file holds today.
- **I-02** modify `F-keep-proofs-in-use-cases` (approved): Each regression proof of a feature is one file in the feature's `proofs/` folder, `proofs/<proof-id>-<slug>.json`, with the same fields a proof file has today; a proof belongs to the feature whose folder holds it, and `.lastro/proof/` is no longer used.
- **I-03** modify `F-store-use-cases-and-proposals` (approved): A feature folder never holds another feature: features stay flat.
- **I-04** modify `F-apply-proposal` (approved): A proof joins its feature's folder only when its intent was approved and implemented, that is when `lastro apply` runs on a proposal whose proofs, new and regression, all pass; until then the proposal's proofs stay inside the proposal and never run as regression tests.
- **I-05** modify `F-apply-proposal` (approved): Apply writes each new proof into its feature's `proofs/` folder, deletes the files of the proofs the proposal supersedes, creates the folder of an added feature and deletes the folder of a removed one.
- **I-06** modify `F-derive-proofs-from-use-cases` (approved): `lastro derive --features` writes the proofs it derives straight from a feature into that feature's `proofs/` folder as pending; they run as regression tests only once they pass.
- **I-07** modify `F-store-use-cases-and-proposals` (approved): This repository's workspace is moved once in this change: each feature file becomes its folder's feature.json and each proof in .lastro/proof/ moves into the folder of the feature it names; Lastro keeps no reader for the old layout.
- **I-08** modify `F-store-use-cases-and-proposals` (approved): Every SDK, the CLIs, the review app, the plugin and the docs read and write the folder layout, and the three SDKs keep producing identical files and hashes.

## Applied

- modify `F-store-use-cases-and-proposals`
- modify `F-keep-proofs-in-use-cases`
- modify `F-apply-proposal`
- modify `F-derive-proofs-from-use-cases`

Proofs:

- `P-feature-json-in-its-folder.F-store-use-cases-and-proposals`
- `P-proofs-in-the-feature-folder.F-keep-proofs-in-use-cases`
- `P-features-stay-flat.F-store-use-cases-and-proposals`
- `P-proofs-join-on-apply.F-apply-proposal`
- `P-apply-writes-feature-folders.F-apply-proposal`
- `P-derived-proofs-in-the-feature-folder.F-derive-proofs-from-use-cases`
- `P-no-reader-for-the-old-layout.F-store-use-cases-and-proposals`
- `P-old-feature-files-are-not-read.F-store-use-cases-and-proposals`
- `P-repository-workspace-moved.F-store-use-cases-and-proposals`
- `P-sdks-write-the-same-folders.F-store-use-cases-and-proposals`
- `P-review-app-reads-the-folders.F-store-use-cases-and-proposals`

Replaced:

- `P-proof-in-its-own-file.F-keep-proofs-in-use-cases`
- `P-legacy-proofs-move-on-write.F-store-use-cases-and-proposals`
