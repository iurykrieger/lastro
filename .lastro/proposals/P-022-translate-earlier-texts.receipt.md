# Receipt: P-022 Translate earlier texts into the project's language

Status: **applied** · submitted by Iury · baseline `sha256:760c051ddd3ac37ca65e63e1a5e0e68c9ccebce7fa16b02931665bc75a2da9c6` · approval `sha256:abdd1cb42117975969d5ae463fecb063208c6ac0e9e57966cbf6d0781df93e61`

Keep every file in the language it was written in, and let the review app translate earlier proposals, use cases and proofs on the fly into the project's language with a local model, outside the Lastro framework.

## Use cases

### ➕ UC-087 Translate earlier texts into the project's language (add)

- After: Proposals (with their prose, intents, decisions and threads), use cases and proofs stay in the language they were written in; Lastro never rewrites them to translate them, so their hashes, approvals and proofs never change because of a translation. Translation is not part of the Lastro framework: Lastro has no translate command and no translation API in its SDKs; it only records the project's language on each proposal, use case and proof when it is written (en-US for everything written before). In the review app, a Translate button on each proposal, use case and proof page, and one on the proposals and use cases lists, translates the texts written in a language other than the project's into the project's language, in either direction, on the fly in the reviewer's browser with a local translation model: no text leaves the reviewer's machine, and ids, slugs, quotes copied from the prose, LSL and code stay untranslated. The page then shows the translation, marked as a translation, with a toggle back to the original. Translations are kept only in the browser's storage, keyed by a hash of the original text, never in `.lastro/` or git; when an original changes, the app translates it again. An approval, amendment or answer given while reading a translation counts for the original text; the proposal records that the reviewer read it in translation without changing its hash, and the review box says so.
- **P-022.I-01** `approved` Translating never writes proposals, use cases or proofs: they stay in the language they were written in, so their hashes, approvals and proofs are the same before and after a translation.
- **P-022.I-02** `amended` Translation is not part of the lastro framework, is just a UI feature to help understand the documents
- **P-022.I-03** `amended` Lastro doesnt need to have a translate command. It should be handled by the UI button + translation local model
- **P-022.I-04** `approved` Every proposal, use case and proof page has a Translate button, and the proposals and use cases lists have one that translates everything shown. After translating, the page shows the translation with a mark saying it is a translation and a toggle back to the original.
- **P-022.I-05** `approved` The button translates a text only when it was written in a language other than the project's, into the project's language; a text already in the project's language has nothing to translate. Lastro records the project's language on each proposal, use case and proof when it is written (en-US for everything written before), and the app reads it to know what to translate. This works both ways, so a proposal extracted in Portuguese can be translated into English.
  - replaces P-013.PF-14 (The same change, answered the same way, gives the same proposal file, hash, verdicts and exit codes in every language.): Recording the language on each proposal (I-05) makes a pt-BR proposal file differ from the en-US one by its language field, which breaks P-013.PF-14 (the same proposal file in every language). What should hold instead?; now guarded by P-022.PF-26
- **P-022.I-06** `approved` Translation should be done on the fly
- **P-022.I-07** `approved` The review app translates in the reviewer's browser with a local translation model, sends no text to any server, and leaves ids, slugs, quotes copied from the prose, LSL and code untranslated.
- **P-022.I-08** `approved` Translations are kept only in the reviewer's browser storage, each keyed by a hash of the original text, so a page translated once opens translated the next time; nothing is written to `.lastro/` or committed. When an original text changes, its hash no longer matches and the app translates it again.
- **P-022.I-09** `approved` An approval, amendment or answer given while reading a translation is recorded for the original text, exactly as without a translation; the proposal records that the reviewer read it in translation, without changing its hash, and the review box says so.
- Gains: P-022.PF-01, P-022.PF-02, P-022.PF-03, P-022.PF-04, P-022.PF-05, P-022.PF-06, P-022.PF-07, P-022.PF-08, P-022.PF-09, P-022.PF-10, P-022.PF-11, P-022.PF-12, P-022.PF-13, P-022.PF-14, P-022.PF-15, P-022.PF-16, P-022.PF-17, P-022.PF-18, P-022.PF-19, P-022.PF-20, P-022.PF-21, P-022.PF-22, P-022.PF-23, P-022.PF-24, P-022.PF-25, P-022.PF-26

