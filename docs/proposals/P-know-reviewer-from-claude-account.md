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

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-identify-the-reviewer` (approved): The reviewer is the GitHub account signed in to the GitHub CLI on this machine; without one, git's user.name; LASTRO_REVIEWER, when set, overrides both, only for tests and CI.
- **I-02** add `F-identify-the-reviewer` (approved): Lastro reads the active github.com account from `gh auth status`: its login is the reviewer's name and its avatar is the account's picture on GitHub.
- **I-03** add `F-identify-the-reviewer` (approved): When the GitHub CLI has no signed-in account, git's user.name is the reviewer's name and the picture is the name's initials.
- **I-04** add `F-identify-the-reviewer` (approved): When neither the GitHub CLI nor git gives a name, the header says no reviewer was found and how to sign in (`gh auth login`), and review actions are refused until then.
- **I-05** add `F-identify-the-reviewer` (approved): Lastro never shows or records an email address or a token of the reviewer's accounts.
- **I-06** add `F-identify-the-reviewer` (approved): The agent never reviews: a review action under an agent's name (claude, codex, agent, assistant, ai, bot) is refused, whatever source gave the name.
- **I-07** add `F-identify-the-reviewer` (approved): The review app's header shows only the reviewer's avatar and name, with no "Reviewing as" and no source; it is not interactive, so the reviewer cannot change who is reviewing from the page, and every action is recorded as the reviewer the server found.
- **I-08** add `F-identify-the-reviewer` (approved): `lastro ui` and the plugin's hooks start the review app with the reviewer found this way, and the plugin's review says in one line who will be recorded as the reviewer.
- **I-09** add `F-identify-the-reviewer` (approved): `lastro whoami` prints the reviewer Lastro would use, its avatar and where it came from as JSON; `lastro review --as <name>` keeps taking the name it is given; the Go and .NET CLIs find the reviewer the same way.

## Applied

- add `F-identify-the-reviewer`

Proofs:

- `P-env-overrides-for-tests.F-identify-the-reviewer`
- `P-github-then-git.F-identify-the-reviewer`
- `P-active-github-account.F-identify-the-reviewer`
- `P-github-avatar.F-identify-the-reviewer`
- `P-git-name-with-initials.F-identify-the-reviewer`
- `P-no-reviewer-refuses-actions.F-identify-the-reviewer`
- `P-no-reviewer-header-test.F-identify-the-reviewer`
- `P-no-email-or-token-found.F-identify-the-reviewer`
- `P-no-email-or-token-shown.F-identify-the-reviewer`
- `P-agent-name-refused.F-identify-the-reviewer`
- `P-recorded-as-server-reviewer.F-identify-the-reviewer`
- `P-header-tests.F-identify-the-reviewer`
- `P-plugin-names-the-reviewer.F-identify-the-reviewer`
- `P-whoami-in-three-clis.F-identify-the-reviewer`
