# Review intents where the agent works, understand every screen, and see the feature map and the code before and after

Intents are reviewed before any code exists, so the review has to come to the reviewer the moment there is
something to review, and every part of it has to say what it is. The review therefore opens inside Claude Code, in
the Lastro pane, by itself whenever a proposal has intents waiting; the web app stays the place where a team reviews
together. Both explain each thing they show, and both add a map of the features and how they depend on each other,
and what the implementation did to the code: the cyclomatic complexity of its functions and the dependencies between
its modules, before and after. None of this judges the code: proofs stay the only verdicts, and the new views are
evidence for the reviewer.

## Reviewing in the Lastro pane

The Lastro pane in Claude Code (the board mod) opens by itself, with the keyboard on it, whenever the current
proposal has intents or decisions waiting for the reviewer, before the agent writes any code: right after the
intents are extracted, and again whenever a re-extraction or a derivation sends intents back to review. The reviewer
can close it; it opens again only when something new waits for them.

The pane shows the proposal's open decisions first, each with its options and the recommended one, then its
intents one at a time, each with the feature it changes, the feature's description before and after, the quote it
came from and the proofs approving it would replace. Buttons with keys answer a decision, approve an intent, amend
it (with a field for the new wording) or reject it (with a field for the reason), and after an amend or a reject
they rewrite the feature's description or ask for it to be recombined. Each press runs the same `lastro review`
command the chat review uses, as the reviewer, whose name comes from `LASTRO_REVIEWER` or git and is never an
agent's; the press is the reviewer's own act, so no permission prompt follows. The pane then moves to the next
item that waits, and says when nothing does.

While the pane is installed, the agent is told that the review happens there: it points the reviewer to the pane
instead of asking each decision and intent in the chat, and waits. Without the pane (in Codex, or with the mod not
installed) the chat review works as today.

The pane also has a Map view and a Code view that show, as text, the same feature map and code comparisons as the
web app below, for the current proposal.

## Understanding what is on the screen

Every part of the pane and of the web app says what it is. Each section starts with one sentence on what it shows
and what the reviewer does there (a decision is a question the extraction could not settle; an intent is one promise
of the change, on one feature; approving an intent that replaces proofs accepts that they stop guarding the old
behavior). Every badge and mark has an explanation on hover in the web app and in a legend the pane shows with `?`:
add, modify and remove; formal, empirical and beyond proof (and why proof stops there); the approvals count against
the policy; each proof verdict; and each state on the map and in the code views. A glossary page in the web app,
and the same text in the pane's legend, define proposal, intent, feature, decision, proof, regression, snapshot and
verdict in one sentence each. An empty view says why it is empty and what makes it fill.

## Reviewing intents in the web app

Every open proposal has an Intents tab, the one the app opens first while the proposal has intents to review. It
lists the proposal's intents in order, each with the feature it adds, modifies or removes, the feature's
description before and after as a word diff, the quote it came from, the proofs it replaces and its threads, and
the reviewer approves, amends or rejects each one there, as in the feature view. It filters to the intents that are
not settled or that wait for the reviewer, and the keyboard moves between intents (j and k) and opens approve,
amend and reject on the selected one (a, m and r).

A reviewer can approve every intent that waits for them at once; the app first says how many intents that is and
which proofs they replace, and approves only after the reviewer confirms. An amended or rejected intent is never
approved that way.

The header shows how many intents wait for the reviewer across every open proposal, and links to an inbox that
lists them grouped by proposal, oldest proposal first.

## The feature map

A Map page draws every feature as a node and every dependency as an arrow from the feature to the one it depends
on, from the features' surfaces and dependencies (proposal P-006). Features are laid out in columns by how deep
their dependencies go, in a deterministic order, so the same workspace always draws the same map. Each node shows
the feature's name, its surfaces and the state of its proofs: every proof passed, some only evidenced, one failing,
or no proofs. A feature with no surface is drawn as not reachable by a driver. A dependency on a feature that does
not exist or was removed, and every dependency cycle, are drawn in red and listed above the map with the features
they involve.

The map can show one proposal: the features it adds, modifies and removes are colored by change, the features that
depend on them, directly or not, are marked as affected, and the others fade. A proposal's page links to its map.
Clicking a feature opens its page, which lists what it depends on and what depends on it. The map can be filtered
by text.

## The code before and after

Two more snapshot kinds, taken like the other snapshots of a proposal (before when it is extracted, on the current
code; after when it is proved, on the new code) but for the repository's code rather than one intent's feature, so they
live with the proposal's repository-wide snapshots, in `.lastro/docs/<proposal>/repository/before|after/`
(`complexity.json` and `imports.json`). They are committed with the proposal and the proposal records the SHA-256 of
each one.

