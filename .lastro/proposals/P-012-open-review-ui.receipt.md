# Receipt: P-012 The plugin opens the proposal in the review UI every time intents are extracted

Status: **applied** · submitted by Iury · baseline `sha256:6720a01fec868f0a954688195aa26d7aaf4eaf3df2406a06b2bed726a50a15a4` · approval `sha256:2e0b95fa1e07ad92787efa6b128a6533bedef827929eb8146428324356bf8751`

Ships the review app with the CLI as lastro ui, and has the plugin open it in the agent's built-in browser (or the system browser) whenever intents wait for review, instead of reviewing in the chat.

## Use cases

### ➕ UC-076 Serve the review UI from the CLI (add)

- After: The lastro npm package ships the review app as a built static site. lastro ui [<P>] serves it with the review API over the workspace in .lastro/, on 127.0.0.1 only, on the first free port from 5175, and prints {url, pid} as JSON with the proposal page's address. One server runs per workspace: a second lastro ui reuses it through .lastro/plugin/ui.json. The server stops after 30 minutes without a request. The Go and .NET CLIs start the same server through the TS CLI when Node is installed and otherwise print how to start it.
- **P-012.I-01** `approved` The lastro npm package includes the review app as a built static site.
- **P-012.I-02** `approved` lastro ui [<P>] serves the review app with its review API over .lastro/, on 127.0.0.1 only, on the first free port from 5175, and prints the proposal page's address and the server's pid as JSON.
- **P-012.I-03** `approved` A second lastro ui on the same workspace reuses the running server, found through .lastro/plugin/ui.json, and prints its address.
- **P-012.I-04** `approved` The server stops by itself after 30 minutes without a request.
- **P-012.I-05** `approved` The Go and .NET CLIs start the same server through the TS CLI when Node is installed, and otherwise print how to start it.
- Gains: P-012.PF-01, P-012.PF-02, P-012.PF-03, P-012.PF-04, P-012.PF-05, P-012.PF-06

### ✏️ UC-040 Review intents like a pull request (modify)

