# Keep proofs in .lastro/proof and derive them from the established use cases

## Where proofs live

Every proof that belongs to a use case lives in its own file, `.lastro/proof/<proof-id>-<slug>.json`, with its id,
slug, name, description, use case, model, subject, check, status and verdict, and the intent and proposal it came
from when it came from one. Use case files no longer carry the proofs: the workspace finds a use case's proofs by
their `useCase` field. Apply writes each passing proof of the proposal to `.lastro/proof/` and deletes the files of
the proofs the proposal supersedes. A use case file that still carries a `proofs` list is read as before, and its
proofs move to `.lastro/proof/` the next time the workspace writes that use case. The TypeScript, Go and .NET
workspaces read and write the same files.

## Proofs from the established use cases

A use case already describes, and people already reviewed, what the code does. `lastro derive --usecases` derives
proofs straight from those descriptions, with no proposal and no intents: by default for every use case that has no
proofs, or for the ids it is given (`--usecases UC-003,UC-016`). The derive step reads each use case's description,
the models and subjects declared in `.lastro/config.json` and the proofs other use cases already have, and writes
pending proofs numbered inside their use case (`UC-003.PF-01`). A use case the models cannot express gets no proof
and is listed as unprovable with the reason, so a model can be added for it. A use case that already has proofs is
refused: its proofs change only through a proposal.

`lastro prove --usecases` runs the pending proofs of the use cases together with every passed proof. A pending
proof that passes becomes passed and from then on runs as a regression test, in `prove` and in `lastro regress`. A
pending proof that fails stays failed and is reported with the note that the code is the reference: either the
description is wrong, and a proposal fixes it, or the code has a bug the user decides about. It never goes back to
the code as feedback.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P5

## Intents

- **I1** modify `keep-proofs-in-use-cases` (approved): Every proof of a use case is stored in its own file, .lastro/proof/<proof-id>-<slug>.json, with its id, slug, name, description, use case, model, subject, check, status, verdict, and its intent and proposal when it has them.
- **I2** modify `store-use-cases-and-proposals` (approved): Use case files are written without a proofs list; the workspace finds a use case's proofs by their useCase field.
- **I3** modify `store-use-cases-and-proposals` (approved): A use case file that still has a proofs list is read as before; its proofs move to .lastro/proof/ the next time that use case is written.
- **I4** modify `apply-proposal` (approved): apply writes each passing proof of the proposal to .lastro/proof/ and deletes the files of the proofs it supersedes.
- **I5** modify `share-workspace-across-sdks` (approved): The TypeScript, Go and .NET workspaces read and write the same .lastro/proof/ files.
- **I6** add `derive-proofs-from-use-cases` (approved): lastro derive --usecases derives proofs from use case descriptions, with no proposal and no intents, for every use case without proofs or for the ids given.
- **I7** add `derive-proofs-from-use-cases` (approved): Proofs derived from a use case are pending and numbered inside it, UC-003.PF-01, reading the description, the declared models and subjects and the other use cases' proofs.
- **I8** add `derive-proofs-from-use-cases` (approved): A use case the declared models cannot express gets no proof and is listed as unprovable with the reason.
- **I9** add `derive-proofs-from-use-cases` (approved): derive --usecases refuses a use case that already has proofs; those change only through a proposal.
- **I10** add `derive-proofs-from-use-cases` (approved): lastro prove --usecases runs the pending use case proofs with every passed proof; a pending proof that passes becomes a regression test in prove and regress.
- **I11** add `derive-proofs-from-use-cases` (approved): A pending use case proof that fails stays failed and is reported with the note that the code is the reference; it never goes back to the code as feedback.

## Applied

- modify `keep-proofs-in-use-cases`
- modify `store-use-cases-and-proposals`
- modify `apply-proposal`
- modify `share-workspace-across-sdks`
- add `derive-proofs-from-use-cases`

Proofs:

- `proof-in-its-own-file`
- `use-case-file-without-proofs`
- `legacy-proofs-move-on-write`
- `apply-writes-and-deletes-proof-files`
- `shared-proof-layout-is-read`
- `derive-unproved-without-proposal`
- `proofs-numbered-in-use-case`
- `inexpressible-use-case-listed`
- `proven-use-case-refused`
- `passing-use-case-proof-becomes-regression`
- `failing-use-case-proof-goes-to-user`
