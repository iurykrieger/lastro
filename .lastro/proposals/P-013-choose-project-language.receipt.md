# Receipt: P-013 Choose the language of a project

Status: **applied** · submitted by Iury · baseline `sha256:c33bda8f79d74cf823f6ab3e6ffa46d237d9382d7d5aba7d0d5fd819cfa71388` · approval `sha256:06b617b910b147003ae7eac1442a647fcb14f8713fc333815cfa137e1ffa2cb0`

Each project sets its language in .lastro/config.json (en-US by default, pt-BR shipped); the review app, plugin, board, CLI messages and the AI steps use it, while ids, hashes and the wire format stay language-independent.

## Features

### ➕ F-079 Choose the project's language (add)

- After: Each project chooses its language as a BCP 47 tag under `language` in `.lastro/config.json` (default en-US), set with `lastro init --language <tag>` or `lastro config language <tag>`, or from the language dropdown in the review app's header, which shows the current language, opens the other shipped ones (en-US and pt-BR) on click, writes the chosen tag through the review API and redraws the app for every reviewer. The review app, the plugin's Markdown review, the progress board, the Lastro pane and the CLI's human-readable messages use that language, and the extraction and derivation prompts tell the model to write intents, features, decisions and proofs in it. A language Lastro does not ship falls back to en-US for Lastro's own texts with a warning, while the AI steps still write in it. Ids, slugs, statuses, verdicts, JSON keys, CLI commands and flags, LSL and proof expressions never change with the language, so wire format and hashes are the same; changing the language does not translate earlier proposals, features or proofs, so nothing approved comes back to review. The TypeScript, Go and .NET SDKs read and write the setting the same way.
- **P-013.I-01** `approved` `.lastro/config.json` holds the project's language as a BCP 47 tag under `language` (such as en-US or pt-BR); without it the language is en-US. The TypeScript, Go and .NET SDKs read, default and write the setting the same way.
- **P-013.I-02** `approved` `lastro init --language <tag>` sets the language in a new workspace and `lastro config language <tag>` changes it in an existing one.
- **P-013.I-03** `amended` The review app's header has a language dropdown: it shows the project's current language and, when clicked, opens the other shipped languages (en-US and pt-BR). Choosing one writes the tag to `.lastro/config.json` through the review API and the app redraws in that language at once, for every reviewer of the workspace.
- **P-013.I-04** `approved` The review app, the plugin's Markdown review, the progress board and the Lastro pane show their labels, buttons, explanations and messages in the project's language.
- **P-013.I-05** `approved` The CLI's errors, warnings and suggested next steps are written in the project's language.
- **P-013.I-06** `approved` Extraction and derivation write the names and descriptions of intents, features, decisions and proofs in the project's language; the prompt tells the model which language to use.
- **P-013.I-07** `approved` For a language Lastro does not ship, everything Lastro writes itself falls back to en-US with a warning saying so, while the AI steps still write in the requested language.
- **P-013.I-08** `approved` Ids, slugs, statuses, verdicts, JSON keys, CLI commands and flags, LSL and the proofs' expressions are the same in every language, so the wire format, the hashes and the SDKs' cross-checks do not depend on it.
- **P-013.I-09** `approved` Changing the language does not translate earlier proposals, features or proofs: only later extractions and derivations use it, so nothing already approved comes back to review because of it.
- Gains: P-013.PF-01, P-013.PF-02, P-013.PF-03, P-013.PF-04, P-013.PF-05, P-013.PF-06, P-013.PF-07, P-013.PF-08, P-013.PF-09, P-013.PF-10, P-013.PF-11, P-013.PF-12, P-013.PF-13, P-013.PF-14, P-013.PF-15, P-013.PF-16

## Proofs

- **P-013.PF-01** ✅ proved — Without a `language` key in config.json the project's language is en-US, with no warning. (P-013.I-01, language_config/language_config)

  ```
  proof P-013.PF-01 on language_config
  when
    -- "without it"
    input.stored = "none"
  ensures
    -- "the language is en-US"
    output.language = "en-US"
  ```

