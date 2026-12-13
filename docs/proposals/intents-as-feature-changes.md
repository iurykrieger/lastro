# Proposal: features, proposals, intents and proofs

Status: **decided, not implemented yet**. The decisions are listed at the end; the sections below already
reflect them.

## The entities

Lastro works with four entities. Each one has an `id`, a `slug`, a `name` and a `description`, plus its own fields.

| Entity | What it is | Where it lives |
|---|---|---|
| **Feature** | One thing the application does, described in full as the code implements it, with the proofs that keep it working. | `.lastro/features/<id>-<slug>/feature.json` |
| **Proposal** | A change to the repository: the prose someone wrote and everything derived from it. | `.lastro/proposals/<id>-<slug>.json` |
| **Intent** | One non-deterministic reading of the prose, in natural language: the addition, removal or change of one feature. It is approved, rejected or amended. | inside its proposal |
| **Proof** | A deterministic check that an intent holds in practice. Once it passes, it belongs to the feature as a regression test. | inside its proposal, then inside its feature |

An application is its list of features. Every change to the repository starts as a proposal.

```
                      ┌──────────── .lastro/features/ (the application, with its proofs) ───────────┐
                      │                                                                            │
prose ─▶ PROPOSAL ─ extract ─▶ INTENTS (add / modify / remove a feature) ─▶ review                │
                                                                              │                    │
                                                approved or amended intents   ▼                    │
                                                                    derive ─▶ PROOFS (pending)      │
                                                                              │                    │
                                              code (any agent or person) ─▶ prove ◀── regression ──┘
                                                                              │   (every feature's proofs)
                                                       all proofs pass        ▼
                                                                 apply ─▶ proofs join their FEATURES,
                                                                          descriptions synced, proposal applied
```

## Ids, slugs and files

- Features are numbered `F-001`, `F-002`, ... and proposals `P-001`, `P-002`, ...: the next free number in the
  folder. A number is never reused, even after a feature is removed.
- Intents and proofs are numbered inside their proposal, so their ids carry their origin: `P-007.I-03` is the
  third intent of proposal 7 and `P-007.PF-05` the fifth proof derived for it. A proof keeps its id after it
  moves to its feature, so every regression test points back to the proposal and the intent it came from.
- Slugs are kebab-case and stable; the file name is `<id>-<slug>.json` (`F-012-derive-proof-plan.json`). A
  rename changes `name`, never the slug or the id.

## Feature

```ts
interface Feature {
  id: string;                  // "F-012"
  slug: string;                // "derive-proof-plan"
  name: string;
  description: string;         // the complete current behavior, as the code implements it
  proofs: Proof[];             // the proofs that passed, kept as regression tests (status "passed")
  history: string[];           // ids of the applied proposals that added or changed it
}
```

The features are the baseline. Their descriptions reflect the code, and their proofs show it: a proof only
joins a feature after it passed against the code.

## Proposal

```ts
interface Proposal {
  lastro: "proposal/v1";
  id: string;                  // "P-007"
  slug: string;
  name: string;
  description: string;         // a one-paragraph summary of the change
  status: "open" | "changes-requested" | "approved" | "proving" | "proved" | "applied" | "closed";
  submittedBy: string;         // who wrote the prose; the intents' author is the extractor (the LLM)
  prose: string;
  baseline: string;            // sha256 over the canonical features (without proofs) the prose was read against
  intents: Intent[];
  features: FeatureChange[];   // the resulting state of each touched feature
  decisions: DecisionCard[];
  threads: Thread[];           // review comments
  notPromised: string[];
  policy: ReviewPolicy;        // the policy it was reviewed under
  proofs: Proof[];             // derived from the approved intents; pending until they pass
  supersedes: string[];        // existing proofs the approved intents replace (computed from their `replaces`)
  hash?: string;               // set by approval
}

interface FeatureChange {
  feature: string;             // existing id for modify/remove; a newly reserved id for add
  slug: string;
  change: "add" | "modify" | "remove";
  name: string;
  before?: string;             // modify/remove: copied from the feature by the SDK, never by the LLM
  after?: string;              // add/modify: the complete new description, all its intents combined
  intents: string[];
}
```

