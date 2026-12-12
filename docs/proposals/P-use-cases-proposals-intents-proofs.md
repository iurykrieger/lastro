# Proposal: use cases, proposals, intents and proofs

Status: **decided, not implemented yet**. The decisions are listed at the end; the sections below already
reflect them.

## The entities

Lastro works with four entities. Each one has an `id`, a `slug`, a `name` and a `description`, plus its own fields.

| Entity | What it is | Where it lives |
|---|---|---|
| **Use case** | One thing the application does, described in full as the code implements it, with the proofs that keep it working. | `.lastro/usecases/<id>-<slug>.json` |
| **Proposal** | A change to the repository: the prose someone wrote and everything derived from it. | `.lastro/proposals/<id>-<slug>.json` |
| **Intent** | One non-deterministic reading of the prose, in natural language: the addition, removal or change of one use case. It is approved, rejected or amended. | inside its proposal |
| **Proof** | A deterministic check that an intent holds in practice. Once it passes, it belongs to the use case as a regression test. | inside its proposal, then inside its use case |

An application is its list of use cases. Every change to the repository starts as a proposal.

```
                      ┌──────────── .lastro/usecases/ (the application, with its proofs) ───────────┐
                      │                                                                            │
prose ─▶ PROPOSAL ─ extract ─▶ INTENTS (add / modify / remove a use case) ─▶ review                │
                                                                              │                    │
                                                approved or amended intents   ▼                    │
                                                                    derive ─▶ PROOFS (pending)      │
                                                                              │                    │
                                              code (any agent or person) ─▶ prove ◀── regression ──┘
                                                                              │   (every use case's proofs)
                                                       all proofs pass        ▼
                                                                 apply ─▶ proofs join their USE CASES,
                                                                          descriptions synced, proposal applied
```

## Ids, slugs and files

- Use cases are numbered `UC-001`, `UC-002`, ... and proposals `P-001`, `P-002`, ...: the next free number in the
  folder. A number is never reused, even after a use case is removed.
- Intents and proofs are numbered inside their proposal, so their ids carry their origin: `P-007.I-03` is the
  third intent of proposal 7 and `P-007.PF-05` the fifth proof derived for it. A proof keeps its id after it
  moves to its use case, so every regression test points back to the proposal and the intent it came from.
- Slugs are kebab-case and stable; the file name is `<id>-<slug>.json` (`UC-012-derive-proof-plan.json`). A
  rename changes `name`, never the slug or the id.

## Use case

```ts
interface UseCase {
  id: string;                  // "UC-012"
  slug: string;                // "derive-proof-plan"
  name: string;
  description: string;         // the complete current behavior, as the code implements it
  proofs: Proof[];             // the proofs that passed, kept as regression tests (status "passed")
  history: string[];           // ids of the applied proposals that added or changed it
}
```

The use cases are the baseline. Their descriptions reflect the code, and their proofs show it: a proof only
joins a use case after it passed against the code.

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
  baseline: string;            // sha256 over the canonical use cases (without proofs) the prose was read against
  intents: Intent[];
  useCases: UseCaseChange[];   // the resulting state of each touched use case
  decisions: DecisionCard[];
  threads: Thread[];           // review comments
  notPromised: string[];
  policy: ReviewPolicy;        // the policy it was reviewed under
  proofs: Proof[];             // derived from the approved intents; pending until they pass
  supersedes: string[];        // existing proofs the approved intents replace (computed from their `replaces`)
  hash?: string;               // set by approval
}

interface UseCaseChange {
  useCase: string;             // existing id for modify/remove; a newly reserved id for add
  slug: string;
  change: "add" | "modify" | "remove";
  name: string;
  before?: string;             // modify/remove: copied from the use case by the SDK, never by the LLM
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
  useCase: string;             // the use case it changes (reserved id for an add)
  provability: Provability;    // formal | empirical | beyond-proof
  beyondProofReason?: BeyondProofReason;
  source: SourceSpan;          // the quote in the prose that motivates it
  replaces: ProofReplacement[]; // existing proofs of the use case this change breaks on purpose
  status: "proposed" | "approved" | "amended" | "rejected";
  approvals: string[];
  reviewNote?: string;
  originalDescription?: string; // kept on amend
}

