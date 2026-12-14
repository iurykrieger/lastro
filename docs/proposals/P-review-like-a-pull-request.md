# Review a proposal the way GitHub reviews a pull request, with demonstrations for every intent

The review app shows the same facts in several places: counts in the header, in the status card and in each intent
card, and every intent's text again next to its use case. A reviewer loses track of which sentence belongs to which
intent, and nothing shows how a change looks or behaves: no screenshots, no recordings, no diagrams of a new flow. The
proposal page is rebuilt on the layout developers already know from GitHub pull requests, reviewing intents instead of
code, and every intent carries demonstrations of what it changes. The design was agreed on the Claude Design canvas
"Lastro Review — intent review like a GitHub pull request" (2026-12-08).

## Words

The app says "feature" everywhere, never "use case". Feature and intent ids appear only as a small pill in the corner of
their card, not inside sentences or headings.

## The proposal page

The top bar shows a language switch (English, Português) and the signed-in reviewer's avatar, name and GitHub login.
Switching the language changes the app's own words; the text of intents, features and proofs stays in the language it
was written in.

Under the proposal's title, status and one line of who wants to change how many features with how many intents, the
page has four tabs like a pull request: Conversation, Changes, Proofs and Runs. Each tab has its own address,
so a link or a reload opens the same tab.

## Changes

A side menu lists the features the proposal changes. Selecting a feature shows its intents under it in the menu, each
with a dot for its status: green approved, red changes requested, amber waiting for the current reviewer. Above the
list, the menu shows how many intents the reviewer has reviewed out of all, and a "Finish your review" button.

Selecting a feature shows the feature itself: its whole text before and after, as a line diff, and under it one global
demonstration of the whole feature, composed from all its intents (a walkthrough for screens, a combined flow for
rules, the whole state machine for lifecycles). The global demonstration is the costliest to build, so it is made once
every intent's own demonstrations exist and made again when one of them changes. Selecting a changed line of the text
opens the intent behind it.

Selecting an intent shows only that intent: the sentence of the feature before and after, the words of the prose it
came from, its demonstrations and the review actions (Comment, Amend, Request changes, Approve, and Next intent, which
opens the following intent of the proposal). One intent is reviewed at a time.

## Demonstrations

A demonstration shows an intent's behavior before and after. An intent has as many as fit what it changes, more for a
complex intent, each in a tab named by its kind:

- Screenshot: the screen before and after, for a change to how a screen looks; at least this one for a layout change.
- Recording: a GIF or MP4 of the screen behaving today, and a rough motion mockup of the change, generated from the
  original layout, for a change to how part of a screen behaves.
- Flowchart: the rule before and after, for a business rule.
- Sequence: who talks to whom before and after, for a new dependency or an integration with another API.
- State machine: the states and transitions before and after, for a lifecycle.
- Data: the structure before and after, as JSON and as a schema table, for a change to stored or exchanged data.
- Examples: a table of inputs with the value before and after, for a change to specific values; it shows the rows that
  change and, on request, the edges around them.
- Terminal and API contract: what a command prints or an endpoint answers, before and after.

Each kind offers the views that fit it, as a small switch on the right of the tabs: side by side, a slider that
uncovers the after over the before, onion skin, after only, unified or changed rows only.

Every demonstration that can be explored opens in a viewer like a design canvas: drag to pan, zoom with buttons or
Ctrl and the wheel, double-click to fit, and maximize to the whole window (Esc closes it). The dotted background
follows the zoom.

Building a demonstration needs tools in the repository: reading the code, starting the app, a browser driver for
screenshots, a video encoder for recordings, a signed-in GitHub CLI, a staging address. When the AI could not build a
demonstration, its tab carries a warning and shows, in place of the picture, each step it tried with whether it worked,
what is missing, and three buttons: set up this demonstration, try again and skip. Setting up opens a panel listing the
demonstration tools of the repository, each with its status and which demonstrations use it, and a button to ask the
agent to set them up. The side menu shows how many demonstrations still need setup. The repository's demonstration
setup is kept in `.lastro/`.

## Proofs

The Proofs tab has the same layout as Changes: a side menu on the left and the selected item's details on the
right. In the menu the intents are the top-level items, and each intent lists its proofs under it, each with a dot for
its result: green passing, red failing, gray not run yet. An intent with no proofs yet says they are derived once it is
approved.