## Intent

```ts
interface Intent {
  id: string;                  // "P-007.I-03"
  slug: string;
  name: string;
  description: string;         // the change, in natural language
  change: "add" | "modify" | "remove";
  feature: string;             // the feature it changes (reserved id for an add)
  provability: Provability;    // formal | empirical | beyond-proof
  beyondProofReason?: BeyondProofReason;
  source: SourceSpan;          // the quote in the prose that motivates it
  replaces: ProofReplacement[]; // existing proofs of the feature this change breaks on purpose
  status: "proposed" | "approved" | "amended" | "rejected";
  approvals: string[];
  reviewNote?: string;
  originalDescription?: string; // kept on amend
}

interface ProofReplacement {
  proof: string;               // id of an existing proof of the intent's feature, "P-003.PF-02"
  reason: string;              // why the new behavior breaks it, in plain words
}
```

An intent is what the LLM understood from the prose, so it is not deterministic: two extractions of the same prose
can differ. That is why intents are reviewed and proofs are not written from the prose directly. Each intent changes
exactly one feature, and several intents may change the same one; the SDK combines them into that feature's
`after`. Deterministic checks on every extraction:

- Quotes are anchored in the prose, as today.
- A `modify` or `remove` names an existing feature; an `add` reserves a new id and a new kebab-case slug.
- Every touched feature has exactly one `FeatureChange`, with `after` for add and modify, listing at least one intent.
- Change kinds on one feature fit together (no `add` or `remove` mixed with a `modify`, no `remove` with anything),
  and two intents that contradict each other on one feature come back as a decision.

### Intents that change proven behavior

When an intent modifies or removes a feature that already has proofs, approving it can break some of those proofs
on purpose: the behavior they guarantee is the behavior being changed. The reviewer has to see that before approving,
not after the code is written. So the conflict is part of the intent itself:

- Extraction receives every touched feature with its proofs (name, description and the formal statement in
  readable notation) and lists, on each intent, the proofs the new behavior contradicts and why (`replaces`).
- For a `remove`, the SDK fills `replaces` with every proof of the feature; the LLM is not asked.
- The SDK checks that every replaced proof exists and belongs to the intent's feature; anything else rejects the
  extraction.
- Review shows each intent with what it replaces: "approving P-007.I-03 replaces P-003.PF-02 (orders over 100 were
  free of shipping; now the threshold is 150)", with the old proof's statement next to the new description.
  Approving the intent accepts the replacement. A reviewer who disagrees with the list amends the intent, which
  needs approval again like any amendment.
- The proposal's `supersedes` is the union of `replaces` over the approved and amended intents. Nothing else
  can retire a proof: derivation never adds to it (see below), and a rejected intent replaces nothing.

`kind` goes away: `preserve` is what every untouched feature already is, and `behavior`, `invariant` and
`non-functional` move into the feature's description.

## Proof

```ts
interface Proof {
  id: string;                  // "P-007.PF-05"
  slug: string;
  name: string;
  description: string;         // what it checks, in plain words
  intent: string;              // "P-007.I-03"
  replaces?: string[];         // the superseded proofs it takes the place of
  feature: string;             // "F-012"
  model: string;               // the model it is written against (declared in .lastro/config.json)
  subject: string;             // how to run the code (declared in .lastro/config.json)
  check:
    | { kind: "clause"; requires: Expr; ensures: Expr; assumptions: string[] }
    | { kind: "scenario"; input: Record<string, Value>; expect: Expr };
  status: "pending" | "passed" | "failed";
  verdict?: Verdict;           // proved, proved-under-assumptions, evidenced, violated, ...
  evidence?: Evidence;
}
```

A proof is a deterministic check of one intent: a clause in LSL, proved over the finite domain or evidenced by
seeded sampling, or a concrete scenario. It names its model and its subject so it can run on its own, later, as a
regression test. Proofs are derived only from approved or amended intents.

- A `remove` intent always gets a proof that the old behavior no longer happens, written from the feature's
  `before`. When the model cannot express it, derivation returns a decision for the reviewer, and the proposal
  cannot be applied while it is open.
