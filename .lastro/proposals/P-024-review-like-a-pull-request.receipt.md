# Receipt: P-024 Review a proposal like a GitHub pull request, with demonstrations for every intent

Status: **applied** · submitted by Iury · baseline `sha256:6f4dd21818617f00034d515b616c8be484f24034c4c81a26d72e2213e210d4c5` · approval `sha256:40fe1e5b42870e2df36e6060a0d6519fca520936087384f50c062071249fc338`

Rebuilds the review app's proposal page on the GitHub pull request layout: four tabs with their own addresses, a side menu of features and intents reviewed one at a time, each feature's text as a line diff with a global demonstration, demonstrations per intent by kind with view modes and a canvas viewer, Proofs in plain words and a Runs history with troubleshooting; the app says feature, never use case.

## Use cases

### ➕ UC-102 Review a proposal like a pull request (add)

- After: The review app's proposal page follows a GitHub pull request, reviewing intents instead of code. The app's own words, in English and Portuguese, say "feature" for a use case and never "use case"; feature and intent ids appear only as a small mono pill in the corner of their card or row, never in sentences or headings. The top bar shows a language switch (English, Português) and the signed-in reviewer's avatar, name and GitHub login; switching the language translates the app's own words and leaves the text of intents, features, decisions and proofs as written. Under the proposal's title and status, one line says who wants to change how many features with how many intents, and four tabs follow, each with its count: Conversation, Changes, Proofs and Runs. Each tab and selection has its own address (#/proposals/<id>/conversation, /features, /features/<feature>/<intent>, /proofs, /runs), so a link, a reload or the back button opens the same tab and selection. Once the proposal is implemented, the Conversation tab's right sidebar lists, under the stage, the pull requests the proposal links as a stack in GitHub's stacked pull request pattern: the pull request that merges first at the bottom and each pull request above the one it builds on, joined by a line, with no branch names; each shows its number and title, which open its page on GitHub, the intents it implements (each opens that intent) and its checks, passing, failing or pending, with how many checks passed and the proofs that failed or did not run; a count over the stack says how many pass, fail and are pending, and with none linked the section says no pull request implements the proposal yet. Playwright tests on the fixture workspace cover the tabs and their addresses, the language switch, the reviewer's avatar and the absence of "use case".
- **P-024.I-01** `approved` Every word the review app writes itself (titles, menus, tabs, buttons, filters, empty states and messages, in English and Portuguese) calls a use case a feature; none says "use case" or "caso de uso".
- **P-024.I-02** `approved` Feature and intent ids are shown only as a small mono pill in the top corner of their card or menu row; headings and sentences show the name alone.
- **P-024.I-03** `approved` The top bar of every page shows a language switch with English and Português, and the signed-in reviewer's avatar, name and GitHub login (or the name alone when there is no GitHub login).
- **P-024.I-04** `approved` Switching the language translates the app's own words at once; the text of intents, features, decisions and proofs is shown as it was written, in whatever language that is.
- **P-024.I-05** `approved` Under the proposal's title and status, one line says who wants to change how many features with how many intents ("Iury wants to change 3 features with 12 intents"), and the page has four tabs: Conversation, Changes, Proofs and Runs, each with its count. The counts are not repeated elsewhere on the page.
- **P-024.I-06** `approved` Each tab has its own address (#/proposals/<id>/conversation, /features, /proofs, /runs, and /features/<feature>/<intent> for a selected feature or intent); opening an address shows that tab and selection, and selecting a tab or an item changes the address, so links, reloads and the back button keep them.
- **P-024.I-07** `approved` The review app's Playwright tests, on the fixture workspace, open each tab by clicking and by address, reload, switch the language, check the reviewer's avatar and check that no page says "use case".
- **P-024.I-43** `approved` The Conversation tab's right sidebar lists, under the stage, the pull requests the proposal links, as a stack in GitHub's stacked pull request pattern: the pull request that merges first at the bottom and each pull request above the one it builds on, joined by a line, with no branch names. Each shows its number and title, which open its page on GitHub, the intents it implements (each opens that intent), and its checks: passing, failing or pending, with how many checks passed and the proofs that failed or did not run. A count over the stack says how many pass, fail and are pending; with no pull request linked, the section says none implements the proposal yet.
- Gains: P-024.PF-01, P-024.PF-02, P-024.PF-03, P-024.PF-04, P-024.PF-05, P-024.PF-06, P-024.PF-07, P-024.PF-65

### ➕ UC-103 Review the features a proposal changes (add)

- After: The Changes tab has a side menu listing the features the proposal changes; selecting a feature opens its intents under it, each with a status dot: red when changes are requested or it is rejected, else green when approved, else amber when it waits for the current reviewer, else gray. Above the list the menu shows how many intents the current reviewer has acted on out of all, and a "Finish your review" button that opens the Conversation tab. Selecting a feature shows its name and its whole description before and after as a line diff, one sentence per line, and under it one global demonstration of the whole feature composed from its intents (a walkthrough for screens, a combined flow for rules, the whole state machine for lifecycles); the global demonstration is built once every intent of the feature has its demonstrations and built again when one changes, and until then the feature says it waits for them. Each changed line belongs to the intent that changed it, and selecting it opens that intent. Selecting an intent shows only that intent: the feature's sentence before and after, the prose words it came from, its demonstrations, and the actions Comment, Amend, Request changes (a thread on the intent that blocks approval until resolved), Approve and Next intent, which opens the following intent in the proposal's order, crossing to the next feature; Reject stays available. Playwright tests cover the side menu, dots and count, the feature view, a line that opens its intent and Next intent.
- **P-024.I-08** `approved` Changes has a side menu listing the features the proposal changes; selecting a feature opens its intents under it, each with a dot for its status: red when changes are requested or it is rejected, else green when approved, else amber when it waits for the current reviewer, else gray.
- **P-024.I-09** `approved` Above the list the menu shows how many of the proposal's intents the current reviewer has acted on (approved, amended, rejected or requested changes) out of all of them, and a "Finish your review" button that opens the Conversation tab, where the review card shows what still blocks approval.
- **P-024.I-10** `approved` Selecting a feature shows its name and its whole description before and after the proposal as a line diff, one sentence per line, removed lines in red and added lines in green; a new feature shows only added lines and a removed one only removed lines.
- **P-024.I-11** `approved` Each changed line of the feature's diff belongs to the intent that changed it; selecting the line opens that intent.
- **P-024.I-12** `approved` Under the diff, the feature shows one demonstration of the whole feature, composed from all its intents: a walkthrough of the screens for screen changes, a combined flow for rules, the whole state machine for lifecycles.
- **P-024.I-13** `approved` A feature's global demonstration is built only once every intent of the feature has its own demonstrations, and is built again whenever one of them changes; until then the feature says it waits for them.
- **P-024.I-14** `approved` Selecting an intent shows only that intent: the feature's sentence before and after, the words of the prose it came from, its demonstrations and the review actions Comment, Amend, Request changes and Approve.
- **P-024.I-15** `approved` Next intent opens the intent that follows the current one in the proposal's order (features in the menu's order, then their intents), crossing to the next feature after a feature's last intent.
- **P-024.I-16** `approved` Request changes opens a thread on the intent with the reviewer's note; like any open thread it blocks approval until it is resolved, and the intent stays in the proposal. Reject stays available next to it.
- **P-024.I-17** `approved` The review app's Playwright tests select features and intents in the side menu, check the dots and the reviewed count, select a changed line and land on its intent, and walk the proposal with Next intent.
- Gains: P-024.PF-08, P-024.PF-09, P-024.PF-10, P-024.PF-11, P-024.PF-12, P-024.PF-13, P-024.PF-14, P-024.PF-15, P-024.PF-16, P-024.PF-17, P-024.PF-18, P-024.PF-19, P-024.PF-20, P-024.PF-21, P-024.PF-22, P-024.PF-23, P-024.PF-24, P-024.PF-25, P-024.PF-26, P-024.PF-27, P-024.PF-28, P-024.PF-29

### ➕ UC-104 Demonstrate what each intent changes (add)