- complexity: the cyclomatic complexity of every function in the repository's source files: one plus its decision
  points (each if, loop, case, catch, conditional expression and short-circuit operator). TypeScript and JavaScript
  are read with a parser; Rust, Go and C# with a scanner that skips comments and strings. Files in other languages
  are listed as not measured.
- imports: the dependency graph between the repository's source files: an arrow for every import that resolves to
  another file of the repository (relative and workspace imports in TypeScript and JavaScript, `mod` and `use crate`
  in Rust, packages of the same module in Go). Files whose imports cannot be resolved are listed as not mapped.

Which files count follows `.gitignore` and the `code` section of `.lastro/config.json` (paths to include and to
exclude), and the same files give the same snapshot on every machine.

The comparison of a complexity pair lists every function added, removed or whose complexity changed, with its
file, before, after and difference, and each file's total and highest complexity before and after. A function above
the threshold (`code.complexityThreshold`, 10 by default) is marked, and one that crossed it in this proposal is
flagged. The comparison of an imports pair lists the arrows added and removed, the files added and removed, how
many files each changed file imports and is imported by, before and after, and every import cycle the change
introduced, by its files. Neither comparison blocks a proposal. The TypeScript, Go and .NET SDKs take and compare
these snapshots with identical results, like the other snapshot kinds.

## Seeing it in the app