- Before: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md, run lastro propose (answering handoffs itself), show the user the review the plugin renders as Markdown (the PostToolUse hook adds it to the agent's context after the first lastro command that shows a new or re-extracted proposal in a session, and a one-line summary after later ones; lastro-plugin.mjs review prints it), then ask the user every open decision and, per intent, shown with the existing proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>, until lastro status is ready; then lastro derive writes the proposal's proofs. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers. An intent that came back to review after an approval is shown with its previous wording next to the new one, added and removed words marked and the reason (its text changed, or it only moved to another use case), in the plugin's Markdown review and in the review app.
- After: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md and run lastro propose (answering handoffs itself). Whenever a lastro command leaves a proposal with intents or decisions waiting for the reviewer (a new proposal, a re-extraction, or a derivation that sends intents back), the PostToolUse hook starts lastro ui for that proposal and tells the agent to open its address in the browser built into its app (such as Claude Desktop's) and wait; when the agent has no browser of its own the hook opens the address in the system's default browser. It opens the page once per proposal and again only when something new waits. The agent does not ask decisions and intents in the chat: it says in one line that the review is open, with the address, and waits. The reviewer approves, amends, rejects and answers in the UI, which records each action through the SDK as the reviewer (LASTRO_REVIEWER or git, never an agent's name); once lastro status shows the review complete, lastro derive writes the proposal's proofs and implementation starts, the gate refusing source edits until then. When the UI cannot start (no Node, or no free port), the hook says so and the chat review is used: the plugin renders the review as Markdown, the agent asks the user every open decision and, per intent with the proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers.
- **P-012.I-06** `approved` Whenever a lastro command leaves a proposal with intents or decisions waiting (new proposal, re-extraction, or a derivation sending intents back), the PostToolUse hook starts lastro ui for it and asks the agent to open the address in its app's built-in browser and wait.
- **P-012.I-07** `approved` When the agent has no browser of its own, the hook opens the address in the system's default browser.
- **P-012.I-08** `approved` The page is opened once per proposal and again only when something new waits for review, never on every command.
- **P-012.I-09** `approved` The agent no longer asks decisions and intents in the chat; it says in one line that the review is open in the UI, with the address, and waits.
- **P-012.I-10** `approved` The UI records each review action through the SDK with the reviewer's name from LASTRO_REVIEWER or git, never an agent's.
- **P-012.I-11** `approved` When the review is complete, the next lastro status shows it and the agent goes on to derivation and implementation; until then the gate keeps refusing source edits.
- **P-012.I-12** `approved` When the UI cannot start (no Node, or no free port), the hook says so and the review falls back to the chat review.
- **P-012.I-13** `approved` The plugin's tests check through the real CLI that a new proposal starts the server once and asks to open the page, a second command does not, a re-extraction does, and a failed start falls back to chat; the review app's Playwright tests run against the lastro ui server.
- Gains: P-012.PF-07, P-012.PF-08, P-012.PF-09, P-012.PF-10, P-012.PF-11, P-012.PF-12, P-012.PF-13, P-012.PF-14, P-012.PF-15

## Proofs

- **P-012.PF-01** ✅ proved — The lastro package's files include the built review app and the CLI, and none of the sources, tests or subjects. (P-012.I-01, package_files/package_files)
  - `ensures out.shipped ⇔ ((in.file = "review/index.html") ∨ (in.file = "review/assets/index.js") ∨ (in.file = "dist/src/cli.js") ∨ (in.file = "dist/src/ui/server.js"))`
- **P-012.PF-02** ✅ proved — With the first N ports from 5175 taken, the server listens on port 5175 + N, on 127.0.0.1 only. (P-012.I-02, ui_port/ui_port)
  - `ensures (out.port = (5175 + in.taken)) ∧ out.loopback`
- **P-012.PF-03** ✅ proved — lastro ui always prints the proposals page of the running server and that server's pid. (P-012.I-02, ui_reuse/ui_reuse)
  - `ensures out.printsAddress`
- **P-012.PF-04** ✅ proved — lastro ui reuses the server exactly when ui.json names one and it answers for this workspace. (P-012.I-03, ui_reuse/ui_reuse)
  - `ensures out.reused ⇔ (in.recorded ∧ in.answers)`
- **P-012.PF-05** ✅ proved — The server stops exactly when 30 minutes or more passed since its last request. (P-012.I-04, ui_idle/ui_idle)
  - `ensures (out.stops ⇔ (in.minutes ≥ 30)) ∧ (out.idleMinutes = 30)`
- **P-012.PF-06** ✅ proved — lastro-go ui and the .NET CLI's ui start the review UI through the TypeScript CLI exactly when Node.js is on the PATH, and otherwise print how to start it. (P-012.I-05, other_clis/other_clis)
  - `ensures (out.delegated ⇔ in.node) ∧ (out.hint ⇔ ¬in.node)`
- **P-012.PF-07** ✅ proved — After a lastro command, the hook starts lastro ui exactly when something new waits for review and the UI is on. (P-012.I-06, review_ui_open/review_ui_open)
  - `ensures out.started ⇔ (in.fresh ∧ ¬in.off)`
- **P-012.PF-08** ✅ proved — The agent is asked to open the page in its app's browser exactly when the UI started for something new and the agent has a browser of its own. (P-012.I-06, review_ui_open/review_ui_open)
  - `ensures out.asksAgent ⇔ ((in.fresh ∧ ¬in.off) ∧ in.starts ∧ (in.browser = "agent"))`
- **P-012.PF-09** ✅ proved — The hook opens the page in the system's default browser exactly when the UI started for something new and the agent has no browser of its own. (P-012.I-07, review_ui_open/review_ui_open)
  - `ensures out.systemOpened ⇔ ((in.fresh ∧ ¬in.off) ∧ in.starts ∧ (in.browser = "system"))`
- **P-012.PF-10** ✅ proved — When nothing new waits for review, the hook neither starts the UI nor opens a browser, and the review is not asked again. (P-012.I-08, review_ui_open/review_ui_open)
  - `requires ¬in.fresh ∧ ¬in.off; ensures ¬out.started ∧ ¬out.systemOpened ∧ ¬out.asksAgent ∧ out.waits ∧ ¬out.asksInChat`
- **P-012.PF-11** ✅ proved — Whenever the review is in the UI, the agent is told to say where the review is and wait, and never gets the review to ask in the chat. (P-012.I-09, review_ui_open/review_ui_open)
  - `requires ¬in.off ∧ (¬in.fresh ∨ in.starts); ensures out.waits ∧ ¬out.asksInChat`
- **P-012.PF-12** ✅ proved — A review action from the UI, as the default reviewer from LASTRO_REVIEWER, is recorded exactly when that name is not an agent's. (P-012.I-10, ui_reviewer/ui_reviewer)
  - `ensures out.defaultFromEnv ∧ (out.recorded ⇔ ((in.name ≠ "claude") ∧ (in.name ≠ "Codex") ∧ (in.name ≠ "agent") ∧ (in.name ≠ "bot")))`
- **P-012.PF-13** ✅ proved — While the proposal is not approved, the gate is in review and refuses source edits. (P-012.I-11, edit_gate/edit_gate)
  - `requires ¬in.approved; ensures (out.phase = "review-pending") ∧ ¬out.allowEdit`
- **P-012.PF-14** ✅ proved — When something new waits and the UI cannot start, the hook says so and hands the agent the review to ask in the chat. (P-012.I-12, review_ui_open/review_ui_open)
  - `requires (in.fresh ∧ ¬in.off) ∧ ¬in.starts; ensures out.saysFailed ∧ out.asksInChat ∧ ¬out.waits`
- **P-012.PF-15** ✅ proved — The plugin's tests cover the first opening, the system browser and the fallback through the real CLI, and the review app's Playwright tests run against lastro ui. (P-012.I-13, ui_tests/ui_tests)
  - `ensures out.present`

## Regression

147 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-035, UC-038, UC-045

## Decisions

- **D1** P-008 proposes reviewing in the lastro-board pane inside Claude Code. When the pane is installed, where should the review open? → Always the review UI (Iury)

## Not promised

- Reaching the review UI from another machine; the server listens on 127.0.0.1 only.
- Authentication in the review UI beyond the reviewer's name.
- Controlling the Claude Desktop browser from the hook itself; the agent opens the page with its own browser tools.

