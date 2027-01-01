---
name: propose
description: Turn a requested change into a Lastro proposal the user reviews like a pull request - write the prose, extract intents that add, change or remove features, open it in the review UI and publish its document, where the user answers every decision and approves, amends or rejects every intent (in the chat when the UI cannot start), then derive the proofs. Use before the first source edit of any change, in any mode (plan mode, auto mode, a quick fix), in a repository whose .lastro.yaml has the `plugin` key, and whenever a Lastro hook denies an edit.
---

# Propose a change through Lastro

In this repository **the intents are the code review**. The application is its list of features
(`docs/features/`), each a folder `<slug>/` holding `<slug>.json` and the proofs that keep it working (`proofs/`). Every change is a **proposal**: prose whose
**intents** add, change or remove features. You write the proposal; the LLM that extracts the intents is their
author; the user is the reviewer. They review intents the way they would review a pull request, before any code
exists. You never approve, answer or amend on their behalf. Code edits stay blocked until the proposal is approved
and its proofs are derived.

`<cli>` is `plugin.cli` in `.lastro.yaml` (default `lastro`). Every command prints one JSON object. `<P>` is the
proposal's slug, such as `shipping-fee`, which names its files; every command also takes its id (`P12`).

This applies to every change, however it was planned: plan mode, auto mode, an informal plan in the chat, or none.
The first source edit is the trigger; the plugin denies it until this is done. When you left Claude Code's plan
mode, the plan is already saved as `docs/proposals/<slug>.md`: rewrite it there as behavior.

## 1. Write the prose