## Proofs

- **P-022.PF-01** ✅ proved — Translating any page, on any visit, leaves the workspace's files as they were. (P-022.I-01, translate_cache/translate_cache)

  ```
  proof P-022.PF-01 on translate_cache
  ensures
    -- "Translating never writes proposals, use cases or proofs"
    output.filesSame
  ```

- **P-022.PF-02** ✅ proved — A review sent while reading a translation leaves the proposal, its hash and approvals as the same review without one. (P-022.I-01, translated_review/translated_review)

  ```
  proof P-022.PF-02 on translated_review
  when
    -- "after a translation"
    input.translated
  ensures
    -- "their hashes, approvals and proofs are the same before and after a translation"
    output.sameAsWithout
  ```

- **P-022.PF-03** ✅ proved — No SDK (TypeScript, Go, .NET) exports a function that translates text. (P-022.I-02, no_translate_step/no_translate_step)

  ```
  proof P-022.PF-03 on no_translate_step
  ensures
    -- "Translation is not part of the lastro framework"
    not output.translateApi
  ```

- **P-022.PF-04** ✅ proved — No SDK has a translation AI step: the AI steps stay extraction and derivation. (P-022.I-02, no_translate_step/no_translate_step)

  ```
  proof P-022.PF-04 on no_translate_step
  ensures
    -- "is just a UI feature"
    not output.translateStep
  ```

- **P-022.PF-05** ✅ proved — No CLI (lastro, lastro-go, the .NET CLI) has a translate command. (P-022.I-03, no_translate_step/no_translate_step)

  ```
  proof P-022.PF-05 on no_translate_step
  ensures
    -- "Lastro doesnt need to have a translate command"
    not output.translateCommand
  ```

- **P-022.PF-06** ✅ proved — The review app's Translate button, its mark and the toggle back are covered by a Playwright test. (P-022.I-03, translate_ui_tests/translate_ui_tests)

  ```
  proof P-022.PF-06 on translate_ui_tests
  when
    -- "It should be handled by the UI button"
    input.test = "button-mark-original"
  ensures
    -- "It should be handled by the UI button + translation local model"
    output.present
  ```

- **P-022.PF-07** ✅ proved — A proposal page, a use case page (with its proofs) and both lists translate every text they show. (P-022.I-04, translate_cache/translate_cache)

  ```
  proof P-022.PF-07 on translate_cache
  ensures
    -- "translates everything shown"
    output.translated
  ```

- **P-022.PF-08** ✅ proved — Playwright tests cover the button on a page and on a list, the translation mark and the toggle back to the original. (P-022.I-04, translate_ui_tests/translate_ui_tests)

  ```
  proof P-022.PF-08 on translate_ui_tests
  when
    -- "Every proposal, use case and proof page has a Translate button, and the proposals and use cases lists have one"
    input.test = "button-mark-original" or input.test = "lists-and-cache"
  ensures
    -- "the page shows the translation with a mark saying it is a translation and a toggle back to the original"
    output.present
  ```

- **P-022.PF-09** ✅ proved — Whatever the visit and the storage, the texts are translated when asked, from nothing prepared in advance. (P-022.I-06, translate_cache/translate_cache)

  ```
  proof P-022.PF-09 on translate_cache
  when
    -- "Translation should be done on the fly"
    input.visit = "first"
  ensures
    -- "Translation should be done on the fly"
    output.translated
    -- "Translation should be done on the fly"
    and output.engineCalls >= 1
  ```

- **P-022.PF-10** ✅ proved — Translating sends no request to any server. (P-022.I-07, translate_cache/translate_cache)

  ```
  proof P-022.PF-10 on translate_cache
  ensures
    -- "sends no text to any server"
    output.sent = 0
  ```

- **P-022.PF-11** ✅ proved — Ids, decision and thread names, code, links, slugs, quotes and LSL never reach the translation engine. (P-022.I-07, translate_keeps/translate_keeps)

  ```
  proof P-022.PF-11 on translate_keeps
  when
    -- "ids, slugs, quotes copied from the prose, LSL and code"
    input.part != "words"
  ensures
    -- "untranslated"
    not output.reachesEngine
  ```

