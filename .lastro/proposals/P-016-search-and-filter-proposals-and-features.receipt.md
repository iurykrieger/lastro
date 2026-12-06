# Receipt: P-016 Find proposals and features with search and filters

Status: **applied** · submitted by Iury · baseline `sha256:c33bda8f79d74cf823f6ab3e6ffa46d237d9382d7d5aba7d0d5fd819cfa71388` · approval `sha256:abc4c8f081c7860dd1d247316b731faa133e27f2d02448d45cc31485c6769bd4`

Search fields and combinable filters (stage, waiting for me, submitter, feature; proofs, changing, proposal) on the proposals and features pages, kept in the address, with counts, clear and / to focus.

## Use cases

### ➕ UC-083 Find proposals and features (add)

- After: The review app's proposals page has a search field over each proposal's id, name, description, prose and its intents' names and descriptions, with combinable filters by stage (proposed, in review, implementing, testing, done, closed), waiting for the current reviewer, submitter and touched feature. The features page searches ids, names, descriptions and proof names, with combinable filters by proofs (proved, without proofs, failing in the last run), changing (touched by an open proposal) and proposal. Results update as the reviewer types; each filter choice shows its count; search and filters live in the page's address (reload, share and back keep them); one button clears them; an empty result names the search and filters that gave it; / focuses the search while Ctrl+K keeps the command palette. Everything runs in the browser over the loaded workspace and writes nothing to .lastro/.
- **P-016.I-01** `approved` The proposals page has a search field matching a proposal's id, name, description and prose, and the names and descriptions of its intents.
- **P-016.I-02** `approved` Next to the search are combinable filters: stage (proposed, in review, implementing, testing, done or closed), waiting for me (an intent or decision waits for the current reviewer), submitted by (one or more submitters), and feature (proposals whose intents add, modify or remove a chosen feature).
- **P-016.I-03** `approved` The features page's search field also matches the names of the feature's proofs.
- **P-016.I-04** `approved` The features page has combinable filters: proofs (proved, without proofs, or with a failing proof in the last run), changing (only features an open proposal adds, modifies or removes), and proposal (features touched by a chosen proposal).
- **P-016.I-05** `approved` Results update as the reviewer types, and each filter shows how many items each of its choices would give.
- **P-016.I-06** `approved` The search text and the filters are kept in the page's address, so reloading or sharing the link shows the same list, and the back button undoes a change of filter.
- **P-016.I-07** `approved` A button clears the search and every filter at once; when nothing matches, the page says which search and filters gave no result.
- **P-016.I-08** `approved` Pressing / puts the cursor in the page's search field; Ctrl+K keeps opening the command palette that jumps to a single item.
- **P-016.I-09** `approved` Search and filters run in the browser over the workspace the app already loaded and change nothing in .lastro/.
- Gains: P-016.PF-01, P-016.PF-02, P-016.PF-03, P-016.PF-04, P-016.PF-05, P-016.PF-06, P-016.PF-07, P-016.PF-08, P-016.PF-09, P-016.PF-10, P-016.PF-11, P-016.PF-12, P-016.PF-13, P-016.PF-14, P-016.PF-15, P-016.PF-16, P-016.PF-17, P-016.PF-18

## Proofs