In the side menu the intent's name is a button: selecting it shows the intent's overview on the right, with its words, how
many of its proofs pass, fail and have not run and how many tests were generated for it, a table of every proof with
its kind, result and runs, and every generated test with the proof it comes from; selecting a proof opens that proof. Selecting a proof shows only that proof: its
name, a tag for its kind (Formal for a proof over every input of a finite domain, Sampled for one checked on generated
inputs of a domain too large to cover, Scenario for a Given/When/Then example, End-to-end for a test that drives the
app or the command line, Empirical for a check only running the code can make), one sentence in plain words of what
it guarantees, the intent and words it comes from, and its result in the last run: passing, failing or not run. Under
it come the proof's demonstrations: the payloads it was checked with, the domain it covers or the cases that were
generated, each input with the output expected and the output observed, failing cases first. The formal rule stays
folded under "The rule, as Lastro checks it". The tests generated for each intent (proofs, UI tests, unit tests,
command tests, each with its file) live here, not in the intent.

## Runs

The Runs tab shows the history of proof runs: each run with its time, how many proofs passed and failed, and a grid of
proofs by run that shows in which run each proof first passed and how many attempts it took. Selecting a failing proof
opens its troubleshooting: the smallest failing case, what was expected and what happened, the likely cause, its
history across runs and the log, with actions to run it again, open the brief and comment.

## Pull requests

Once the proposal is implemented, the Conversation tab's right sidebar lists the pull requests that implement it, under
the stage, as a stack in GitHub's stacked pull request pattern: the pull request that merges first at the bottom and each
pull request on top of the one it builds on, joined by a line, with no branch names. Each pull request shows its
number and title, which open its page on GitHub, the intents it implements (each opens that intent), and its checks:
passing, failing or pending, with how many checks passed and the proofs that failed or did not run. A count over the
stack says how many pull requests pass, fail and are pending. The list comes from the pull requests the proposal links;
with none linked, the section says no pull request implements the proposal yet.

## Tests

