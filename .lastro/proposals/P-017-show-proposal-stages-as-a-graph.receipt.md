# Receipt: P-017 See where each proposal is on a graph of its stages

Status: **applied** · submitted by Iury · baseline `sha256:c33bda8f79d74cf823f6ab3e6ffa46d237d9382d7d5aba7d0d5fd819cfa71388` · approval `sha256:51a550bc41bde4e59671a78fc4832fa638ea325fd159d505bbcb262183727129`

Five stages (proposed, in review, implementing, testing, done) computed by proposalStage in the three SDKs, drawn as a graph on the proposal page and in the list, and shown in lastro status, the board and the pane.

## Use cases

### ➕ UC-084 Follow a proposal's stages (add)

- After: Every proposal is at one of five stages, computed by proposalStage (identical in the TypeScript, Go and .NET SDKs) from its status, review and proof runs, without changing the status: Proposed (intents extracted, none reviewed), In review (some review done, not approved, including changes requested), Implementing (approved, no proof run yet), Testing (proofs run at least once, not all passed), Done (every proof, new and regression, passed; proved or also applied). A closed proposal keeps the stage it reached and shows it was closed there; intents sent back by a re-extraction or a derivation move it back to In review. The review app's proposal page shows the stages as a horizontal graph at its top, drawn with the kit's graph components (done filled, current highlighted, later empty), each stage with when it was entered and what it holds (intents settled in review, proofs passing in testing); selecting a stage opens the review, the proofs or the receipt. The proposals list shows a small graph per row, and the plugin's board and the Lastro pane show the stages as a line of text with the current one marked.
- **P-017.I-01** `approved` A proposal's stage is one of, in order: Proposed (intents extracted, none reviewed), In review (at least one intent or decision reviewed and not approved yet, including while changes are requested), Implementing (approved, no proof run yet), Testing (proofs run at least once and not every proof, new and regression, passed), Done (every proof passed; says whether only proved or also applied).
- **P-017.I-02** `approved` A closed proposal shows the stage it reached and that it was closed there.
- **P-017.I-03** `approved` When a re-extraction or a derivation sends intents back to review, the proposal's stage goes back to In review and the graph shows the step back.
- **P-017.I-04** `approved` The stage is computed from the proposal's status, its review and its proof runs by one function, proposalStage, in the TypeScript, Go and .NET SDKs, with identical results, so the review app, the board and the CLI agree; the status itself does not change.
- **P-017.I-06** `approved` The proposal page shows the stages as a horizontal graph of connected steps at its top, drawn with the kit's graph components: done stages filled, the current one highlighted, later ones empty; each stage shows when the proposal entered it and what it holds (intents settled out of all in review, proofs passing out of all in testing).
- **P-017.I-07** `approved` Selecting a stage opens what belongs to it: the review, the proofs or the receipt.
- **P-017.I-08** `approved` The proposals list shows a small version of the same graph on each row.
- **P-017.I-09** `approved` The plugin's board and the Lastro pane show the stages as a line of text with the current one marked.
- Gains: P-017.PF-01, P-017.PF-02, P-017.PF-03, P-017.PF-04, P-017.PF-05, P-017.PF-06, P-017.PF-07, P-017.PF-08, P-017.PF-09, P-017.PF-10, P-017.PF-11, P-017.PF-12, P-017.PF-13, P-017.PF-15, P-017.PF-16, P-017.PF-17, P-017.PF-18, P-017.PF-19

### ✏️ UC-048 Track proposal status (modify)

- Before: A proposal has one status: open while its review is pending; changes-requested while a reviewer has an open thread; approved once approval succeeds; proving once its proofs are derived; proved when every proof, new and regression, passes; applied once apply has synced the use cases; closed when it is abandoned. status lists the proposals with their status, and status <proposal> its pending items. status <proposal> lists each intent that came back to review with its previous wording.
- After: A proposal has one status: open while its review is pending; changes-requested while a reviewer has an open thread; approved once approval succeeds; proving once its proofs are derived; proved when every proof, new and regression, passes; applied once apply has synced the use cases; closed when it is abandoned. status lists the proposals with their status and their stage (proposed, in review, implementing, testing, done), and status <proposal> its pending items. status <proposal> lists each intent that came back to review with its previous wording.
- **P-017.I-05** `approved` `lastro status` shows each proposal's stage next to its status.
- Gains: P-017.PF-14

## Proofs

