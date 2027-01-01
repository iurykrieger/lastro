# Iterate freely on a draft, and amend the same proposal until its pull requests merge

Two things get in the way of working with an agent today. While the user is still brainstorming, the agent already
writes a proposal and opens it for review, and every iteration of the idea opens the review again and waits for the
user. And once a proposal's proofs pass, the next change is always a new proposal, even when it only adjusts the work of
a pull request that has not merged yet, so one piece of work ends up spread over several proposals.

After this change a proposal has a draft phase, where the idea is iterated without any review, and it stays open to
amendments for as long as its pull requests are not merged, keeping one revision history.

## Drafts: iterate without review

A proposal starts as a draft when the agent saves the idea being discussed: `lastro draft <prose-file>` records the prose
as a proposal with status `draft`, with the slug taken from its first heading, and no intents. Running it
again on the same file updates the draft's prose. A draft is never extracted, never reviewed and never opened for
review: the plugin does not start the review UI for it and does not tell the agent to wait for the user. The agent keeps
iterating with the user in the conversation and only updates the draft's prose.

A draft becomes ready for review when a formal plan exists: the user accepts a plan (Claude Code's plan mode, or the user
saying the plan is settled), or the agent must write code. Then the agent runs `lastro propose` on the draft's prose
file, which extracts its intents and moves it to `open`, and from then on the review goes as it does today: the plugin
opens the review UI and the agent waits.

A plan accepted in Claude Code's plan mode is saved as a draft (not as a bare prose file), and the agent is told to
rewrite it as behavior and run `lastro propose` on it. The rules the plugin gives the agent at the start of a session say
that while the user is brainstorming the agent iterates freely, keeps at most a draft, does not open a review and does not
wait for one; and that a reviewable proposal is created only once the plan is formal or code must be written. Source
edits stay gated as they are: a draft does not let the agent edit code.

## A proposal stays mutable until its pull requests merge

A proposal links the pull requests that carry its work: one pull request, or an ordered stack of them.
`lastro link <P> <url>...` adds pull requests to the proposal in order, and each link has a state, `open`, `merged` or
`closed` (`lastro link <P> <url> --state merged`). The plugin, when the `gh` command is installed and signed in, refreshes
the state of every linked pull request of the current proposal at the start of a session and before it decides whether a
source edit is a new change. The SDKs never call a code host themselves.

A proposal is sealed once it has at least one linked pull request and none of them is still open, with at least one
merged. Until it is sealed, a proposal that is not closed stays mutable: a further change to the same work amends that
proposal instead of creating a new one. The agent edits the proposal's prose file, `docs/proposals/P-<slug>.md`, and
runs `lastro propose` on it again. When the source edit gate finds the current proposal's proofs all passing and the
proposal not sealed, it tells the agent to amend that proposal; only a sealed proposal makes the next change a new
proposal. A sealed proposal can no longer be extracted again.

Amending a proposal that was already applied first takes its apply back: the features it modified or removed get their
previous descriptions again, the features it added are removed, and its id leaves their history. Then it is extracted
again, keeps the review of every intent whose meaning did not change, as today, and goes back through review,
derivation, proving and apply.

## Revisions

From the moment a proposal leaves draft, every extraction of it is a revision, numbered from 1. A revision records when
it was made, who submitted it, its prose, and which intents it added, changed and removed compared with the revision
before it. The proposal keeps every revision. `lastro status <P>` shows the proposal's current revision, the intents the
last revision changed, and its linked pull requests with their states, and the receipt names the revision it proved and
the pull requests.

## The review UI shows the lifecycle

The proposals list shows a draft as "Draft, iterating", apart from proposals waiting for review, and its stage filter has
a draft stage. A draft's page shows its prose and says it is not ready for review yet, with no approve, amend, reject or
answer actions.

A proposal's page shows its current revision and a revisions panel: each revision with its date, its submitter and the
intents it added, changed and removed, and the prose of any two revisions side by side with the words added and removed
marked. The intents the latest revision added or changed are marked as new in this revision. The page also lists the
proposal's pull requests in stack order, each linking to its page with its state, and says whether the proposal is still
mutable or sealed.

## The three SDKs, the docs and the tests

The draft status, `lastro draft`, `lastro link`, sealing, taking back an apply and the revisions are the same in the
TypeScript, Go and .NET SDKs, with the same files and hashes. The docs describe drafts, linking pull requests and
revisions. The plugin's tests check, through the real CLI, that a draft never opens the review UI, that `lastro propose`
on a draft does, that a passing proposal with an open pull request makes the next edit an amendment and a sealed one a
new proposal. The review app's Playwright tests on the fixture workspace check the draft label and page, the revisions
panel and its prose comparison, and the pull request list.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P50

## Intents

