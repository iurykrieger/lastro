# Translate earlier texts into the project's language

Once a project picks a language (P-013), every new extraction and derivation writes its names and descriptions in it. Everything written before stays as it was, usually in English: proposals and their prose, intents, decisions, threads, use cases and proofs. A Portuguese-speaking reviewer then reads half the workspace in English.

The files stay the source of truth, in the language they were written in. Lastro never rewrites them to translate them, so their hashes, approvals and proofs never change because of a translation.

Translation is not part of the Lastro framework: it is a feature of the review app that helps people understand the documents. Lastro has no translate command and no translation API in its SDKs.

The review app gets a Translate button on every proposal, use case and proof page, and one on the proposals and use cases lists that translates everything shown. When the project's language is not the language a text was written in, the button translates it into the project's language. Lastro records that language when a text is written (en-US for everything written before), so the app knows what to translate.

Translation is done on the fly, in the reviewer's browser, by a local translation model: no text leaves the reviewer's machine. Ids, slugs, quotes copied from the prose, LSL and code stay untranslated.

Translations are kept only on the reviewer's machine, in the browser's storage, keyed by a hash of the original text, so a page translated once opens translated the next time. Nothing is written to `.lastro/` or committed. When an original text changes, its hash no longer matches and the app translates it again.

An approval, amendment or answer given while reading a translation counts for the original text, as always. The proposal records that the reviewer read it in translation, and the review box says so.

New texts keep following P-013: extraction and derivation write in the language selected at that moment. A proposal extracted in Portuguese can also be translated into English the same way, for a reviewer who reads English.
