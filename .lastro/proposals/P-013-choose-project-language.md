# Choose the language of a project

Lastro speaks English today: the review app, the plugin's review and board, the CLI's messages and every text the AI
steps write. A team that works in another language reads and reviews everything in English. Each project chooses its
own language instead, so a team in Brazil reviews in Portuguese and a team in the United States in English.

## One setting per project

`.lastro/config.json` holds the project's language as a BCP 47 tag under `language`, such as `"en-US"` or `"pt-BR"`.
Without it the language is `en-US`. `lastro init --language <tag>` sets it in a new workspace, and
`lastro config language <tag>` changes it in an existing one. The TypeScript, Go and .NET SDKs read the same setting.

## The review app has a language selector

The review app's header has a language selector that lists the languages Lastro ships (en-US and pt-BR) and shows the
project's current one. Choosing another writes the new tag to `.lastro/config.json` through the review API, and the app
redraws in that language right away, for every reviewer of that workspace.

## What the language changes

- The review app, the plugin's Markdown review, the progress board and the Lastro pane show their labels, buttons,
  explanations and messages in the project's language.
- The CLI's human-readable messages (errors, warnings and the next step it suggests) are written in the project's
  language.
- The AI steps write in the project's language: the names and descriptions of intents, features, decisions and proofs
  that extraction and derivation produce. The prompt tells the model which language to write in.

A language Lastro does not ship falls back to en-US for everything Lastro writes itself, with a warning saying so,
while the AI steps still write in the requested language.

## What the language never changes

Ids, slugs, statuses, verdicts, JSON keys, CLI commands and flags, LSL and the proofs' expressions stay the same in
every language, so the wire format, the hashes and the three SDKs' cross-checks do not depend on it. Changing the
language does not translate proposals, features or proofs written before: only later extractions and derivations use
the new language, so nothing already approved comes back to review because of it.

## Tests

The SDKs' tests check that the setting is read, defaulted and written the same way in the three SDKs and that the
prompts name the language. The review app's Playwright tests switch the selector to pt-BR on the fixture workspace,
check the labels change and the setting is written, and switch back.
