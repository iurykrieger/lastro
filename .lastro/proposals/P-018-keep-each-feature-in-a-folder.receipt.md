# Receipt: P-018 Keep each feature in its own folder, with its regression proofs inside it

Status: **applied** · submitted by Iury · baseline `sha256:6f75e2e788d617ae5024a6823b83bc1dae998ef173af68df4d075e9dd0b10d75` · approval `sha256:6866b4f97bffcc5e0e0e8339682c2576538c891e4d9d79192c904a6e42ae03fa`

Each feature becomes .lastro/features/<id>-<slug>/ with feature.json and a proofs/ folder; a proposal's proofs join the feature only when apply runs on a fully passing proposal; .lastro/proof/ goes away and this workspace is moved once.

## Features

### ✏️ F-046 Store features and proposals (modify)

- Before: The workspace keeps one file per entity: each feature in .lastro/features/<id>-<slug>.json (id, slug, name, description, history), each proof of a feature in .lastro/proof/<proof-id>-<slug>.json and each proposal in .lastro/proposals/<id>-<slug>.json, with its receipt next to it. Features are numbered F-001, F-002... and proposals P-001, P-002... with the next free number, never reused even after a removal; intents and proofs are numbered inside their proposal (P-007.I-03, P-007.PF-05) and keep that id when a proof moves to its feature; proofs derived straight from a feature are numbered inside it (F-003.PF-01). Slugs are kebab-case and stable: a rename changes only the name. intents.json, spec.json and proof.json are no longer written. A feature file that still carries a proofs list is read as before, and its proofs move to .lastro/proof/ the next time the workspace writes that feature.
- After: The workspace keeps each feature in its own folder, .lastro/features/<id>-<slug>/, holding feature.json (id, slug, name, description, history) and a proofs/ folder with one file per proof of that feature, proofs/<proof-id>-<slug>.json; features are flat (a feature folder never holds another feature). Each proposal lives in .lastro/proposals/<id>-<slug>.json with its receipt next to it. Features are numbered F-001, F-002... and proposals P-001, P-002... with the next free number, never reused even after a removal; intents and proofs are numbered inside their proposal (P-007.I-03, P-007.PF-05) and keep that id when a proof moves into its feature; proofs derived straight from a feature are numbered inside it (F-003.PF-01). Slugs are kebab-case and stable: a rename changes only the name. .lastro/proof/ is not used and there is no reader for the old layout: this repository's workspace was moved once. Every SDK, the CLIs, the review app, the plugin and the docs read and write this layout, and the TypeScript, Go and .NET SDKs write identical files and hashes.
- **P-018.I-01** `approved` Each feature lives in `.lastro/features/<id>-<slug>/`, which holds `feature.json` with the id, slug, name, description and history the feature file holds today.
- **P-018.I-03** `approved` A feature folder never holds another feature: features stay flat.
- **P-018.I-07** `approved` This repository's workspace is moved once in this change: each feature file becomes its folder's feature.json and each proof in .lastro/proof/ moves into the folder of the feature it names; Lastro keeps no reader for the old layout.
  - replaces P-004.PF-03 (A feature file with a proofs list is read with its proof, which moves to .lastro/proof/ when the feature is written.): Old layouts are no longer read: there is no reader that moves embedded proofs, since the workspace is migrated once.; now guarded by P-018.PF-07, P-018.PF-08
- **P-018.I-08** `approved` Every SDK, the CLIs, the review app, the plugin and the docs read and write the folder layout, and the three SDKs keep producing identical files and hashes.
- Gains: P-018.PF-01, P-018.PF-03, P-018.PF-07, P-018.PF-08, P-018.PF-09, P-018.PF-10, P-018.PF-11

### ✏️ F-049 Keep proofs as regression tests (modify)

