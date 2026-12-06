# Know the reviewer from the Claude account

The review app and the plugin need the reviewer's name to record each approval, amendment, rejection and answer.
Today the name comes from `LASTRO_REVIEWER` or, failing that, from git's `user.name`, which is often missing or
different from the name people know the reviewer by. A person who reviews through Claude is already signed in to a
Claude account, so Lastro uses that account's name as the reviewer when nothing more specific is set.

## Where the reviewer's name comes from

The reviewer is found in this order, and the first one that gives a name wins:

1. `LASTRO_REVIEWER`, as today (set to an empty value, it still makes every reviewer type their name).
2. The Claude account signed in on this machine: the account's display name, read from Claude Code's own account
   record on this machine (or the Claude desktop app's when Claude Code has none). Lastro reads only the name and the
   email address, never a token, and never calls the network to find them.
3. git's `user.name`, as today.

When none gives a name, the review app asks the reviewer to type it, as today.

## The reviewer is a person, never the agent

The account is the human who signed in to Claude, not the agent that runs in it: the agent still never reviews, and a
name that belongs to an agent (claude, codex, agent, assistant, ai, bot) is still refused wherever it comes from. When
the account has no display name, Lastro uses the part of its email address before the `@`, and it never records or
shows the full email address.

## Where people see it

The review app's header shows the reviewer's name and where it came from (environment, Claude account or git), and the
reviewer can still change it for the session. `lastro ui` and the plugin's hooks start the review app with that
reviewer, and the plugin's review says in one line who will be recorded as the reviewer. The CLI's `lastro review
--as <name>` keeps taking the name it is given; `lastro whoami` prints the reviewer Lastro would use and its source as
JSON. The Go and .NET CLIs find the reviewer the same way.

## Tests

The SDK and plugin tests run with a fake home folder that holds a Claude account record, one without a display name
and one with none at all, and check the order above, the email fallback, that a token in the record is never read
into the output, and that an agent's name is refused. The review app's Playwright tests check the header shows the
reviewer and its source.