- **P-013.PF-02** ✅ proved — The project's language is the tag stored under `language`, in its usual casing (pt-br reads as pt-BR), and en-US without one. (P-013.I-01, language_config/language_config)

  ```
  proof P-013.PF-02 on language_config
  ensures
    -- "holds the project's language as a BCP 47 tag under `language`"
    output.language = (if input.stored = "none" then "en-US" else if input.stored = "es-ES" then "es-ES" else if input.stored = "en-US" then "en-US" else "pt-BR")
  ```

- **P-013.PF-03** ✅ proved — Writing the language is refused exactly when the value is not a BCP 47 tag. (P-013.I-01, language_write/language_write)

  ```
  proof P-013.PF-03 on language_write
  ensures
    -- "as a BCP 47 tag"
    output.refused exactly when input.tag = "not a tag"
  ```

- **P-013.PF-04** ✅ proved — `lastro init --language <tag>` stores the tag (normalized) in the new workspace's config.json; a value that is not a tag stores nothing. (P-013.I-02, language_write/language_write)

  ```
  proof P-013.PF-04 on language_write
  when
    -- "`lastro init --language <tag>`"
    input.via = "init"
  ensures
    -- "sets the language in a new workspace"
    output.stored = (if input.tag = "not a tag" then "none" else if input.tag = "pt-br" then "pt-BR" else input.tag)
  ```

- **P-013.PF-05** ✅ proved — `lastro config language <tag>` stores the tag (normalized) in an existing workspace and keeps its review policy. (P-013.I-02, language_write/language_write)

  ```
  proof P-013.PF-05 on language_write
  when
    -- "`lastro config language <tag>`"
    input.via = "config"
  ensures
    -- "changes it in an existing one"
    output.stored = (if input.tag = "not a tag" then "none" else if input.tag = "pt-br" then "pt-BR" else input.tag)
    -- "in an existing one"
    and output.keptPolicy
  ```

- **P-013.PF-06** ✅ proved — Choosing a shipped language through the review API stores it in config.json, every reviewer's snapshot shows it, and the app's texts switch to it. (P-013.I-03, language_api/language_api)

  ```
  proof P-013.PF-06 on language_api
  when
    -- "Choosing one"
    input.tag = "en-US" or input.tag = "pt-BR"
  ensures
    -- "writes the tag to `.lastro/config.json` through the review API"
    output.stored = input.tag
    -- "for every reviewer of the workspace"
    and output.otherReviewerSees = input.tag
    -- "the app redraws in that language at once"
    and output.texts = input.tag
  ```

- **P-013.PF-07** ✅ proved — In a pt-BR project the plugin's status line, board and Markdown review show their labels in Portuguese and not in English. (P-013.I-04, language_labels/language_labels)

  ```
  proof P-013.PF-07 on language_labels
  when
    -- "in the project's language"
    input.language = "pt-BR"
  ensures
    -- "show their labels, buttons, explanations and messages in the project's language"
    output.portuguese
    -- "show their labels, buttons, explanations and messages in the project's language"
    and not output.english
  ```

- **P-013.PF-08** ✅ proved — In an en-US project (or one with no language) the plugin's status line, board and Markdown review show their labels in English. (P-013.I-04, language_labels/language_labels)

  ```
  proof P-013.PF-08 on language_labels
  when
    -- "in the project's language"
    input.language = "none" or input.language = "en-US"
  ensures
    -- "show their labels, buttons, explanations and messages in the project's language"
    output.english
  ```

- **P-013.PF-09** ✅ proved — In a pt-BR project the CLI's errors are written in Portuguese, not English. (P-013.I-05, language_cli_messages/language_cli_messages)

  ```
  proof P-013.PF-09 on language_cli_messages
  when
    -- "in the project's language"
    input.language = "pt-BR"
  ensures
    -- "The CLI's errors, warnings and suggested next steps are written in the project's language"
    output.portuguese
    -- "The CLI's errors, warnings and suggested next steps are written in the project's language"
    and not output.english
  ```