- **P-022.PF-12** ✅ proved — After translating, ids, code, links, slugs, quotes and LSL read exactly as in the original. (P-022.I-07, translate_keeps/translate_keeps)

  ```
  proof P-022.PF-12 on translate_keeps
  ensures
    -- "leaves ids, slugs, quotes copied from the prose, LSL and code untranslated"
    output.keptAsIs
  ```

- **P-022.PF-13** 🟡 evidenced — The words of a text do reach the engine. (P-022.I-07, translate_keeps/translate_keeps)

  ```
  proof P-022.PF-13 on translate_keeps
  -- "The review app translates in the reviewer's browser with a local translation model"
  given
    input.part = "words"
  expect
    output.reachesEngine
  ```

- **P-022.PF-14** ✅ proved — A page translated once, with the browser keeping its storage, opens translated the next time without the engine. (P-022.I-08, translate_cache/translate_cache)

  ```
  proof P-022.PF-14 on translate_cache
  when
    -- "a page translated once"
    input.visit = "again"
    -- "kept only in the reviewer's browser storage"
    and input.storage = "kept"
  ensures
    -- "opens translated the next time"
    output.engineCalls = 0
  ```

- **P-022.PF-15** ✅ proved — When an original text changes, the page translates it again. (P-022.I-08, translate_cache/translate_cache)

  ```
  proof P-022.PF-15 on translate_cache
  when
    -- "When an original text changes"
    input.visit = "changed"
  ensures
    -- "the app translates it again"
    output.engineCalls >= 1
  ```

- **P-022.PF-16** ✅ proved — Translations are kept only under the app's key in the browser's storage, and nothing is written to the workspace. (P-022.I-08, translate_cache/translate_cache)

  ```
  proof P-022.PF-16 on translate_cache
  ensures
    -- "Translations are kept only in the reviewer's browser storage"
    not output.keptOutsideBrowser
    -- "nothing is written to `.lastro/` or committed"
    and output.filesSame
  ```

- **P-022.PF-17** ✅ proved — An approval, amendment or answer sent while reading a translation is recorded exactly as without one. (P-022.I-09, translated_review/translated_review)

  ```
  proof P-022.PF-17 on translated_review
  ensures
    -- "is recorded for the original text, exactly as without a translation"
    output.sameAsWithout
  ```

- **P-022.PF-18** ✅ proved — A review sent while reading a translation notes the reviewer and the language pair once; one sent without a translation notes nothing. (P-022.I-09, translated_review/translated_review)

  ```
  proof P-022.PF-18 on translated_review
  ensures
    -- "the proposal records that the reviewer read it in translation"
    (input.translated exactly when output.noted = 1)
    -- "the proposal records that the reviewer read it in translation"
    and (not input.translated exactly when output.noted = 0)
    -- "the proposal records that the reviewer read it in translation"
    and output.notedRight
  ```

- **P-022.PF-19** ✅ proved — An approval or answer that completes the review approves the proposal even with the read in translation noted. (P-022.I-09, translated_review/translated_review)

  ```
  proof P-022.PF-19 on translated_review
  when
    -- "An approval"
    input.action != "amend"
  ensures
    -- "without changing its hash"
    output.approved
  ```

- **P-022.PF-20** ✅ proved — A Playwright test covers the review box naming who read the proposal in translation. (P-022.I-09, translate_ui_tests/translate_ui_tests)

  ```
  proof P-022.PF-20 on translate_ui_tests
  when
    -- "the review box says so"
    input.test = "review-in-translation"
  ensures
    -- "the review box says so"
    output.present
  ```

- **P-022.PF-21** ✅ proved — A text written in the project's language (en-GB reads as en-US) is shown as it is, without asking the engine. (P-022.I-05, translate_need/translate_need)

  ```
  proof P-022.PF-21 on translate_need
  when
    -- "a text already in the project's language"
    ((input.from = "en-US" or input.from = "en-GB") and input.to = "en-US") or (input.from = "pt-BR" and input.to = "pt-BR")
  ensures
    -- "has nothing to translate"
    not output.translated
    -- "has nothing to translate"
    and output.engineCalls = 0
  ```