A proposal has a Code tab. It shows the complexity comparison as a table of changed files that opens into their
functions, sortable by difference, and the imports comparison as a graph of the changed files and the files next to
them, with added arrows in green, removed ones dashed in red and new cycles highlighted. Until the proposal is
proved, the after side is taken from the working tree each time the page loads and is labeled as not yet
snapshotted, so reviewers can follow the implementation while it is written.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-show-live-board-in-claude-code` (approved): The Lastro pane opens with the keyboard on it whenever the current proposal has intents or decisions waiting for the reviewer: after extraction and whenever a re-extraction or derivation sends intents back to review, before any code is written.
- **I-02** modify `F-show-live-board-in-claude-code` (approved): After the reviewer closes the pane, it opens again only when a decision or intent waits that did not wait when it was closed.
- **I-03** modify `F-show-live-board-in-claude-code` (approved): The pane shows open decisions first with their options and the recommended one, then intents one at a time with the feature, its description before and after, the quote and the proofs it would replace.
- **I-04** modify `F-show-live-board-in-claude-code` (approved): Buttons with keys in the pane answer decisions and approve, amend (with new wording) or reject (with a reason) intents, and rewrite or recombine a feature after an amend or reject, each by running the same lastro review command as the reviewer.
- **I-05** modify `F-show-live-board-in-claude-code` (approved): The pane's reviewer name comes from LASTRO_REVIEWER or git; an agent name (claude, codex, agent, assistant, ai, bot) is refused and nothing is recorded.
- **I-06** modify `F-show-live-board-in-claude-code` (approved): After each recorded action the pane shows the next item that waits, and says so when nothing waits.
- **I-07** modify `F-show-live-board-in-claude-code` (approved): The pane has Map and Code views showing as text the feature map and the code comparisons of the current proposal.
- **I-08** modify `F-review-intents-like-a-pull-request` (amended): Na verdade a ordem é UI > Mod > Chat
- **I-09** add `F-explain-review-screens` (approved): Every section of the pane and the web app starts with one sentence on what it shows and what the reviewer does there.
- **I-10** add `F-explain-review-screens` (approved): Every badge and mark (change kind, provability and why proof stops, approvals against the policy, proof verdicts, map and code states) has an explanation on hover in the web app and in the pane's legend opened with ?.
- **I-11** add `F-explain-review-screens` (approved): A glossary page in the web app, and the same text in the pane's legend, define proposal, intent, feature, decision, proof, regression, snapshot and verdict in one sentence each.
- **I-12** add `F-explain-review-screens` (approved): An empty view says why it is empty and what makes it fill.
- **I-13** add `F-review-intents-in-app` (approved): Every open proposal has an Intents tab, and the app opens a proposal on it while the proposal has intents not yet settled; otherwise it opens on the conversation as today.
- **I-14** add `F-review-intents-in-app` (approved): The Intents tab lists the proposal's intents in id order, each with the use case it adds, modifies or removes, that use case's description before and after as a word diff, the quote, the proofs it replaces and its threads.
- **I-15** add `F-review-intents-in-app` (approved): From the Intents tab a reviewer approves, amends or rejects each intent, with the same rules and the same SDK review actions as in the use-case view.
- **I-16** add `F-review-intents-in-app` (approved): The Intents tab filters to the intents not settled, or to those waiting for the current reviewer.
- **I-17** add `F-review-intents-in-app` (approved): j and k select the next and previous intent; a, m and r open approve, amend and reject on the selected one. Keys typed in a text field are not shortcuts.
- **I-18** add `F-review-intents-in-app` (approved): One action approves every intent that waits for the reviewer; it first states how many intents and which proofs they replace, and approves only after the reviewer confirms.
- **I-19** add `F-review-intents-in-app` (approved): The approve-at-once action leaves rejected intents and intents amended since the reviewer last saw them out of the batch.
- **I-20** add `F-see-intents-waiting-for-me` (approved): The header shows how many intents wait for the current reviewer across every open proposal.
- **I-21** add `F-see-intents-waiting-for-me` (approved): An inbox page lists the intents waiting for the current reviewer, grouped by proposal, oldest proposal first, each linking to the intent.
- **I-22** add `F-draw-feature-map` (approved): A Map page draws every use case as a node and every dependency as an arrow to the use case it depends on, from the surfaces and dependsOn of P-006.
- **I-23** add `F-draw-feature-map` (approved): Use cases are placed in columns by dependency depth, in a deterministic order inside each column: the same workspace always gives the same layout.
- **I-24** add `F-draw-feature-map` (approved): Each node shows the use case's name, its surfaces and its proofs' state: all passed, some only evidenced, one failing, or no proofs.
- **I-25** add `F-draw-feature-map` (approved): A use case with no surface is drawn as not reachable by a driver.
- **I-26** add `F-draw-feature-map` (approved): A dependency on a use case that does not exist or was removed, and every dependency cycle, are drawn in red and listed above the map with the use cases involved.
- **I-27** add `F-draw-feature-map` (approved): With a proposal selected, the use cases it adds, modifies and removes are colored by change, those depending on them directly or not are marked affected, and the rest fade; a proposal's page links to its map.
- **I-28** add `F-draw-feature-map` (approved): Clicking a node opens the use case's page, which lists what it depends on and what depends on it; the map filters by text.
- **I-29** add `F-snapshot-code-complexity` (approved): A complexity snapshot of the repository's code is taken when a proposal is extracted (before) and when it is proved (after), stored as complexity.json in .lastro/docs/<proposal>/repository/before|after/, committed with the proposal, with its SHA-256 in the proposal.
- **I-30** add `F-snapshot-code-complexity` (approved): Each function's cyclomatic complexity is one plus its decision points: each if, loop, case, catch, conditional expression and short-circuit operator.
- **I-31** add `F-snapshot-code-complexity` (approved): TypeScript and JavaScript are read with a parser, Rust, Go and C# with a scanner that skips comments and strings; files in other languages are listed as not measured.
- **I-32** add `F-snapshot-code-complexity` (approved): The code snapshots cover the source files not ignored by .gitignore, narrowed by include and exclude paths in the code section of .lastro/config.json; the same files give the same snapshot on every machine.
- **I-33** add `F-snapshot-code-complexity` (approved): The comparison lists every function added, removed or changed in complexity with file, before, after and difference, and each file's total and highest complexity before and after.
- **I-34** add `F-snapshot-code-complexity` (approved): Functions above code.complexityThreshold (default 10) are marked, and those that crossed it in this proposal are flagged.
- **I-35** add `F-snapshot-code-complexity` (approved): Neither the complexity nor the imports comparison changes a verdict or blocks a proposal's approval, proof or apply.
- **I-36** add `F-snapshot-code-complexity` (approved): The TypeScript, Go and .NET SDKs take and compare complexity and imports snapshots with identical results and hashes.
- **I-37** add `F-snapshot-code-imports` (approved): An imports snapshot is the graph of imports between the repository's source files that resolve to another of its files (relative and workspace imports in TypeScript and JavaScript, mod and use crate in Rust, same-module packages in Go); files whose imports cannot be resolved are listed as not mapped. It is taken and stored like the complexity snapshot.
- **I-38** add `F-snapshot-code-imports` (approved): The comparison lists arrows added and removed, files added and removed, each changed file's fan-out and fan-in before and after, and every import cycle the change introduced, by its files.
- **I-39** add `F-show-code-before-and-after` (approved): A proposal's Code tab shows the complexity comparison as a table of changed files that expands into their functions, sortable by difference.
- **I-40** add `F-show-code-before-and-after` (approved): The Code tab draws the changed files and their neighbors, with added arrows in green, removed ones dashed in red and new cycles highlighted.
- **I-41** add `F-show-code-before-and-after` (approved): Until the proposal is proved, the after side is taken from the working tree each time the page loads and is labeled as not yet snapshotted.