The review app's Playwright tests cover, on the fixture workspace: the four tabs and their addresses; the side menu,
feature view, line diff that opens an intent, and one intent at a time with Next intent; each demonstration kind and
its views; the viewer's zoom, pan, fit and maximize; a demonstration that could not be built, its steps and the setup
panel; the Proofs tab's menu of intents and proofs, a proof's kind tag, result and payloads; the Runs tab with a failing
proof's troubleshooting; the language switch and the reviewer's avatar;
the pull request stack and each pull request's checks; and no "use case" left in the app's words.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-review-a-proposal-like-a-pull-request` (approved): Every word the review app writes itself (titles, menus, tabs, buttons, filters, empty states and messages, in English and Portuguese) calls a use case a feature; none says "use case" or "caso de uso".
- **I-02** add `F-review-a-proposal-like-a-pull-request` (approved): Feature and intent ids are shown only as a small mono pill in the top corner of their card or menu row; headings and sentences show the name alone.
- **I-03** add `F-review-a-proposal-like-a-pull-request` (approved): The top bar of every page shows a language switch with English and Português, and the signed-in reviewer's avatar, name and GitHub login (or the name alone when there is no GitHub login).
- **I-04** add `F-review-a-proposal-like-a-pull-request` (approved): Switching the language translates the app's own words at once; the text of intents, features, decisions and proofs is shown as it was written, in whatever language that is.
- **I-05** add `F-review-a-proposal-like-a-pull-request` (approved): Under the proposal's title and status, one line says who wants to change how many features with how many intents ("Iury wants to change 3 features with 12 intents"), and the page has four tabs: Conversation, Changes, Proofs and Runs, each with its count. The counts are not repeated elsewhere on the page.
- **I-06** add `F-review-a-proposal-like-a-pull-request` (approved): Each tab has its own address (#/proposals/<id>/conversation, /features, /proofs, /runs, and /features/<feature>/<intent> for a selected feature or intent); opening an address shows that tab and selection, and selecting a tab or an item changes the address, so links, reloads and the back button keep them.
- **I-07** add `F-review-a-proposal-like-a-pull-request` (approved): The review app's Playwright tests, on the fixture workspace, open each tab by clicking and by address, reload, switch the language, check the reviewer's avatar and check that no page says "use case".
- **I-08** add `F-review-the-features-a-proposal-changes` (approved): Changes has a side menu listing the features the proposal changes; selecting a feature opens its intents under it, each with a dot for its status: red when changes are requested or it is rejected, else green when approved, else amber when it waits for the current reviewer, else gray.
- **I-09** add `F-review-the-features-a-proposal-changes` (approved): Above the list the menu shows how many of the proposal's intents the current reviewer has acted on (approved, amended, rejected or requested changes) out of all of them, and a "Finish your review" button that opens the Conversation tab, where the review card shows what still blocks approval.
- **I-10** add `F-review-the-features-a-proposal-changes` (approved): Selecting a feature shows its name and its whole description before and after the proposal as a line diff, one sentence per line, removed lines in red and added lines in green; a new feature shows only added lines and a removed one only removed lines.
- **I-11** add `F-review-the-features-a-proposal-changes` (approved): Each changed line of the feature's diff belongs to the intent that changed it; selecting the line opens that intent.
- **I-12** add `F-review-the-features-a-proposal-changes` (approved): Under the diff, the feature shows one demonstration of the whole feature, composed from all its intents: a walkthrough of the screens for screen changes, a combined flow for rules, the whole state machine for lifecycles.
- **I-13** add `F-review-the-features-a-proposal-changes` (approved): A feature's global demonstration is built only once every intent of the feature has its own demonstrations, and is built again whenever one of them changes; until then the feature says it waits for them.
- **I-14** add `F-review-the-features-a-proposal-changes` (approved): Selecting an intent shows only that intent: the feature's sentence before and after, the words of the prose it came from, its demonstrations and the review actions Comment, Amend, Request changes and Approve.
- **I-15** add `F-review-the-features-a-proposal-changes` (approved): Next intent opens the intent that follows the current one in the proposal's order (features in the menu's order, then their intents), crossing to the next feature after a feature's last intent.
- **I-16** add `F-review-the-features-a-proposal-changes` (approved): Request changes opens a thread on the intent with the reviewer's note; like any open thread it blocks approval until it is resolved, and the intent stays in the proposal. Reject stays available next to it.
- **I-17** add `F-review-the-features-a-proposal-changes` (approved): The review app's Playwright tests select features and intents in the side menu, check the dots and the reviewed count, select a changed line and land on its intent, and walk the proposal with Next intent.
- **I-18** add `F-demonstrate-each-intent` (approved): An intent shows one tab per demonstration, named by its kind (Screenshot, Recording, Flowchart, Sequence, State machine, Data, Examples, Terminal and API contract), each showing the behavior before and after; a complex intent has several.
- **I-19** add `F-demonstrate-each-intent` (approved): An intent that changes how a screen looks has at least a Screenshot demonstration.
- **I-20** add `F-demonstrate-each-intent` (approved): The Examples table shows only the inputs whose value changes, with the value before and after; a toggle adds the rows around each change (its edges).
- **I-21** add `F-demonstrate-each-intent` (approved): A small switch on the right of the demonstration tabs offers the views that fit the selected kind: side by side, a slider that uncovers the after over the before, onion skin, after only, unified, or changed rows only.
- **I-22** add `F-demonstrate-each-intent` (approved): A demonstration that can be explored opens in a viewer: drag to pan, zoom with buttons or Ctrl and the wheel, double-click to fit, maximize to the whole window and Esc to close it; the dotted background follows the zoom.
- **I-23** add `F-demonstrate-each-intent` (approved): When a demonstration could not be built, its tab carries a warning and shows, instead of the picture, each step that was tried with whether it worked, what is missing, and three buttons: Set up this demonstration, Try again and Skip.
- **I-24** add `F-demonstrate-each-intent` (approved): Set up this demonstration opens a panel listing the repository's demonstration tools (reading the code, starting the app, a browser driver, a video encoder, a signed-in GitHub CLI, a staging address), each with its status and the demonstrations that use it, and a button that asks the agent to set them up.
- **I-25** add `F-demonstrate-each-intent` (approved): The side menu shows how many of the proposal's demonstrations could not be built for missing tools, and shows nothing when none could not.
- **I-26** add `F-demonstrate-each-intent` (approved): The repository's demonstration setup (its tools and their status) and the demonstrations themselves are files under .lastro/; nothing about demonstrations is written elsewhere.
- **I-27** add `F-demonstrate-each-intent` (approved): The review app's Playwright tests open each demonstration kind and each of its views, zoom, pan, fit and maximize the viewer, and open a demonstration that could not be built with its steps and the setup panel.
- **I-28** modify `F-see-proofs-next-to-their-words` (approved): The Proofs tab has the layout of Changes: a side menu on the left with the proposal's intents as top-level items and each intent's proofs under it, each proof with a dot for its result in the last run (green passing, red failing, gray not run yet), and the selected item's details on the right.
- **I-29** modify `F-see-proofs-next-to-their-words` (approved): An intent with no proofs yet says its proofs are derived once it is approved.
- **I-30** modify `F-see-proofs-next-to-their-words` (approved): Selecting an intent's name in the Proofs tab's side menu shows its overview: its words; how many of its proofs pass, fail and have not run, and how many tests were generated for it; a table of every proof with its kind, result and runs; and every generated test with the proof it comes from. Selecting a proof there opens that proof.
- **I-31** modify `F-see-proofs-next-to-their-words` (approved): Selecting a proof shows only that proof: its name, one sentence in plain words of what it guarantees, the intent and the words it comes from, and its result in the last run: passing, failing or not run.
- **I-32** modify `F-see-proofs-next-to-their-words` (approved): Each proof carries one tag for its kind: Formal when it is checked over every input of a finite domain, Sampled when it is checked on generated inputs of a domain too large to cover, Scenario for a Given/When/Then example, End-to-end for a test that drives the app or the command line, and Empirical for any other check only running the code can make. Only Formal says proved.
- **I-33** modify `F-see-proofs-next-to-their-words` (approved): Under a selected proof come its demonstrations: the domain it covers or the cases that were generated, each input with the output expected and the output observed, failing cases first.
- **I-34** modify `F-see-proofs-next-to-their-words` (approved): The proof's readable notation (with its toggle to raw LSL and its quote highlighting) is folded under "The rule, as Lastro checks it" and opens on request; intents in Changes no longer show their proofs.
- **I-35** modify `F-see-proofs-next-to-their-words` (approved): Under each intent, the Proofs tab lists the tests generated for it (proofs, UI tests, unit tests, command tests), each with its file; the intent view in Changes does not list them.
- **I-36** modify `F-see-proofs-next-to-their-words` (approved): The review app's Playwright tests select intents and proofs in the Proofs tab's menu, check the result dots, a proof's kind tag, result and payloads with the failing case first, unfold its rule, and check an intent without proofs.
- **I-37** add `F-follow-proof-runs` (approved): The Runs tab lists the proposal's proof runs, newest first, each with its time and how many proofs passed and failed.
- **I-38** add `F-follow-proof-runs` (approved): A grid of proofs by run marks each proof's result in each run, the run in which it first passed, and how many runs it took (the runs up to and including that one, or every run so far when it never passed).
- **I-39** add `F-follow-proof-runs` (approved): Selecting a failing proof opens its troubleshooting: the smallest failing case, what was expected and what happened, the likely cause from the run's report, its history across runs and the log, with Run again, Open the brief and Comment.
- **I-40** add `F-follow-proof-runs` (approved): The review app's Playwright tests open the Runs tab, check the run history and the grid, and open a failing proof's troubleshooting.
- **I-41** modify `F-lay-out-the-review-app-across-the-screen` (approved): From 1024 px the Changes tab shows the side menu and the selected feature or intent side by side; below 1024 px the menu sits above the content. The one, two and three columns of intent list, selected intent and Behavior panel are gone, the reviewer can drag the border between the menu and the content and the width is remembered on that machine, and nothing scrolls sideways at any width.
- **I-42** modify `F-extract-intents` (approved): Extraction records, for each intent, the sentence of its feature's description before the change and the sentence after it (empty for a sentence it adds or removes), each copied verbatim from the feature's description before and its after; the intent's hash covers them, identically in the TypeScript, Go and .NET SDKs.
- **I-43** add `F-review-a-proposal-like-a-pull-request` (approved): The Conversation tab's right sidebar lists, under the stage, the pull requests the proposal links, as a stack in GitHub's stacked pull request pattern: the pull request that merges first at the bottom and each pull request above the one it builds on, joined by a line, with no branch names. Each shows its number and title, which open its page on GitHub, the intents it implements (each opens that intent), and its checks: passing, failing or pending, with how many checks passed and the proofs that failed or did not run. A count over the stack says how many pass, fail and are pending; with no pull request linked, the section says none implements the proposal yet.

## Applied

- add `F-review-a-proposal-like-a-pull-request`
- add `F-review-the-features-a-proposal-changes`
- add `F-demonstrate-each-intent`
- modify `F-see-proofs-next-to-their-words`
- add `F-follow-proof-runs`
- modify `F-lay-out-the-review-app-across-the-screen`
- modify `F-extract-intents`

Proofs:

- `P-feature-wording-tests.F-review-a-proposal-like-a-pull-request`
- `P-id-pill-tests.F-review-a-proposal-like-a-pull-request`
- `P-header-tests.F-review-a-proposal-like-a-pull-request`
- `P-language-keeps-content-tests.F-review-a-proposal-like-a-pull-request`
- `P-summary-and-tabs-tests.F-review-a-proposal-like-a-pull-request`
- `P-tab-address-tests.F-review-a-proposal-like-a-pull-request`
- `P-pull-request-page-tests.F-review-a-proposal-like-a-pull-request`
- `P-red-dot.F-review-the-features-a-proposal-changes`
- `P-green-dot.F-review-the-features-a-proposal-changes`
- `P-amber-dot.F-review-the-features-a-proposal-changes`
- `P-gray-dot.F-review-the-features-a-proposal-changes`
- `P-menu-dots-tests.F-review-the-features-a-proposal-changes`
- `P-reviewed-count.F-review-the-features-a-proposal-changes`
- `P-finish-review-tests.F-review-the-features-a-proposal-changes`
- `P-feature-diff-tests.F-review-the-features-a-proposal-changes`
- `P-line-goes-to-its-intent.F-review-the-features-a-proposal-changes`
- `P-line-opens-intent-tests.F-review-the-features-a-proposal-changes`
- `P-global-demonstration-tests.F-review-the-features-a-proposal-changes`
- `P-global-waits-for-intents.F-review-the-features-a-proposal-changes`
- `P-global-once-every-intent.F-review-the-features-a-proposal-changes`
- `P-global-built-again.F-review-the-features-a-proposal-changes`
- `P-global-waits-tests.F-review-the-features-a-proposal-changes`
- `P-intent-alone-tests.F-review-the-features-a-proposal-changes`
- `P-next-intent-tests.F-review-the-features-a-proposal-changes`
- `P-request-changes-blocks.F-review-the-features-a-proposal-changes`
- `P-request-changes-resolved.F-review-the-features-a-proposal-changes`
- `P-request-changes-keeps-intent.F-review-the-features-a-proposal-changes`
- `P-request-changes-tests.F-review-the-features-a-proposal-changes`
- `P-changes-tab-tests.F-review-the-features-a-proposal-changes`
- `P-demonstration-tab-tests.F-demonstrate-each-intent`
- `P-screenshot-rule.F-demonstrate-each-intent`
- `P-examples-rows-tests.F-demonstrate-each-intent`
- `P-view-switch-tests.F-demonstrate-each-intent`
- `P-viewer-tests.F-demonstrate-each-intent`
- `P-could-not-build-tests.F-demonstrate-each-intent`
- `P-setup-panel-tests.F-demonstrate-each-intent`
- `P-needs-setup-count-tests.F-demonstrate-each-intent`
- `P-files-under-proposal-folder.F-demonstrate-each-intent`
- `P-nothing-elsewhere.F-demonstrate-each-intent`
- `P-demonstration-tests.F-demonstrate-each-intent`
- `P-result-dot.F-see-proofs-next-to-their-words`
- `P-proofs-menu-tests.F-see-proofs-next-to-their-words`
- `P-no-proofs-tests.F-see-proofs-next-to-their-words`
- `P-intent-overview-tests.F-see-proofs-next-to-their-words`
- `P-proof-detail-tests.F-see-proofs-next-to-their-words`
- `P-kind-tag.F-see-proofs-next-to-their-words`
- `P-only-formal-says-proved.F-see-proofs-next-to-their-words`
- `P-failing-first.F-see-proofs-next-to-their-words`
- `P-observed-when-passed.F-see-proofs-next-to-their-words`
- `P-payload-tests.F-see-proofs-next-to-their-words`
- `P-rule-folded-tests.F-see-proofs-next-to-their-words`
- `P-generated-tests-tests.F-see-proofs-next-to-their-words`
- `P-proofs-tab-tests.F-see-proofs-next-to-their-words`
- `P-run-history-tests.F-follow-proof-runs`
- `P-first-passed-run.F-follow-proof-runs`
- `P-runs-it-took.F-follow-proof-runs`
- `P-runs-grid-tests.F-follow-proof-runs`
- `P-troubleshooting-tests.F-follow-proof-runs`
- `P-runs-tab-tests.F-follow-proof-runs`
- `P-menu-beside-content-tests.F-lay-out-the-review-app-across-the-screen`
- `P-drag-menu-border-tests.F-lay-out-the-review-app-across-the-screen`
- `P-sentence-not-in-feature-refused.F-extract-intents`
- `P-sentence-recorded-and-hashed.F-extract-intents`
- `P-sentences-in-every-sdk.F-extract-intents`
- `P-pull-request-stack-tests.F-review-a-proposal-like-a-pull-request`

Replaced:

- `P-columns-by-width.F-lay-out-the-review-app-across-the-screen`
- `P-columns-by-width-tests.F-lay-out-the-review-app-across-the-screen`
- `P-resize-every-border-tests.F-lay-out-the-review-app-across-the-screen`