- After: Each intent shows its behavior before and after in demonstrations, one tab per demonstration named by its kind: Screenshot (how a screen looks; at least this one for a layout change), Recording (a GIF or MP4 of the screen today and a rough motion mockup of the change), Flowchart (a business rule), Sequence (a new dependency or API integration), State machine (a lifecycle), Data (stored or exchanged data, as JSON and as a schema table), Examples (inputs with the value before and after, showing only the rows that change and, on request, the rows around them) and Terminal and API contract (what a command prints or an endpoint answers). A switch on the right of the tabs offers the views that fit the kind: side by side, slider, onion skin, after only, unified or changed rows only. A demonstration that can be explored opens in a canvas viewer: drag to pan, zoom with buttons or Ctrl and the wheel, double-click to fit, maximize to the whole window, Esc to close; the dotted background follows the zoom. A demonstration that could not be built carries a warning and shows each step tried with whether it worked, what is missing, and Set up this demonstration, Try again and Skip; setting up opens a panel of the repository's demonstration tools, each with its status and the demonstrations that use it, and a button that asks the agent to set them up. The side menu shows how many demonstrations need setup. Demonstrations and the repository's demonstration setup are files under .lastro/. Playwright tests cover each kind and its views, the viewer, a demonstration that could not be built and the setup panel.
- **P-024.I-18** `approved` An intent shows one tab per demonstration, named by its kind (Screenshot, Recording, Flowchart, Sequence, State machine, Data, Examples, Terminal and API contract), each showing the behavior before and after; a complex intent has several.
- **P-024.I-19** `approved` An intent that changes how a screen looks has at least a Screenshot demonstration.
- **P-024.I-20** `approved` The Examples table shows only the inputs whose value changes, with the value before and after; a toggle adds the rows around each change (its edges).
- **P-024.I-21** `approved` A small switch on the right of the demonstration tabs offers the views that fit the selected kind: side by side, a slider that uncovers the after over the before, onion skin, after only, unified, or changed rows only.
- **P-024.I-22** `approved` A demonstration that can be explored opens in a viewer: drag to pan, zoom with buttons or Ctrl and the wheel, double-click to fit, maximize to the whole window and Esc to close it; the dotted background follows the zoom.
- **P-024.I-23** `approved` When a demonstration could not be built, its tab carries a warning and shows, instead of the picture, each step that was tried with whether it worked, what is missing, and three buttons: Set up this demonstration, Try again and Skip.
- **P-024.I-24** `approved` Set up this demonstration opens a panel listing the repository's demonstration tools (reading the code, starting the app, a browser driver, a video encoder, a signed-in GitHub CLI, a staging address), each with its status and the demonstrations that use it, and a button that asks the agent to set them up.
- **P-024.I-25** `approved` The side menu shows how many of the proposal's demonstrations could not be built for missing tools, and shows nothing when none could not.
- **P-024.I-26** `approved` The repository's demonstration setup (its tools and their status) and the demonstrations themselves are files under .lastro/; nothing about demonstrations is written elsewhere.
- **P-024.I-27** `approved` The review app's Playwright tests open each demonstration kind and each of its views, zoom, pan, fit and maximize the viewer, and open a demonstration that could not be built with its steps and the setup panel.
- Gains: P-024.PF-30, P-024.PF-31, P-024.PF-32, P-024.PF-33, P-024.PF-34, P-024.PF-35, P-024.PF-36, P-024.PF-37, P-024.PF-38, P-024.PF-39, P-024.PF-40

### ✏️ UC-078 See each proof next to the words it checks (modify)

- Before: The review app shows each proof in the readable notation under the intent it checks. Hovering or focusing a condition highlights its `because` quote in the intent's text (or in the feature's description for a proof derived from a feature), and a toggle switches the proof between the notation and its raw LSL JSON.
- After: The review app's Proofs tab has the layout of Changes: a side menu with the proposal's intents as top-level items and each intent's proofs under it, each proof with a dot for its result in the last run (green passing, red failing, gray not run yet), and the selected item's details on the right. An intent with no proofs yet says they are derived once it is approved. In the side menu the intent's name is a button: selecting it shows the intent's overview on the right, with its words, how many of its proofs pass, fail and have not run and how many tests were generated for it, a table of every proof with its kind, result and runs, and every generated test (proofs, UI tests, unit tests, command tests) with its file and the proof it comes from; selecting a proof in the table or the menu opens that proof. Selecting a proof shows only that proof: its name; a tag for its kind (Formal when checked over every input of a finite domain, Sampled when checked on generated inputs of a larger domain, Scenario for a Given/When/Then example, End-to-end for a test that drives the app or the command line, Empirical for any other check by running the code; only Formal says proved); one sentence in plain words of what it guarantees; the intent and words it comes from; its result in the last run; and its demonstrations, the payloads it was checked with (the domain it covers or the generated cases, each input with the expected and observed output, failing cases first). Its readable notation is folded under "The rule, as Lastro checks it"; there, hovering or focusing a condition highlights its `because` quote in the intent's text (or in the feature's description for a proof derived from a feature), and a toggle switches between the notation and its raw LSL JSON. Intents in Changes do not show proofs or tests. Playwright tests cover the Proofs tab.
- **P-024.I-28** `approved` The Proofs tab has the layout of Changes: a side menu on the left with the proposal's intents as top-level items and each intent's proofs under it, each proof with a dot for its result in the last run (green passing, red failing, gray not run yet), and the selected item's details on the right.
- **P-024.I-29** `approved` An intent with no proofs yet says its proofs are derived once it is approved.
- **P-024.I-30** `approved` Selecting an intent's name in the Proofs tab's side menu shows its overview: its words; how many of its proofs pass, fail and have not run, and how many tests were generated for it; a table of every proof with its kind, result and runs; and every generated test with the proof it comes from. Selecting a proof there opens that proof.
- **P-024.I-31** `approved` Selecting a proof shows only that proof: its name, one sentence in plain words of what it guarantees, the intent and the words it comes from, and its result in the last run: passing, failing or not run.
- **P-024.I-32** `approved` Each proof carries one tag for its kind: Formal when it is checked over every input of a finite domain, Sampled when it is checked on generated inputs of a domain too large to cover, Scenario for a Given/When/Then example, End-to-end for a test that drives the app or the command line, and Empirical for any other check only running the code can make. Only Formal says proved.
- **P-024.I-33** `approved` Under a selected proof come its demonstrations: the domain it covers or the cases that were generated, each input with the output expected and the output observed, failing cases first.
- **P-024.I-34** `approved` The proof's readable notation (with its toggle to raw LSL and its quote highlighting) is folded under "The rule, as Lastro checks it" and opens on request; intents in Changes no longer show their proofs.
- **P-024.I-35** `approved` Under each intent, the Proofs tab lists the tests generated for it (proofs, UI tests, unit tests, command tests), each with its file; the intent view in Changes does not list them.
- **P-024.I-36** `approved` The review app's Playwright tests select intents and proofs in the Proofs tab's menu, check the result dots, a proof's kind tag, result and payloads with the failing case first, unfold its rule, and check an intent without proofs.
- Gains: P-024.PF-41, P-024.PF-42, P-024.PF-43, P-024.PF-44, P-024.PF-45, P-024.PF-46, P-024.PF-47, P-024.PF-48, P-024.PF-49, P-024.PF-50, P-024.PF-51, P-024.PF-52, P-024.PF-53

### ➕ UC-105 Follow proof runs and troubleshoot a failing proof (add)

- After: The review app's Runs tab lists the proposal's proof runs, newest first, each with its time and how many proofs passed and failed, and a grid of proofs by run that marks each proof's result per run, the run in which it first passed and how many runs it took (up to and including that run, or every run so far when it never passed). Selecting a failing proof opens its troubleshooting: the smallest failing case, what was expected and what happened, the likely cause from the run's report, its history across runs and the log, with Run again, Open the brief and Comment. Playwright tests cover the history, the grid and a failing proof's troubleshooting.
- **P-024.I-37** `approved` The Runs tab lists the proposal's proof runs, newest first, each with its time and how many proofs passed and failed.
- **P-024.I-38** `approved` A grid of proofs by run marks each proof's result in each run, the run in which it first passed, and how many runs it took (the runs up to and including that one, or every run so far when it never passed).
- **P-024.I-39** `approved` Selecting a failing proof opens its troubleshooting: the smallest failing case, what was expected and what happened, the likely cause from the run's report, its history across runs and the log, with Run again, Open the brief and Comment.
- **P-024.I-40** `approved` The review app's Playwright tests open the Runs tab, check the run history and the grid, and open a failing proof's troubleshooting.
- Gains: P-024.PF-54, P-024.PF-55, P-024.PF-56, P-024.PF-57, P-024.PF-58, P-024.PF-59