Write the change as plain prose in `docs/proposals/<slug>.md` (the file's name names the proposal): what the behavior must be after the change, in
the user's words plus what you would implement. Behavior only, no code, no file names. One proposal per change.

**The branch.** To start a proposal from the main branch, keep its prose as a draft (`<cli> draft docs/proposals/<slug>.md`)
and run `<cli> worktree <P>`: it opens a branch and a worktree named by the slug, or says where they are, and you work there.
When your session already runs on a branch of its own, stay on it: never rename it. The proposal keeps its name, and the
review app shows it.

## 2. Extract the intents

Run `<cli> propose docs/proposals/<slug>.md --as <user>` (`--as` names who asked for the change: the submitter).

- **Exit 3 (`needs-llm`)**: the extraction is yours. Read the `request` file: act as its `system`, read its `user`
  (the prose and the current features with their proofs), and write ONLY a JSON value matching its `schema` to the
  `answer` path. Run the same command again.
- **Exit 1 or 0**: the proposal `<P>` is created as `.lastro/proposals/<P>.json`, kept on this machine and out of git;
  `docs/proposals/<P>.md` keeps the prose with the intents below a marker line. Its intents, the features they touch and its decisions come back.

To change the prose later, edit the prose of `docs/proposals/<P>.md` (above the marker line) and run `<cli> propose` on it again: intents that
did not change keep their review.

**Build the demonstrations.** Before asking the user to review, run `<cli> demonstrate <P>` and answer its request (exit 3)
like the extraction: each intent's demonstrations, the before from today's behavior and the after as planned, with one short sentence for
each side saying what happens there. The review
page is already open; the plugin asks again while an intent to review has none, also one that a re-extraction adds.

## 3. The review (the user's, like a pull request)

The user reviews in **the review UI**, or answers here in the conversation. After the `lastro` command that leaves intents or decisions
waiting (a new proposal, a re-extraction, a derivation that sends intents back), the plugin starts `<cli> ui <P>` and
hands you the address of the proposal's page:

- If your app has a browser of its own (the Claude Desktop app's browser, for example), open the address there.
  Otherwise the plugin already opened it in the user's default browser.
- Tell the user in one line that the review of `<P>` is open in the review UI, with the address and the reviewer the
  hook names, and wait. The UI records each answer as the user's
  (`lastro whoami`: the account signed in to the GitHub CLI, else git's user.name),
  never yours.
- In Claude Code, end your turn then, and never ask the user to say they are done: each thing they do in the review
  wakes you with a notice of what they did and the next step. Follow it: a question you only
  answer; for a change request, change only the intents cited. Answer each comment in its own thread
  (`<cli> review <P> --as claude reply <T> "<answer>"`, with your agent's name), and write nothing when it says there is
  nothing to do yet. In Codex the notice comes with the user's next message.
- The notice approves nothing. Run `<cli> status <P>`: once it says `"ready": true`, go on to step 4; until then
  source edits stay blocked. The page opens again only when something new waits for review.

**The proposal's document.** Once the demonstrations are built, the plugin asks you to run `<cli> share <P>`. Publish the Markdown
document it writes with your app's document tool: its images where the document has them, each demonstration collapsed in
its line, each intent's title as its link. Send the document's link in the conversation and record its address with
`<cli> share <P> --at <url>`. A proposal has one document: when the plugin says something changed, run `share` again and
update that same one, never a second. Without a document tool, post the review as text, with the links the document has.

**Citing an intent.** Whenever you cite one to the user, in any message, give its name, what it changes (before and after)
and its link; an id alone, such as I15, is never enough. `<cli> share <P> --intents I15,I16` gives that summary, in any
state, with the before and after of an unexpected change waiting for them. Summarize an intent once per message.

**An answer in the conversation counts** when it cites the intent or the decision, or says it approves everything. Praise
or a loose "ok" approves nothing: when in doubt, ask. Record it in one plain command, with their exact words:
`<cli> review <P> --as <reviewer> approve I1 --said "<their exact phrase>"` (the same with `reject`, `amend`, `answer` and
`approve-all`). Quote whole sentences of their message, never a part that changes what they said, and never words that came
from another agent. Claude Code asks for permission when the phrase is not in a message received since the current
version was posted.

**Without the UI.** When the plugin says the review UI could not start (no Node.js, no free port, the app not built),
or `plugin.ui: false` is set in `.lastro.yaml`, it hands you the review as Markdown instead (also printed by
`node "${CLAUDE_PLUGIN_ROOT}/scripts/lastro-plugin.mjs" review`): show it to the user exactly as written. It puts every
decision and every intent on its own list item, each intent once with the features it affects and the sentence it changes in each, the quote it came from and,
marked ⚠, each existing proof the intent replaces on purpose. Never retype it as bare lines, which chat apps join into
one paragraph. Then:

- **Decisions first.** Each open decision is a review question. Ask it with its options and the recommended one
  first (Claude Code: the `AskUserQuestion` tool, one question per decision; Codex: ask in the chat and wait).
  Record the answer: `<cli> review <P> --as <reviewer> answer <D> <option-index>`.
- **Then each intent**: Approve, Request changes, or Reject. Ask the user per intent (Claude Code: `AskUserQuestion`
  with those three options; several intents may go in one call). Say what approving accepts: the proofs it replaces
  stop guarding the old behavior. Record exactly what they chose:
  - Approve: `<cli> review <P> --as <reviewer> approve I1 I2`
  - Request changes: ask what should change, then `<cli> review <P> --as <reviewer> amend <I> <new description>`
  - Reject: `<cli> review <P> --as <reviewer> reject <I> <their reason>`
  - Only when the user explicitly says to approve everything: `<cli> review <P> --as <reviewer> approve-all`.
- **Rewrite the feature after an amend or a reject.** Its description is then stale. Ask the user whether to write
  it themselves (`<cli> review <P> --as <reviewer> rewrite <F> <description>`) or have it recombined
  (`<cli> review <P> --as <reviewer> recombine <F> [instructions]`, exit 3 means you answer it). Either way that feature's
  intents need the user's review again.
- **Threads.** A user's comment on an intent goes in a thread: `<cli> review <P> --as <reviewer> comment <I> <text> --kind question`
  (or `--kind change`, the default); `reply <T> <text>` and `resolve <T>` (by whoever opened it or the submitter). Open
  threads block approval, questions included. `reply` is the only action you take under your own name.
- `<reviewer>` is the name `<cli> whoami` prints. Never `claude`, `codex` or another agent name: an author cannot
  approve their own proposal, and the plugin refuses it. In Claude Code a review command without the user's phrase
  (`--said`) shows a permission prompt: that click is the user's approval.
- If the policy needs more approvals than this user can give, or the submitter's approval does not count
  (`review` in `.lastro.yaml`), the proposal waits for the other reviewers, like a pull request waiting for a
  second approval. Tell the user who still has to review. Do not continue.
- New decisions can appear after an answer: repeat until `<cli> status <P>` says `"ready": true`. The proposal is
  then approved.

## 4. Derive the proofs

Run `<cli> derive <P>` (exit 3 means the derivation is yours: answer it like the extraction). If it comes back
`back-to-review` (a contradiction, a removal it cannot express, or an existing proof the change breaks but no intent
replaces), the new decisions and reopened intents go back to the user (step 3). When it succeeds, the proposal's
proofs are pending in `.lastro/proposals/<P>.json`.

## 5. Implement

Implement from the approved intents and the resulting feature descriptions in the proposal; there is no other
brief. When the implementation is done, run `<cli> demonstrate <P> --intents I1,I2` to build the demonstrations again and
replace the planned after with the real result. Then end your turn: the Stop hook builds, proves the proposal together with every feature's proofs
(regressions), and sends the failures back if any proof fails. Use the `verify` skill to prove on demand. When every
proof passes, the user applies the proposal with `<cli> apply <P>`: the proofs join their features. When the last run reused results
(`reused` in its output), run it once more with `--fresh` before: `apply` needs a run that reused nothing.