- Before: A proof that passed belongs to its feature, stored in its own file, .lastro/proof/<proof-id>-<slug>.json, with its id, slug, name, description, feature, model, subject, check, status and verdict, and the intent and proposal it came from when it came from one; the workspace finds a feature's proofs by their feature field. Only passed proofs run as regression tests; a pending or failed proof derived from a feature does not. prove(proposal) runs the proposal's pending proofs and the proofs of every feature except the ones the proposal supersedes, so a change that breaks any feature fails as a regression, on a touched feature or not; a superseded proof that still passes is noted, since the behavior may not have changed; failures go back to the implementer through feedback. lastro regress runs every feature's proofs alone, for example in CI. A feature with no proofs yet is reported as unproved rather than failing.
- After: A proof that passed belongs to its feature and is stored in that feature's folder, .lastro/features/<id>-<slug>/proofs/<proof-id>-<slug>.json, with its id, slug, name, description, model, subject, check, status and verdict, and the intent and proposal it came from when it came from one; the folder that holds a proof names its feature. Only passed proofs run as regression tests; a pending or failed proof does not, and a proposal's proofs stay in the proposal until apply. prove(proposal) runs the proposal's pending proofs and the proofs of every feature except the ones the proposal supersedes, so a change that breaks any feature fails as a regression, on a touched feature or not; a superseded proof that still passes is noted, since the behavior may not have changed; failures go back to the implementer through feedback. lastro regress runs every feature's proofs alone, for example in CI. A feature with no proofs yet is reported as unproved rather than failing.
- **P-018.I-02** `approved` Each regression proof of a feature is one file in the feature's `proofs/` folder, `proofs/<proof-id>-<slug>.json`, with the same fields a proof file has today; a proof belongs to the feature whose folder holds it, and `.lastro/proof/` is no longer used.
  - replaces P-004.PF-01 (A feature's proof is read from its own complete file in .lastro/proof/.): Proofs are read from the feature's proofs/ folder, no longer from their own file in .lastro/proof/.; now guarded by P-018.PF-02
- Gains: P-018.PF-02

### ✏️ F-050 Apply a proposal (modify)

- Before: apply(proposal), in the library and as lastro apply <proposal>, refuses unless the proposal is approved, unchanged since approval, has no open decision, and every proof, new and regression, passes. It then writes each resulting feature (adds the feature file, replaces the description and name, or deletes the file of a removed feature), writes each passing proof to .lastro/proof/ as a regression test of its feature, deletes the files of the superseded proofs, appends the proposal id to each touched feature's history, records the new baseline hash in the receipt and sets the proposal's status to applied.
- After: apply(proposal), in the library and as lastro apply <proposal>, refuses unless the proposal is approved, unchanged since approval, has no open decision, and every proof, new and regression, passes. It then writes each resulting feature (creates the folder and feature.json of an added feature, replaces the description and name, or deletes the whole folder of a removed feature), writes each passing proof into its feature's proofs/ folder as a regression test, deletes the files of the superseded proofs, appends the proposal id to each touched feature's history, records the new baseline hash in the receipt and sets the proposal's status to applied. Until apply, a proposal's proofs stay inside the proposal and never run as regression tests.
- **P-018.I-04** `approved` A proof joins its feature's folder only when its intent was approved and implemented, that is when `lastro apply` runs on a proposal whose proofs, new and regression, all pass; until then the proposal's proofs stay inside the proposal and never run as regression tests.
- **P-018.I-05** `approved` Apply writes each new proof into its feature's `proofs/` folder, deletes the files of the proofs the proposal supersedes, creates the folder of an added feature and deletes the folder of a removed one.
- Gains: P-018.PF-04, P-018.PF-05

### ✏️ F-054 Derive proofs from the established features (modify)

- Before: lastro derive --features derives proofs straight from the established features, with no proposal and no intents: by default for every feature that has no proofs, or for the ids it is given (--features F-003,F-016). The derive step reads each feature's description, the models and subjects declared in .lastro/config.json and the proofs other features already have, and writes pending proofs numbered inside their feature (F-003.PF-01) to .lastro/proof/, each top-level condition (and each scenario) with a `because` quote copied from the feature's description; a quote not found verbatim rejects the answer. A feature the models cannot express gets no proof and is listed as unprovable with the reason. A feature that already has proofs is refused: its proofs change only through a proposal. lastro prove --features runs the pending proofs of the features together with every passed proof. A pending proof that passes becomes passed and from then on runs as a regression test, in prove and in lastro regress. A pending proof that fails stays failed and is reported with the note that the code is the reference: either the description is wrong, and a proposal fixes it, or the code has a bug the user decides about; it never goes back to the code as feedback. There is no --usecases option.
- After: lastro derive --features derives proofs straight from the established features, with no proposal and no intents: by default for every feature that has no proofs, or for the ids it is given (--features F-003,F-016). The derive step reads each feature's description, the models and subjects declared in .lastro/config.json and the proofs other features already have, and writes pending proofs numbered inside their feature (F-003.PF-01) into that feature's proofs/ folder, each top-level condition (and each scenario) with a `because` quote copied from the feature's description; a quote not found verbatim rejects the answer. A feature the models cannot express gets no proof and is listed as unprovable with the reason. A feature that already has proofs is refused: its proofs change only through a proposal. lastro prove --features runs the pending proofs of the features together with every passed proof. A pending proof that passes becomes passed and from then on runs as a regression test, in prove and in lastro regress. A pending proof that fails stays failed and is reported with the note that the code is the reference: either the description is wrong, and a proposal fixes it, or the code has a bug the user decides about; it never goes back to the code as feedback. There is no --usecases option.
- **P-018.I-06** `approved` `lastro derive --features` writes the proofs it derives straight from a feature into that feature's `proofs/` folder as pending; they run as regression tests only once they pass.
- Gains: P-018.PF-06

## Proofs

- **P-018.PF-01** ✅ proved — A feature written as a folder is read, and its feature.json holds exactly id, slug, name, description and history, as written by hand or by the workspace. (P-018.I-01, feature_folder/feature_folder)

  ```
  proof P-018.PF-01 on feature_folder
  when
    -- "Each feature lives in `.lastro/features/<id>-<slug>/`"
    input.layout != "old-file"
  ensures
    -- "Each feature lives"
    output.features >= 1
    -- "which holds `feature.json` with the id, slug, name, description and history"
    and output.featureJson
  ```

- **P-018.PF-02** ✅ proved — A proof is one complete file in its feature's proofs/ folder, without a feature field, read as that feature's proof, and nothing is written to .lastro/proof/. (P-018.I-02, feature_folder/feature_folder)

  ```
  proof P-018.PF-02 on feature_folder
  when
    -- "Each regression proof of a feature is one file in the feature's `proofs/` folder"
    input.layout = "folder"
  ensures
    -- "`proofs/<proof-id>-<slug>.json`, with the same fields a proof file has today"
    output.proofInFolder
    -- "a proof belongs to the feature whose folder holds it"
    and not output.proofHasFeature
    -- "belongs to the feature"
    and output.loaded = 1
    -- "`.lastro/proof/` is no longer used"
    and not output.oldDir
  ```

- **P-018.PF-03** ✅ proved — A feature folder nested inside another is not read as a feature; the outer feature is read as usual. (P-018.I-03, feature_folder/feature_folder)

  ```
  proof P-018.PF-03 on feature_folder
  when
    -- "holds another feature"
    input.layout = "nested"
  ensures
    -- "features stay flat"
    output.features = 1
    -- "A feature folder never holds another feature"
    and output.featureJson
  ```

- **P-018.PF-04** ✅ proved — A proposal's proof is in its feature's folder exactly when apply ran on a proposal whose last run passed; only then does regress run it, and the proposal keeps its proofs either way. (P-018.I-04, proof_join/proof_join)

  ```
  proof P-018.PF-04 on proof_join
  ensures
    -- "A proof joins its feature's folder only when its intent was approved and implemented, that is when `lastro apply` runs on a proposal whose proofs, new and regression, all pass"
    (output.inFolder exactly when input.apply and input.run = "passed")
    -- "never run as regression tests"
    and (output.regression exactly when output.inFolder)
    -- "until then the proposal's proofs stay inside the proposal"
    and output.inProposal
  ```

- **P-018.PF-05** ✅ proved — Apply writes the new proof into its feature's proofs/ folder, deletes the superseded proof's file, creates an added feature's folder and deletes a removed feature's folder. (P-018.I-05, apply_folders/apply_folders)

  ```
  proof P-018.PF-05 on apply_folders
  ensures
    -- "Apply writes each new proof into its feature's `proofs/` folder"
    output.applied and (output.newFile exactly when input.change != "remove")
    -- "deletes the files of the proofs the proposal supersedes"
    and (output.oldFile exactly when input.change != "remove" and not (input.change = "modify" and input.supersede))
    -- "creates the folder of an added feature"
    and (input.change = "add" implies output.folder)
    -- "deletes the folder of a removed one"
    and (input.change = "remove" implies not output.folder)
  ```

- **P-018.PF-06** ✅ proved — A proof derived from a feature is written into that feature's proofs/ folder as pending, and regress runs it only once prove --features has passed it. (P-018.I-06, derive_into_folder/derive_into_folder)

  ```
  proof P-018.PF-06 on derive_into_folder
  ensures
    -- "writes the proofs it derives straight from a feature into that feature's `proofs/` folder"
    output.inFolder
    -- "as pending"
    and (not input.proved implies output.status = "pending")
    -- "they run as regression tests only once they pass"
    and (output.regression exactly when output.status = "passed")
  ```

- **P-018.PF-07** ✅ proved — A workspace in the old layout (a flat feature file carrying its proofs, and .lastro/proof/) has no feature Lastro reads, rewritten or not. (P-018.I-07, feature_folder/feature_folder)

  ```
  proof P-018.PF-07 on feature_folder
  when
    -- "the old layout"
    input.layout = "old-file"
  ensures
    -- "Lastro keeps no reader for the old layout"
    output.features = 0
  ```

- **P-018.PF-08** ✅ proved — A feature file in the old layout, a flat file carrying its proofs, is not read: its proof is not loaded, and rewriting the workspace moves nothing into a proof file. (P-018.I-07, proof_files/proof_files)

  ```
  proof P-018.PF-08 on proof_files
  when
    -- "the old layout"
    input.legacy
  ensures
    -- "Lastro keeps no reader for the old layout"
    output.loaded = 0
    -- "no reader"
    and output.proofFiles = 0
  ```

- **P-018.PF-09** ✅ proved — Every entry of this repository's .lastro/features/ is an <id>-<slug> folder with its feature.json, every proof is a <proof-id>-<slug>.json file in a proofs/ folder without a feature field, and .lastro/proof/ is gone. (P-018.I-07, repo_layout/repo_layout)

  ```
  proof P-018.PF-09 on repo_layout
  ensures
    -- "This repository's workspace is moved once in this change"
    output.holds
  ```

- **P-018.PF-10** ✅ proved — The Go and .NET CLIs read the folder layout the TS CLI writes and write back the same feature.json and proof files, byte for byte. (P-018.I-08, layout_readers/layout_readers)

  ```
  proof P-018.PF-10 on layout_readers
  when
    -- "Every SDK"
    input.reader != "review-app"
  ensures
    -- "the three SDKs keep producing identical files and hashes"
    output.same
  ```

- **P-018.PF-11** ✅ proved — The review app's API reads the features and their proofs from the folder layout exactly as the SDK does. (P-018.I-08, layout_readers/layout_readers)

  ```
  proof P-018.PF-11 on layout_readers
  when
    -- "the review app"
    input.reader = "review-app"
  ensures
    -- "read and write the folder layout"
    output.same
  ```


## Regression

227 feature proof(s) ran; 0 failed. Engines agree: yes.

- ⚠️ **P-004.PF-01** is superseded but still passes: the behavior it guarded may not have changed.
- Unproved features (no proofs yet): F-033

## Formal coverage

8 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Snapshots

- after examples `docs/P-018/F-046/I-01/after/examples-feature_folder.json` sha256:c1089d2c2d86410c8cc758a69af424b6f99c070a84b1febc9dce5a312e56395d
- after examples `docs/P-018/F-046/I-01/after/examples-layout_readers.json` sha256:0c1ca7bbb17d2ed45be7290b6af50c13941118060e3eb9c4743e23ab18c5592b
- after examples `docs/P-018/F-046/I-01/after/examples-next_feature_id.json` sha256:2537e44ac86b757d206f30bcb7cf1b0697ac9b5551e000a6c0163dc776300238
- after examples `docs/P-018/F-046/I-01/after/examples-proof_files.json` sha256:0424e8ac64f1d654980c8af3cc289be66ace69dc717680afbc0061b1dbe22afe
- after examples `docs/P-018/F-046/I-01/after/examples-repo_layout.json` sha256:4d2fb84cb88bcd6d549121aa933debbf493c6b66f65b7891f17b69515ccfa333
- after examples `docs/P-018/F-046/I-01/after/examples-slug_check.json` sha256:ed9e94ac7ae825637952739df1321683bff99335322d5634fafa3ee1ca53ad5c
- after contract `docs/P-018/F-046/I-01/after/model-feature_folder.json` sha256:b9295c9722defd0ef1aca348bda10f11b3d31fb243c7bf289f9ef3befeabf5da
- after contract `docs/P-018/F-046/I-01/after/model-layout_readers.json` sha256:7162f8b1ca94365c9c8d2cdd0eef09e1b145a6269b27cc7564dc588992f16ae7
- after contract `docs/P-018/F-046/I-01/after/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- after contract `docs/P-018/F-046/I-01/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-018/F-046/I-01/after/model-repo_layout.json` sha256:5fafbec32871962577755f93b69cda54c6c9e66ef6074e7383410cefedc34a5d
- after contract `docs/P-018/F-046/I-01/after/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- before examples `docs/P-018/F-046/I-01/before/examples-next_feature_id.json` sha256:c5d9018ad0223b722cab58141491a2d4fc2d291c80b4893da7420099e9903252
- before examples `docs/P-018/F-046/I-01/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-018/F-046/I-01/before/examples-slug_check.json` sha256:b172ef03a050dd900a593aa72f12efe8fce56baa814a2dce86871fff5157e306
- before contract `docs/P-018/F-046/I-01/before/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- before contract `docs/P-018/F-046/I-01/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-018/F-046/I-01/before/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- after examples `docs/P-018/F-046/I-03/after/examples-feature_folder.json` sha256:c1089d2c2d86410c8cc758a69af424b6f99c070a84b1febc9dce5a312e56395d
- after examples `docs/P-018/F-046/I-03/after/examples-layout_readers.json` sha256:0c1ca7bbb17d2ed45be7290b6af50c13941118060e3eb9c4743e23ab18c5592b
- after examples `docs/P-018/F-046/I-03/after/examples-next_feature_id.json` sha256:2537e44ac86b757d206f30bcb7cf1b0697ac9b5551e000a6c0163dc776300238
- after examples `docs/P-018/F-046/I-03/after/examples-proof_files.json` sha256:0424e8ac64f1d654980c8af3cc289be66ace69dc717680afbc0061b1dbe22afe
- after examples `docs/P-018/F-046/I-03/after/examples-repo_layout.json` sha256:4d2fb84cb88bcd6d549121aa933debbf493c6b66f65b7891f17b69515ccfa333
- after examples `docs/P-018/F-046/I-03/after/examples-slug_check.json` sha256:ed9e94ac7ae825637952739df1321683bff99335322d5634fafa3ee1ca53ad5c
- after contract `docs/P-018/F-046/I-03/after/model-feature_folder.json` sha256:b9295c9722defd0ef1aca348bda10f11b3d31fb243c7bf289f9ef3befeabf5da
- after contract `docs/P-018/F-046/I-03/after/model-layout_readers.json` sha256:7162f8b1ca94365c9c8d2cdd0eef09e1b145a6269b27cc7564dc588992f16ae7
- after contract `docs/P-018/F-046/I-03/after/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- after contract `docs/P-018/F-046/I-03/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-018/F-046/I-03/after/model-repo_layout.json` sha256:5fafbec32871962577755f93b69cda54c6c9e66ef6074e7383410cefedc34a5d
- after contract `docs/P-018/F-046/I-03/after/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- before examples `docs/P-018/F-046/I-03/before/examples-next_feature_id.json` sha256:c5d9018ad0223b722cab58141491a2d4fc2d291c80b4893da7420099e9903252
- before examples `docs/P-018/F-046/I-03/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-018/F-046/I-03/before/examples-slug_check.json` sha256:b172ef03a050dd900a593aa72f12efe8fce56baa814a2dce86871fff5157e306
- before contract `docs/P-018/F-046/I-03/before/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- before contract `docs/P-018/F-046/I-03/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-018/F-046/I-03/before/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- after examples `docs/P-018/F-046/I-07/after/examples-feature_folder.json` sha256:c1089d2c2d86410c8cc758a69af424b6f99c070a84b1febc9dce5a312e56395d
- after examples `docs/P-018/F-046/I-07/after/examples-layout_readers.json` sha256:0c1ca7bbb17d2ed45be7290b6af50c13941118060e3eb9c4743e23ab18c5592b
- after examples `docs/P-018/F-046/I-07/after/examples-next_feature_id.json` sha256:2537e44ac86b757d206f30bcb7cf1b0697ac9b5551e000a6c0163dc776300238
- after examples `docs/P-018/F-046/I-07/after/examples-proof_files.json` sha256:0424e8ac64f1d654980c8af3cc289be66ace69dc717680afbc0061b1dbe22afe
- after examples `docs/P-018/F-046/I-07/after/examples-repo_layout.json` sha256:4d2fb84cb88bcd6d549121aa933debbf493c6b66f65b7891f17b69515ccfa333
- after examples `docs/P-018/F-046/I-07/after/examples-slug_check.json` sha256:ed9e94ac7ae825637952739df1321683bff99335322d5634fafa3ee1ca53ad5c
- after contract `docs/P-018/F-046/I-07/after/model-feature_folder.json` sha256:b9295c9722defd0ef1aca348bda10f11b3d31fb243c7bf289f9ef3befeabf5da
- after contract `docs/P-018/F-046/I-07/after/model-layout_readers.json` sha256:7162f8b1ca94365c9c8d2cdd0eef09e1b145a6269b27cc7564dc588992f16ae7
- after contract `docs/P-018/F-046/I-07/after/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- after contract `docs/P-018/F-046/I-07/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-018/F-046/I-07/after/model-repo_layout.json` sha256:5fafbec32871962577755f93b69cda54c6c9e66ef6074e7383410cefedc34a5d
- after contract `docs/P-018/F-046/I-07/after/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- before examples `docs/P-018/F-046/I-07/before/examples-next_feature_id.json` sha256:c5d9018ad0223b722cab58141491a2d4fc2d291c80b4893da7420099e9903252
- before examples `docs/P-018/F-046/I-07/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-018/F-046/I-07/before/examples-slug_check.json` sha256:b172ef03a050dd900a593aa72f12efe8fce56baa814a2dce86871fff5157e306
- before contract `docs/P-018/F-046/I-07/before/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- before contract `docs/P-018/F-046/I-07/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-018/F-046/I-07/before/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- after examples `docs/P-018/F-046/I-08/after/examples-feature_folder.json` sha256:c1089d2c2d86410c8cc758a69af424b6f99c070a84b1febc9dce5a312e56395d
- after examples `docs/P-018/F-046/I-08/after/examples-layout_readers.json` sha256:0c1ca7bbb17d2ed45be7290b6af50c13941118060e3eb9c4743e23ab18c5592b
- after examples `docs/P-018/F-046/I-08/after/examples-next_feature_id.json` sha256:2537e44ac86b757d206f30bcb7cf1b0697ac9b5551e000a6c0163dc776300238
- after examples `docs/P-018/F-046/I-08/after/examples-proof_files.json` sha256:0424e8ac64f1d654980c8af3cc289be66ace69dc717680afbc0061b1dbe22afe
- after examples `docs/P-018/F-046/I-08/after/examples-repo_layout.json` sha256:4d2fb84cb88bcd6d549121aa933debbf493c6b66f65b7891f17b69515ccfa333
- after examples `docs/P-018/F-046/I-08/after/examples-slug_check.json` sha256:ed9e94ac7ae825637952739df1321683bff99335322d5634fafa3ee1ca53ad5c
- after contract `docs/P-018/F-046/I-08/after/model-feature_folder.json` sha256:b9295c9722defd0ef1aca348bda10f11b3d31fb243c7bf289f9ef3befeabf5da
- after contract `docs/P-018/F-046/I-08/after/model-layout_readers.json` sha256:7162f8b1ca94365c9c8d2cdd0eef09e1b145a6269b27cc7564dc588992f16ae7
- after contract `docs/P-018/F-046/I-08/after/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- after contract `docs/P-018/F-046/I-08/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-018/F-046/I-08/after/model-repo_layout.json` sha256:5fafbec32871962577755f93b69cda54c6c9e66ef6074e7383410cefedc34a5d
- after contract `docs/P-018/F-046/I-08/after/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- before examples `docs/P-018/F-046/I-08/before/examples-next_feature_id.json` sha256:c5d9018ad0223b722cab58141491a2d4fc2d291c80b4893da7420099e9903252
- before examples `docs/P-018/F-046/I-08/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-018/F-046/I-08/before/examples-slug_check.json` sha256:b172ef03a050dd900a593aa72f12efe8fce56baa814a2dce86871fff5157e306
- before contract `docs/P-018/F-046/I-08/before/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- before contract `docs/P-018/F-046/I-08/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-018/F-046/I-08/before/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- after examples `docs/P-018/F-049/I-02/after/examples-feature_folder.json` sha256:c1089d2c2d86410c8cc758a69af424b6f99c070a84b1febc9dce5a312e56395d
- after examples `docs/P-018/F-049/I-02/after/examples-proof_files.json` sha256:0424e8ac64f1d654980c8af3cc289be66ace69dc717680afbc0061b1dbe22afe
- after examples `docs/P-018/F-049/I-02/after/examples-prove_run.json` sha256:c18f624a16bb9875372e9e849044c49f498010b95b91a87ccd19de9c5eeaa02f
- after contract `docs/P-018/F-049/I-02/after/model-feature_folder.json` sha256:b9295c9722defd0ef1aca348bda10f11b3d31fb243c7bf289f9ef3befeabf5da
- after contract `docs/P-018/F-049/I-02/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-018/F-049/I-02/after/model-prove_run.json` sha256:72dcd1670c3e78e0315f267eff36e76bc20f5b2c5d48bb7c607fc737b3c42ae4
- before examples `docs/P-018/F-049/I-02/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-018/F-049/I-02/before/examples-prove_run.json` sha256:af91cce5c5a5577d8cd353d4c51c9362f720f7908cc512b03364cbf6b4b21bc8
- before contract `docs/P-018/F-049/I-02/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-018/F-049/I-02/before/model-prove_run.json` sha256:72dcd1670c3e78e0315f267eff36e76bc20f5b2c5d48bb7c607fc737b3c42ae4
- after examples `docs/P-018/F-050/I-04/after/examples-apply_folders.json` sha256:929defbf69e531106134552db877e728656dd2729aaec2aea02d134ec377a640
- after examples `docs/P-018/F-050/I-04/after/examples-apply_proof_files.json` sha256:63cbeceed5ed098318564bad4a26cba525017a55e065459716b224fc1ca114d6
- after examples `docs/P-018/F-050/I-04/after/examples-apply_rules.json` sha256:05f481a7df9fc5accdef10c99fbedc7e593b3092d801d69629d7c0ce98969f2c
- after examples `docs/P-018/F-050/I-04/after/examples-proof_join.json` sha256:bf2278a8e4aa293f49aa0aaa0f3c6b19a52e2d193682cb24cdc7ce6d78f54df1
- after contract `docs/P-018/F-050/I-04/after/model-apply_folders.json` sha256:b95788864957eab7cb10f84e73482ebc1d5f3666d6760bfb39a42285556ad660
- after contract `docs/P-018/F-050/I-04/after/model-apply_proof_files.json` sha256:873a31b4cb4e4cd6059d0240758478d40bc4ec9acb34a0ee2a719056500f5772
- after contract `docs/P-018/F-050/I-04/after/model-apply_rules.json` sha256:ccc13425d09be27c3c96b1fdc02b3f31deb68b96cb76ec7a4012a94dc97b571d
- after contract `docs/P-018/F-050/I-04/after/model-proof_join.json` sha256:358393c83294b96663aa840714968e589db5f80652ec3e7e9a00056d01a4a553
- before examples `docs/P-018/F-050/I-04/before/examples-apply_proof_files.json` sha256:71257a1795420882671b8e9279ac65b235fc888d37c2e0835d0614aa1224611f
- before examples `docs/P-018/F-050/I-04/before/examples-apply_rules.json` sha256:07c955b31bae42205f6bd5cdf41d4c1dd867e2032860be7ce648299c76fe7da0
- before contract `docs/P-018/F-050/I-04/before/model-apply_proof_files.json` sha256:873a31b4cb4e4cd6059d0240758478d40bc4ec9acb34a0ee2a719056500f5772
- before contract `docs/P-018/F-050/I-04/before/model-apply_rules.json` sha256:ccc13425d09be27c3c96b1fdc02b3f31deb68b96cb76ec7a4012a94dc97b571d
- after examples `docs/P-018/F-050/I-05/after/examples-apply_folders.json` sha256:929defbf69e531106134552db877e728656dd2729aaec2aea02d134ec377a640
- after examples `docs/P-018/F-050/I-05/after/examples-apply_proof_files.json` sha256:63cbeceed5ed098318564bad4a26cba525017a55e065459716b224fc1ca114d6
- after examples `docs/P-018/F-050/I-05/after/examples-apply_rules.json` sha256:05f481a7df9fc5accdef10c99fbedc7e593b3092d801d69629d7c0ce98969f2c
- after examples `docs/P-018/F-050/I-05/after/examples-proof_join.json` sha256:bf2278a8e4aa293f49aa0aaa0f3c6b19a52e2d193682cb24cdc7ce6d78f54df1
- after contract `docs/P-018/F-050/I-05/after/model-apply_folders.json` sha256:b95788864957eab7cb10f84e73482ebc1d5f3666d6760bfb39a42285556ad660
- after contract `docs/P-018/F-050/I-05/after/model-apply_proof_files.json` sha256:873a31b4cb4e4cd6059d0240758478d40bc4ec9acb34a0ee2a719056500f5772
- after contract `docs/P-018/F-050/I-05/after/model-apply_rules.json` sha256:ccc13425d09be27c3c96b1fdc02b3f31deb68b96cb76ec7a4012a94dc97b571d
- after contract `docs/P-018/F-050/I-05/after/model-proof_join.json` sha256:358393c83294b96663aa840714968e589db5f80652ec3e7e9a00056d01a4a553
- before examples `docs/P-018/F-050/I-05/before/examples-apply_proof_files.json` sha256:71257a1795420882671b8e9279ac65b235fc888d37c2e0835d0614aa1224611f
- before examples `docs/P-018/F-050/I-05/before/examples-apply_rules.json` sha256:07c955b31bae42205f6bd5cdf41d4c1dd867e2032860be7ce648299c76fe7da0
- before contract `docs/P-018/F-050/I-05/before/model-apply_proof_files.json` sha256:873a31b4cb4e4cd6059d0240758478d40bc4ec9acb34a0ee2a719056500f5772
- before contract `docs/P-018/F-050/I-05/before/model-apply_rules.json` sha256:ccc13425d09be27c3c96b1fdc02b3f31deb68b96cb76ec7a4012a94dc97b571d
- after examples `docs/P-018/F-054/I-06/after/examples-because_check.json` sha256:2bb2d9baf6e3edc322b1bfad331bb1bc0de5c794990b568698d4e85e4666e6c4
- after examples `docs/P-018/F-054/I-06/after/examples-derive_into_folder.json` sha256:f2799991ead4b7f8c708050ac8a3b3acc0215a81723f44878e7b09d390705e3a
- after examples `docs/P-018/F-054/I-06/after/examples-feature_derive.json` sha256:8a04a7c1694ba693fbfbceb2ee74863cb57cd1810523522c3b5304ad9bceb6ce
- after examples `docs/P-018/F-054/I-06/after/examples-feature_prove.json` sha256:145bc10a09bc64e78aa3607fb978c946cca81a36a5a95155b4eb302f1f24b1f5
- after contract `docs/P-018/F-054/I-06/after/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- after contract `docs/P-018/F-054/I-06/after/model-derive_into_folder.json` sha256:823fd8b925be1881b27947e754a6371eb0f941a69dce491b7712162e4c67b8d5
- after contract `docs/P-018/F-054/I-06/after/model-feature_derive.json` sha256:e83d1431676a973eb423b35ef2c0fdc4f72fc5b3d6e0879d129b2b97f2a03365
- after contract `docs/P-018/F-054/I-06/after/model-feature_prove.json` sha256:b8eab64c26c71b569e6a5f5e6a46afe24a66d4afd78f123b7e52a4cc2bc9e17d
- before examples `docs/P-018/F-054/I-06/before/examples-because_check.json` sha256:6eea9b3bfb41926ae128c7df2a9227e0eb9712ead3bdc29383d225be3e040d72
- before examples `docs/P-018/F-054/I-06/before/examples-feature_derive.json` sha256:1108cf592b645edc88b804cb01195857bdceb16880714b7cfcc1da88b4a55d44
- before examples `docs/P-018/F-054/I-06/before/examples-feature_prove.json` sha256:5d6794cc8a223b93f93ebcff050e5dd3a288780418b98c20b806913966c44736
- before contract `docs/P-018/F-054/I-06/before/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- before contract `docs/P-018/F-054/I-06/before/model-feature_derive.json` sha256:e83d1431676a973eb423b35ef2c0fdc4f72fc5b3d6e0879d129b2b97f2a03365
- before contract `docs/P-018/F-054/I-06/before/model-feature_prove.json` sha256:b8eab64c26c71b569e6a5f5e6a46afe24a66d4afd78f123b7e52a4cc2bc9e17d
- P-018.I-01 F-046 examples examples-next_feature_id.json: 0 row(s) changed
- P-018.I-01 F-046 examples examples-proof_files.json: 2 row(s) changed
- P-018.I-01 F-046 examples examples-slug_check.json: 0 row(s) changed
- P-018.I-01 F-046 contract model-next_feature_id.json: 0 field change(s)
- P-018.I-01 F-046 contract model-proof_files.json: 0 field change(s)
- P-018.I-01 F-046 contract model-slug_check.json: 0 field change(s)
- P-018.I-03 F-046 examples examples-next_feature_id.json: 0 row(s) changed
- P-018.I-03 F-046 examples examples-proof_files.json: 2 row(s) changed
- P-018.I-03 F-046 examples examples-slug_check.json: 0 row(s) changed
- P-018.I-03 F-046 contract model-next_feature_id.json: 0 field change(s)
- P-018.I-03 F-046 contract model-proof_files.json: 0 field change(s)
- P-018.I-03 F-046 contract model-slug_check.json: 0 field change(s)
- P-018.I-07 F-046 examples examples-next_feature_id.json: 0 row(s) changed
- P-018.I-07 F-046 examples examples-proof_files.json: 2 row(s) changed
- P-018.I-07 F-046 examples examples-slug_check.json: 0 row(s) changed
- P-018.I-07 F-046 contract model-next_feature_id.json: 0 field change(s)
- P-018.I-07 F-046 contract model-proof_files.json: 0 field change(s)
- P-018.I-07 F-046 contract model-slug_check.json: 0 field change(s)
- P-018.I-08 F-046 examples examples-next_feature_id.json: 0 row(s) changed
- P-018.I-08 F-046 examples examples-proof_files.json: 2 row(s) changed
- P-018.I-08 F-046 examples examples-slug_check.json: 0 row(s) changed
- P-018.I-08 F-046 contract model-next_feature_id.json: 0 field change(s)
- P-018.I-08 F-046 contract model-proof_files.json: 0 field change(s)
- P-018.I-08 F-046 contract model-slug_check.json: 0 field change(s)
- P-018.I-02 F-049 examples examples-proof_files.json: 2 row(s) changed
- P-018.I-02 F-049 examples examples-prove_run.json: 0 row(s) changed
- P-018.I-02 F-049 contract model-proof_files.json: 0 field change(s)
- P-018.I-02 F-049 contract model-prove_run.json: 0 field change(s)
- P-018.I-04 F-050 examples examples-apply_proof_files.json: 0 row(s) changed
- P-018.I-04 F-050 examples examples-apply_rules.json: 0 row(s) changed
- P-018.I-04 F-050 contract model-apply_proof_files.json: 0 field change(s)
- P-018.I-04 F-050 contract model-apply_rules.json: 0 field change(s)
- P-018.I-05 F-050 examples examples-apply_proof_files.json: 0 row(s) changed
- P-018.I-05 F-050 examples examples-apply_rules.json: 0 row(s) changed
- P-018.I-05 F-050 contract model-apply_proof_files.json: 0 field change(s)
- P-018.I-05 F-050 contract model-apply_rules.json: 0 field change(s)
- P-018.I-06 F-054 examples examples-because_check.json: 0 row(s) changed
- P-018.I-06 F-054 examples examples-feature_derive.json: 0 row(s) changed
- P-018.I-06 F-054 examples examples-feature_prove.json: 0 row(s) changed
- P-018.I-06 F-054 contract model-because_check.json: 0 field change(s)
- P-018.I-06 F-054 contract model-feature_derive.json: 0 field change(s)
- P-018.I-06 F-054 contract model-feature_prove.json: 0 field change(s)

## Decisions

- **D1** This change assumes P-007 (features replace use cases) is implemented first. Should it wait for P-007, or move use cases into folders now and let P-007 rename them? → Wait for P-007 (Iury)
- **D2** An earlier rule kept every proof inside .lastro/proof/. Does keeping proofs inside each feature's folder replace that rule? → Yes, proofs live with features (Iury)

## Not promised

- Nesting features inside other features.
- Moving proposals or receipts into feature folders.
- Keeping snapshots, captures or docs inside feature folders.

