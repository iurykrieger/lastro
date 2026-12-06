# Receipt: P-011 Keep approvals across re-extraction, and show what changed since an approval

Status: **applied** · submitted by Iury · baseline `sha256:e1df572be471d7f3a5c74a900afa64c438ffb7d13755a66229196de4ecbc7c07` · approval `sha256:98d487a6c47a3ed0e6293e2838ff70657693a6d3c3b64a055526e22cf5e13cbf`

Carries a re-extraction's review by use case slug instead of id, asks the AI to repeat approved wording verbatim, and keeps and shows the wording the reviewer approved when an intent comes back.

## Use cases

### ✏️ UC-010 Carry the review on re-extraction (modify)

- Before: Extracting a proposal's edited prose again carries the previous review over. A new intent with the same change, use case and description, ignoring case and whitespace, as a previously reviewed (non-proposed) intent takes its status, approvals, review note and original description. If instead the AI repeats the original reading of an amended intent for the same use case and quote, the amendment is reapplied with its approvals. Everything else stays proposed, so intents that changed lose their approvals. Decisions with the same question keep their answer when the option still exists, threads are kept, and the policy is kept. Decisions raised by the consistency check, and their intents, are not carried.
- After: Extracting a proposal's edited prose again carries the previous review over. A new intent with the same change, use case slug (not id, so an intent on a use case the proposal adds keeps its review when that use case's reserved id changes) and description, ignoring case and whitespace, as a previously reviewed (non-proposed) intent takes its status, approvals, review note and original description. If instead the AI repeats the original reading of an amended intent for the same use case and quote, the amendment is reapplied with its approvals. Everything else stays proposed, so intents that changed lose their approvals. Decisions with the same question keep their answer when the option still exists, threads are kept, and the policy is kept. Decisions raised by the consistency check, and their intents, are not carried. When an approved or amended intent comes back to review, the proposal keeps the wording the reviewer had approved on it as previous (description, use case slug and approvers) until it is reviewed again. Matching by slug and previous are the same in the TypeScript, Go and .NET SDKs.
- **P-011.I-01** `approved` On re-extraction an intent keeps its status, approvals and review note when its change, the slug of its use case and its description (ignoring case and whitespace) match a reviewed intent; the use case is compared by slug, so an intent on a use case the proposal adds keeps its approval when that use case's reserved id changes.
- **P-011.I-04** `approved` When an approved or amended intent comes back to review, the proposal keeps the wording the reviewer approved on the intent as previous (description, use case slug and approvers) until the intent is reviewed again.
- **P-011.I-08** `approved` Matching by slug, the re-extraction request, the prompt and previous are identical in the TypeScript, Go and .NET SDKs, with the .NET and Go prompts regenerated from TypeScript.
- Gains: P-011.PF-01, P-011.PF-05, P-011.PF-09

### ✏️ UC-001 Extract intents from prose (modify)