- **P-022.PF-22** ✅ proved — A text written in another language than the project's is translated into the project's language. (P-022.I-05, translate_need/translate_need)

  ```
  proof P-022.PF-22 on translate_need
  when
    -- "written in a language other than the project's"
    not (((input.from = "en-US" or input.from = "en-GB") and input.to = "en-US") or (input.from = "pt-BR" and input.to = "pt-BR"))
  ensures
    -- "into the project's language"
    output.translated
  ```

- **P-022.PF-23** 🟡 evidenced — A pt-BR text in an en-US project is translated. (P-022.I-05, translate_need/translate_need)

  ```
  proof P-022.PF-23 on translate_need
  -- "a proposal extracted in Portuguese can be translated into English"
  given
    input.from = "pt-BR"
    input.to = "en-US"
  expect
    output.translated
  ```

- **P-022.PF-24** ✅ proved — A project in en-US (or with no language set) writes no language field, so everything written before reads as en-US. (P-022.I-05, language_recorded/language_recorded)

  ```
  proof P-022.PF-24 on language_recorded
  when
    -- "en-US for everything written before"
    input.language = "none" or input.language = "en-US"
  ensures
    -- "en-US for everything written before"
    output.recorded = "none"
  ```

- **P-022.PF-25** ✅ proved — In a project in another language, the proposal, its proofs and the use cases it writes record that language. (P-022.I-05, language_recorded/language_recorded)

  ```
  proof P-022.PF-25 on language_recorded
  when
    -- "Lastro records the project's language"
    input.language != "none"
    -- "Lastro records the project's language"
    and input.language != "en-US"
  ensures
    -- "Lastro records the project's language on each proposal, use case and proof when it is written"
    output.recorded = input.language
  ```

- **P-022.PF-26** ✅ proved — The same change, answered the same way, gives the same proposal file apart from its language field, and the same hash, verdicts and exit codes, in every language. (P-022.I-05, language_wire/language_wire)

  ```
  proof P-022.PF-26 on language_wire
  ensures
    -- "Lastro records the project's language on each proposal, use case and proof when it is written"
    output.sameApartFromLanguage
    -- "Lastro records the project's language on each proposal, use case and proof when it is written"
    and output.sameHash
    -- "Lastro records the project's language on each proposal, use case and proof when it is written"
    and output.sameVerdicts
    -- "Lastro records the project's language on each proposal, use case and proof when it is written"
    and output.sameExits
  ```


## Regression

256 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

7 intent(s) proved formally, 2 evidenced, 0 beyond proof.

- P-022.I-05 evidenced: P-022.PF-23: a scenario: empirical evidence
- P-022.I-07 evidenced: P-022.PF-13: a scenario: empirical evidence

## Feature map

No other feature depends on the ones this proposal changes.

- UC-087 Translate earlier texts into the project's language: screen `#/proposals/:id`, screen `#/usecases`; depends on UC-076, UC-079

## Snapshots

