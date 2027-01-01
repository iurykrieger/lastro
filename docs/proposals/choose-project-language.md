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

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P14

## Intents

- **I1** add `choose-project-language` (approved): `.lastro/config.json` holds the project's language as a BCP 47 tag under `language` (such as en-US or pt-BR); without it the language is en-US. The TypeScript, Go and .NET SDKs read, default and write the setting the same way.
- **I2** add `choose-project-language` (approved): `lastro init --language <tag>` sets the language in a new workspace and `lastro config language <tag>` changes it in an existing one.
- **I3** add `choose-project-language` (amended): The review app's header has a language dropdown: it shows the project's current language and, when clicked, opens the other shipped languages (en-US and pt-BR). Choosing one writes the tag to `.lastro/config.json` through the review API and the app redraws in that language at once, for every reviewer of the workspace.
- **I4** add `choose-project-language` (approved): The review app, the plugin's Markdown review, the progress board and the Lastro pane show their labels, buttons, explanations and messages in the project's language.
- **I5** add `choose-project-language` (approved): The CLI's errors, warnings and suggested next steps are written in the project's language.
- **I6** add `choose-project-language` (approved): Extraction and derivation write the names and descriptions of intents, features, decisions and proofs in the project's language; the prompt tells the model which language to use.
- **I7** add `choose-project-language` (approved): For a language Lastro does not ship, everything Lastro writes itself falls back to en-US with a warning saying so, while the AI steps still write in the requested language.
- **I8** add `choose-project-language` (approved): Ids, slugs, statuses, verdicts, JSON keys, CLI commands and flags, LSL and the proofs' expressions are the same in every language, so the wire format, the hashes and the SDKs' cross-checks do not depend on it.
- **I9** add `choose-project-language` (approved): Changing the language does not translate earlier proposals, features or proofs: only later extractions and derivations use it, so nothing already approved comes back to review because of it.

## Applied

- add `choose-project-language`

Proofs:

- `default-en-us`
- `read-stored-tag`
- `only-bcp-47-tags`
- `init-sets-language`
- `config-changes-language`
- `selector-writes-for-everyone`
- `labels-in-portuguese`
- `labels-in-english`
- `cli-errors-in-portuguese`
- `cli-errors-in-english`
- `prompt-names-language`
- `fallback-for-unshipped`
- `warn-only-when-falling-back`
- `same-wire-in-every-language`
- `same-exit-codes`
- `switch-keeps-approved-work`