interface ProofReplacement {
  proof: string;               // id of an existing proof of the intent's use case, "P-003.PF-02"
  reason: string;              // why the new behavior breaks it, in plain words
}
```

An intent is what the LLM understood from the prose, so it is not deterministic: two extractions of the same prose
can differ. That is why intents are reviewed and proofs are not written from the prose directly. Each intent changes
exactly one use case, and several intents may change the same one; the SDK combines them into that use case's
`after`. Deterministic checks on every extraction:

- Quotes are anchored in the prose, as today.
- A `modify` or `remove` names an existing use case; an `add` reserves a new id and a new kebab-case slug.
- Every touched use case has exactly one `UseCaseChange`, with `after` for add and modify, listing at least one intent.
- Change kinds on one use case fit together (no `add` or `remove` mixed with a `modify`, no `remove` with anything),
  and two intents that contradict each other on one use case come back as a decision.

### Intents that change proven behavior

When an intent modifies or removes a use case that already has proofs, approving it can break some of those proofs
on purpose: the behavior they guarantee is the behavior being changed. The reviewer has to see that before approving,
not after the code is written. So the conflict is part of the intent itself:

- Extraction receives every touched use case with its proofs (name, description and the formal statement in
  readable notation) and lists, on each intent, the proofs the new behavior contradicts and why (`replaces`).
- For a `remove`, the SDK fills `replaces` with every proof of the use case; the LLM is not asked.
- The SDK checks that every replaced proof exists and belongs to the intent's use case; anything else rejects the
  extraction.
- Review shows each intent with what it replaces: "approving P-007.I-03 replaces P-003.PF-02 (orders over 100 were
  free of shipping; now the threshold is 150)", with the old proof's statement next to the new description.
  Approving the intent accepts the replacement. A reviewer who disagrees with the list amends the intent, which
  needs approval again like any amendment.
- The proposal's `supersedes` is the union of `replaces` over the approved and amended intents. Nothing else
  can retire a proof: derivation never adds to it (see below), and a rejected intent replaces nothing.

`kind` goes away: `preserve` is what every untouched use case already is, and `behavior`, `invariant` and
`non-functional` move into the use case's description.

## Proof

```ts
interface Proof {
  id: string;                  // "P-007.PF-05"
  slug: string;
  name: string;
  description: string;         // what it checks, in plain words
  intent: string;              // "P-007.I-03"
  replaces?: string[];         // the superseded proofs it takes the place of
  useCase: string;             // "UC-012"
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

- A `remove` intent always gets a proof that the old behavior no longer happens, written from the use case's
  `before`. When the model cannot express it, derivation returns a decision for the reviewer, and the proposal
  cannot be applied while it is open.
- Each new proof that takes the place of a replaced proof says so (`replaces` on the proof), so the receipt can
  show the old guarantee next to the new one.
- If derivation finds that the approved behavior breaks an existing proof that no approved intent replaces, it does
  not retire it: it returns a decision, and the intent goes back to review with the proof added to its `replaces`.
- A superseded proof is skipped by the regression run of this proposal and removed at apply. Any other existing
  proof that fails is a regression, on a touched use case or not.
- A superseded proof that still passes against the new code is noted in the receipt: the behavior the intent meant
  to change may not have changed.

## The flow

1. **Propose.** `propose(prose, { submittedBy })` creates `P-<n>` in `.lastro/proposals/` and extracts its intents
   against the current use cases and their proofs (AI step "extract"), each intent listing the proofs it would
   replace. Status `open`.
2. **Review.** Reviewers approve, amend or reject each intent, seeing the proofs it replaces, comment in threads,
   and answer decisions.
   Rejecting or amending an intent marks its use case's `after` stale. The reviewer either writes the new `after`
   by hand or has the LLM recombine it from the remaining intents (part of the extract step, through the same LLM or
   handoff, optionally with the reviewer's instructions); either way the use case's intents need review again.
3. **Approve.** The proposal is approved when every intent is approved, amended or rejected, and every decision and
   thread is resolved, under the policy in `.lastro/config.json`. The approval hash binds the baseline: if the use
   cases changed since extraction, the approval is stale and the prose must be extracted again. Status `approved`.
4. **Derive.** `derive(proposal)` writes pending proofs for the approved and amended intents only (AI step
   "derive"); `supersedes` is already fixed by the review. The approved intents and the resulting use cases are the brief for whoever
   implements the change; there is no separate brief. Status `proving`.
5. **Implement.** Any agent or person writes the code. Lastro never does.
6. **Prove.** `prove(proposal)` runs the proposal's proofs and the proofs of every use case (except the superseded
   ones) against the code. Failures go back to the implementer through `feedback`; a failing use-case proof is a
   regression. When everything passes, status `proved`.
7. **Apply.** `apply(proposal)` runs only when every proof passes. It writes each `UseCaseChange` (adds the file,
   replaces the description and name, or deletes the file of a removed use case), moves each proof to its use case
   as a regression test, removes the superseded proofs, appends the proposal id to `history`, and records the new
   baseline hash in the receipt. Status `applied`.

Changing an approved intent (amend, reject, a new extraction) withdraws the approval, so derive and apply refuse
until it is approved again.

## Reviewing intents like a pull request

Intents replace code as what a developer reviews. Reviewing a proposal should feel like reviewing a pull request:
the prose is the description, each touched use case is a changed file, and each intent is a change in it that gets
resolved like a review comment.

| Pull request today | Proposal in Lastro |
|---|---|
| Author opens a PR with a description | Someone submits prose; extraction turns it into intents. The extractor (the LLM) is the author of the intents, and the person who wrote the prose is recorded as the submitter. |
| Diff per file | Diff per use case: before and after, with the intents that produce it, the proofs each intent replaces, and later the proofs it gains. |
| Line comment, starting a thread | A comment on one intent, one proof or the prose, starting a thread. Threads are resolved by the commenter or the submitter. |
| Suggested change | An amended intent, which recombines the use case's `after`. |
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
  usecases/<id>-<slug>.json           the application: one file per use case, with its regression proofs
  proposals/<id>-<slug>.md            the proposal's prose, written by a person or by an agent through the plugin
  proposals/<id>-<slug>.json          one file per proposal: prose, intents, review, proofs
  proposals/<id>-<slug>.receipt.md    the proposal's last receipt
  llm/                                handoff requests and answers
```

`intents.json`, `spec.json` and `proof.json` go away: their content now lives in the proposal. The agent plugin
(`plugins/lastro`) and the live board (`plugins/lastro-board`) follow: the gate, the review skill, the stop hook and
both boards read the current proposal and the use cases instead of those files, and an agent's plan is saved as the
prose of a new proposal. `apply` rewrites
`.lastro/usecases/`. No framework file is written outside the workspace folder.

## CLI

```
lastro propose <prose-file> [--section <heading>] [--as <submitter>]   create a proposal and extract its intents
lastro status [<proposal>]                                             proposals, or one proposal's pending items
lastro review <proposal> --as <name> approve|amend|reject|answer|comment|resolve ...
lastro derive <proposal>                                               write its pending proofs
lastro prove <proposal> --subject ...                                  its proofs plus every use case's proofs
lastro feedback <proposal>                                             failures for the implementer
lastro apply <proposal>                                                attach the proofs and sync the use cases
lastro regress                                                         run every use case's proofs alone
```

The receipt gains the use-case diff (each use case added, modified with before and after, or removed, with its
intents), the proofs each use case gains or loses, and a line for each regression.

## Decisions

Answered by Iury on 2026-11-11:

1. **Several intents on one use case:** allowed; the SDK combines them into the use case's `after` and returns
   conflicts as decisions.
2. **Proving a removal:** always a proof that the old behavior is gone; when the model cannot express it, a decision.
3. **When to apply:** only after every proof passes.
4. **Where proofs live:** with their use case, as regression tests; every change re-runs all of them.
5. **Approval scope:** per intent; only non-rejected intents go forward.
6. **Who is the author:** the LLM that extracted the intents; the person who wrote the prose is a reviewer, and
   whether their approval counts is a per-repository policy (by default it does).
7. **The review policy** (number of reviewers and the submitter rule) lives in `.lastro/config.json`.
8. **The entities** are use case, proposal, intent and proof, each with id, slug, name and description; use cases
   live in `.lastro/usecases/<id>-<slug>.json` with their proofs, and every change starts as a proposal.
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

The use cases already in `.lastro/usecases/` start with no proofs. Until a use case has proofs, verification reports
it as unproved rather than failing; giving them proofs is a separate proposal.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-store-use-cases-and-proposals` (approved): Each use case lives in .lastro/usecases/<id>-<slug>.json with id, slug, name, description, its proofs and the history of proposals that changed it.
- **I-02** add `F-store-use-cases-and-proposals` (approved): Each proposal lives in .lastro/proposals/<id>-<slug>.json with its prose, intents, review, proofs and status.
- **I-03** add `F-store-use-cases-and-proposals` (approved): Use cases are numbered UC-001... and proposals P-001... with the next free number, never reused; intents and proofs are numbered inside their proposal (P-007.I-03, P-007.PF-05) and keep that id forever.
- **I-04** add `F-store-use-cases-and-proposals` (approved): Slugs are kebab-case and never change; a rename changes only the name.
- **I-05** add `F-store-use-cases-and-proposals` (approved): The workspace no longer writes intents.json, spec.json and proof.json; their content lives in the proposal.
- **I-06** modify `F-extract-intents` (approved): propose(prose, { submittedBy }) creates the next proposal file and extracts its intents against the current use cases, with status open.
- **I-07** modify `F-extract-intents` (approved): Each intent has id, slug, name and a natural-language description of the addition, removal or change of exactly one use case, and its provability (formal, empirical or beyond-proof with a reason); the old kind (behavior, invariant, preserve, non-functional) goes away.
- **I-08** modify `F-extract-intents` (approved): Extraction returns, for each touched use case, the combined after description; the SDK copies before from the use case, never the LLM.
- **I-09** modify `F-extract-intents` (approved): Extraction receives every touched use case with its proofs and lists on each intent the existing proofs its new behavior contradicts, with a reason.
- **I-10** modify `F-extract-intents` (approved): For a remove, the SDK fills replaces with every proof of the use case without asking the LLM.
- **I-11** modify `F-extract-intents` (approved): The proposal records the baseline, a sha256 over the canonical use cases without their proofs, and who submitted the prose.
- **I-12** modify `F-anchor-intents-to-prose` (approved): Extraction is rejected when a modify or remove names an unknown use case, an add does not reserve a new id and kebab-case slug, an add or modify has no after, or a touched use case does not have exactly one change listing at least one intent.
- **I-13** modify `F-anchor-intents-to-prose` (approved): Extraction is rejected when an intent replaces a proof that does not exist or belongs to another use case.
- **I-14** modify `F-raise-ambiguity-as-decisions` (approved): Change kinds that do not fit together on one use case, and intents that contradict each other on one use case, come back as decisions.
- **I-15** modify `F-review-intents` (approved): Rejecting or amending an intent marks its use case's after stale; the reviewer writes the new after by hand or has the LLM recombine it from the remaining intents through the extract step, and that use case's intents need review again.
- **I-16** modify `F-review-intents` (approved): Review shows each intent with the proofs it replaces, their statements and reasons; approving the intent accepts the replacement and a reviewer who disagrees amends the list.
- **I-17** add `F-comment-on-intents` (approved): Reviewers comment on an intent, a proof or the prose, starting a thread resolved by the commenter or the submitter.
- **I-18** add `F-comment-on-intents` (approved): Open threads, like unresolved intents and unanswered decisions, block approval.
- **I-19** add `F-track-proposal-status` (approved): A proposal moves through open, changes-requested, approved, proving, proved, applied and closed.
- **I-20** modify `F-enforce-approval-policy` (approved): The review policy is read from the review block of .lastro/config.json (approvals default 1, submitterCanApprove default true); the legacy requiredApprovals key is still read.
- **I-21** modify `F-enforce-approval-policy` (approved): The LLM is the author of the intents and the submitter is a reviewer whose approvals count unless submitterCanApprove is false.
- **I-22** modify `F-enforce-approval-policy` (approved): A proposal records the policy it was reviewed under, so a later config change never flips its approval.
- **I-23** modify `F-approve-reviewed-intents` (approved): A proposal is approved when every intent is approved, amended or rejected and every decision and thread is resolved.
- **I-24** modify `F-approve-reviewed-intents` (approved): The approval hash binds the baseline; if the use cases changed since extraction, the approval is stale and the prose must be extracted again.
- **I-25** modify `F-carry-review-on-re-extraction` (approved): Re-extraction carries a review by change, use case and description, ignoring case and spacing; intents that changed lose their approvals.
- **I-26** modify `F-derive-proof-plan` (approved): derive(proposal) writes pending proofs, each a clause or a scenario tied to one approved or amended intent and its use case, naming its model and subject.
- **I-27** modify `F-derive-proof-plan` (approved): Every remove intent gets a proof that the old behavior no longer happens, or a decision when the model cannot express it.
- **I-28** modify `F-derive-proof-plan` (approved): Derivation never retires a proof: supersedes is the union of replaces over approved and amended intents, and a broken proof that no approved intent replaces comes back as a decision sending the intent back to review.
- **I-29** modify `F-derive-proof-plan` (approved): Each new proof that takes the place of a replaced proof lists it, so the old guarantee can be shown next to the new one.
- **I-30** add `F-keep-proofs-in-use-cases` (approved): prove(proposal) runs the proposal's proofs and the proofs of every use case except the superseded ones; a failing use-case proof is a regression.
- **I-31** add `F-keep-proofs-in-use-cases` (approved): lastro regress runs every use case's proofs alone.
- **I-32** add `F-keep-proofs-in-use-cases` (approved): A use case with no proofs yet is reported as unproved rather than failing.
- **I-33** add `F-keep-proofs-in-use-cases` (approved): A superseded proof that still passes against the new code is noted in the receipt, since the behavior may not have changed.
- **I-34** add `F-apply-proposal` (approved): apply(proposal) refuses unless the proposal is approved and every proof, new and regression, passes.
- **I-35** add `F-apply-proposal` (approved): apply moves each proof to its use case as a regression test, removes superseded proofs and appends the proposal id to history.
- **I-36** add `F-apply-proposal` (approved): apply writes each resulting use case: adds the file, replaces description and name, or deletes the file of a removed use case, and records the new baseline in the receipt.
- **I-37** modify `F-render-receipt` (approved): The receipt shows each use case added, modified (before and after) or removed with its intents, each replaced proof next to the proofs that take its place, each regression, and each replaced proof that still passes.
- **I-38** modify `F-run-pipeline-from-cli` (approved): The CLIs offer propose, status, review (approve, amend, reject, answer, comment, resolve), derive, prove, feedback, apply and regress, each taking a proposal.
- **I-39** modify `F-share-workspace-across-sdks` (approved): The TypeScript, .NET and Go CLIs read and write the same usecases/ and proposals/ files.
- **I-40** modify `F-gate-agent-edits-on-review` (approved): The plugin's gate allows source edits only while the current proposal is approved, its proofs are derived and its last run has not passed, and tells the agent to write prose and run lastro propose otherwise.
- **I-41** modify `F-review-intents-like-a-pull-request` (approved): The propose skill writes the prose as a proposal, runs lastro propose, asks the user each decision and each intent with the proofs it replaces, and runs lastro derive once the proposal is approved.
- **I-42** modify `F-prove-when-the-agent-stops` (approved): The stop hook proves the current proposal with the regression run and hands failures and regressions back to the agent.
- **I-43** modify `F-show-proof-progress-board` (approved): The progress board shows the current proposal's stages, its proofs, the proofs its intents replace and any regressions.
- **I-44** modify `F-show-live-board-in-claude-code` (approved): The live board reads the current proposal and the use cases instead of intents.json, spec.json and proof.json.
- **I-45** modify `F-capture-plan-as-proposal` (approved): An agent's approved plan is saved as the prose of a new proposal (.lastro/proposals/<id>-<slug>.md) and the agent is told to run lastro propose on it.
- **I-46** modify `F-use-sdk-in-typescript-dotnet-go` (approved): The TypeScript, .NET and Go SDKs implement the four entities and the flow with matching hashes, checked by the cross-check tests.
- **I-47** modify `F-explore-in-sandbox` (approved): The sandbox shows the example as a proposal: intents grouped by use case with a before and after diff, proofs and regressions.

## Applied

- add `F-store-use-cases-and-proposals`
- modify `F-extract-intents`
- modify `F-anchor-intents-to-prose`
- modify `F-raise-ambiguity-as-decisions`
- modify `F-review-intents`
- add `F-comment-on-intents`
- add `F-track-proposal-status`
- modify `F-enforce-approval-policy`
- modify `F-approve-reviewed-intents`
- modify `F-carry-review-on-re-extraction`
- modify `F-derive-proof-plan`
- add `F-keep-proofs-in-use-cases`
- add `F-apply-proposal`
- modify `F-render-receipt`
- modify `F-run-pipeline-from-cli`
- modify `F-share-workspace-across-sdks`
- modify `F-gate-agent-edits-on-review`
- modify `F-review-intents-like-a-pull-request`
- modify `F-prove-when-the-agent-stops`
- modify `F-show-proof-progress-board`
- modify `F-show-live-board-in-claude-code`
- modify `F-capture-plan-as-proposal`
- modify `F-use-sdk-in-typescript-dotnet-go`
- modify `F-explore-in-sandbox`

Proofs:

- `P-next-id-above-every-id.F-store-use-cases-and-proposals`
- `P-next-id-is-the-next-free.F-store-use-cases-and-proposals`
- `P-slugs-are-kebab-case.F-store-use-cases-and-proposals`
- `P-before-copied-from-use-case.F-extract-intents`
- `P-remove-replaces-every-proof.F-extract-intents`
- `P-use-case-must-fit-the-change.F-anchor-intents-to-prose`
- `P-replaced-proof-must-be-the-use-cases.F-anchor-intents-to-prose`
- `P-amend-or-reject-stales-after.F-review-intents`
- `P-thread-resolved-by-commenter-or-submitter.F-comment-on-intents`
- `P-open-thread-blocks-approval.F-comment-on-intents`
- `P-counted-approvals.F-enforce-approval-policy`
- `P-ready-when-everything-is-resolved.F-approve-reviewed-intents`
- `P-policy-from-config.F-enforce-approval-policy`
- `P-recorded-policy-decides.F-enforce-approval-policy`
- `P-status-lifecycle.F-track-proposal-status`
- `P-approval-bound-to-baseline.F-approve-reviewed-intents`
- `P-review-carried-by-change-use-case-description.F-carry-review-on-re-extraction`
- `P-supersedes-is-union-of-forward-replaces.F-derive-proof-plan`
- `P-prove-runs-regression.F-keep-proofs-in-use-cases`
- `P-regress-runs-every-proof.F-keep-proofs-in-use-cases`
- `P-no-proofs-is-unproved.F-keep-proofs-in-use-cases`
- `P-superseded-still-passing-noted.F-keep-proofs-in-use-cases`
- `P-apply-refuses-unless-proved.F-apply-proposal`
- `P-apply-moves-proofs-and-history.F-apply-proposal`
- `P-apply-writes-or-removes-use-cases.F-apply-proposal`
- `P-gate-allows-edits-while-implementing.F-gate-agent-edits-on-review`
