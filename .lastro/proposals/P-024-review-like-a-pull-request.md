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