- **P-013.PF-10** ✅ proved — In an en-US project (or one with no language) the CLI's errors stay in English. (P-013.I-05, language_cli_messages/language_cli_messages)

  ```
  proof P-013.PF-10 on language_cli_messages
  when
    -- "in the project's language"
    input.language = "none" or input.language = "en-US"
  ensures
    -- "The CLI's errors, warnings and suggested next steps are written in the project's language"
    output.english
  ```

- **P-013.PF-11** ✅ proved — When the project's language is not en-US, the system prompt of both extraction and derivation tells the model to write in that language. (P-013.I-06, language_prompt/language_prompt)

  ```
  proof P-013.PF-11 on language_prompt
  when
    -- "in the project's language"
    input.language = "pt-BR" or input.language = "es-ES"
  ensures
    -- "the prompt tells the model which language to use"
    output.asksLanguage
  ```

- **P-013.PF-12** ✅ proved — For es-ES, which Lastro does not ship, Lastro's own texts are en-US with a warning, and the AI steps still write in es-ES. (P-013.I-07, language_config/language_config)

  ```
  proof P-013.PF-12 on language_config
  when
    -- "For a language Lastro does not ship"
    input.stored = "es-ES"
  ensures
    -- "everything Lastro writes itself falls back to en-US"
    output.texts = "en-US"
    -- "with a warning saying so"
    and output.warned
    -- "the AI steps still write in the requested language"
    and output.ai = "es-ES"
  ```

- **P-013.PF-13** ✅ proved — The fallback warning appears exactly when the project's language is not one Lastro ships. (P-013.I-07, language_config/language_config)

  ```
  proof P-013.PF-13 on language_config
  ensures
    -- "with a warning saying so"
    output.warned exactly when input.stored = "es-ES"
  ```

- **P-013.PF-14** ✅ proved — The same change, answered the same way, gives the same proposal file, hash, verdicts and exit codes in every language. (P-013.I-08, language_wire/language_wire)

  ```
  proof P-013.PF-14 on language_wire
  ensures
    -- "Ids, slugs, statuses, verdicts, JSON keys, CLI commands and flags, LSL and the proofs' expressions are the same in every language"
    output.sameProposal
    -- "the hashes"
    and output.sameHash
    -- "verdicts"
    and output.sameVerdicts
    -- "the wire format"
    and output.sameExits
  ```

- **P-013.PF-15** ✅ proved — A failing command exits with the same code whatever the language. (P-013.I-08, language_cli_messages/language_cli_messages)

  ```
  proof P-013.PF-15 on language_cli_messages
  ensures
    -- "the wire format"
    output.exit = 2
  ```

- **P-013.PF-16** ✅ proved — Changing the language of a workspace with an approved, proved proposal leaves its file byte for byte and keeps it approved. (P-013.I-09, language_switch/language_switch)

  ```
  proof P-013.PF-16 on language_switch
  ensures
    -- "Changing the language"
    output.switched
    -- "does not translate earlier proposals, features or proofs"
    and output.untouched
    -- "nothing already approved comes back to review because of it"
    and output.stillApproved
  ```


## Regression

182 feature proof(s) ran; 0 failed. Engines agree: yes.

- Unproved features (no proofs yet): F-033, F-038

## Formal coverage

9 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Feature map

No other feature depends on the ones this proposal changes.

- F-079 Choose the project's language: no surface
- F-079 Choose the project's language: no surface

## Snapshots

