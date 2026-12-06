# Receipt: P-019 Describe again how an intent that came back to review is shown

Status: **applied** · submitted by Iury · baseline `sha256:c33bda8f79d74cf823f6ab3e6ffa46d237d9382d7d5aba7d0d5fd819cfa71388` · approval `sha256:d8528eeac21f91ab37065dfcfadc28005dbd70511f301e67f727677af101f0d1`

Restore the sentence of UC-040 that says how an intent back in review is shown, lost when P-012 was applied.

## Use cases

### ✏️ UC-040 Review intents like a pull request (modify)

- Before: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md and run lastro propose (answering handoffs itself). Whenever a lastro command leaves a proposal with intents or decisions waiting for the reviewer (a new proposal, a re-extraction, or a derivation that sends intents back), the PostToolUse hook starts lastro ui for that proposal and tells the agent to open its address in the browser built into its app (such as Claude Desktop's) and wait; when the agent has no browser of its own the hook opens the address in the system's default browser. It opens the page once per proposal and again only when something new waits. The agent does not ask decisions and intents in the chat: it says in one line that the review is open, with the address, and waits. The reviewer approves, amends, rejects and answers in the UI, which records each action through the SDK as the reviewer (LASTRO_REVIEWER or git, never an agent's name); once lastro status shows the review complete, lastro derive writes the proposal's proofs and implementation starts, the gate refusing source edits until then. When the UI cannot start (no Node, or no free port), the hook says so and the chat review is used: the plugin renders the review as Markdown, the agent asks the user every open decision and, per intent with the proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers. The rendered review shows each replaced proof, and after derivation each derived proof, in the readable notation with its quotes.
- After: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md and run lastro propose (answering handoffs itself). Whenever a lastro command leaves a proposal with intents or decisions waiting for the reviewer (a new proposal, a re-extraction, or a derivation that sends intents back), the PostToolUse hook starts lastro ui for that proposal and tells the agent to open its address in the browser built into its app (such as Claude Desktop's) and wait; when the agent has no browser of its own the hook opens the address in the system's default browser. It opens the page once per proposal and again only when something new waits. The agent does not ask decisions and intents in the chat: it says in one line that the review is open, with the address, and waits. The reviewer approves, amends, rejects and answers in the UI, which records each action through the SDK as the reviewer (LASTRO_REVIEWER or git, never an agent's name); once lastro status shows the review complete, lastro derive writes the proposal's proofs and implementation starts, the gate refusing source edits until then. When the UI cannot start (no Node, or no free port), the hook says so and the chat review is used: the plugin renders the review as Markdown, the agent asks the user every open decision and, per intent with the proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers. An intent that came back to review after an approval is shown with its previous wording next to the new one, added and removed words marked and the reason (its text changed, or it only moved to another use case), in the plugin's Markdown review and in the review app. The rendered review shows each replaced proof, and after derivation each derived proof, in the readable notation with its quotes.
- **P-019.I-01** `approved` An intent that came back to review after an approval is shown with its previous wording next to the new one, added and removed words marked and the reason (its text changed, or it only moved to another use case), in the plugin's Markdown review and in the review app.
- Gains: P-019.PF-01, P-019.PF-02

## Proofs

- **P-019.PF-01** ✅ proved — When an approved intent comes back with changed text, the review shows its previous wording next to the new one with added and removed words marked. (P-019.I-01, came_back/came_back)

  ```
  proof P-019.PF-01 on came_back
  when
    -- "came back to review after an approval"
    input.textChanged
  ensures
    -- "shown with its previous wording next to the new one, added and removed words marked"
    output.showsDiff
  ```

- **P-019.PF-02** ✅ proved — When an approved intent comes back only because it moved to another use case, the review gives that reason and shows no text change. (P-019.I-01, came_back/came_back)

  ```
  proof P-019.PF-02 on came_back
  when
    -- "its text changed"
    not input.textChanged
    -- "it only moved to another use case"
    and input.moved
  ensures
    -- "the reason"
    output.saysMoved
    -- "shown with its previous wording next to the new one"
    and not output.showsDiff
  ```


## Regression

182 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

1 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Snapshots

- after examples `docs/P-019/UC-040/I-01/after/examples-came_back.json` sha256:5b01f53f8268311a1b087c311c39eb8700ebe7d4a64866de572e1eb806ee4d33
- after examples `docs/P-019/UC-040/I-01/after/examples-edit_gate.json` sha256:be32bdab600ef292389d632608a61fc50a677546a9e99212579b2b0dfe6411d4
- after examples `docs/P-019/UC-040/I-01/after/examples-plugin_review_notation.json` sha256:ab7b5fb79ba5aae8208372de12807062b9a368ff4a0dc4ba5251af89dd734ead
- after examples `docs/P-019/UC-040/I-01/after/examples-review_guard.json` sha256:75135bbfca5c65640ffc610ae6054ad1fb720bfccec415deb29b35f170e553bc
- after examples `docs/P-019/UC-040/I-01/after/examples-review_ui_open.json` sha256:2f05342b121fd37a7f790cd3788ae87e7f424d22406ab9083c57d513b33690c2
- after examples `docs/P-019/UC-040/I-01/after/examples-ui_reviewer.json` sha256:e859bd87eab91a2752a2e0c7323ab3c3a651d394a06bf8c82d89d1e556238c33
- after examples `docs/P-019/UC-040/I-01/after/examples-ui_tests.json` sha256:129fa52ff47d803801750bdc79dfd972c187c4217937d4e4efb73e5db622f01a
- after contract `docs/P-019/UC-040/I-01/after/model-came_back.json` sha256:db6ab658b6b11a5a45d961402a9206ce23b3389302060681382320e1732506f4
- after contract `docs/P-019/UC-040/I-01/after/model-edit_gate.json` sha256:bc3171cca261aaedd03644e57f3d9f788d2b4f230551b45fb62b1700462d9901
- after contract `docs/P-019/UC-040/I-01/after/model-plugin_review_notation.json` sha256:9368d8b84cc70eaf2e77fd20fddc0207e027ad18d81d6edfddf0e8dee53b3f49
- after contract `docs/P-019/UC-040/I-01/after/model-review_guard.json` sha256:7814070f052492a22c7040acba8a7b3f87950d33ff0110e8aa2135306bbaa7d1
- after contract `docs/P-019/UC-040/I-01/after/model-review_ui_open.json` sha256:22f35fc26ab1ce16dec00676e4f80c32140468bec56bbcba4f425946a270749f
- after contract `docs/P-019/UC-040/I-01/after/model-ui_reviewer.json` sha256:f2e11e349c12733b6a06e121812b1442b1471fa0948b4ddcb55206248dc318b9
- after contract `docs/P-019/UC-040/I-01/after/model-ui_tests.json` sha256:0460ce6173d3d27157c8b97efe2199d70c8c82729a56781ab0c9943f7d79d0cb
- before examples `docs/P-019/UC-040/I-01/before/examples-came_back.json` sha256:c6a89a597b6976235f47c566344be265f12d84b24f0639b2b46af8b2bdd32a52
- before examples `docs/P-019/UC-040/I-01/before/examples-edit_gate.json` sha256:9773d446eb569fa8bb9067bae4e72b3e6a0af155dc89947289b7f3914d890c40
- before examples `docs/P-019/UC-040/I-01/before/examples-plugin_review_notation.json` sha256:c127f8cee66b073086683e08198b6a132622aae08692866601de5c7aa2567962
- before examples `docs/P-019/UC-040/I-01/before/examples-review_guard.json` sha256:4eb69c890f63085b9d82cadac62222859bc21f4a1737485e268c6ada5b59535e
- before examples `docs/P-019/UC-040/I-01/before/examples-review_ui_open.json` sha256:8b663a6afcf498d92d08f2f0b68298a43dd11456af4af93632fdbbf5cdc61a71
- before examples `docs/P-019/UC-040/I-01/before/examples-ui_reviewer.json` sha256:57294e3133cc24471cd65bf664830ec6673f776d5117b0e55c116e09dfcf6b2f
- before examples `docs/P-019/UC-040/I-01/before/examples-ui_tests.json` sha256:c8426cf8ac4b31545d48f9fd18b956976b3e23ea50c3784fa08cb331ffa7f5b0
- before contract `docs/P-019/UC-040/I-01/before/model-came_back.json` sha256:db6ab658b6b11a5a45d961402a9206ce23b3389302060681382320e1732506f4
- before contract `docs/P-019/UC-040/I-01/before/model-edit_gate.json` sha256:bc3171cca261aaedd03644e57f3d9f788d2b4f230551b45fb62b1700462d9901
- before contract `docs/P-019/UC-040/I-01/before/model-plugin_review_notation.json` sha256:9368d8b84cc70eaf2e77fd20fddc0207e027ad18d81d6edfddf0e8dee53b3f49
- before contract `docs/P-019/UC-040/I-01/before/model-review_guard.json` sha256:7814070f052492a22c7040acba8a7b3f87950d33ff0110e8aa2135306bbaa7d1
- before contract `docs/P-019/UC-040/I-01/before/model-review_ui_open.json` sha256:22f35fc26ab1ce16dec00676e4f80c32140468bec56bbcba4f425946a270749f
- before contract `docs/P-019/UC-040/I-01/before/model-ui_reviewer.json` sha256:f2e11e349c12733b6a06e121812b1442b1471fa0948b4ddcb55206248dc318b9
- before contract `docs/P-019/UC-040/I-01/before/model-ui_tests.json` sha256:0460ce6173d3d27157c8b97efe2199d70c8c82729a56781ab0c9943f7d79d0cb
- P-019.I-01 UC-040 examples examples-came_back.json: 0 row(s) changed
- P-019.I-01 UC-040 examples examples-edit_gate.json: 0 row(s) changed
- P-019.I-01 UC-040 examples examples-plugin_review_notation.json: 0 row(s) changed
- P-019.I-01 UC-040 examples examples-review_guard.json: 0 row(s) changed
- P-019.I-01 UC-040 examples examples-review_ui_open.json: 0 row(s) changed
- P-019.I-01 UC-040 examples examples-ui_reviewer.json: 0 row(s) changed
- P-019.I-01 UC-040 examples examples-ui_tests.json: 0 row(s) changed
- P-019.I-01 UC-040 contract model-came_back.json: 0 field change(s)
- P-019.I-01 UC-040 contract model-edit_gate.json: 0 field change(s)
- P-019.I-01 UC-040 contract model-plugin_review_notation.json: 0 field change(s)
- P-019.I-01 UC-040 contract model-review_guard.json: 0 field change(s)
- P-019.I-01 UC-040 contract model-review_ui_open.json: 0 field change(s)
- P-019.I-01 UC-040 contract model-ui_reviewer.json: 0 field change(s)
- P-019.I-01 UC-040 contract model-ui_tests.json: 0 field change(s)

## Not promised

- No behavior changes: the plugin and the review app already show it.