- Before: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current use cases to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one use case: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the use case (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that use case the new behavior contradicts, each with a reason (extraction receives every touched use case with its proofs in readable notation; for a remove the SDK lists every proof of the use case itself); one resulting use case per touched use case with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the use case's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical use cases without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Intents have no kind. Without an LLM transport or a custom extractor, propose() throws.
- After: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current use cases to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one use case: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the use case (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that use case the new behavior contradicts, each with a reason (extraction receives every touched use case with its proofs in readable notation; for a remove the SDK lists every proof of the use case itself); one resulting use case per touched use case with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the use case's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical use cases without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Intents have no kind. Without an LLM transport or a custom extractor, propose() throws. A re-extraction request also includes every reviewed intent of the previous extraction with its status, use case slug, description and quote, and the prompt tells the model to repeat an approved or amended intent word for word, on the same use case slug, unless the edited prose changed what it promises; the request and prompt are the same in every SDK, the .NET and Go prompts generated from TypeScript.
- **P-011.I-02** `approved` A re-extraction request includes every reviewed intent of the previous extraction with its status, use case slug, description and quote.
- **P-011.I-03** `approved` The extraction prompt tells the model to repeat an approved or amended intent word for word, on the same use case slug, whenever the edited prose does not change what it promises, and to change it only where the prose changed its meaning.
- Gains: P-011.PF-02, P-011.PF-03, P-011.PF-04

### ✏️ UC-040 Review intents like a pull request (modify)

- Before: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md, run lastro propose (answering handoffs itself), show the user the review the plugin renders as Markdown (the PostToolUse hook adds it to the agent's context after the first lastro command that shows a new or re-extracted proposal in a session, and a one-line summary after later ones; lastro-plugin.mjs review prints it), then ask the user every open decision and, per intent, shown with the existing proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>, until lastro status is ready; then lastro derive writes the proposal's proofs. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers.
- After: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md, run lastro propose (answering handoffs itself), show the user the review the plugin renders as Markdown (the PostToolUse hook adds it to the agent's context after the first lastro command that shows a new or re-extracted proposal in a session, and a one-line summary after later ones; lastro-plugin.mjs review prints it), then ask the user every open decision and, per intent, shown with the existing proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>, until lastro status is ready; then lastro derive writes the proposal's proofs. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers. An intent that came back to review after an approval is shown with its previous wording next to the new one, added and removed words marked and the reason (its text changed, or it only moved to another use case), in the plugin's Markdown review and in the review app.
- **P-011.I-05** `approved` The plugin's Markdown review, lastro status and the review app show the previous wording next to the new one with added and removed words marked, and say the intent came back because its text changed.
- **P-011.I-06** `approved` An intent that comes back only because it moved to another use case says so instead of showing a text change.
- Gains: P-011.PF-06, P-011.PF-07

### ✏️ UC-048 Track proposal status (modify)

- Before: A proposal has one status: open while its review is pending; changes-requested while a reviewer has an open thread; approved once approval succeeds; proving once its proofs are derived; proved when every proof, new and regression, passes; applied once apply has synced the use cases; closed when it is abandoned. status lists the proposals with their status, and status <proposal> its pending items.
- After: A proposal has one status: open while its review is pending; changes-requested while a reviewer has an open thread; approved once approval succeeds; proving once its proofs are derived; proved when every proof, new and regression, passes; applied once apply has synced the use cases; closed when it is abandoned. status lists the proposals with their status, and status <proposal> its pending items. status <proposal> lists each intent that came back to review with its previous wording.
- **P-011.I-07** `approved` lastro status <proposal> lists each intent that came back to review with its previous wording.
- Gains: P-011.PF-08

## Proofs

- **P-011.PF-01** ✅ proved — An intent keeps its approval exactly when it was reviewed and its use case slug and wording are unchanged, whatever id the added use case was reserved. (P-011.I-01, carry_by_slug/carry_by_slug)
  - `ensures out.carried ⇔ (in.reviewed ∧ in.sameSlug ∧ in.sameWording)`
- **P-011.PF-02** ✅ proved — The extraction request lists the previous reviewed intents exactly when it is a re-extraction of a proposal with reviewed intents. (P-011.I-02, reextraction_request/reextraction_request)
  - `ensures out.listsReviewed ⇔ (in.reextract ∧ in.anyReviewed)`
- **P-011.PF-03** ✅ proved — Without reviewed intents to show, the request is the same one a first extraction sends. (P-011.I-02, reextraction_request/reextraction_request)
  - `requires ¬(in.reextract ∧ in.anyReviewed); ensures out.asBefore`
- **P-011.PF-04** ✅ proved — Whenever the request lists reviewed intents, it starts with the rule asking the model to repeat them word for word. (P-011.I-03, reextraction_request/reextraction_request)
  - `requires out.listsReviewed; ensures out.asksVerbatim`
- **P-011.PF-05** ✅ proved — An intent has a previous wording exactly when it was approved or amended, its text changed and it was not reviewed again; that wording is the one the reviewer approved. (P-011.I-04, previous_wording/previous_wording)
  - `ensures (out.hasPrevious ⇔ ((in.status ∈ {"approved", "amended"}) ∧ in.changed ∧ (in.reviewedAgain = "none"))) ∧ (out.hasPrevious ⇒ out.keepsApprovedText)`
- **P-011.PF-06** ✅ proved — When the text changed, the plugin's review says the intent came back because its text changed, with removed and added words marked. (P-011.I-05, came_back/came_back)
  - `requires in.textChanged; ensures out.showsDiff`
- **P-011.PF-07** ✅ proved — When only the use case changed, the review says the intent came back only because it moved, and shows no text change. (P-011.I-06, came_back/came_back)
  - `requires ¬in.textChanged ∧ in.moved; ensures out.saysMoved ∧ ¬out.showsDiff`
- **P-011.PF-08** ✅ proved — lastro status lists an intent's previous wording exactly when it came back to review. (P-011.I-07, previous_everywhere/previous_everywhere)
  - `ensures out.listed ⇔ in.hasPrevious`
- **P-011.PF-09** 🟡 evidenced — The Go and .NET SDKs carry the TypeScript reviewed-intents rule byte for byte. (P-011.I-08, previous_everywhere/previous_everywhere)
  - `input {"hasPrevious":true}; expect out.sameRuleEverywhere`

## Regression

138 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-035, UC-038, UC-045

## Not promised

- No fuzzy matching: an intent whose description changed still needs review again.
- The review artifact used from the cloud is not part of the repository; it is updated separately.

