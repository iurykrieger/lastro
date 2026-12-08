# Receipt: P-021 Show a proposal's stages as a vertical checklist in its review card

Status: **applied** · submitted by Iury · baseline `sha256:301c974e68cf78ca0ca7710eff4d22e18647f178ea76203cb9882c6f95caf424` · approval `sha256:3a74246648398eef5b28d76dcc96f01da969526222bf63d4e600aacba8f29994`

The large horizontal stage graph goes away; the review card lists the stages top to bottom joined by a line, green when passed, yellow while current, gray when not reached, with the review's checks under In review.

## Use cases

### ✏️ UC-084 Follow a proposal through its stages (modify)

- Before: Every proposal is at one of five stages, computed by proposalStage (identical in the TypeScript, Go and .NET SDKs) from its status, review and proof runs, without changing the status: Proposed (intents extracted, none reviewed), In review (some review done, not approved, including changes requested), Implementing (approved, no proof run yet), Testing (proofs run at least once, not all passed), Done (every proof, new and regression, passed; proved or also applied). A closed proposal keeps the stage it reached and shows it was closed there; intents sent back by a re-extraction or a derivation move it back to In review. The review app's proposal page shows the stages as a horizontal graph at its top, drawn with the kit's graph components (done filled, current highlighted, later empty), each stage with when it was entered and what it holds (intents settled in review, proofs passing in testing); selecting a stage opens the review, the proofs or the receipt. The proposals list shows a small graph per row, and the plugin's board and the Lastro pane show the stages as a line of text with the current one marked.
- After: Every proposal is at one of five stages, computed by proposalStage (identical in the TypeScript, Go and .NET SDKs) from its status, review and proof runs, without changing the status: Proposed (intents extracted, none reviewed), In review (some review done, not approved, including changes requested), Implementing (approved, no proof run yet), Testing (proofs run at least once, not all passed), Done (every proof, new and regression, passed; proved or also applied). A closed proposal keeps the stage it reached and shows it was closed there; intents sent back by a re-extraction or a derivation move it back to In review. The review app's proposal page lists the stages in its review card as a vertical checklist, top to bottom, each with an icon, its name, what it holds (intents settled, proofs derived, proofs passing, proved or applied) and when it was entered, joined by a vertical line: passed stages and the line below them green, the current stage yellow with a gray line below, Done green once reached, stages not reached gray, and the stage where a closed proposal stopped gray and marked closed here. The review's checks (intents settled, decisions answered, open threads, stale afters) are In review's items, and In review says from which stage and when it was sent back. Selecting a stage opens the review, the proofs or the receipt. The proposals list shows a small line of dots per row in the same colors, and the plugin's board and the Lastro pane show the stages as a line of text with the current one marked.
- **P-021.I-01** `approved` The large horizontal graph at the top of the proposal page goes away. The review card lists the stages from top to bottom (Proposed, In review, Implementing, Testing, Done), each as a row with an icon, its name, what it holds and when the proposal entered it, and a vertical line joins each stage's icon to the next.
  - replaces P-017.PF-15 (The review app's Playwright test checks the graph's done, current and later stages, when each was entered and what it holds.): The horizontal graph it tested is replaced by the vertical checklist in the review card.; now guarded by P-021.PF-01
- **P-021.I-02** `approved` A stage the proposal has passed is green, and so is the line below it; the current stage is yellow, like a running check, with a gray line below it; Done is green once reached; a stage not reached yet is gray; on a closed proposal the stage where it was closed is gray and says "closed here".
  - replaces P-017.PF-09 (The review app's Playwright test checks a closed proposal's graph.): The closed stage is now shown in the checklist, gray and marked closed here.; now guarded by P-021.PF-06
