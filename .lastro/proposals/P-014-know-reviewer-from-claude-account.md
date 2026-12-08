# Know the reviewer from GitHub

The review app and the plugin need the reviewer's name to record each approval, amendment, rejection and answer.
The GitHub CLI (`gh`) is a required dependency of Lastro, so every reviewer's machine already has a GitHub account
signed in to it. Lastro uses that account as the reviewer: its login, and its avatar in the review app.

## Where the reviewer comes from

The reviewer is the GitHub account signed in to the GitHub CLI on this machine (`gh auth status`, the active account
on github.com): its login is the reviewer's name, and its avatar is the account's picture on GitHub.

When the GitHub CLI has no signed-in account, the reviewer is git's identity on this machine: `user.name` is the
reviewer's name, and the picture is the name's initials, because git has no picture. When neither gives a name, the
header says that no reviewer was found and how to sign in (`gh auth login`), and review actions are refused until then.

`LASTRO_REVIEWER` stays only as an override for tests and CI: when it is set, its value is the reviewer, with the
initials as the picture.

## The reviewer is a person, never the agent

The agent never reviews: a name that belongs to an agent (claude, codex, agent, assistant, ai, bot) is still refused
wherever it comes from. Lastro never shows or records an email address or a token.

## Where people see it

The review app's header shows only the reviewer's avatar and name, at the top, and nothing else: no "Reviewing as", no
source. It is not interactive: the reviewer cannot change who is reviewing from the page, and every action is recorded
as the reviewer the server found. `lastro ui` and the plugin's hooks start the review app with that reviewer, and the
plugin's review says in one line who will be recorded as the reviewer. The CLI's `lastro review --as <name>` keeps
taking the name it is given; `lastro whoami` prints the reviewer Lastro would use (name, avatar and where it came from)
as JSON. The Go and .NET CLIs find the reviewer the same way.

## Tests

The SDK and plugin tests run with a fake GitHub CLI that has a signed-in account, one with none, and a git identity,
and check the order above, that no email or token reaches the output, and that an agent's name is refused. The review
app's Playwright tests check the header shows only the avatar and the name, and that it offers no way to change them.
