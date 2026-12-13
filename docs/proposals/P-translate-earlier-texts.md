# Translate earlier texts into the project's language

Once a project picks a language (P-013), every new extraction and derivation writes its names and descriptions in it. Everything written before stays as it was, usually in English: proposals and their prose, intents, decisions, threads, use cases and proofs. A Portuguese-speaking reviewer then reads half the workspace in English.

The files stay the source of truth, in the language they were written in. Lastro never rewrites them to translate them, so their hashes, approvals and proofs never change because of a translation.

Translation is not part of the Lastro framework: it is a feature of the review app that helps people understand the documents. Lastro has no translate command and no translation API in its SDKs.

The review app gets a Translate button on every proposal, use case and proof page, and one on the proposals and use cases lists that translates everything shown. When the project's language is not the language a text was written in, the button translates it into the project's language. Lastro records that language when a text is written (en-US for everything written before), so the app knows what to translate.

Translation is done on the fly, in the reviewer's browser, by a local translation model: no text leaves the reviewer's machine. Ids, slugs, quotes copied from the prose, LSL and code stay untranslated.

Translations are kept only on the reviewer's machine, in the browser's storage, keyed by a hash of the original text, so a page translated once opens translated the next time. Nothing is written to `.lastro/` or committed. When an original text changes, its hash no longer matches and the app translates it again.

An approval, amendment or answer given while reading a translation counts for the original text, as always. The proposal records that the reviewer read it in translation, and the review box says so.

New texts keep following P-013: extraction and derivation write in the language selected at that moment. A proposal extracted in Portuguese can also be translated into English the same way, for a reviewer who reads English.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-translate-earlier-texts` (approved): Translating never writes proposals, use cases or proofs: they stay in the language they were written in, so their hashes, approvals and proofs are the same before and after a translation.
- **I-02** add `F-translate-earlier-texts` (amended): Translation is not part of the lastro framework, is just a UI feature to help understand the documents
- **I-03** add `F-translate-earlier-texts` (amended): Lastro doesnt need to have a translate command. It should be handled by the UI button + translation local model
- **I-04** add `F-translate-earlier-texts` (approved): Every proposal, use case and proof page has a Translate button, and the proposals and use cases lists have one that translates everything shown. After translating, the page shows the translation with a mark saying it is a translation and a toggle back to the original.
- **I-05** add `F-translate-earlier-texts` (approved): The button translates a text only when it was written in a language other than the project's, into the project's language; a text already in the project's language has nothing to translate. Lastro records the project's language on each proposal, use case and proof when it is written (en-US for everything written before), and the app reads it to know what to translate. This works both ways, so a proposal extracted in Portuguese can be translated into English.
- **I-06** add `F-translate-earlier-texts` (approved): Translation should be done on the fly
- **I-07** add `F-translate-earlier-texts` (approved): The review app translates in the reviewer's browser with a local translation model, sends no text to any server, and leaves ids, slugs, quotes copied from the prose, LSL and code untranslated.
- **I-08** add `F-translate-earlier-texts` (approved): Translations are kept only in the reviewer's browser storage, each keyed by a hash of the original text, so a page translated once opens translated the next time; nothing is written to `.lastro/` or committed. When an original text changes, its hash no longer matches and the app translates it again.
- **I-09** add `F-translate-earlier-texts` (approved): An approval, amendment or answer given while reading a translation is recorded for the original text, exactly as without a translation; the proposal records that the reviewer read it in translation, without changing its hash, and the review box says so.

## Applied

- add `F-translate-earlier-texts`

Proofs:

- `P-translating-writes-nothing.F-translate-earlier-texts`
- `P-same-review-after-translation.F-translate-earlier-texts`
- `P-no-sdk-translates.F-translate-earlier-texts`
- `P-no-translation-ai-step.F-translate-earlier-texts`
- `P-no-translate-command.F-translate-earlier-texts`
- `P-ui-button-tested.F-translate-earlier-texts`
- `P-every-page-translates.F-translate-earlier-texts`
- `P-button-mark-toggle-tested.F-translate-earlier-texts`
- `P-translated-on-the-fly.F-translate-earlier-texts`
- `P-no-text-sent.F-translate-earlier-texts`
- `P-kept-parts-never-reach-engine.F-translate-earlier-texts`
- `P-kept-parts-shown-as-they-are.F-translate-earlier-texts`
- `P-words-are-translated.F-translate-earlier-texts`
- `P-opens-translated-from-storage.F-translate-earlier-texts`
- `P-changed-original-translated-again.F-translate-earlier-texts`
- `P-kept-in-browser-only.F-translate-earlier-texts`
- `P-review-recorded-on-original.F-translate-earlier-texts`
- `P-read-in-translation-noted.F-translate-earlier-texts`
- `P-hash-kept.F-translate-earlier-texts`
- `P-review-box-tested.F-translate-earlier-texts`
- `P-same-language-not-translated.F-translate-earlier-texts`
- `P-other-language-translated.F-translate-earlier-texts`
- `P-portuguese-into-english.F-translate-earlier-texts`
- `P-en-us-records-nothing.F-translate-earlier-texts`
- `P-language-recorded-on-write.F-translate-earlier-texts`
- `P-same-wire-apart-from-language.F-translate-earlier-texts`

Replaced:

- `P-same-wire-in-every-language.F-choose-project-language`