- **P-016.PF-01** ✅ proved — Whatever field holds the word (id, name, description, prose, an intent's name or description) and whatever its case, the proposal is listed and a proposal without the word is not. (P-016.I-01, find_proposal_search/find_proposal_search)

  ```
  proof P-016.PF-01 on find_proposal_search
  ensures
    output.matched
    and output.othersHidden
  ```

- **P-016.PF-02** ✅ proved — An open proposal, or one with changes requested, is In review once an intent is reviewed, and Proposed before. (P-016.I-02, proposal_stage_of/proposal_stage_of)

  ```
  proof P-016.PF-02 on proposal_stage_of
  when
    input.status is one of {"open", "changes-requested"}
  ensures
    output.stage = (if input.reviewed then "in-review" else "proposed")
  ```

- **P-016.PF-03** ✅ proved — An approved proposal is Implementing until a proof run, Done when the last run passed every proof, and Testing otherwise. (P-016.I-02, proposal_stage_of/proposal_stage_of)

  ```
  proof P-016.PF-03 on proposal_stage_of
  when
    input.status is one of {"approved", "proving", "proved"}
  ensures
    output.stage = (if not input.ran then "implementing" else if input.passed then "done" else "testing")
  ```

- **P-016.PF-04** ✅ proved — An applied proposal is Done and a closed one is Closed, whatever its review and runs. (P-016.I-02, proposal_stage_of/proposal_stage_of)

  ```
  proof P-016.PF-04 on proposal_stage_of
  when
    input.status is one of {"applied", "closed"}
  ensures
    output.stage = (if input.status = "applied" then "done" else "closed")
  ```

- **P-016.PF-05** ✅ proved — A proposal is listed exactly when every set filter holds: its stage is the chosen one, it waits for me when that is on, its submitter is one of the chosen, and it touches the chosen use case. (P-016.I-02, find_proposal_filters/find_proposal_filters)

  ```
  proof P-016.PF-05 on find_proposal_filters
  ensures
    output.shown exactly when (input.stageFilter = "any" or input.stageFilter = input.stage) and (input.mine implies input.waiting) and (input.by = "any" or input.by = "both" or input.by = input.submitter) and (input.feature = "any" or input.touches)
  ```

- **P-016.PF-06** ✅ proved — Whatever field holds the word (id, slug, name, description or a proof's name) and whatever its case, the use case is listed and one without the word is not. (P-016.I-03, find_feature_search/find_feature_search)

  ```
  proof P-016.PF-06 on find_feature_search
  ensures
    output.matched
    and output.othersHidden
  ```

- **P-016.PF-07** ✅ proved — A use case is listed exactly when every set filter holds: its proofs are in the chosen state (pending proofs are none of them), an open proposal touches it when changing is on, and the chosen proposal touches it. (P-016.I-04, find_feature_filters/find_feature_filters)

  ```
  proof P-016.PF-07 on find_feature_filters
  ensures
    output.shown exactly when (input.proofsFilter = "any" or input.proofsFilter = input.proofs) and (input.changing implies input.touchedBy = "open") and (input.proposalFilter = "any" or (input.proposalFilter = "touching" and input.touchedBy != "none"))
  ```

- **P-016.PF-08** ✅ proved — Each stage choice counts the proposals the other filters keep, whatever stage is chosen now. (P-016.I-05, find_counts/find_counts)

  ```
  proof P-016.PF-08 on find_counts
  ensures
    output.proposed = (if input.byAna then if input.a = "proposed" then 1 else 0 else (if input.a = "proposed" then 1 else 0) + (if input.b = "proposed" then 1 else 0) + (if input.c = "proposed" then 1 else 0))
    and output.testing = (if input.byAna then if input.a = "testing" then 1 else 0 else (if input.a = "testing" then 1 else 0) + (if input.b = "testing" then 1 else 0) + (if input.c = "testing" then 1 else 0))
    and output.done = (if input.byAna then if input.a = "done" then 1 else 0 else (if input.a = "done" then 1 else 0) + (if input.b = "done" then 1 else 0) + (if input.c = "done" then 1 else 0))
  ```

- **P-016.PF-09** ✅ proved — With a stage chosen, the list holds exactly the number its choice shows; with none, every proposal the other filters keep. (P-016.I-05, find_counts/find_counts)

  ```
  proof P-016.PF-09 on find_counts
  ensures
    output.shown = (if input.stageFilter = "any" then if input.byAna then 1 else 3 else if input.stageFilter = "proposed" then if input.byAna then if input.a = "proposed" then 1 else 0 else (if input.a = "proposed" then 1 else 0) + (if input.b = "proposed" then 1 else 0) + (if input.c = "proposed" then 1 else 0) else if input.stageFilter = "testing" then if input.byAna then if input.a = "testing" then 1 else 0 else (if input.a = "testing" then 1 else 0) + (if input.b = "testing" then 1 else 0) + (if input.c = "testing" then 1 else 0) else if input.byAna then if input.a = "done" then 1 else 0 else (if input.a = "done" then 1 else 0) + (if input.b = "done" then 1 else 0) + (if input.c = "done" then 1 else 0))
  ```

- **P-016.PF-10** ✅ proved — Writing the search and the filters into the address and reading them back gives the same search and filters, even with &, = or % in the text. (P-016.I-06, find_address/find_address)

  ```
  proof P-016.PF-10 on find_address
  ensures
    output.roundTrips
  ```

- **P-016.PF-11** ✅ proved — The review app's Playwright tests type into the search, combine filters and check each choice's count. (P-016.I-05, find_ui_tests/find_ui_tests)

  ```
  proof P-016.PF-11 on find_ui_tests
  when
    input.test = "search-filters-counts"
  ensures
    output.present
  ```

- **P-016.PF-12** ✅ proved — The review app's Playwright tests filter the proposals waiting for the current reviewer. (P-016.I-02, find_ui_tests/find_ui_tests)

  ```
  proof P-016.PF-12 on find_ui_tests
  when
    input.test = "waiting-for-me"
  ensures
    output.present
  ```

- **P-016.PF-13** ✅ proved — The review app's Playwright tests reload the page, go back and open the link elsewhere with the filters in the address. (P-016.I-06, find_ui_tests/find_ui_tests)

  ```
  proof P-016.PF-13 on find_ui_tests
  when
    input.test = "address"
  ensures
    output.present
  ```

- **P-016.PF-14** ✅ proved — The message names the search text when there is one, the stage filter with every chosen stage when set, and waiting for me when on; clearing leaves nothing set. (P-016.I-07, find_empty_message/find_empty_message)

  ```
  proof P-016.PF-14 on find_empty_message
  ensures
    (output.namesSearch exactly when input.q)
    and (output.namesStage exactly when input.stage != "none")
    and (output.namesMine exactly when input.mine)
    and output.clearedEmpty
  ```

- **P-016.PF-15** ✅ proved — The review app's Playwright tests check the empty message and clear the search and filters with one button. (P-016.I-07, find_ui_tests/find_ui_tests)

  ```
  proof P-016.PF-15 on find_ui_tests
  when
    input.test = "empty-and-clear"
  ensures
    output.present
  ```

- **P-016.PF-16** ✅ proved — The review app's Playwright tests press / to focus the search and Ctrl+K to open the palette. (P-016.I-08, find_ui_tests/find_ui_tests)

  ```
  proof P-016.PF-16 on find_ui_tests
  when
    input.test = "slash-focus"
  ensures
    output.present
  ```

- **P-016.PF-17** ✅ proved — The review app's Playwright tests filter the use cases page by proofs, changing and proposal, and search proof names. (P-016.I-04, find_ui_tests/find_ui_tests)

  ```
  proof P-016.PF-17 on find_ui_tests
  when
    input.test = "feature-filters"
  ensures
    output.present
  ```

- **P-016.PF-18** ✅ proved — The search and filter code imports types only (no network, files or storage), and searching, filtering, counting, writing the address and describing never change what they read. (P-016.I-09, find_read_only/find_read_only)

  ```
  proof P-016.PF-18 on find_read_only
  ensures
    output.typeOnly
    and output.unchanged
  ```


## Regression

182 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

9 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Snapshots

- after examples `docs/P-016/UC-083/I-01/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-01/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-01/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-01/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-01/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-01/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-01/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-01/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-01/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-01/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-01/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-01/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-01/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-01/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-01/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-01/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-01/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-01/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-01/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-01/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-02/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-02/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-02/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-02/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-02/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-02/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-02/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-02/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-02/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-02/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-02/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-02/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-02/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-02/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-02/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-02/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-02/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-02/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-02/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-02/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-03/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-03/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-03/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-03/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-03/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-03/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-03/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-03/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-03/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-03/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-03/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-03/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-03/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-03/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-03/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-03/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-03/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-03/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-03/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-03/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-04/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-04/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-04/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-04/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-04/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-04/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-04/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-04/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-04/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-04/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-04/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-04/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-04/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-04/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-04/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-04/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-04/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-04/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-04/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-04/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-05/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-05/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-05/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-05/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-05/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-05/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-05/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-05/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-05/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-05/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-05/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-05/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-05/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-05/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-05/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-05/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-05/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-05/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-05/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-05/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-06/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-06/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-06/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-06/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-06/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-06/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-06/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-06/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-06/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-06/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-06/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-06/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-06/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-06/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-06/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-06/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-06/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-06/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-06/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-06/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-07/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-07/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-07/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-07/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-07/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-07/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-07/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-07/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-07/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-07/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-07/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-07/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-07/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-07/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-07/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-07/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-07/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-07/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-07/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-07/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-08/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-08/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-08/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-08/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-08/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-08/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-08/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-08/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-08/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-08/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-08/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-08/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-08/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-08/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-08/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-08/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-08/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-08/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-08/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-08/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f
- after examples `docs/P-016/UC-083/I-09/after/examples-find_address.json` sha256:0788ad33922c008038c3a430936e1a71909ea7a5b5f1cfe821e0f4735fee02d0
- after examples `docs/P-016/UC-083/I-09/after/examples-find_counts.json` sha256:4d27ef2c9cf41bf949471677d9d62e7ce515e5ef03f8df0b5884a078ce3383f4
- after examples `docs/P-016/UC-083/I-09/after/examples-find_empty_message.json` sha256:0acb5847c8be04023d392fc52bec40d9f268721b3b032cc4c2f915b640f65878
- after examples `docs/P-016/UC-083/I-09/after/examples-find_feature_filters.json` sha256:c399009a4da11b59fd7ac92dcfb7093298ba749cc781bd28c369a5e0c504f77e
- after examples `docs/P-016/UC-083/I-09/after/examples-find_feature_search.json` sha256:2a4d78b7ec7c60b9d6180f21c260a433a4090a41aa80238f71abe8f5315343e7
- after examples `docs/P-016/UC-083/I-09/after/examples-find_proposal_filters.json` sha256:23320f141345cc22442b13027ecd4bcc8f97841eb21da457d96e10caf83015fb
- after examples `docs/P-016/UC-083/I-09/after/examples-find_proposal_search.json` sha256:4c3041f8056baa4d2a1426fa9f4a15b8a59a6e044e97bef781192461d68525ed
- after examples `docs/P-016/UC-083/I-09/after/examples-find_read_only.json` sha256:5b30d0c54738a082fc9a1a8b7393d6c60b3d6f4e65930384b4cd360a932780c7
- after examples `docs/P-016/UC-083/I-09/after/examples-find_ui_tests.json` sha256:cea95df387550cb1c920fd5b612d46bc8a4e94b51269b21e8efe18f951cdab67
- after examples `docs/P-016/UC-083/I-09/after/examples-proposal_stage_of.json` sha256:44609959fb60b359b80f0bc81e81ae9853248d00f501f242aed5129094f887b8
- after contract `docs/P-016/UC-083/I-09/after/model-find_address.json` sha256:f27e8d3f43f9075bc03fac4b384ff2ee485ce638b5549330ae92e7a7ea54a50b
- after contract `docs/P-016/UC-083/I-09/after/model-find_counts.json` sha256:ba54ff741e6334988910a2191be5b9e4449f6f89945626f610aa160b552360a7
- after contract `docs/P-016/UC-083/I-09/after/model-find_empty_message.json` sha256:1db406109738e2317af8de112daefd288f041c2b75e32d28c7932262b6b9aa4f
- after contract `docs/P-016/UC-083/I-09/after/model-find_feature_filters.json` sha256:a4e7fc4e75ab80e261830dd1517b93cb50812ac78e962441aa9f53a5ed053018
- after contract `docs/P-016/UC-083/I-09/after/model-find_feature_search.json` sha256:2bb427951617417b593d08894ca7fbd72e119491bdcb2bc40d4ed5489d984ca4
- after contract `docs/P-016/UC-083/I-09/after/model-find_proposal_filters.json` sha256:0f79ff48727791c701e50daca6770d7ad0ccda7d776b88a85f93df2bfa9343d8
- after contract `docs/P-016/UC-083/I-09/after/model-find_proposal_search.json` sha256:9fb993248634eb86d1590dd52842be4c7996f53abffb97b9fe219334257abeee
- after contract `docs/P-016/UC-083/I-09/after/model-find_read_only.json` sha256:4020552cdf7da5f7ffff6f249d802e58782bbd5707fbd40d963d649ab8ead01b
- after contract `docs/P-016/UC-083/I-09/after/model-find_ui_tests.json` sha256:687cc61406124fbe6c4cea61954c3f9fdc963a41b18a84ebcbbb5924018d1db9
- after contract `docs/P-016/UC-083/I-09/after/model-proposal_stage_of.json` sha256:9346496d45284f2c2acf2f8366fc79608bf2b60048181093f20ff12055eeb56f

## Not promised

- Saved searches or filters stored in .lastro/.
- Search over the code or the proofs' expressions.
- Search and filters in the plugin's board or the Lastro pane.