- **I1** add `draft-a-proposal` (approved): lastro draft <prose-file> records the prose as a proposal with status draft, the slug from its first heading, and no intents, decisions or proofs; running it again on the same file updates the draft's prose and nothing else. The same in the TypeScript, Go and .NET CLIs.
- **I2** add `draft-a-proposal` (approved): A draft has no extraction and accepts no review action (approve, amend, reject, answer); the plugin never starts the review UI for it and never tells the agent to wait for the user while it is a draft.
- **I3** add `draft-a-proposal` (approved): lastro propose on a draft's prose file extracts its intents under the draft's id and slug and moves it from draft to open; from then on the review goes as it does today, the plugin opening the review UI and the agent waiting.
- **I4** modify `review-intents-like-a-pull-request` (approved): The PostToolUse hook starts lastro ui and tells the agent to open it and wait only for a proposal that is not a draft and has something new waiting for review; after lastro draft it starts nothing and adds no instruction to wait.
- **I5** modify `gate-agent-edits-on-review` (approved): The rules SessionStart gives the agent say that while the user is brainstorming the agent iterates freely, keeps at most a draft (lastro draft), opens no review and waits for none, and creates a reviewable proposal (lastro propose) only once the plan is formal (accepted in plan mode or settled by the user) or code must be written.
- **I6** modify `gate-agent-edits-on-review` (approved): A proposal in draft counts as no approved proposal for the gate: source edits are denied as they are today until a proposal is approved and its proofs derived.
- **I7** modify `capture-plan-as-proposal` (approved): When Claude Code leaves plan mode, the plan is recorded as a draft proposal (status draft, next id, slug from its first heading) instead of a bare prose file, and the agent is told to rewrite it as behavior and run lastro propose on it before editing source.
- **I8** add `link-pull-requests` (approved): lastro link <P> <url>... appends pull requests to the proposal in the order given (a stack), each with a state open, merged or closed (open by default; --state sets it, also on a pull request already linked, which keeps its place). The same in the three CLIs.
- **I9** add `link-pull-requests` (approved): When the gh command is installed and signed in, the plugin reads the state of every pull request linked to the current proposal at the start of a session and before it decides whether a source edit is a new change, and records it with lastro link --state; without gh it keeps the recorded states. The SDKs never call a code host.
- **I10** add `amend-proposal-until-merged` (approved): A proposal is sealed exactly when it has at least one linked pull request, none of them is open, and at least one is merged. A proposal with no pull request, with an open one, or whose pull requests were all closed unmerged is not sealed.
- **I11** add `amend-proposal-until-merged` (approved): A proposal that is not closed and not sealed stays mutable: the agent amends it by editing docs/proposals/P-<slug>.md and running lastro propose on it again, which re-extracts it under the same id. A sealed proposal refuses a new extraction.
- **I12** modify `gate-agent-edits-on-review` (approved): When every proof of the current proposal passes and the proposal is not sealed, the gate denies the next source edit and tells the agent to amend that proposal (edit its prose and run lastro propose on it again); only when it is sealed does it tell the agent to write a new proposal.
- **I13** add `amend-proposal-until-merged` (approved): Before re-extracting an applied proposal, lastro propose restores the features it modified or removed to their previous descriptions (the before it recorded), deletes the features it added, removes its id from their history and returns it to review; review carries over as for any re-extraction, and it goes through derivation, proving and apply again.
- **I14** add `record-proposal-revisions` (approved): Each extraction of a proposal that left draft appends a revision numbered from 1, with its time, its submitter, its prose and the intents it added, changed and removed compared with the previous revision; earlier revisions are never dropped. The same files and hashes in the three SDKs.
- **I15** modify `track-proposal-status` (approved): A proposal's status is draft from lastro draft until lastro propose extracts it; then the existing lifecycle applies. A draft is not counted as pending review.
- **I16** modify `track-proposal-status` (approved): lastro status <P> shows the proposal's current revision, the intents its last revision added, changed or removed, its linked pull requests with their states, and whether it is sealed.
- **I17** modify `render-receipt` (approved): The receipt states the revision number its proofs ran on and lists the linked pull requests in stack order with their states.
- **I18** modify `run-pipeline-from-cli` (approved): The three CLIs add draft <prose-file> and link <proposal> <url>... [--state open|merged|closed] to their commands, each printing one JSON object with the usual exit codes.
- **I19** modify `find-proposals-and-features` (approved): The review app's proposals list labels a draft "Draft, iterating" instead of a review stage, and the stage filter gains a draft choice with its count.
- **I20** add `show-proposal-lifecycle` (approved): A draft's page in the review app shows its prose and says it is not ready for review yet, with no approve, amend, reject or answer action.
- **I21** add `show-proposal-lifecycle` (approved): A proposal's page shows its current revision and a revisions panel listing each revision with its date, submitter and the intents it added, changed and removed; choosing any two revisions shows their prose side by side with the added and removed words marked; the intents the latest revision added or changed are marked as new in this revision.
- **I22** add `show-proposal-lifecycle` (approved): A proposal's page lists its linked pull requests in stack order, each linking to its page with its state, and says whether the proposal is still mutable or sealed.

## Applied

- add `draft-a-proposal`
- modify `review-intents-like-a-pull-request`
- modify `gate-agent-edits-on-review`
- modify `capture-plan-as-proposal`
- add `link-pull-requests`
- add `amend-proposal-until-merged`
- add `record-proposal-revisions`
- modify `track-proposal-status`
- modify `render-receipt`
- modify `run-pipeline-from-cli`
- modify `find-proposals-and-features`
- add `show-proposal-lifecycle`

Proofs:

- `draft-records-prose-only`
- `draft-refuses-review`
- `draft-opens-no-review-ui`
- `propose-opens-the-draft`
- `ui-only-for-ready-proposals`
- `session-rule-iterate-freely`
- `session-rule-at-most-a-draft`
- `session-rule-no-review-no-wait`
- `session-rule-propose-when-formal`
- `draft-keeps-code-gated`
- `passed-unsealed-asks-amend`
- `plan-becomes-draft`
- `other-tools-no-draft`
- `link-keeps-stack-and-states`
- `gh-pr-create-links`
- `sealed-exactly-when`
- `unsealed-amends-same-id`
- `sealed-refuses-extraction`
- `amending-applied-takes-back`
- `not-applied-restores-nothing`
- `revision-records-the-delta`
- `draft-status-not-pending`
- `status-shows-revision-and-prs`
- `receipt-revision-and-prs`
- `draft-and-link-commands`
- `draft-stage-and-label`
- `ui-test-draft-label-and-count`
- `ui-test-draft-page`
- `ui-test-revisions-panel`
- `ui-test-prose-compare`
- `ui-test-new-in-revision`
- `ui-test-pull-requests`