- after examples `docs/P-013/F-079/I-01/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-01/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-01/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-01/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-01/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-01/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-01/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-01/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-01/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-01/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-01/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-01/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-01/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-01/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-01/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-01/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-02/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-02/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-02/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-02/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-02/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-02/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-02/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-02/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-02/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-02/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-02/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-02/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-02/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-02/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-02/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-02/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-03/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-03/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-03/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-03/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-03/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-03/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-03/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-03/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-03/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-03/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-03/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-03/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-03/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-03/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-03/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-03/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-04/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-04/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-04/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-04/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-04/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-04/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-04/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-04/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-04/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-04/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-04/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-04/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-04/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-04/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-04/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-04/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-05/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-05/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-05/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-05/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-05/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-05/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-05/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-05/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-05/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-05/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-05/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-05/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-05/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-05/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-05/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-05/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-06/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-06/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-06/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-06/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-06/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-06/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-06/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-06/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-06/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-06/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-06/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-06/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-06/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-06/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-06/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-06/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-07/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-07/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-07/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-07/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-07/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-07/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-07/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-07/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-07/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-07/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-07/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-07/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-07/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-07/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-07/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-07/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-08/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-08/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-08/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-08/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-08/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-08/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-08/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-08/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-08/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-08/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-08/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-08/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-08/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-08/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-08/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-08/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c
- after examples `docs/P-013/F-079/I-09/after/examples-language_api.json` sha256:8b3636308e0c42bfbc5be5323506743c80a3b2c0a2c4f0ce5234bb7c5f3b640f
- after examples `docs/P-013/F-079/I-09/after/examples-language_cli_messages.json` sha256:657824f8acb5775db228de04bd09b18502c8f70d3e949a0bf9265f48ba90d9e7
- after examples `docs/P-013/F-079/I-09/after/examples-language_config.json` sha256:ccf91b1ccb0928ab5d1a93fa1015839655783347799bfa7b7e798466cbfaf40e
- after examples `docs/P-013/F-079/I-09/after/examples-language_labels.json` sha256:a4be7e1958065d0a257cc446d6b4d0a159f3bdb748aaba2e57afcb783027a999
- after examples `docs/P-013/F-079/I-09/after/examples-language_prompt.json` sha256:073b1f5d71014f5edfe4e40d702aa66e161b103a62e3235b5241c3b86547d0f4
- after examples `docs/P-013/F-079/I-09/after/examples-language_switch.json` sha256:2a8dcb7a108cceb4fa6fa1723eb42ada8c84a67a78a5625e96b4867314adcc6d
- after examples `docs/P-013/F-079/I-09/after/examples-language_wire.json` sha256:03ce57b6a3aaec4427111459d19b4e31c5ee5c0022152c82d587ea89f2b165cd
- after examples `docs/P-013/F-079/I-09/after/examples-language_write.json` sha256:e3e7e4c99887cc86353393113516fe70d730280649da2a2bcc2591637808d29a
- after contract `docs/P-013/F-079/I-09/after/model-language_api.json` sha256:b0a970d7f5e0a5f5fbc4407f94301663d8761f9b2251da266a4acebd603de22d
- after contract `docs/P-013/F-079/I-09/after/model-language_cli_messages.json` sha256:105b745f1539086808e8f2f64cd3e700534d62707e5ea200f3a57997bb405c55
- after contract `docs/P-013/F-079/I-09/after/model-language_config.json` sha256:3b5733374177ec65915ebd3ae829f795529da8c593480e836ff02ecc8c19a485
- after contract `docs/P-013/F-079/I-09/after/model-language_labels.json` sha256:a507be5889faae7d4a77361e53eb4214ee93fcf85fb0b32701f0d33e964420c2
- after contract `docs/P-013/F-079/I-09/after/model-language_prompt.json` sha256:80ec9ebf540ebc72884b0fd327df2860c981dfd6d9b3bac46b4c53f4359295f0
- after contract `docs/P-013/F-079/I-09/after/model-language_switch.json` sha256:eb1e271e25f2d7677dd3c1910fc641e1df66bf7e831ef1d07ae1f67657ac2064
- after contract `docs/P-013/F-079/I-09/after/model-language_wire.json` sha256:dd5fea9def066bb64e3b0dd7acb5c480bf02a0feae5cfd463b3d070f0ce9bff9
- after contract `docs/P-013/F-079/I-09/after/model-language_write.json` sha256:d958fb295846de99967b5015231d8e893da28749a6e323878370a1718bb6fd0c

## Decisions

- **D1** Should the review app's selector change the language for the whole project, or only for the reviewer who picks it? → Whole project (Iury)

## Not promised

- Translating the docs site or the repository's own files: they stay in US English.
- Translating proposals, features or proofs written before the language changed.
- Shipping languages other than en-US and pt-BR.
- Detecting the language from the operating system or the browser.