- **P-021.I-03** `approved` The checks the card shows today (intents settled, every decision answered, no open threads, every after current) are listed under In review as its own items.
- **P-021.I-04** `approved` When intents are sent back to review, the In review stage says from which stage and when.
  - replaces P-017.PF-11 (The review app's Playwright test checks the step back on the graph.): The step back is now noted on In review instead of drawn as an edge of the graph.; now guarded by P-021.PF-09
- **P-021.I-05** `approved` The proposals list keeps its small line of dots on each row, green for passed stages, yellow for the current one and gray for the rest.
  - replaces P-017.PF-17 (The review app's Playwright test checks the small graph on the proposals list.): The dots keep their place and take the checklist's colors.; now guarded by P-021.PF-10
- Gains: P-021.PF-01, P-021.PF-02, P-021.PF-03, P-021.PF-04, P-021.PF-05, P-021.PF-06, P-021.PF-07, P-021.PF-08, P-021.PF-09, P-021.PF-10

## Proofs

- **P-021.PF-01** ✅ proved — The review app's Playwright tests check that the stages are listed top to bottom in the review card, joined by a line, and that the large graph is gone. (P-021.I-01, stage_checklist_tests/stage_checklist_tests)

  ```
  proof P-021.PF-01 on stage_checklist_tests
  when
    -- "The review card lists the stages from top to bottom"
    input.test = "checklist"
  ensures
    -- "a vertical line joins each stage's icon to the next"
    output.present
  ```

- **P-021.PF-02** ✅ proved — A stage the proposal has passed looks passed (green). (P-021.I-02, stage_look/stage_look)

  ```
  proof P-021.PF-02 on stage_look
  when
    -- "A stage the proposal has passed"
    input.state = "done"
  ensures
    -- "is green"
    output.look = "passed"
  ```

- **P-021.PF-03** ✅ proved — The current stage, before the last and not closed, looks running (yellow). (P-021.I-02, stage_look/stage_look)

  ```
  proof P-021.PF-03 on stage_look
  when
    -- "the current stage"
    input.state = "current"
    -- "is yellow, like a running check"
    and not input.next = "none"
    -- "Done is green once reached"
    and not input.closed
  ensures
    -- "on a closed proposal the stage where it was closed is gray"
    output.look = "running"
  ```

- **P-021.PF-04** ✅ proved — The last stage, once current and not closed, looks passed (green): nothing runs after it. (P-021.I-02, stage_look/stage_look)

  ```
  proof P-021.PF-04 on stage_look
  when
    -- "Done"
    input.state = "current"
    -- "is green once reached"
    and input.next = "none"
    -- "Done is green once reached"
    and not input.closed
  ensures
    -- "on a closed proposal the stage where it was closed is gray"
    output.look = "passed"
  ```

- **P-021.PF-05** ✅ proved — A stage not reached yet looks waiting (gray). (P-021.I-02, stage_look/stage_look)

  ```
  proof P-021.PF-05 on stage_look
  when
    -- "a stage not reached yet"
    input.state = "todo"
  ensures
    -- "is gray"
    output.look = "waiting"
  ```

- **P-021.PF-06** ✅ proved — On a closed proposal, the current stage looks stopped (gray, closed here). (P-021.I-02, stage_look/stage_look)

  ```
  proof P-021.PF-06 on stage_look
  when
    -- "on a closed proposal"
    input.state = "current"
    -- "the stage where it was closed"
    and input.closed
  ensures
    -- "is gray and says "closed here""
    output.look = "stopped"
  ```

- **P-021.PF-07** ✅ proved — The line below a stage is green once the next stage is reached, gray before, and there is none under the last. (P-021.I-02, stage_look/stage_look)

  ```
  proof P-021.PF-07 on stage_look
  ensures
    -- "and so is the line below it"
    if input.next = "none" then output.line = "none" else if input.next = "todo" then output.line = "gray" else output.line = "green"
  ```

- **P-021.PF-08** ✅ proved — The Playwright tests check that In review lists the review's checks. (P-021.I-03, stage_checklist_tests/stage_checklist_tests)

  ```
  proof P-021.PF-08 on stage_checklist_tests
  when
    -- "The checks the card shows today"
    input.test = "review-checks"
  ensures
    -- "are listed under In review as its own items"
    output.present
  ```

- **P-021.PF-09** ✅ proved — The Playwright tests check that In review says from which stage and when it was sent back. (P-021.I-04, stage_checklist_tests/stage_checklist_tests)

  ```
  proof P-021.PF-09 on stage_checklist_tests
  when
    -- "When intents are sent back to review"
    input.test = "sent-back"
  ensures
    -- "the In review stage says from which stage and when"
    output.present
  ```

- **P-021.PF-10** ✅ proved — The Playwright tests check the dots on each row of the proposals list, yellow for the current stage. (P-021.I-05, stage_checklist_tests/stage_checklist_tests)

  ```
  proof P-021.PF-10 on stage_checklist_tests
  when
    -- "keeps its small line of dots on each row"
    input.test = "dots"
  ensures
    -- "green for passed stages, yellow for the current one and gray for the rest"
    output.present
  ```


## Regression

217 use-case proof(s) ran; 0 failed. Engines agree: yes.

- ⚠️ **P-017.PF-09** is superseded but still passes: the behavior it guarded may not have changed.
- ⚠️ **P-017.PF-11** is superseded but still passes: the behavior it guarded may not have changed.
- ⚠️ **P-017.PF-17** is superseded but still passes: the behavior it guarded may not have changed.
- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

5 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Snapshots

- after examples `docs/P-021/UC-084/I-01/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-021/UC-084/I-01/after/examples-stage_checklist_tests.json` sha256:de14b3c29dcef89eff898cf386f46e36fab9b01d5ca90039371f4ae9c82c824e
- after examples `docs/P-021/UC-084/I-01/after/examples-stage_look.json` sha256:be5bdf4a80f3fb41f8d4fe5cbeafaac7f3f899f264d067d0a38113dbc7e7cd07
- after examples `docs/P-021/UC-084/I-01/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-021/UC-084/I-01/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-021/UC-084/I-01/after/examples-stage_ui_tests.json` sha256:7b9a97b2dd5f6955a98045781e00b6d7e9686427bac2601b2ce525a05bd82d25
- after contract `docs/P-021/UC-084/I-01/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-021/UC-084/I-01/after/model-stage_checklist_tests.json` sha256:372c1c17c7c01efafab757beac4284449d8f82b753570d618c8a4dea0c59a6bb
- after contract `docs/P-021/UC-084/I-01/after/model-stage_look.json` sha256:e6309817ecc6b51c73859b287b7380332905456b06d58623e4fe440d5c30cc4c
- after contract `docs/P-021/UC-084/I-01/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-021/UC-084/I-01/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-021/UC-084/I-01/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- before examples `docs/P-021/UC-084/I-01/before/examples-proposal_stage.json` sha256:a2cb0137114e75d200691bb7bc908b3cc1c40c640e0dadf7f3c0babfd7b4a6e0
- before examples `docs/P-021/UC-084/I-01/before/examples-stage_sdks.json` sha256:0c55c860fa8af27e423b469219fba6c219ce2ae5d440fc6a548ac6db9fb1b5c9
- before examples `docs/P-021/UC-084/I-01/before/examples-stage_step_back.json` sha256:7bb6cffed2b3fe11e98ad0feb82ea19e0f5682685fedbe674a4f84468ae4d945
- before examples `docs/P-021/UC-084/I-01/before/examples-stage_ui_tests.json` sha256:b00f3643ace22bd4743738e9ebd5438ecba60827b31b57d57e085d62308d41a5
- before contract `docs/P-021/UC-084/I-01/before/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- before contract `docs/P-021/UC-084/I-01/before/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- before contract `docs/P-021/UC-084/I-01/before/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- before contract `docs/P-021/UC-084/I-01/before/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-021/UC-084/I-02/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-021/UC-084/I-02/after/examples-stage_checklist_tests.json` sha256:de14b3c29dcef89eff898cf386f46e36fab9b01d5ca90039371f4ae9c82c824e
- after examples `docs/P-021/UC-084/I-02/after/examples-stage_look.json` sha256:be5bdf4a80f3fb41f8d4fe5cbeafaac7f3f899f264d067d0a38113dbc7e7cd07
- after examples `docs/P-021/UC-084/I-02/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-021/UC-084/I-02/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-021/UC-084/I-02/after/examples-stage_ui_tests.json` sha256:7b9a97b2dd5f6955a98045781e00b6d7e9686427bac2601b2ce525a05bd82d25
- after contract `docs/P-021/UC-084/I-02/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-021/UC-084/I-02/after/model-stage_checklist_tests.json` sha256:372c1c17c7c01efafab757beac4284449d8f82b753570d618c8a4dea0c59a6bb
- after contract `docs/P-021/UC-084/I-02/after/model-stage_look.json` sha256:e6309817ecc6b51c73859b287b7380332905456b06d58623e4fe440d5c30cc4c
- after contract `docs/P-021/UC-084/I-02/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-021/UC-084/I-02/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-021/UC-084/I-02/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- before examples `docs/P-021/UC-084/I-02/before/examples-proposal_stage.json` sha256:a2cb0137114e75d200691bb7bc908b3cc1c40c640e0dadf7f3c0babfd7b4a6e0
- before examples `docs/P-021/UC-084/I-02/before/examples-stage_sdks.json` sha256:0c55c860fa8af27e423b469219fba6c219ce2ae5d440fc6a548ac6db9fb1b5c9
- before examples `docs/P-021/UC-084/I-02/before/examples-stage_step_back.json` sha256:7bb6cffed2b3fe11e98ad0feb82ea19e0f5682685fedbe674a4f84468ae4d945
- before examples `docs/P-021/UC-084/I-02/before/examples-stage_ui_tests.json` sha256:b00f3643ace22bd4743738e9ebd5438ecba60827b31b57d57e085d62308d41a5
- before contract `docs/P-021/UC-084/I-02/before/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- before contract `docs/P-021/UC-084/I-02/before/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- before contract `docs/P-021/UC-084/I-02/before/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- before contract `docs/P-021/UC-084/I-02/before/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-021/UC-084/I-03/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-021/UC-084/I-03/after/examples-stage_checklist_tests.json` sha256:de14b3c29dcef89eff898cf386f46e36fab9b01d5ca90039371f4ae9c82c824e
- after examples `docs/P-021/UC-084/I-03/after/examples-stage_look.json` sha256:be5bdf4a80f3fb41f8d4fe5cbeafaac7f3f899f264d067d0a38113dbc7e7cd07
- after examples `docs/P-021/UC-084/I-03/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-021/UC-084/I-03/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-021/UC-084/I-03/after/examples-stage_ui_tests.json` sha256:7b9a97b2dd5f6955a98045781e00b6d7e9686427bac2601b2ce525a05bd82d25
- after contract `docs/P-021/UC-084/I-03/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-021/UC-084/I-03/after/model-stage_checklist_tests.json` sha256:372c1c17c7c01efafab757beac4284449d8f82b753570d618c8a4dea0c59a6bb
- after contract `docs/P-021/UC-084/I-03/after/model-stage_look.json` sha256:e6309817ecc6b51c73859b287b7380332905456b06d58623e4fe440d5c30cc4c
- after contract `docs/P-021/UC-084/I-03/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-021/UC-084/I-03/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-021/UC-084/I-03/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- before examples `docs/P-021/UC-084/I-03/before/examples-proposal_stage.json` sha256:a2cb0137114e75d200691bb7bc908b3cc1c40c640e0dadf7f3c0babfd7b4a6e0
- before examples `docs/P-021/UC-084/I-03/before/examples-stage_sdks.json` sha256:0c55c860fa8af27e423b469219fba6c219ce2ae5d440fc6a548ac6db9fb1b5c9
- before examples `docs/P-021/UC-084/I-03/before/examples-stage_step_back.json` sha256:7bb6cffed2b3fe11e98ad0feb82ea19e0f5682685fedbe674a4f84468ae4d945
- before examples `docs/P-021/UC-084/I-03/before/examples-stage_ui_tests.json` sha256:b00f3643ace22bd4743738e9ebd5438ecba60827b31b57d57e085d62308d41a5
- before contract `docs/P-021/UC-084/I-03/before/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- before contract `docs/P-021/UC-084/I-03/before/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- before contract `docs/P-021/UC-084/I-03/before/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- before contract `docs/P-021/UC-084/I-03/before/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-021/UC-084/I-04/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-021/UC-084/I-04/after/examples-stage_checklist_tests.json` sha256:de14b3c29dcef89eff898cf386f46e36fab9b01d5ca90039371f4ae9c82c824e
- after examples `docs/P-021/UC-084/I-04/after/examples-stage_look.json` sha256:be5bdf4a80f3fb41f8d4fe5cbeafaac7f3f899f264d067d0a38113dbc7e7cd07
- after examples `docs/P-021/UC-084/I-04/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-021/UC-084/I-04/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-021/UC-084/I-04/after/examples-stage_ui_tests.json` sha256:7b9a97b2dd5f6955a98045781e00b6d7e9686427bac2601b2ce525a05bd82d25
- after contract `docs/P-021/UC-084/I-04/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-021/UC-084/I-04/after/model-stage_checklist_tests.json` sha256:372c1c17c7c01efafab757beac4284449d8f82b753570d618c8a4dea0c59a6bb
- after contract `docs/P-021/UC-084/I-04/after/model-stage_look.json` sha256:e6309817ecc6b51c73859b287b7380332905456b06d58623e4fe440d5c30cc4c
- after contract `docs/P-021/UC-084/I-04/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-021/UC-084/I-04/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-021/UC-084/I-04/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- before examples `docs/P-021/UC-084/I-04/before/examples-proposal_stage.json` sha256:a2cb0137114e75d200691bb7bc908b3cc1c40c640e0dadf7f3c0babfd7b4a6e0
- before examples `docs/P-021/UC-084/I-04/before/examples-stage_sdks.json` sha256:0c55c860fa8af27e423b469219fba6c219ce2ae5d440fc6a548ac6db9fb1b5c9
- before examples `docs/P-021/UC-084/I-04/before/examples-stage_step_back.json` sha256:7bb6cffed2b3fe11e98ad0feb82ea19e0f5682685fedbe674a4f84468ae4d945
- before examples `docs/P-021/UC-084/I-04/before/examples-stage_ui_tests.json` sha256:b00f3643ace22bd4743738e9ebd5438ecba60827b31b57d57e085d62308d41a5
- before contract `docs/P-021/UC-084/I-04/before/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- before contract `docs/P-021/UC-084/I-04/before/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- before contract `docs/P-021/UC-084/I-04/before/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- before contract `docs/P-021/UC-084/I-04/before/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- after examples `docs/P-021/UC-084/I-05/after/examples-proposal_stage.json` sha256:8af856f9ae7f7c6d1a53ee9bb9b8434614b09ae5c5c97bae5ecc7b207d1641a9
- after examples `docs/P-021/UC-084/I-05/after/examples-stage_checklist_tests.json` sha256:de14b3c29dcef89eff898cf386f46e36fab9b01d5ca90039371f4ae9c82c824e
- after examples `docs/P-021/UC-084/I-05/after/examples-stage_look.json` sha256:be5bdf4a80f3fb41f8d4fe5cbeafaac7f3f899f264d067d0a38113dbc7e7cd07
- after examples `docs/P-021/UC-084/I-05/after/examples-stage_sdks.json` sha256:bf5535d6da3f9048d55c57c57dd1d93c0eda8492769862e36f8871794a31dab4
- after examples `docs/P-021/UC-084/I-05/after/examples-stage_step_back.json` sha256:4c2e2f012450f8ad6f2073a4719982a1e2bb0844769e1dbc399de792f2c7739c
- after examples `docs/P-021/UC-084/I-05/after/examples-stage_ui_tests.json` sha256:7b9a97b2dd5f6955a98045781e00b6d7e9686427bac2601b2ce525a05bd82d25
- after contract `docs/P-021/UC-084/I-05/after/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- after contract `docs/P-021/UC-084/I-05/after/model-stage_checklist_tests.json` sha256:372c1c17c7c01efafab757beac4284449d8f82b753570d618c8a4dea0c59a6bb
- after contract `docs/P-021/UC-084/I-05/after/model-stage_look.json` sha256:e6309817ecc6b51c73859b287b7380332905456b06d58623e4fe440d5c30cc4c
- after contract `docs/P-021/UC-084/I-05/after/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- after contract `docs/P-021/UC-084/I-05/after/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- after contract `docs/P-021/UC-084/I-05/after/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- before examples `docs/P-021/UC-084/I-05/before/examples-proposal_stage.json` sha256:a2cb0137114e75d200691bb7bc908b3cc1c40c640e0dadf7f3c0babfd7b4a6e0
- before examples `docs/P-021/UC-084/I-05/before/examples-stage_sdks.json` sha256:0c55c860fa8af27e423b469219fba6c219ce2ae5d440fc6a548ac6db9fb1b5c9
- before examples `docs/P-021/UC-084/I-05/before/examples-stage_step_back.json` sha256:7bb6cffed2b3fe11e98ad0feb82ea19e0f5682685fedbe674a4f84468ae4d945
- before examples `docs/P-021/UC-084/I-05/before/examples-stage_ui_tests.json` sha256:b00f3643ace22bd4743738e9ebd5438ecba60827b31b57d57e085d62308d41a5
- before contract `docs/P-021/UC-084/I-05/before/model-proposal_stage.json` sha256:874a67c0c5509173aff511059abb81e87cee9d073c627edc53e52da408df92d6
- before contract `docs/P-021/UC-084/I-05/before/model-stage_sdks.json` sha256:bebfa467521295f297ca74a63913e8c81699ec34821c8c6eb748a0c5132621ff
- before contract `docs/P-021/UC-084/I-05/before/model-stage_step_back.json` sha256:225989a5e542964b6c4abb6bf23782006c5c2f511666b7814ba02488c1f733d8
- before contract `docs/P-021/UC-084/I-05/before/model-stage_ui_tests.json` sha256:c9571ca53ab7aac25022c9eb7b32b98aef1150f43cccd3a28b700a6ac4ade05a
- P-021.I-01 UC-084 examples examples-proposal_stage.json: 0 row(s) changed
- P-021.I-01 UC-084 examples examples-stage_sdks.json: 0 row(s) changed
- P-021.I-01 UC-084 examples examples-stage_step_back.json: 0 row(s) changed
- P-021.I-01 UC-084 examples examples-stage_ui_tests.json: 0 row(s) changed
- P-021.I-01 UC-084 contract model-proposal_stage.json: 0 field change(s)
- P-021.I-01 UC-084 contract model-stage_sdks.json: 0 field change(s)
- P-021.I-01 UC-084 contract model-stage_step_back.json: 0 field change(s)
- P-021.I-01 UC-084 contract model-stage_ui_tests.json: 0 field change(s)
- P-021.I-02 UC-084 examples examples-proposal_stage.json: 0 row(s) changed
- P-021.I-02 UC-084 examples examples-stage_sdks.json: 0 row(s) changed
- P-021.I-02 UC-084 examples examples-stage_step_back.json: 0 row(s) changed
- P-021.I-02 UC-084 examples examples-stage_ui_tests.json: 0 row(s) changed
- P-021.I-02 UC-084 contract model-proposal_stage.json: 0 field change(s)
- P-021.I-02 UC-084 contract model-stage_sdks.json: 0 field change(s)
- P-021.I-02 UC-084 contract model-stage_step_back.json: 0 field change(s)
- P-021.I-02 UC-084 contract model-stage_ui_tests.json: 0 field change(s)
- P-021.I-03 UC-084 examples examples-proposal_stage.json: 0 row(s) changed
- P-021.I-03 UC-084 examples examples-stage_sdks.json: 0 row(s) changed
- P-021.I-03 UC-084 examples examples-stage_step_back.json: 0 row(s) changed
- P-021.I-03 UC-084 examples examples-stage_ui_tests.json: 0 row(s) changed
- P-021.I-03 UC-084 contract model-proposal_stage.json: 0 field change(s)
- P-021.I-03 UC-084 contract model-stage_sdks.json: 0 field change(s)
- P-021.I-03 UC-084 contract model-stage_step_back.json: 0 field change(s)
- P-021.I-03 UC-084 contract model-stage_ui_tests.json: 0 field change(s)
- P-021.I-04 UC-084 examples examples-proposal_stage.json: 0 row(s) changed
- P-021.I-04 UC-084 examples examples-stage_sdks.json: 0 row(s) changed
- P-021.I-04 UC-084 examples examples-stage_step_back.json: 0 row(s) changed
- P-021.I-04 UC-084 examples examples-stage_ui_tests.json: 0 row(s) changed
- P-021.I-04 UC-084 contract model-proposal_stage.json: 0 field change(s)
- P-021.I-04 UC-084 contract model-stage_sdks.json: 0 field change(s)
- P-021.I-04 UC-084 contract model-stage_step_back.json: 0 field change(s)
- P-021.I-04 UC-084 contract model-stage_ui_tests.json: 0 field change(s)
- P-021.I-05 UC-084 examples examples-proposal_stage.json: 0 row(s) changed
- P-021.I-05 UC-084 examples examples-stage_sdks.json: 0 row(s) changed
- P-021.I-05 UC-084 examples examples-stage_step_back.json: 0 row(s) changed
- P-021.I-05 UC-084 examples examples-stage_ui_tests.json: 0 row(s) changed
- P-021.I-05 UC-084 contract model-proposal_stage.json: 0 field change(s)
- P-021.I-05 UC-084 contract model-stage_sdks.json: 0 field change(s)
- P-021.I-05 UC-084 contract model-stage_step_back.json: 0 field change(s)
- P-021.I-05 UC-084 contract model-stage_ui_tests.json: 0 field change(s)

## Decisions

- **D1** The review card is being reshaped to be no taller than the proposal's title, description and details beside it, and five stages in a column do not fit in that height. How do the stages fit? → The card grows (Iury)