### ✏️ UC-101 Lay out the review app across the screen (modify)

- Before: The review app's pages fill the window's width with a fixed side margin and the sidebar on the left. The proposal page is one column below 1024 px (the intent opens on top of the list), the intent list and the selected intent side by side from 1024 px, and a third column with the selected intent's Behavior panel and proofs from 1536 px; the reviewer can drag every border between two rendered columns (both borders with three columns) and the widths are remembered on that machine. The proposals and features lists show status, stage, counts and dates as columns of each row. Descriptions, quotes and prose keep a line length of about 75 characters inside their column. Nothing scrolls sideways at any width.
- After: The review app's pages fill the window's width with a fixed side margin and the sidebar on the left. On the proposal page, from 1024 px the Changes tab shows its side menu and the selected feature or intent side by side, and below 1024 px the menu sits above the content; the reviewer can drag the border between the menu and the content and the width is remembered on that machine. The proposals and features lists show status, stage, counts and dates as columns of each row. Descriptions, quotes and prose keep a line length of about 75 characters inside their column. Nothing scrolls sideways at any width.
- **P-024.I-41** `approved` From 1024 px the Changes tab shows the side menu and the selected feature or intent side by side; below 1024 px the menu sits above the content. The one, two and three columns of intent list, selected intent and Behavior panel are gone, the reviewer can drag the border between the menu and the content and the width is remembered on that machine, and nothing scrolls sideways at any width.
  - replaces P-015.PF-02 (For every window width from 0 to 3999 px the proposal page shows 1 column below 1024 px, 2 from 1024 px and 3 from 1536 px.): The page no longer has one, two or three columns by width: it has the side menu and the selected item.; now guarded by P-024.PF-60
  - replaces P-015.PF-03 (The Playwright tests that open the proposal page at 390, 1280 and 1920 px, count its columns, check nothing scrolls sideways and review from the intent column exist.): The tests count the side menu and the content, not three columns.; now guarded by P-024.PF-60
  - replaces P-015.PF-07 (The Playwright test that drags both borders of three columns and the border of two columns, moves one with the keyboard, and checks the widths after a reload exists.): There is one border to drag, between the menu and the content, not two.; now guarded by P-024.PF-61
- Gains: P-024.PF-60, P-024.PF-61

### ✏️ UC-001 Extract intents from prose (modify)

