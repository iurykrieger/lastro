# Translate earlier texts into the project's language

Once a project picks a language (P-013), every new extraction and derivation writes its names and descriptions in it. Everything written before stays as it was, usually in English: proposals and their prose, intents, decisions, threads, use cases and proofs. A Portuguese-speaking reviewer then reads half the workspace in English.

The files stay the source of truth, in the language they were written in. Lastro never rewrites them to translate them, so their hashes, approvals and proofs never change because of a translation.

The review app gets a Translate button on every proposal, use case and proof page, and one on the proposals and use cases lists that translates everything shown. When the project's language is not the language a text was written in, the button translates it into the project's language. The page then shows the translation, with a mark saying it is a translation and a toggle back to the original. The CLI does the same with `lastro translate [<P>|<UC>|--all]`.

Translations are kept in `.lastro/translations/<language>/`, one file per proposal or use case, keyed by a hash of the original text, and committed like the rest of `.lastro/`, so every reviewer sees them without translating again. When an original text changes, its translation is stale: the app shows the original with a note until it is translated again.

Translating is a third AI step, next to extraction and derivation. It never writes or changes what is reviewed or proved: it only produces another way to read it. Ids, slugs, quotes copied from the prose, LSL and code stay untranslated. It runs through the same transport as the other AI steps (the Anthropic API or the calling agent's handoff); when the app has none, the button says which command to run.

An approval, amendment or answer given while reading a translation counts for the original text, as always. The proposal records that the reviewer read it in translation, and the review box says so.

New texts keep following P-013: extraction and derivation write in the language selected at that moment. A proposal extracted in Portuguese can also be translated into English the same way, for a reviewer who reads English.