- **P-017.PF-01** ✅ proved — A proposal is Proposed exactly when it is open and nobody reviewed anything. (P-017.I-01, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-01 on proposal_stage
  ensures
    -- "Proposed (intents extracted, none reviewed)"
    output.stage = "proposed" exactly when input.reached = "open" and not input.reviewed
  ```

- **P-017.PF-02** ✅ proved — A proposal is In review exactly when it is open with a review started, or changes are requested. (P-017.I-01, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-02 on proposal_stage
  ensures
    -- "In review (at least one intent or decision reviewed and not approved yet, including while changes are requested)"
    output.stage = "in-review" exactly when (input.reached = "open" and input.reviewed) or input.reached = "changes-requested"
  ```

- **P-017.PF-03** ✅ proved — A proposal is Implementing exactly when it is approved, with or without proofs, and no proof run happened. (P-017.I-01, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-03 on proposal_stage
  ensures
    -- "Implementing (approved, no proof run yet)"
    output.stage = "implementing" exactly when input.reached = "approved" or (input.reached = "proving" and not input.ran)
  ```

- **P-017.PF-04** ✅ proved — A proposal is Testing exactly when its proofs ran and not all passed. (P-017.I-01, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-04 on proposal_stage
  ensures
    -- "Testing (proofs run at least once and not every proof, new and regression, passed)"
    output.stage = "testing" exactly when input.reached = "proving" and input.ran
  ```

- **P-017.PF-05** ✅ proved — A proposal is Done exactly when it is proved or applied. (P-017.I-01, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-05 on proposal_stage
  ensures
    -- "Done (every proof passed; says whether only proved or also applied)"
    output.stage = "done" exactly when input.reached = "proved" or input.reached = "applied"
  ```

- **P-017.PF-06** ✅ proved — An open proposal's outcome is applied when applied, proved when proved, and none before. (P-017.I-01, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-06 on proposal_stage
  ensures
    -- "says whether only proved or also applied"
    not input.closed implies output.outcome = (if input.reached = "applied" then "applied" else if input.reached = "proved" then "proved" else "none")
  ```

- **P-017.PF-07** ✅ proved — A closed proposal that was not applied has the stage it had before it was closed, and says it is closed. (P-017.I-02, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-07 on proposal_stage
  when
    -- "A closed proposal"
    input.closed
  ensures
    -- "that it was closed there"
    output.closed
    -- "shows the stage it reached"
    and (input.reached != "applied" implies output.sameAsOpen)
  ```

- **P-017.PF-08** ✅ proved — The stage says closed exactly when the proposal is closed. (P-017.I-02, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-08 on proposal_stage
  ensures
    -- "that it was closed there"
    output.closed exactly when input.closed
  ```

- **P-017.PF-09** ✅ proved — The review app's Playwright test checks a closed proposal's graph. (P-017.I-02, stage_ui_tests/stage_ui_tests)

  ```
  proof P-017.PF-09 on stage_ui_tests
  when
    -- "A closed proposal"
    input.test = "closed"
  ensures
    -- "shows the stage it reached and that it was closed there"
    output.present
  ```

- **P-017.PF-10** ✅ proved — A re-extraction or a derivation that sends intents back, from Implementing or Testing, moves the proposal to In review and logs a step back. (P-017.I-03, stage_step_back/stage_step_back)

  ```
  proof P-017.PF-10 on stage_step_back
  ensures
    -- "the proposal's stage goes back to In review"
    output.stage = "in-review"
    -- "the graph shows the step back"
    and output.back and output.logged
  ```

- **P-017.PF-11** ✅ proved — The review app's Playwright test checks the step back on the graph. (P-017.I-03, stage_ui_tests/stage_ui_tests)

  ```
  proof P-017.PF-11 on stage_ui_tests
  when
    -- "When a re-extraction or a derivation sends intents back to review"
    input.test = "step-back"
  ensures
    -- "the graph shows the step back"
    output.present
  ```

- **P-017.PF-12** ✅ proved — Every shared fixture case gets the same stage, line and records in TypeScript, and the Go and .NET tests check the same fixture. (P-017.I-04, stage_sdks/stage_sdks)

  ```
  proof P-017.PF-12 on stage_sdks
  ensures
    -- "in the TypeScript, Go and .NET SDKs, with identical results"
    output.agrees
  ```

- **P-017.PF-13** ✅ proved — Computing the stage leaves the proposal and its status as they were. (P-017.I-04, proposal_stage/proposal_stage)

  ```
  proof P-017.PF-13 on proposal_stage
  ensures
    -- "the status itself does not change"
    output.statusKept
  ```

- **P-017.PF-14** ✅ proved — lastro status, with and without a proposal, shows each proposal's stage next to its status. (P-017.I-05, status_stage/status_stage)

  ```
  proof P-017.PF-14 on status_stage
  ensures
    -- "`lastro status` shows each proposal's stage next to its status"
    output.shows
  ```

- **P-017.PF-15** ✅ proved — The review app's Playwright test checks the graph's done, current and later stages, when each was entered and what it holds. (P-017.I-06, stage_ui_tests/stage_ui_tests)

  ```
  proof P-017.PF-15 on stage_ui_tests
  when
    -- "The proposal page shows the stages as a horizontal graph of connected steps at its top"
    input.test = "graph"
  ensures
    -- "done stages filled, the current one highlighted, later ones empty"
    output.present
  ```

- **P-017.PF-16** ✅ proved — The review app's Playwright test selects stages and lands on the review, the proofs and the receipt. (P-017.I-07, stage_ui_tests/stage_ui_tests)

  ```
  proof P-017.PF-16 on stage_ui_tests
  when
    -- "Selecting a stage"
    input.test = "select"
  ensures
    -- "opens what belongs to it: the review, the proofs or the receipt"
    output.present
  ```

- **P-017.PF-17** ✅ proved — The review app's Playwright test checks the small graph on the proposals list. (P-017.I-08, stage_ui_tests/stage_ui_tests)

  ```
  proof P-017.PF-17 on stage_ui_tests
  when
    -- "The proposals list"
    input.test = "list"
  ensures
    -- "shows a small version of the same graph on each row"
    output.present
  ```

- **P-017.PF-18** ✅ proved — The plugin's test checks the board's stage line. (P-017.I-09, stage_ui_tests/stage_ui_tests)

  ```
  proof P-017.PF-18 on stage_ui_tests
  when
    -- "The plugin's board"
    input.test = "board"
  ensures
    -- "show the stages as a line of text with the current one marked"
    output.present
  ```

- **P-017.PF-19** ✅ proved — The lastro-board mod's test checks the pane's stage line. (P-017.I-09, stage_ui_tests/stage_ui_tests)

  ```
  proof P-017.PF-19 on stage_ui_tests
  when
    -- "the Lastro pane"
    input.test = "pane"
  ensures
    -- "show the stages as a line of text with the current one marked"
    output.present
  ```


## Regression

182 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

9 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Snapshots

- after examples `docs/P-017/UC-048/I-05/after/examples-previous_everywhere.json` sha256:14c156710f5c40cbe75e446d24e556f106710881a3ba87105e9495269b030af4
- after examples `docs/P-017/UC-048/I-05/after/examples-proposal_status.json` sha256:1009ec88d135238c88576d2adbc61ffe4f16f83094b4499becfcde8a30175e29
- after examples `docs/P-017/UC-048/I-05/after/examples-status_stage.json` sha256:f3179c91b6e59d2ac56aa239fade9d621caa752385fdfa2243cf489d72168ee8
- after contract `docs/P-017/UC-048/I-05/after/model-previous_everywhere.json` sha256:e441de8e347ad3f47691a574bd68222dc15af0be5b8d953b913efb71bd0c970b
- after contract `docs/P-017/UC-048/I-05/after/model-proposal_status.json` sha256:5c46a9c69997af8d49289a5b0a88a8634ba6c05015ca98bb08a9048ae9f5000b
- after contract `docs/P-017/UC-048/I-05/after/model-status_stage.json` sha256:520125f0a42c9a1fab1f5f95ff05547ced6720eda5cc7738128859ea39f8638a
- before examples `docs/P-017/UC-048/I-05/before/examples-previous_everywhere.json` sha256:6fa7fd80d134a72445a28b1e8515a9a248935f8de2f4782ea746af1035d9b2b6
- before examples `docs/P-017/UC-048/I-05/before/examples-proposal_status.json` sha256:e49160e0b0fdd2e41e61ce46373e1796c997ba798cbbae3f96f3c0077c7c0e33
- before contract `docs/P-017/UC-048/I-05/before/model-previous_everywhere.json` sha256:e441de8e347ad3f47691a574bd68222dc15af0be5b8d953b913efb71bd0c970b
- before contract `docs/P-017/UC-048/I-05/before/model-proposal_status.json` sha256:5c46a9c69997af8d49289a5b0a88a8634ba6c05015ca98bb08a9048ae9f5000b
- after examples `docs/P-017/UC-084/I-01/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-01/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-01/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-01/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-01/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-01/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-01/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-01/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-017/UC-084/I-02/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-02/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-02/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-02/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-02/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-02/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-02/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-02/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-017/UC-084/I-03/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-03/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-03/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-03/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-03/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-03/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-03/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-03/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-017/UC-084/I-04/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-04/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-04/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-04/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-04/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-04/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-04/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-04/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-017/UC-084/I-06/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-06/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-06/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-06/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-06/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-06/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-06/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-06/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-017/UC-084/I-07/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-07/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-07/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-07/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-07/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-07/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-07/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-07/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-017/UC-084/I-08/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-08/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-08/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-08/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-08/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-08/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-08/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-08/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-017/UC-084/I-09/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-017/UC-084/I-09/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-017/UC-084/I-09/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-017/UC-084/I-09/after/examples-stage_ui_tests.json` sha256:ec11323e34678b22ad3388380e9c03d4c19bfa0d919a950330a38d9ad46b1141
- after contract `docs/P-017/UC-084/I-09/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-017/UC-084/I-09/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-017/UC-084/I-09/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-017/UC-084/I-09/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- P-017.I-05 UC-048 examples examples-previous_everywhere.json: 0 row(s) changed
- P-017.I-05 UC-048 examples examples-proposal_status.json: 0 row(s) changed
- P-017.I-05 UC-048 contract model-previous_everywhere.json: 0 field change(s)
- P-017.I-05 UC-048 contract model-proposal_status.json: 0 field change(s)

## Not promised

- New statuses or a change to how the status is computed.
- Stages for features or proofs.
- Dates for stages a proposal reached before this change, when its files do not record them.