- Each new proof that takes the place of a replaced proof says so (`replaces` on the proof), so the receipt can
  show the old guarantee next to the new one.
- If derivation finds that the approved behavior breaks an existing proof that no approved intent replaces, it does
  not retire it: it returns a decision, and the intent goes back to review with the proof added to its `replaces`.
- A superseded proof is skipped by the regression run of this proposal and removed at apply. Any other existing
  proof that fails is a regression, on a touched feature or not.
- A superseded proof that still passes against the new code is noted in the receipt: the behavior the intent meant
  to change may not have changed.

## The flow

1. **Propose.** `propose(prose, { submittedBy })` creates `P-<n>` in `.lastro/proposals/` and extracts its intents
   against the current features and their proofs (AI step "extract"), each intent listing the proofs it would
   replace. Status `open`.
2. **Review.** Reviewers approve, amend or reject each intent, seeing the proofs it replaces, comment in threads,
   and answer decisions.
   Rejecting or amending an intent marks its feature's `after` stale. The reviewer either writes the new `after`
   by hand or has the LLM recombine it from the remaining intents (part of the extract step, through the same LLM or
   handoff, optionally with the reviewer's instructions); either way the feature's intents need review again.
3. **Approve.** The proposal is approved when every intent is approved, amended or rejected, and every decision and
   thread is resolved, under the policy in `.lastro/config.json`. The approval hash binds the baseline: if the features
   changed since extraction, the approval is stale and the prose must be extracted again. Status `approved`.
4. **Derive.** `derive(proposal)` writes pending proofs for the approved and amended intents only (AI step
   "derive"); `supersedes` is already fixed by the review. The approved intents and the resulting features are the brief for whoever
   implements the change; there is no separate brief. Status `proving`.
5. **Implement.** Any agent or person writes the code. Lastro never does.
6. **Prove.** `prove(proposal)` runs the proposal's proofs and the proofs of every feature (except the superseded
   ones) against the code. Failures go back to the implementer through `feedback`; a failing feature proof is a
   regression. When everything passes, status `proved`.
7. **Apply.** `apply(proposal)` runs only when every proof passes. It writes each `FeatureChange` (adds the file,
   replaces the description and name, or deletes the file of a removed feature), moves each proof to its feature
   as a regression test, removes the superseded proofs, appends the proposal id to `history`, and records the new
   baseline hash in the receipt. Status `applied`.

Changing an approved intent (amend, reject, a new extraction) withdraws the approval, so derive and apply refuse
until it is approved again.

## Reviewing intents like a pull request

Intents replace code as what a developer reviews. Reviewing a proposal should feel like reviewing a pull request:
the prose is the description, each touched feature is a changed file, and each intent is a change in it that gets
resolved like a review comment.

| Pull request today | Proposal in Lastro |
|---|---|
| Author opens a PR with a description | Someone submits prose; extraction turns it into intents. The extractor (the LLM) is the author of the intents, and the person who wrote the prose is recorded as the submitter. |
| Diff per file | Diff per feature: before and after, with the intents that produce it, the proofs each intent replaces, and later the proofs it gains. |
| Line comment, starting a thread | A comment on one intent, one proof or the prose, starting a thread. Threads are resolved by the commenter or the submitter. |
| Suggested change | An amended intent, which recombines the feature's `after`. |
| Resolving every comment | Every intent ends approved, amended or rejected; only non-rejected intents go forward. |
| Author pushes new commits | The prose is edited and extracted again. Intents that changed lose their approvals (stale review dismissed); untouched intents keep them. |
| Required approvals, branch protection | The policy in `.lastro/config.json`: N distinct reviewers per intent, and whether the submitter counts as one. |
| Unresolved conversations block the merge | Open threads, unresolved intents and unanswered decisions block approval. |
| CI must pass, then merge | Every proof, new and regression, must pass; then apply. |

The intents are what the LLM understood from the prose, so the LLM is their author and every person is a reviewer,
including whoever wrote the prose. By default the submitter can approve and amend the intents and go on to the
implementation, the way a pull request author can adjust everything and still merge when branch protection allows
it. A repository that wants a second pair of eyes sets `submitterCanApprove: false`.

## Configuration

