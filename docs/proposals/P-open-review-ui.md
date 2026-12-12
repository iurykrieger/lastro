# The plugin opens the proposal in the review UI every time intents are extracted

Reviewing intents is the step that replaces code review, so it should happen in Lastro's own review UI, where the
intents, their views and the before and after pictures render, and not as text in the agent's chat. The plugin makes
that automatic in every session of every user who installs it, in Claude Code and in Codex, with no setup per session.

## `lastro ui` serves the review UI from the CLI

The review app ships with the `lastro` npm package as a built static site. `lastro ui [<P>]` serves it with the same
review API the app uses today, over the workspace in `.lastro/`, on `127.0.0.1` only, on the first free port from 5175,
and prints the address of the proposal's page as JSON (`{ "url": ..., "pid": ... }`). Only one server runs per
workspace: a second `lastro ui` reuses the running one, found through `.lastro/plugin/ui.json`, and prints its address.
The server stops by itself after 30 minutes with no request. The Go and .NET CLIs start the same server through the TS
CLI when Node is installed, and otherwise print how to start it.

## The plugin opens it whenever intents wait for review

Whenever a `lastro` command leaves a proposal with intents or decisions waiting for the reviewer (a new proposal, a
re-extraction, or a derivation that sends intents back), the plugin's PostToolUse hook starts `lastro ui` for that
proposal and tells the agent to open its address in the browser built into the agent's app when it has one (the
Claude Desktop app's browser, for example) and to wait. When the agent has no browser of its own, the hook opens the
address in the system's default browser itself. It opens the page once per proposal and once more each time
something new waits for review, never on every command.

The agent no longer asks each decision and intent in the chat: it says in one line that the review is open in the
review UI, with the address, and waits. The reviewer approves, amends, rejects and answers in the UI, which records
each action through the SDK with the reviewer's name from `LASTRO_REVIEWER` or git, never an agent's. When the review
is complete, the next `lastro status` the agent runs shows it, and the agent goes on to derivation and implementation.
Until then, the existing gate keeps refusing source edits.

When the UI cannot start (no Node, or the port range is taken), the hook says so and the review falls back to the chat
review the plugin does today.

## Tests

The plugin's tests check, through the real CLI, that a new proposal starts the server once and asks the agent to open
the page, that a second command on the same proposal does not open it again, that a re-extraction does, and that a
failed start falls back to the chat review. The review app's Playwright tests run against the server `lastro ui`
starts, not only against the Vite dev server.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-serve-review-ui` (approved): The lastro npm package includes the review app as a built static site.
- **I-02** add `F-serve-review-ui` (approved): lastro ui [<P>] serves the review app with its review API over .lastro/, on 127.0.0.1 only, on the first free port from 5175, and prints the proposal page's address and the server's pid as JSON.
- **I-03** add `F-serve-review-ui` (approved): A second lastro ui on the same workspace reuses the running server, found through .lastro/plugin/ui.json, and prints its address.
- **I-04** add `F-serve-review-ui` (approved): The server stops by itself after 30 minutes without a request.
- **I-05** add `F-serve-review-ui` (approved): The Go and .NET CLIs start the same server through the TS CLI when Node is installed, and otherwise print how to start it.
- **I-06** modify `F-review-intents-like-a-pull-request` (approved): Whenever a lastro command leaves a proposal with intents or decisions waiting (new proposal, re-extraction, or a derivation sending intents back), the PostToolUse hook starts lastro ui for it and asks the agent to open the address in its app's built-in browser and wait.
- **I-07** modify `F-review-intents-like-a-pull-request` (approved): When the agent has no browser of its own, the hook opens the address in the system's default browser.
- **I-08** modify `F-review-intents-like-a-pull-request` (approved): The page is opened once per proposal and again only when something new waits for review, never on every command.
- **I-09** modify `F-review-intents-like-a-pull-request` (approved): The agent no longer asks decisions and intents in the chat; it says in one line that the review is open in the UI, with the address, and waits.
- **I-10** modify `F-review-intents-like-a-pull-request` (approved): The UI records each review action through the SDK with the reviewer's name from LASTRO_REVIEWER or git, never an agent's.
- **I-11** modify `F-review-intents-like-a-pull-request` (approved): When the review is complete, the next lastro status shows it and the agent goes on to derivation and implementation; until then the gate keeps refusing source edits.
- **I-12** modify `F-review-intents-like-a-pull-request` (approved): When the UI cannot start (no Node, or no free port), the hook says so and the review falls back to the chat review.
- **I-13** modify `F-review-intents-like-a-pull-request` (approved): The plugin's tests check through the real CLI that a new proposal starts the server once and asks to open the page, a second command does not, a re-extraction does, and a failed start falls back to chat; the review app's Playwright tests run against the lastro ui server.

## Applied

- add `F-serve-review-ui`
- modify `F-review-intents-like-a-pull-request`

Proofs:

- `P-package-ships-review-app.F-serve-review-ui`
- `P-first-free-port-on-loopback.F-serve-review-ui`
- `P-prints-page-and-pid.F-serve-review-ui`
- `P-reuses-running-server.F-serve-review-ui`
- `P-stops-after-30-idle-minutes.F-serve-review-ui`
- `P-other-clis-through-node.F-serve-review-ui`
- `P-starts-ui-when-new-review-waits.F-review-intents-like-a-pull-request`
- `P-asks-agent-to-open.F-review-intents-like-a-pull-request`
- `P-opens-system-browser.F-review-intents-like-a-pull-request`
- `P-opens-only-for-something-new.F-review-intents-like-a-pull-request`
- `P-agent-waits-instead-of-asking.F-review-intents-like-a-pull-request`
- `P-review-recorded-as-the-person.F-review-intents-like-a-pull-request`
- `P-edits-wait-for-the-review.F-review-intents-like-a-pull-request`
- `P-falls-back-to-chat.F-review-intents-like-a-pull-request`
- `P-tests-keep-it-true.F-review-intents-like-a-pull-request`
