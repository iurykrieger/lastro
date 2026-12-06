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