- after examples `docs/P-022/UC-087/I-01/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-01/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-01/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-01/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-01/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-01/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-01/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-01/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-01/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-01/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-01/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-01/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-01/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-01/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-01/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-01/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-02/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-02/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-02/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-02/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-02/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-02/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-02/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-02/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-02/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-02/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-02/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-02/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-02/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-02/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-02/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-02/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-03/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-03/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-03/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-03/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-03/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-03/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-03/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-03/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-03/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-03/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-03/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-03/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-03/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-03/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-03/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-03/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-04/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-04/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-04/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-04/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-04/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-04/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-04/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-04/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-04/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-04/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-04/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-04/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-04/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-04/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-04/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-04/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-05/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-05/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-05/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-05/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-05/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-05/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-05/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-05/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-05/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-05/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-05/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-05/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-05/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-05/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-05/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-05/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-06/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-06/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-06/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-06/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-06/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-06/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-06/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-06/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-06/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-06/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-06/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-06/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-06/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-06/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-06/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-06/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-07/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-07/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-07/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-07/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-07/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-07/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-07/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-07/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-07/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-07/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-07/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-07/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-07/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-07/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-07/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-07/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-08/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-08/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-08/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-08/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-08/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-08/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-08/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-08/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-08/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-08/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-08/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-08/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-08/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-08/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-08/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-08/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077
- after examples `docs/P-022/UC-087/I-09/after/examples-language_recorded.json` sha256:b5056573b8308dbb5ace5654253794601a0cccf21e9f77a19f31e902f91b9248
- after examples `docs/P-022/UC-087/I-09/after/examples-language_wire.json` sha256:998693f01a2b215276ce0f9b6d3137fa628d2c91743910ca763d4d21c80b3072
- after examples `docs/P-022/UC-087/I-09/after/examples-no_translate_step.json` sha256:97870546ea89ca860b55f22df9b5f3a58b99e7e2237035fdfda0bbcdafce6fc3
- after examples `docs/P-022/UC-087/I-09/after/examples-translate_cache.json` sha256:a3eeb94137803a9d22569630137aa5b79a43304ec52ac40415a73228ec6c3c95
- after examples `docs/P-022/UC-087/I-09/after/examples-translate_keeps.json` sha256:a7cd52b818314689af822425e4f180a39af65857fe322e8427ce6aba09731b69
- after examples `docs/P-022/UC-087/I-09/after/examples-translate_need.json` sha256:8d2d45ea565e48d5ed386feeda7acf246ffb62f681cc4a1d59da6556ebe86f96
- after examples `docs/P-022/UC-087/I-09/after/examples-translate_ui_tests.json` sha256:076c0af4060d755ccbe63470daa76bd7bfb39f3d5a03168c0091f419c3228488
- after examples `docs/P-022/UC-087/I-09/after/examples-translated_review.json` sha256:914465d164cf2fff4c403c2659de4d32e215c8026d6cf7de3fe939e33aa579a4
- after contract `docs/P-022/UC-087/I-09/after/model-language_recorded.json` sha256:5848a4d7080c0151f6483da398f4d0188d6cda995d8ecb8e6d9c4e989e8365e9
- after contract `docs/P-022/UC-087/I-09/after/model-language_wire.json` sha256:796c5eae10a2d5a4779d4dd10da2a75bcfb3a38d4002571c58630c4975896a6d
- after contract `docs/P-022/UC-087/I-09/after/model-no_translate_step.json` sha256:a95d4578c71b9d55fecd4af55d0686c6ad7701d72c449fe8ac8ad448e837b275
- after contract `docs/P-022/UC-087/I-09/after/model-translate_cache.json` sha256:3fbbdb8e38f3f72b4d81060c3dedf4b7bdf94576ccb61c5a1152f4a39558423a
- after contract `docs/P-022/UC-087/I-09/after/model-translate_keeps.json` sha256:b1cf841ee60adbbb1d7e4414d0b9575e9e17801010baf0565a9e19393c1017d1
- after contract `docs/P-022/UC-087/I-09/after/model-translate_need.json` sha256:557bff4c292489e77ee568b02c3a134d0ddd0a782ca4d953639b70b4000cb1d4
- after contract `docs/P-022/UC-087/I-09/after/model-translate_ui_tests.json` sha256:431ad76fd17be1ecf7d3971214e5d9c0a202e66305c140aaabc43facaa5cf647
- after contract `docs/P-022/UC-087/I-09/after/model-translated_review.json` sha256:8ca16aa910f2638aa1f4f2659bfdb85b3238f9d487d0b430929de3913a2cd077

## Decisions

- **D1** Which local model should the review app translate with? → The browser's built-in translator, else a bundled model (Iury)
- **D2** Should translations be committed with .lastro/, kept only on the reviewer's machine, or not kept at all? → Keep them locally (Iury)
- **D3** How does Lastro know which language a text was written in? → Record it when the text is written (Iury)
- **D4** The rules say Lastro's only AI steps are extraction and derivation. Should translation become a third one? → No, translations come from outside (Iury)
- **D5** Recording the language on each proposal (I-05) makes a pt-BR proposal file differ from the en-US one by its language field, which breaks P-013.PF-14 (the same proposal file in every language). What should hold instead? → Same file apart from language (Iury)

## Not promised

- Translating code, comments, the docs site or Lastro's own interface texts (P-013 covers those for shipped languages).
- Translating anything outside the review app: the CLI, the plugin's review and the board stay as written.
- That a translation is checked for accuracy: it is a reading aid, and the original stays authoritative.
- Sharing translations between reviewers or machines.