`.lastro/config.json` holds what the proofs run against and how proposals are reviewed:

```json
{
  "models": { "login": { "...": "..." } },
  "subjects": { "login": { "module": "dist/login.js", "export": "login" } },
  "review": { "approvals": 2, "submitterCanApprove": true }
}
```

`approvals` defaults to 1 and `submitterCanApprove` to true. `lastro init --approvals N` writes it (today it writes
`requiredApprovals`, which becomes `review.approvals`; the old key is still read). A proposal records the policy it
was reviewed under, so a later change to the config never turns an approved proposal into an unapproved one or the
reverse.

## Where files live

Everything the framework generates or keeps lives in `.lastro/` (or the folder given with `--dir`):

```
.lastro/
  config.json                         models, subjects and the review policy
  features/<id>-<slug>/feature.json   the application: one folder per feature (P-018)
  features/<id>-<slug>/proofs/        that feature's regression proofs, one file each
  proposals/<id>-<slug>.md            the proposal's prose, written by a person or by an agent through the plugin
  proposals/<id>-<slug>.json          one file per proposal: prose, intents, review, proofs
  proposals/<id>-<slug>.receipt.md    the proposal's last receipt
  llm/                                handoff requests and answers
```

`intents.json`, `spec.json` and `proof.json` go away: their content now lives in the proposal. The agent plugin
(`plugins/lastro`) and the live board (`plugins/lastro-board`) follow: the gate, the review skill, the stop hook and
both boards read the current proposal and the features instead of those files, and an agent's plan is saved as the
prose of a new proposal. `apply` rewrites
`.lastro/features/`. No framework file is written outside the workspace folder.

## CLI

```
lastro propose <prose-file> [--section <heading>] [--as <submitter>]   create a proposal and extract its intents
lastro status [<proposal>]                                             proposals, or one proposal's pending items
lastro review <proposal> --as <name> approve|amend|reject|answer|comment|resolve ...
lastro derive <proposal>                                               write its pending proofs
lastro prove <proposal> --subject ...                                  its proofs plus every feature's proofs
lastro feedback <proposal>                                             failures for the implementer
lastro apply <proposal>                                                attach the proofs and sync the features
lastro regress                                                         run every feature's proofs alone
```

The receipt gains the feature diff (each feature added, modified with before and after, or removed, with its
intents), the proofs each feature gains or loses, and a line for each regression.

## Decisions

Answered by Iury on 2026-11-11:

1. **Several intents on one feature:** allowed; the SDK combines them into the feature's `after` and returns
   conflicts as decisions.
2. **Proving a removal:** always a proof that the old behavior is gone; when the model cannot express it, a decision.
3. **When to apply:** only after every proof passes.
4. **Where proofs live:** with their feature, as regression tests; every change re-runs all of them.
5. **Approval scope:** per intent; only non-rejected intents go forward.
6. **Who is the author:** the LLM that extracted the intents; the person who wrote the prose is a reviewer, and
   whether their approval counts is a per-repository policy (by default it does).
7. **The review policy** (number of reviewers and the submitter rule) lives in `.lastro/config.json`.
8. **The entities** are feature, proposal, intent and proof, each with id, slug, name and description; features
   live in `.lastro/features/<id>-<slug>/` with their proofs in `proofs/`, and every change starts as a proposal.
9. **Replacing proven behavior** is visible at intent review: each intent lists the existing proofs it breaks on
   purpose, approving it accepts their replacement, and no other proof can be retired.
10. **Rewriting `after`** after a reject or amend: the reviewer writes it by hand or asks the LLM to recombine it
    (part of the extract step, so Lastro keeps two AI steps).

## Cost

A semantic change in all three SDKs (TypeScript, .NET, Go): the four entities and their files, the extraction
prompt and schema (and `go generate`), the recombination step, the review with threads and the submitter policy,
carry-over, `replaces` on intents and proofs, the regression run, apply, the receipt and the CLI, with the
cross-check tests and the sandbox example updated to the new format. The Rust prover does not change: it only sees
models, clauses and tables.

The features already in `.lastro/features/` start with no proofs. Until a feature has proofs, verification reports
it as unproved rather than failing; giving them proofs is a separate proposal.