- Before: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current use cases to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one use case: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the use case (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that use case the new behavior contradicts, each with a reason (extraction receives every touched use case with its proofs in readable notation; for a remove the SDK lists every proof of the use case itself); one resulting use case per touched use case with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the use case's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical use cases without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Intents have no kind. Without an LLM transport or a custom extractor, propose() throws. A re-extraction request also includes every reviewed intent of the previous extraction with its status, use case slug, description and quote, and the prompt tells the model to repeat an approved or amended intent word for word, on the same use case slug, unless the edited prose changed what it promises; the request and prompt are the same in every SDK, the .NET and Go prompts generated from TypeScript.
- After: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current use cases to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one use case: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the use case (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that use case the new behavior contradicts, each with a reason (extraction receives every touched use case with its proofs in readable notation; for a remove the SDK lists every proof of the use case itself); one resulting use case per touched use case with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the use case's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical use cases without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Intents have no kind. Without an LLM transport or a custom extractor, propose() throws. A re-extraction request also includes every reviewed intent of the previous extraction with its status, use case slug, description and quote, and the prompt tells the model to repeat an approved or amended intent word for word, on the same use case slug, unless the edited prose changed what it promises; the request and prompt are the same in every SDK, the .NET and Go prompts generated from TypeScript. Each intent also records the sentence of its feature's description before the change and the sentence after it (empty for a sentence it adds or removes), copied verbatim, and its hash covers them.
- **P-024.I-42** `approved` Extraction records, for each intent, the sentence of its feature's description before the change and the sentence after it (empty for a sentence it adds or removes), each copied verbatim from the feature's description before and its after; the intent's hash covers them, identically in the TypeScript, Go and .NET SDKs.
- Gains: P-024.PF-62, P-024.PF-63, P-024.PF-64

## Proofs

- **P-024.PF-01** ✅ proved — The Playwright test that reads every page in English and Portuguese and finds no "use case" or "caso de uso" in the app's own words exists. (P-024.I-01, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-01 on pr_ui_tests
  when
    -- "calls a use case a feature"
    input.test is one of {"feature-words-and-pills"}
  ensures
    -- "none says "use case" or "caso de uso""
    output.present = true
  ```

- **P-024.PF-02** ✅ proved — The Playwright test that finds feature and intent ids as mono pills in menu rows and cards, and no id in any heading, exists. (P-024.I-02, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-02 on pr_ui_tests
  when
    -- "shown only as a small mono pill"
    input.test is one of {"feature-words-and-pills"}
  ensures
    -- "headings and sentences show the name alone"
    output.present = true
  ```

- **P-024.PF-03** ✅ proved — The Playwright tests that switch the language from the top bar and check the reviewer's avatar and GitHub login exist. (P-024.I-03, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-03 on pr_ui_tests
  when
    -- "shows a language switch with English and Português"
    input.test is one of {"language-switch", "reviewer-header"}
  ensures
    -- "the signed-in reviewer's avatar, name and GitHub login"
    output.present = true
  ```

- **P-024.PF-04** ✅ proved — The Playwright test that switches to Portuguese, sees the app's own words translated at once and the proposal's text unchanged, exists. (P-024.I-04, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-04 on pr_ui_tests
  when
    -- "Switching the language translates the app's own words at once"
    input.test is one of {"language-switch"}
  ensures
    -- "the text of intents, features, decisions and proofs is shown as it was written"
    output.present = true
  ```

- **P-024.PF-05** ✅ proved — The Playwright test that reads who wants to change how many features with how many intents, and the four tabs, exists. (P-024.I-05, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-05 on pr_ui_tests
  when
    -- "one line says who wants to change how many features with how many intents"
    input.test is one of {"tabs-and-addresses"}
  ensures
    -- "four tabs: Conversation, Changes, Proofs and Runs"
    output.present = true
  ```

- **P-024.PF-06** ✅ proved — The Playwright tests that open each tab by clicking and land on its address, and open an intent from its address, exist. (P-024.I-06, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-06 on pr_ui_tests
  when
    -- "Each tab has its own address"
    input.test is one of {"tabs-and-addresses", "line-opens-intent"}
  ensures
    -- "selecting a tab or an item changes the address"
    output.present = true
  ```

- **P-024.PF-07** ✅ proved — The Playwright tests for tabs and addresses, the language switch, the reviewer's avatar and the feature wording exist, and none writes a screenshot. (P-024.I-07, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-07 on pr_ui_tests
  when
    -- "open each tab by clicking and by address, reload, switch the language"
    input.test is one of {"tabs-and-addresses", "language-switch", "reviewer-header", "feature-words-and-pills", "no-screenshots"}
  ensures
    -- "check that no page says "use case""
    output.present = true
  ```

- **P-024.PF-08** ✅ proved — An intent that is rejected or has an open thread always shows a red dot, and no other intent does. (P-024.I-08, pr_intent_tone/pr_intent_tone)

  ```
  proof P-024.PF-08 on pr_intent_tone
  ensures
    -- "red when changes are requested or it is rejected"
    (output.tone = "red") = (input.status = "rejected" or input.openThread)
  ```

- **P-024.PF-09** ✅ proved — An intent that is not red and has enough counted approvals shows a green dot. (P-024.I-08, pr_intent_tone/pr_intent_tone)

  ```
  proof P-024.PF-09 on pr_intent_tone
  when
    -- "else green"
    not (input.status = "rejected" or input.openThread)
    -- "green when approved"
    and input.status is one of {"approved", "amended"} and input.others + (if input.mine and (input.submitterCanApprove or not input.reviewerIsSubmitter) then 1 else 0) >= input.need
  ensures
    -- "green when approved"
    output.tone = "green"
  ```

- **P-024.PF-10** ✅ proved — An intent that is neither red nor settled, which this reviewer may approve and has not approved, shows an amber dot. (P-024.I-08, pr_intent_tone/pr_intent_tone)

  ```
  proof P-024.PF-10 on pr_intent_tone
  when
    -- "else green"
    not (input.status = "rejected" or input.openThread)
    -- "else amber"
    and not (input.status is one of {"approved", "amended"} and input.others + (if input.mine and (input.submitterCanApprove or not input.reviewerIsSubmitter) then 1 else 0) >= input.need)
    -- "when it waits for the current reviewer"
    and (input.submitterCanApprove or not input.reviewerIsSubmitter)
    -- "when it waits for the current reviewer"
    and not input.mine
  ensures
    -- "amber when it waits for the current reviewer"
    output.tone = "amber"
  ```

- **P-024.PF-11** ✅ proved — An intent that is neither red nor settled and does not wait for this reviewer shows a gray dot. (P-024.I-08, pr_intent_tone/pr_intent_tone)

  ```
  proof P-024.PF-11 on pr_intent_tone
  when
    -- "else green"
    not (input.status = "rejected" or input.openThread)
    -- "else amber"
    and not (input.status is one of {"approved", "amended"} and input.others + (if input.mine and (input.submitterCanApprove or not input.reviewerIsSubmitter) then 1 else 0) >= input.need)
    -- "when it waits for the current reviewer"
    and not ((input.submitterCanApprove or not input.reviewerIsSubmitter) and not input.mine)
  ensures
    -- "else gray"
    output.tone = "gray"
  ```

- **P-024.PF-12** ✅ proved — The Playwright test that lists the features and their intents in the side menu and checks an amber dot turning red, exists. (P-024.I-08, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-12 on pr_ui_tests
  when
    -- "Changes has a side menu listing the features the proposal changes"
    input.test is one of {"menu-dots-and-count"}
  ensures
    -- "each with a dot for its status"
    output.present = true
  ```

- **P-024.PF-13** ✅ proved — An intent counts toward the reviewer's count exactly when they approved or amended it, it was rejected, or they opened or answered a thread on it. (P-024.I-09, pr_reviewed/pr_reviewed)

  ```
  proof P-024.PF-13 on pr_reviewed
  ensures
    -- "how many of the proposal's intents the current reviewer has acted on (approved, amended, rejected or requested changes)"
    output.acted = (input.mine or (input.status = "rejected" and input.others = 0) or input.myThread or input.myComment)
  ```

- **P-024.PF-14** ✅ proved — The Playwright test that reads "You reviewed n of m intents" before and after an action and follows Finish your review to the Conversation tab, exists. (P-024.I-09, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-14 on pr_ui_tests
  when
    -- "out of all of them"
    input.test is one of {"menu-dots-and-count"}
  ensures
    -- "a "Finish your review" button that opens the Conversation tab"
    output.present = true
  ```

- **P-024.PF-15** ✅ proved — The Playwright test that reads a feature's removed and added lines exists. (P-024.I-10, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-15 on pr_ui_tests
  when
    -- "as a line diff, one sentence per line"
    input.test is one of {"line-opens-intent"}
  ensures
    -- "removed lines in red and added lines in green"
    output.present = true
  ```

- **P-024.PF-16** ✅ proved — Whether the changed line is removed or added, and whichever intent shares more of its words, it goes to the intent whose recorded sentence holds it. (P-024.I-11, pr_line_owner/pr_line_owner)

  ```
  proof P-024.PF-16 on pr_line_owner
  when
    -- "the intent that changed it"
    input.holder != "none"
  ensures
    -- "belongs to the intent that changed it"
    output.owner = input.holder
  ```

- **P-024.PF-17** ✅ proved — The Playwright tests that select a changed line and land on its intent, and that check an intent's lines follow its recorded sentence, exist. (P-024.I-11, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-17 on pr_ui_tests
  when
    -- "Each changed line of the feature's diff belongs to the intent that changed it"
    input.test is one of {"line-opens-intent", "sentence-lines", "intent-alone"}
  ensures
    -- "selecting the line opens that intent"
    output.present = true
  ```

- **P-024.PF-18** ✅ proved — The Playwright test that opens a feature and finds its global demonstration under the diff exists. (P-024.I-12, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-18 on pr_ui_tests
  when
    -- "Under the diff, the feature shows one demonstration of the whole feature"
    input.test is one of {"global-demonstration"}
  ensures
    -- "composed from all its intents"
    output.present = true
  ```

- **P-024.PF-19** ✅ proved — Lastro never asks for a feature's global demonstration while one of its intents has no built demonstration. (P-024.I-13, pr_global_target/pr_global_target)

  ```
  proof P-024.PF-19 on pr_global_target
  when
    -- "once every intent of the feature has its own demonstrations"
    not (input.built1 and (input.n < 2 or input.built2) and (input.n < 3 or input.built3))
  ensures
    -- "is built only once every intent of the feature has its own demonstrations"
    output.target = false
  ```

- **P-024.PF-20** ✅ proved — Once every intent of a feature has a built demonstration, Lastro asks for the global one when it is missing or stale, and only then. (P-024.I-13, pr_global_target/pr_global_target)

  ```
  proof P-024.PF-20 on pr_global_target
  when
    -- "once every intent of the feature has its own demonstrations"
    input.built1
    -- "once every intent of the feature has its own demonstrations"
    and (input.n < 2 or input.built2)
    -- "once every intent of the feature has its own demonstrations"
    and (input.n < 3 or input.built3)
  ensures
    -- "is built again whenever one of them changes"
    output.target = (not input.hasGlobal or input.stale)
  ```

- **P-024.PF-21** ✅ proved — Trying an intent's demonstration again marks its feature's global demonstration stale, and the next round asks for it again; a demonstration of another feature leaves it alone. (P-024.I-13, pr_global_stale/pr_global_stale)

  ```
  proof P-024.PF-21 on pr_global_stale
  ensures
    -- "is built again whenever one of them changes"
    output.stale = (input.retry = "same-feature")
    -- "is built again"
    and output.rebuilt = (input.retry = "same-feature")
  ```

- **P-024.PF-22** ✅ proved — The Playwright test that finds a feature waiting for its intents' demonstrations exists. (P-024.I-13, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-22 on pr_ui_tests
  when
    -- "until then"
    input.test is one of {"global-demonstration", "intent-alone"}
  ensures
    -- "the feature says it waits for them"
    output.present = true
  ```

- **P-024.PF-23** ✅ proved — The Playwright tests that open one intent with its sentence, prose words, demonstrations and review actions exist. (P-024.I-14, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-23 on pr_ui_tests
  when
    -- "Selecting an intent shows only that intent"
    input.test is one of {"intent-alone", "intent-view-holds"}
  ensures
    -- "the review actions Comment, Amend, Request changes and Approve"
    output.present = true
  ```

- **P-024.PF-24** ✅ proved — The Playwright tests that follow Next intent within a feature and across to the next feature exist. (P-024.I-15, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-24 on pr_ui_tests
  when
    -- "Next intent opens the intent that follows the current one"
    input.test is one of {"next-intent", "next-intent-across"}
  ensures
    -- "crossing to the next feature after a feature's last intent"
    output.present = true
  ```

- **P-024.PF-25** ✅ proved — With every intent approved, a Request changes thread that is still open keeps the proposal from being approved. (P-024.I-16, pr_request_changes/pr_request_changes)

  ```
  proof P-024.PF-25 on pr_request_changes
  when
    -- "Request changes opens a thread on the intent with the reviewer's note"
    input.requested
    -- "until it is resolved"
    and not input.resolved
  ensures
    -- "it blocks approval until it is resolved"
    output.approved = false
  ```

- **P-024.PF-26** ✅ proved — With every intent approved, the proposal is approved when no Request changes thread is open. (P-024.I-16, pr_request_changes/pr_request_changes)

  ```
  proof P-024.PF-26 on pr_request_changes
  when
    -- "like any open thread it blocks approval until it is resolved"
    not input.requested or input.resolved
  ensures
    -- "it blocks approval until it is resolved"
    output.approved = true
  ```

- **P-024.PF-27** ✅ proved — Requesting changes never rejects or removes the intent. (P-024.I-16, pr_request_changes/pr_request_changes)

  ```
  proof P-024.PF-27 on pr_request_changes
  ensures
    -- "the intent stays in the proposal"
    output.kept = true
  ```

- **P-024.PF-28** ✅ proved — The Playwright test that requests changes on an intent with a note and finds the thread on it exists. (P-024.I-16, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-28 on pr_ui_tests
  when
    -- "Request changes opens a thread on the intent"
    input.test is one of {"menu-dots-and-count"}
  ensures
    -- "with the reviewer's note"
    output.present = true
  ```

- **P-024.PF-29** ✅ proved — The Playwright tests for the side menu, dots, reviewed count, changed lines and Next intent exist. (P-024.I-17, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-29 on pr_ui_tests
  when
    -- "select features and intents in the side menu, check the dots and the reviewed count"
    input.test is one of {"menu-dots-and-count", "line-opens-intent", "next-intent", "next-intent-across"}
  ensures
    -- "walk the proposal with Next intent"
    output.present = true
  ```

- **P-024.PF-30** ✅ proved — The Playwright tests that read the demonstration tabs by kind and compare before and after exist. (P-024.I-18, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-30 on pr_ui_tests
  when
    -- "one tab per demonstration, named by its kind"
    input.test is one of {"demonstration-tabs", "screenshot-views"}
  ensures
    -- "each showing the behavior before and after"
    output.present = true
  ```

- **P-024.PF-31** ✅ proved — The demonstrate request of the TypeScript, Go and .NET SDKs tells the agent that an intent that changes how a screen looks always has a Screenshot demonstration; the agent builds it, Lastro does not. (P-024.I-19, pr_sdk_facts/pr_sdk_facts)

  ```
  proof P-024.PF-31 on pr_sdk_facts
  when
    -- "An intent that changes how a screen looks"
    input.fact is one of {"screenshot-rule-ts", "screenshot-rule-go", "screenshot-rule-dotnet"}
  ensures
    -- "has at least a Screenshot demonstration"
    output.holds = true
  ```

- **P-024.PF-32** ✅ proved — The Playwright test that counts the changed rows and the rows around them after the toggle exists. (P-024.I-20, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-32 on pr_ui_tests
  when
    -- "shows only the inputs whose value changes"
    input.test is one of {"examples-rows"}
  ensures
    -- "a toggle adds the rows around each change"
    output.present = true
  ```

- **P-024.PF-33** ✅ proved — The Playwright tests that read and use the views offered for each kind exist. (P-024.I-21, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-33 on pr_ui_tests
  when
    -- "offers the views that fit the selected kind"
    input.test is one of {"demonstration-tabs", "screenshot-views"}
  ensures
    -- "side by side, a slider that uncovers the after over the before, onion skin, after only, unified"
    output.present = true
  ```

- **P-024.PF-34** ✅ proved — The Playwright test that drags, zooms, fits, maximizes and closes the viewer with Esc, and checks the dots follow the zoom, exists. (P-024.I-22, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-34 on pr_ui_tests
  when
    -- "drag to pan, zoom with buttons or Ctrl and the wheel, double-click to fit"
    input.test is one of {"viewer"}
  ensures
    -- "the dotted background follows the zoom"
    output.present = true
  ```

- **P-024.PF-35** ✅ proved — The Playwright test that opens a failed demonstration, reads its steps and what is missing, and uses Try again and Skip, exists. (P-024.I-23, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-35 on pr_ui_tests
  when
    -- "When a demonstration could not be built"
    input.test is one of {"could-not-build"}
  ensures
    -- "each step that was tried with whether it worked, what is missing"
    output.present = true
  ```

- **P-024.PF-36** ✅ proved — The Playwright test that opens Set up this demonstration and reads each tool's status and users exists. (P-024.I-24, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-36 on pr_ui_tests
  when
    -- "Set up this demonstration opens a panel listing the repository's demonstration tools"
    input.test is one of {"could-not-build"}
  ensures
    -- "each with its status and the demonstrations that use it"
    output.present = true
  ```

- **P-024.PF-37** ✅ proved — The Playwright tests that read the count of demonstrations that need setup, and find none on a proposal without any, exist. (P-024.I-25, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-37 on pr_ui_tests
  when
    -- "how many of the proposal's demonstrations could not be built for missing tools"
    input.test is one of {"could-not-build", "global-demonstration"}
  ensures
    -- "shows nothing when none could not"
    output.present = true
  ```

- **P-024.PF-38** ✅ proved — An answer naming a file is accepted exactly when the file is under .lastro/demonstrations/<proposal>/, in either slash style. (P-024.I-26, pr_demo_file/pr_demo_file)

  ```
  proof P-024.PF-38 on pr_demo_file
  ensures
    -- "the demonstrations themselves are files under .lastro/"
    output.accepted = (input.path is one of {"own-folder", "own-folder-backslashes"})
  ```

- **P-024.PF-39** ✅ proved — A whole round of lastro demonstrate (built, failed or with --setup) keeps the demonstrations and the setup under .lastro/ and writes nothing else. (P-024.I-26, pr_demo_store/pr_demo_store)

  ```
  proof P-024.PF-39 on pr_demo_store
  ensures
    -- "nothing about demonstrations is written elsewhere"
    output.outside = 0
    -- "the demonstrations themselves are files under .lastro/"
    and output.set
    -- "The repository's demonstration setup (its tools and their status)"
    and output.setup
  ```

- **P-024.PF-40** ✅ proved — The Playwright tests for each kind and view, the viewer, and a demonstration that could not be built with the setup panel exist. (P-024.I-27, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-40 on pr_ui_tests
  when
    -- "open each demonstration kind and each of its views, zoom, pan, fit and maximize the viewer"
    input.test is one of {"demonstration-tabs", "screenshot-views", "examples-rows", "viewer", "could-not-build"}
  ensures
    -- "open a demonstration that could not be built with its steps and the setup panel"
    output.present = true
  ```

- **P-024.PF-41** ✅ proved — A proof's result is passing, failing or not run from its last run's outcome, or from its own status when no run has one. (P-024.I-28, pr_proof_result/pr_proof_result)

  ```
  proof P-024.PF-41 on pr_proof_result
  ensures
    -- "each proof with a dot for its result in the last run (green passing, red failing, gray not run yet)"
    output.result = (if input.outcome = "none" then if input.status = "passed" then "passing" else if input.status = "failed" then "failing" else "not-run" else if input.outcome = "not-run" then "not-run" else if input.outcome = "passed" then "passing" else "failing")
  ```

- **P-024.PF-42** ✅ proved — The Playwright test that lists intents with their proofs in the Proofs tab's side menu and opens a proof beside it exists. (P-024.I-28, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-42 on pr_ui_tests
  when
    -- "The Proofs tab has the layout of Changes"
    input.test is one of {"proofs-tab"}
  ensures
    -- "each intent's proofs under it"
    output.present = true
  ```

- **P-024.PF-43** ✅ proved — The Playwright test that opens an intent with no proofs and finds the message exists. (P-024.I-29, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-43 on pr_ui_tests
  when
    -- "An intent with no proofs yet"
    input.test is one of {"proofs-tab"}
  ensures
    -- "says its proofs are derived once it is approved"
    output.present = true
  ```

- **P-024.PF-44** ✅ proved — The Playwright tests that open an intent's overview with its counts, proofs table and generated tests exist. (P-024.I-30, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-44 on pr_ui_tests
  when
    -- "Selecting an intent's name in the Proofs tab's side menu shows its overview"
    input.test is one of {"proofs-tab", "proofs-out-of-changes"}
  ensures
    -- "a table of every proof with its kind, result and runs"
    output.present = true
  ```

- **P-024.PF-45** ✅ proved — The Playwright test that opens one proof and reads its result exists. (P-024.I-31, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-45 on pr_ui_tests
  when
    -- "Selecting a proof shows only that proof"
    input.test is one of {"proofs-tab"}
  ensures
    -- "its result in the last run: passing, failing or not run"
    output.present = true
  ```

- **P-024.PF-46** ✅ proved — A proof's tag follows its check: a scenario is Scenario, a driven test End-to-end, a property Sampled, a clause or machine evidenced on samples Sampled, an empirical one Empirical, and any other Formal. (P-024.I-32, pr_proof_kind/pr_proof_kind)

  ```
  proof P-024.PF-46 on pr_proof_kind
  ensures
    -- "Each proof carries one tag for its kind"
    output.kind = (if input.check = "scenario" then "scenario" else if input.check = "driven" then "e2e" else if input.check = "property" then "sampled" else if input.verdict is one of {"evidenced", "weak"} then "sampled" else if input.evidence = "empirical" then "empirical" else "formal")
  ```

- **P-024.PF-47** ✅ proved — The Formal tag goes only to a clause or a machine checked over every input of its domain, never to one evidenced on samples or to an empirical check. (P-024.I-32, pr_proof_kind/pr_proof_kind)

  ```
  proof P-024.PF-47 on pr_proof_kind
  ensures
    -- "Only Formal says proved"
    output.kind = "formal" implies input.check is one of {"clause", "machine"} and not input.verdict is one of {"evidenced", "weak"} and input.evidence = "formal"
  ```

- **P-024.PF-48** ✅ proved — After a failing run, the first payload under the proof is a failing case. (P-024.I-33, pr_payload_order/pr_payload_order)

  ```
  proof P-024.PF-48 on pr_payload_order
  when
    -- "failing cases first"
    input.ran = "failed"
  ensures
    -- "failing cases first"
    output.first = "failing"
  ```

- **P-024.PF-49** ✅ proved — After a passing run with no counterexample, the first payload is a case whose observed output matched. (P-024.I-33, pr_payload_order/pr_payload_order)

  ```
  proof P-024.PF-49 on pr_payload_order
  when
    -- "each input with the output expected and the output observed"
    input.ran = "passed"
    -- "each input with the output expected and the output observed"
    and not input.counterexample
  ensures
    -- "the output observed"
    output.first = "ok"
  ```

- **P-024.PF-50** ✅ proved — The Playwright test that finds a proof's failing payload with its input exists. (P-024.I-33, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-50 on pr_ui_tests
  when
    -- "Under a selected proof come its demonstrations"
    input.test is one of {"proofs-tab"}
  ensures
    -- "failing cases first"
    output.present = true
  ```

- **P-024.PF-51** ✅ proved — The Playwright tests that unfold a proof's rule on request and find no proofs in an intent's Changes view exist. (P-024.I-34, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-51 on pr_ui_tests
  when
    -- "is folded under "The rule, as Lastro checks it" and opens on request"
    input.test is one of {"proofs-tab", "proofs-out-of-changes"}
  ensures
    -- "intents in Changes no longer show their proofs"
    output.present = true
  ```

- **P-024.PF-52** ✅ proved — The Playwright tests that list an intent's generated tests in the Proofs tab and none in its Changes view exist. (P-024.I-35, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-52 on pr_ui_tests
  when
    -- "the Proofs tab lists the tests generated for it"
    input.test is one of {"proofs-tab", "proofs-out-of-changes"}
  ensures
    -- "the intent view in Changes does not list them"
    output.present = true
  ```

- **P-024.PF-53** ✅ proved — The Playwright test for the Proofs tab's menu, dots, kind tag, result, payloads, rule and an intent without proofs exists. (P-024.I-36, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-53 on pr_ui_tests
  when
    -- "select intents and proofs in the Proofs tab's menu, check the result dots"
    input.test is one of {"proofs-tab"}
  ensures
    -- "check an intent without proofs"
    output.present = true
  ```

- **P-024.PF-54** ✅ proved — The Playwright test that reads the run history newest first with each run's passed and failed counts exists. (P-024.I-37, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-54 on pr_ui_tests
  when
    -- "The Runs tab lists the proposal's proof runs, newest first"
    input.test is one of {"runs-tab"}
  ensures
    -- "how many proofs passed and failed"
    output.present = true
  ```

- **P-024.PF-55** ✅ proved — The grid marks the first run in which the proof passed, or none when it never passed. (P-024.I-38, pr_first_pass/pr_first_pass)

  ```
  proof P-024.PF-55 on pr_first_pass
  ensures
    -- "the run in which it first passed"
    output.run = (if input.r1 = "passed" then 1 else if input.r2 = "passed" then 2 else if input.r3 = "passed" then 3 else 0)
  ```

- **P-024.PF-56** ✅ proved — The runs a proof took count every run it ran in up to and including its first pass, or every run so far when it never passed. (P-024.I-38, pr_first_pass/pr_first_pass)

  ```
  proof P-024.PF-56 on pr_first_pass
  ensures
    -- "how many runs it took (the runs up to and including that one, or every run so far when it never passed)"
    output.tries = (if input.r1 = "passed" then 1 else if input.r2 = "passed" then (if input.r1 = "absent" then 0 else 1) + 1 else if input.r3 = "passed" then (if input.r1 = "absent" then 0 else 1) + (if input.r2 = "absent" then 0 else 1) + 1 else (if input.r1 = "absent" then 0 else 1) + (if input.r2 = "absent" then 0 else 1) + (if input.r3 = "absent" then 0 else 1))
  ```

- **P-024.PF-57** ✅ proved — The Playwright tests that read each proof's first passing run and attempts, and its state in every run, exist. (P-024.I-38, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-57 on pr_ui_tests
  when
    -- "A grid of proofs by run marks each proof's result in each run"
    input.test is one of {"runs-tab", "proofs-tab"}
  ensures
    -- "the run in which it first passed"
    output.present = true
  ```

- **P-024.PF-58** ✅ proved — The Playwright test that opens a failing proof's troubleshooting with its smallest case, expectation, outcome, likely cause, log and actions exists. (P-024.I-39, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-58 on pr_ui_tests
  when
    -- "Selecting a failing proof opens its troubleshooting"
    input.test is one of {"runs-tab"}
  ensures
    -- "the smallest failing case, what was expected and what happened"
    output.present = true
  ```

- **P-024.PF-59** ✅ proved — The Playwright test for the run history, the grid and a failing proof's troubleshooting exists. (P-024.I-40, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-59 on pr_ui_tests
  when
    -- "open the Runs tab, check the run history and the grid"
    input.test is one of {"runs-tab"}
  ensures
    -- "open a failing proof's troubleshooting"
    output.present = true
  ```

- **P-024.PF-60** ✅ proved — The Playwright test that finds the side menu above the content at 390 px and beside it at 1280 and 1920 px, never scrolling sideways, exists, and no test writes a screenshot. (P-024.I-41, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-60 on pr_ui_tests
  when
    -- "From 1024 px the Changes tab shows the side menu and the selected feature or intent side by side"
    input.test is one of {"menu-beside-content", "no-screenshots"}
  ensures
    -- "nothing scrolls sideways at any width"
    output.present = true
  ```

- **P-024.PF-61** ✅ proved — The Playwright test that drags the border between the side menu and the content and finds the width after a reload exists. (P-024.I-41, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-61 on pr_ui_tests
  when
    -- "the reviewer can drag the border between the menu and the content"
    input.test is one of {"drag-menu-border"}
  ensures
    -- "the width is remembered on that machine"
    output.present = true
  ```

- **P-024.PF-62** ✅ proved — An extraction answer whose sentence before is not in the feature's description, or whose sentence after is not in its after, is refused. (P-024.I-42, pr_intent_sentence/pr_intent_sentence)

  ```
  proof P-024.PF-62 on pr_intent_sentence
  when
    -- "each copied verbatim from the feature's description before and its after"
    input.before = "other" or input.after = "other"
  ensures
    -- "copied verbatim"
    output.accepted = false
  ```

- **P-024.PF-63** ✅ proved — Sentences copied from the feature (one of them empty for a sentence the intent adds or removes) are recorded on the intent, and the approval hash covers them. (P-024.I-42, pr_intent_sentence/pr_intent_sentence)

  ```
  proof P-024.PF-63 on pr_intent_sentence
  when
    -- "the sentence of its feature's description before the change"
    input.before is one of {"quoted", "empty"}
    -- "the sentence after it"
    and input.after is one of {"quoted", "empty"}
    -- "empty for a sentence it adds or removes"
    and (input.before = "quoted" or input.after = "quoted")
  ensures
    -- "Extraction records, for each intent"
    output.accepted
    -- "Extraction records"
    and output.recorded
    -- "the intent's hash covers them"
    and output.hashed
  ```

- **P-024.PF-64** ✅ proved — The Go and .NET SDKs' cross-checks compare recorded sentences, refusals and hashes with the TypeScript SDK's. (P-024.I-42, pr_sdk_facts/pr_sdk_facts)

  ```
  proof P-024.PF-64 on pr_sdk_facts
  when
    -- "identically in the TypeScript, Go and .NET SDKs"
    input.fact is one of {"sentences-go", "sentences-dotnet"}
  ensures
    -- "the intent's hash covers them"
    output.holds = true
  ```

- **P-024.PF-65** ✅ proved — The Playwright test that reads the stack of pull requests with their links, checks and intents, and the message when none is linked, exists. (P-024.I-43, pr_ui_tests/pr_ui_tests)

  ```
  proof P-024.PF-65 on pr_ui_tests
  when
    -- "the pull requests the proposal links, as a stack"
    input.test is one of {"pr-stack"}
  ensures
    -- "with no pull request linked, the section says none implements the proposal yet"
    output.present = true
  ```


## Regression

265 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

43 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Feature map

No other feature depends on the ones this proposal changes.

- UC-001 Extract intents from prose: no surface
- UC-078 See each proof next to the words it checks: route `#/proposals/<id>/proofs`
- UC-101 Lay out the review app across the screen: no surface
- UC-102 Review a proposal like a pull request: route `#/proposals/<id>/<tab>`, screen `#/proposals/<id>`; depends on UC-076
- UC-103 Review the features a proposal changes: route `#/proposals/<id>/features`; depends on UC-005, UC-047, UC-102, UC-104
- UC-104 Demonstrate what each intent changes: screen `#/proposals/<id>/features/<feature>/<intent>`; depends on UC-046
- UC-105 Follow proof runs and troubleshoot a failing proof: route `#/proposals/<id>/runs`; depends on UC-026, UC-027

## Snapshots

- after examples `docs/P-024/UC-001/I-42/after/examples-extraction_rules.json` sha256:f6ba77427af9eec0ad080cefdaa269fff34f43c5cee2bba714ebe9a235307a58
- after examples `docs/P-024/UC-001/I-42/after/examples-pr_intent_sentence.json` sha256:fded5c1db4573c5c38917e653c7caafb6be3e7e55821d7d3bc499c17240851a7
- after examples `docs/P-024/UC-001/I-42/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-001/I-42/after/examples-reextraction_request.json` sha256:828d2db177441b4c93f680fd7df7a7ebaccde179fa3203c72941aec00a7acf51
- after contract `docs/P-024/UC-001/I-42/after/model-extraction_rules.json` sha256:1c951ef34d72dd1b3d0d35ba95521a6d021c5970b182ac068d1ca4887bbceee1
- after contract `docs/P-024/UC-001/I-42/after/model-pr_intent_sentence.json` sha256:c3a3d8f0dd34cae93ea0539f1d6237604a20b119813c131396d0b65dc95c84d5
- after contract `docs/P-024/UC-001/I-42/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-001/I-42/after/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- before examples `docs/P-024/UC-001/I-42/before/examples-extraction_rules.json` sha256:6d137aba6c40a25a4d50bb5565f0062dea9ec5983eb96fbdd74b7426bb93cd26
- before examples `docs/P-024/UC-001/I-42/before/examples-reextraction_request.json` sha256:f5ac9534fbbf27a1b842c170c5c88f5f408d5132c9010eaf4da1b967c2e0708b
- before contract `docs/P-024/UC-001/I-42/before/model-extraction_rules.json` sha256:1c951ef34d72dd1b3d0d35ba95521a6d021c5970b182ac068d1ca4887bbceee1
- before contract `docs/P-024/UC-001/I-42/before/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- after examples `docs/P-024/UC-078/I-28/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-28/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-28/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-28/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-28/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-28/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-28/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-28/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-28/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-28/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-28/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-28/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-29/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-29/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-29/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-29/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-29/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-29/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-29/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-29/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-29/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-29/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-29/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-29/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-30/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-30/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-30/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-30/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-30/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-30/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-30/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-30/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-30/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-30/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-30/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-30/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-31/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-31/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-31/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-31/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-31/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-31/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-31/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-31/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-31/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-31/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-31/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-31/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-32/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-32/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-32/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-32/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-32/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-32/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-32/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-32/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-32/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-32/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-32/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-32/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-33/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-33/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-33/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-33/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-33/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-33/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-33/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-33/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-33/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-33/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-33/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-33/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-34/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-34/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-34/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-34/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-34/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-34/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-34/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-34/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-34/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-34/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-34/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-34/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-35/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-35/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-35/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-35/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-35/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-35/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-35/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-35/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-35/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-35/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-35/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-35/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-078/I-36/after/examples-pr_payload_order.json` sha256:88a643d06c37bdf36af6120b502983284fef1e16c08d950b0d824f200488073c
- after examples `docs/P-024/UC-078/I-36/after/examples-pr_proof_kind.json` sha256:8374263909bbceebeace7619677e23e3cb858dd33b72fd008c2c2b326761f9c0
- after examples `docs/P-024/UC-078/I-36/after/examples-pr_proof_result.json` sha256:9f17466840de8a202d47c83b45ce771b91d12c8c913277d7b164232a24dfeeec
- after examples `docs/P-024/UC-078/I-36/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-078/I-36/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-024/UC-078/I-36/after/model-pr_payload_order.json` sha256:b2dfc16e074665a253e9244eab7234e5bb76deb04960feaad3a7bd68ad8fc6ab
- after contract `docs/P-024/UC-078/I-36/after/model-pr_proof_kind.json` sha256:50af132568fc6b2195697aff3a6ddc1531092e8a34e62134c87dc0eba94dbb69
- after contract `docs/P-024/UC-078/I-36/after/model-pr_proof_result.json` sha256:e17c78dd01c45ed5990a6611315ac20426eb30c6cbb6051bbae4e2dcff648cce
- after contract `docs/P-024/UC-078/I-36/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-078/I-36/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- before examples `docs/P-024/UC-078/I-36/before/examples-review_quote.json` sha256:f0a7df0b74aa8d4adf2055117b9d165a1fe9feb4a7706627d37d004c1ffb28c0
- before contract `docs/P-024/UC-078/I-36/before/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- after examples `docs/P-024/UC-101/I-41/after/examples-column_resize.json` sha256:4a275d2d275f48da0ea99436352ae4699bfab863e90e80b97a854465ac60abc4
- after examples `docs/P-024/UC-101/I-41/after/examples-layout_tests.json` sha256:b74894f453d410456f35d52e76d061f2dd562a69c5a46ac413adc286bca38073
- after examples `docs/P-024/UC-101/I-41/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after examples `docs/P-024/UC-101/I-41/after/examples-proposal_columns.json` sha256:b8abe3c87354201edae92118f440d14928e50df7603620a60d92c3ff9e877f14
- after contract `docs/P-024/UC-101/I-41/after/model-column_resize.json` sha256:36119a45dd78bcc45a64ffe66654b291c3c9420bba23c91e596cec957a8b7f3c
- after contract `docs/P-024/UC-101/I-41/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after contract `docs/P-024/UC-101/I-41/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after contract `docs/P-024/UC-101/I-41/after/model-proposal_columns.json` sha256:85da906c9397502d4f7e893eb62195370c4e91fad16e8ba1a51f09057faa16b2
- before examples `docs/P-024/UC-101/I-41/before/examples-column_resize.json` sha256:79222a721998702ede13cddb809c8e13a6f346aac464dd6181187a46d9ae9818
- before examples `docs/P-024/UC-101/I-41/before/examples-layout_tests.json` sha256:8163722b5a1729e1806ac5744b461afb2312a71c2b89a841733b8e1a4775e302
- before examples `docs/P-024/UC-101/I-41/before/examples-proposal_columns.json` sha256:5cd42af185b58aac0e9a1ce608dcd06eaae9e52b473673a34a0501b18c77a008
- before contract `docs/P-024/UC-101/I-41/before/model-column_resize.json` sha256:36119a45dd78bcc45a64ffe66654b291c3c9420bba23c91e596cec957a8b7f3c
- before contract `docs/P-024/UC-101/I-41/before/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- before contract `docs/P-024/UC-101/I-41/before/model-proposal_columns.json` sha256:85da906c9397502d4f7e893eb62195370c4e91fad16e8ba1a51f09057faa16b2
- after examples `docs/P-024/UC-102/I-01/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-01/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-102/I-02/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-02/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-102/I-03/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-03/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-102/I-04/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-04/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-102/I-05/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-05/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-102/I-06/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-06/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-102/I-07/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-07/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-102/I-43/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-102/I-43/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-08/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-08/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-08/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-08/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-08/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-08/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-08/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-08/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-08/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-08/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-08/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-08/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-08/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-08/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-09/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-09/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-09/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-09/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-09/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-09/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-09/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-09/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-09/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-09/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-09/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-09/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-09/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-09/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-10/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-10/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-10/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-10/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-10/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-10/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-10/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-10/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-10/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-10/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-10/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-10/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-10/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-10/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-11/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-11/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-11/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-11/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-11/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-11/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-11/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-11/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-11/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-11/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-11/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-11/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-11/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-11/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-12/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-12/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-12/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-12/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-12/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-12/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-12/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-12/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-12/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-12/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-12/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-12/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-12/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-12/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-13/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-13/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-13/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-13/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-13/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-13/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-13/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-13/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-13/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-13/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-13/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-13/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-13/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-13/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-14/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-14/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-14/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-14/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-14/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-14/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-14/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-14/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-14/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-14/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-14/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-14/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-14/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-14/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-15/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-15/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-15/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-15/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-15/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-15/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-15/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-15/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-15/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-15/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-15/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-15/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-15/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-15/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-16/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-16/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-16/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-16/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-16/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-16/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-16/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-16/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-16/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-16/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-16/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-16/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-16/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-16/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-103/I-17/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-024/UC-103/I-17/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-024/UC-103/I-17/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-024/UC-103/I-17/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-024/UC-103/I-17/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-024/UC-103/I-17/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-024/UC-103/I-17/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-103/I-17/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-024/UC-103/I-17/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-024/UC-103/I-17/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-024/UC-103/I-17/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-024/UC-103/I-17/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-024/UC-103/I-17/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-024/UC-103/I-17/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-18/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-18/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-18/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-18/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-18/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-18/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-18/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-18/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-19/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-19/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-19/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-19/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-19/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-19/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-19/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-19/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-20/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-20/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-20/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-20/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-20/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-20/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-20/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-20/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-21/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-21/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-21/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-21/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-21/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-21/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-21/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-21/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-22/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-22/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-22/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-22/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-22/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-22/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-22/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-22/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-23/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-23/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-23/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-23/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-23/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-23/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-23/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-23/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-24/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-24/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-24/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-24/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-24/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-24/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-24/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-24/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-25/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-25/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-25/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-25/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-25/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-25/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-25/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-25/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-26/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-26/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-26/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-26/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-26/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-26/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-26/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-26/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-104/I-27/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-024/UC-104/I-27/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-024/UC-104/I-27/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-024/UC-104/I-27/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-104/I-27/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-024/UC-104/I-27/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-024/UC-104/I-27/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-024/UC-104/I-27/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-105/I-37/after/examples-pr_first_pass.json` sha256:3ad3b77170514df0aa516755fe765e6208fcdea756ec1360b99ac05b0fbfa41a
- after examples `docs/P-024/UC-105/I-37/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-105/I-37/after/model-pr_first_pass.json` sha256:4de2d0a76b5e5f7b3772c4173ed98493fa42df1eb7864807d2cb302543df0b4b
- after contract `docs/P-024/UC-105/I-37/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-105/I-38/after/examples-pr_first_pass.json` sha256:3ad3b77170514df0aa516755fe765e6208fcdea756ec1360b99ac05b0fbfa41a
- after examples `docs/P-024/UC-105/I-38/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-105/I-38/after/model-pr_first_pass.json` sha256:4de2d0a76b5e5f7b3772c4173ed98493fa42df1eb7864807d2cb302543df0b4b
- after contract `docs/P-024/UC-105/I-38/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-105/I-39/after/examples-pr_first_pass.json` sha256:3ad3b77170514df0aa516755fe765e6208fcdea756ec1360b99ac05b0fbfa41a
- after examples `docs/P-024/UC-105/I-39/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-105/I-39/after/model-pr_first_pass.json` sha256:4de2d0a76b5e5f7b3772c4173ed98493fa42df1eb7864807d2cb302543df0b4b
- after contract `docs/P-024/UC-105/I-39/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-024/UC-105/I-40/after/examples-pr_first_pass.json` sha256:3ad3b77170514df0aa516755fe765e6208fcdea756ec1360b99ac05b0fbfa41a
- after examples `docs/P-024/UC-105/I-40/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-024/UC-105/I-40/after/model-pr_first_pass.json` sha256:4de2d0a76b5e5f7b3772c4173ed98493fa42df1eb7864807d2cb302543df0b4b
- after contract `docs/P-024/UC-105/I-40/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- P-024.I-42 UC-001 examples examples-extraction_rules.json: 0 row(s) changed
- P-024.I-42 UC-001 examples examples-reextraction_request.json: 0 row(s) changed
- P-024.I-42 UC-001 contract model-extraction_rules.json: 0 field change(s)
- P-024.I-42 UC-001 contract model-reextraction_request.json: 0 field change(s)
- P-024.I-28 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-28 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-29 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-29 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-30 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-30 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-31 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-31 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-32 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-32 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-33 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-33 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-34 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-34 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-35 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-35 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-36 UC-078 examples examples-review_quote.json: 0 row(s) changed
- P-024.I-36 UC-078 contract model-review_quote.json: 0 field change(s)
- P-024.I-41 UC-101 examples examples-column_resize.json: 0 row(s) changed
- P-024.I-41 UC-101 examples examples-layout_tests.json: 0 row(s) changed
- P-024.I-41 UC-101 examples examples-proposal_columns.json: 0 row(s) changed
- P-024.I-41 UC-101 contract model-column_resize.json: 0 field change(s)
- P-024.I-41 UC-101 contract model-layout_tests.json: 0 field change(s)
- P-024.I-41 UC-101 contract model-proposal_columns.json: 0 field change(s)

## Decisions

- **D1** Who builds an intent's demonstrations, and how much of that does this proposal build? → Agent handoff now (Iury)
- **D2** Does the top bar's language switch change only this reviewer's view, or the project's language? → This reviewer's view (Iury)
- **D3** Can the reviewer still drag the border between the side menu and the content? → Keep dragging (Iury)
- **D4** What does Request changes record on an intent? → A thread that blocks (Iury)
- **D5** How does the app know which sentence of the feature an intent changed? → Extraction records it (Iury)

## Not promised

- The Conversation tab keeps today's review card, stage checklist, decisions and threads; this proposal does not change what it shows.
- How the proposals and features lists look, beyond saying "feature".
- What Next intent does on the proposal's last intent.
- Who writes a failing proof's likely cause: no AI step writes it; it is what the run's report says.
- That Lastro installs the demonstration tools (browser driver, video encoder, staging address) itself.
- Any new review action in the proposal file beyond approve, amend, reject and comment threads.

