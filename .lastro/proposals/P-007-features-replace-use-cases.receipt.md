# Receipt: P-007 Features replace use cases

Status: **applied** · submitted by iury · baseline `sha256:f052b8fe90cfa7cd2ee93e97addfc34f576d6f321d898c47ea1d5e918401903d` · approval `sha256:517b004083dd453c0c9d033310b3c2c4a1155c78df055ff71fec4c933645af01`

Lastro says feature wherever it said use case, in files, ids, CLI, SDKs, prompts, UIs and docs; features are broader and functionality-oriented, an intent may change one or more features, and this repository migrates once with no backward compatibility.

## Features

### ✏️ F-001 Extract intents from prose (modify)

- Before: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current use cases to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one use case: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the use case (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that use case the new behavior contradicts, each with a reason (extraction receives every touched use case with its proofs in readable notation; for a remove the SDK lists every proof of the use case itself); one resulting use case per touched use case with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the use case's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical use cases without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Intents have no kind. Without an LLM transport or a custom extractor, propose() throws. A re-extraction request also includes every reviewed intent of the previous extraction with its status, use case slug, description and quote, and the prompt tells the model to repeat an approved or amended intent word for word, on the same use case slug, unless the edited prose changed what it promises; the request and prompt are the same in every SDK, the .NET and Go prompts generated from TypeScript.
- After: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current features to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one feature: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the feature (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that feature the new behavior contradicts, each with a reason (extraction receives every touched feature with its proofs in readable notation; for a remove the SDK lists every proof of the feature itself); one resulting feature per touched feature with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the feature's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical features without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Intents have no kind. Without an LLM transport or a custom extractor, propose() throws. A re-extraction request also includes every reviewed intent of the previous extraction with its status, feature slug, description and quote, and the prompt tells the model to repeat an approved or amended intent word for word, on the same feature slug, unless the edited prose changed what it promises; the request and prompt are the same in every SDK, the .NET and Go prompts generated from TypeScript. Features are written and grouped at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior. An intent modifies one or more existing features, adds a new one or removes one; a modify intent names every feature it changes, and each changed feature's after combines all the intents that change it.
- **P-007.I-01** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **P-007.I-26** `approved` The extraction and survey prompts write and group features at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior as the code implements it.
- **P-007.I-27** `approved` An intent modifies one or more existing features, adds a new one or removes one; a modify intent names every feature it changes, and each changed feature's new description combines all the intents that change it.
- Gains: P-007.PF-01, P-007.PF-26, P-007.PF-27

### ✏️ F-002 Anchor every intent to the prose (modify)

- Before: Each intent stores its quote with start and end offsets into the prose (the intent map). The quote is searched verbatim first, then ignoring case and runs of whitespace from a word boundary. The whole extraction is rejected with an ArtifactError listing every problem if any quote is not found; a beyond-proof intent has no reason or a reason is unknown; a decision has fewer than two options, a recommended index out of range or an unknown intent; a modify or remove names a use case that does not exist; an add does not reserve a new id and a new kebab-case slug; an add or modify has no after; a touched use case does not have exactly one resulting use case listing at least one intent; or an intent replaces a proof that does not exist or belongs to another use case.
- After: Each intent stores its quote with start and end offsets into the prose (the intent map). The quote is searched verbatim first, then ignoring case and runs of whitespace from a word boundary. The whole extraction is rejected with an ArtifactError listing every problem if any quote is not found; a beyond-proof intent has no reason or a reason is unknown; a decision has fewer than two options, a recommended index out of range or an unknown intent; a modify or remove names a feature that does not exist; an add does not reserve a new id and a new kebab-case slug; an add or modify has no after; a touched feature does not have exactly one resulting feature listing at least one intent; or an intent replaces a proof that does not exist or belongs to another feature.
- **P-007.I-02** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-02

### ✏️ F-003 Turn ambiguity into decision cards (modify)

- Before: The extraction prompt tells the model not to guess when the prose is ambiguous and to return a decision instead: one question, two to four options each with a consequence, and the index of the recommended option, preferably about cases the author has not considered. Each becomes a decision card tied to the intents it concerns. Intents on one use case whose change kinds do not fit together (an add or a remove mixed with a modify, or a remove combined with anything) and two intents that contradict each other on one use case also come back as decisions. A card with origin extraction records the chosen option when answered and creates no intent.
- After: The extraction prompt tells the model not to guess when the prose is ambiguous and to return a decision instead: one question, two to four options each with a consequence, and the index of the recommended option, preferably about cases the author has not considered. Each becomes a decision card tied to the intents it concerns. Intents on one feature whose change kinds do not fit together (an add or a remove mixed with a modify, or a remove combined with anything) and two intents that contradict each other on one feature also come back as decisions. A card with origin extraction records the chosen option when answered and creates no intent.
- **P-007.I-03** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-03

### ✏️ F-005 Review intents (modify)

- Before: review(proposal, reviewer) returns a chainable review on a copy of the proposal (an approved proposal is reopened first). approve(ids) marks intents approved (an amended intent stays amended) and adds the reviewer to approvals once; approveAll() approves every intent that is not rejected; reject(id, note) sets status rejected, records the note with the reviewer's name and clears approvals; amend(id, description, patch?, note?) keeps the first original description, rewrites the description (optionally provability or beyond-proof reason), sets status amended and resets approvals to the amender alone. Review shows each intent with the proofs it replaces, their formal statements and the reasons; approving the intent accepts that those proofs will be replaced by proofs of the new behavior, and a reviewer who disagrees with the list amends the intent. A rejected intent drops out of its use case, replaces nothing and never reaches derivation or implementation. Rejecting or amending an intent marks its use case's after stale: the reviewer either writes the new after by hand (rewriteAfter(useCase, text)) or has the LLM recombine it from the remaining intents (recombine(useCase, instructions?), part of the extract step, through the same LLM or handoff), and that use case's intents need review again. done() returns the new proposal; unknown ids throw.
- After: review(proposal, reviewer) returns a chainable review on a copy of the proposal (an approved proposal is reopened first). approve(ids) marks intents approved (an amended intent stays amended) and adds the reviewer to approvals once; approveAll() approves every intent that is not rejected; reject(id, note) sets status rejected, records the note with the reviewer's name and clears approvals; amend(id, description, patch?, note?) keeps the first original description, rewrites the description (optionally provability or beyond-proof reason), sets status amended and resets approvals to the amender alone. Review shows each intent with the proofs it replaces, their formal statements and the reasons; approving the intent accepts that those proofs will be replaced by proofs of the new behavior, and a reviewer who disagrees with the list amends the intent. A rejected intent drops out of its feature, replaces nothing and never reaches derivation or implementation. Rejecting or amending an intent marks its feature's after stale: the reviewer either writes the new after by hand (rewriteAfter(feature, text)) or has the LLM recombine it from the remaining intents (recombine(feature, instructions?), part of the extract step, through the same LLM or handoff), and that feature's intents need review again. done() returns the new proposal; unknown ids throw.
- **P-007.I-04** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-04

### ✏️ F-009 Approve the reviewed intents (modify)

- Before: approve() refuses with every pending item while anything is pending; a proposal is approved when every intent is approved, amended or rejected and every decision and thread is resolved. Otherwise it returns an approved copy with status approved whose hash = sha256 over canonical JSON (keys sorted, undefined dropped) of the proposal without its hash, which binds the baseline: if the use cases changed since extraction, the approval is stale and the prose must be extracted again. Only an approved proposal can be derived, so only approved and amended intents generate proofs and reach whoever implements the change; they and the resulting use cases are the implementer's brief. An approved proposal cannot be reviewed; reopen() returns a copy without the hash, which must be approved again. isApproved() recomputes the hash, so any edit after approval is detected, and derive and apply reject a proposal that is not approved or was modified after approval.
- After: approve() refuses with every pending item while anything is pending; a proposal is approved when every intent is approved, amended or rejected and every decision and thread is resolved. Otherwise it returns an approved copy with status approved whose hash = sha256 over canonical JSON (keys sorted, undefined dropped) of the proposal without its hash, which binds the baseline: if the features changed since extraction, the approval is stale and the prose must be extracted again. Only an approved proposal can be derived, so only approved and amended intents generate proofs and reach whoever implements the change; they and the resulting features are the implementer's brief. An approved proposal cannot be reviewed; reopen() returns a copy without the hash, which must be approved again. isApproved() recomputes the hash, so any edit after approval is detected, and derive and apply reject a proposal that is not approved or was modified after approval.
- **P-007.I-05** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-05

### ✏️ F-010 Carry the review on re-extraction (modify)

- Before: Extracting a proposal's edited prose again carries the previous review over. A new intent with the same change, use case slug (not id, so an intent on a use case the proposal adds keeps its review when that use case's reserved id changes) and description, ignoring case and whitespace, as a previously reviewed (non-proposed) intent takes its status, approvals, review note and original description. If instead the AI repeats the original reading of an amended intent for the same use case and quote, the amendment is reapplied with its approvals. Everything else stays proposed, so intents that changed lose their approvals. Decisions with the same question keep their answer when the option still exists, threads are kept, and the policy is kept. Decisions raised by the consistency check, and their intents, are not carried. When an approved or amended intent comes back to review, the proposal keeps the wording the reviewer had approved on it as previous (description, use case slug and approvers) until it is reviewed again. Matching by slug and previous are the same in the TypeScript, Go and .NET SDKs.
- After: Extracting a proposal's edited prose again carries the previous review over. A new intent with the same change, feature slug (not id, so an intent on a feature the proposal adds keeps its review when that feature's reserved id changes) and description, ignoring case and whitespace, as a previously reviewed (non-proposed) intent takes its status, approvals, review note and original description. If instead the AI repeats the original reading of an amended intent for the same feature and quote, the amendment is reapplied with its approvals. Everything else stays proposed, so intents that changed lose their approvals. Decisions with the same question keep their answer when the option still exists, threads are kept, and the policy is kept. Decisions raised by the consistency check, and their intents, are not carried. When an approved or amended intent comes back to review, the proposal keeps the wording the reviewer had approved on it as previous (description, feature slug and approvers) until it is reviewed again. Matching by slug and previous are the same in the TypeScript, Go and .NET SDKs.
- **P-007.I-06** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-06

### ✏️ F-013 Derive the proof plan (modify)

- Before: derive(proposal) requires an approved proposal and asks the LLM (step "derive") with the models declared in .lastro/config.json, each touched use case's before and after with its approved and amended intents, the existing proofs of those use cases, each decision's question and answer (the chosen or else the recommended option) and notPromised. It writes pending proofs into the proposal, numbered P-n.PF-nn: each has a slug, name and description, the intent and use case it checks, the model and subject it runs against, and a check that is either a clause (requires and ensures in LSL, assumptions used) or a scenario (concrete input and an LSL expect); plus assumptions and beyondProof items. Each top-level condition of a clause's requires and ensures, and each scenario as a whole, carries `because`: a quote copied from the text of the intent it checks; a quote not found verbatim in that text rejects the answer like any other invalid derivation. The prompts keep the one-line symbol notation for existing proofs. Every remove intent gets a proof, written from the use case's before, that the old behavior no longer happens; when the model cannot express it, derivation returns a decision for the reviewer and the proposal cannot be applied while it is open. Derivation never retires a proof: the proposal's supersedes is the union of replaces over the approved and amended intents, each new proof that takes the place of one lists it, and an existing proof the approved behavior breaks that no approved intent replaces comes back as a decision that sends the intent back to review with the proof added to its replaces. Every expression is parsed and validated. The proposal moves to proving. Without an LLM transport or a custom deriver, derive() throws.
- After: derive(proposal) requires an approved proposal and asks the LLM (step "derive") with the models declared in .lastro/config.json, each touched feature's before and after with its approved and amended intents, the existing proofs of those features, each decision's question and answer (the chosen or else the recommended option) and notPromised. It writes pending proofs into the proposal, numbered P-n.PF-nn: each has a slug, name and description, the intent and feature it checks, the model and subject it runs against, and a check that is either a clause (requires and ensures in LSL, assumptions used) or a scenario (concrete input and an LSL expect); plus assumptions and beyondProof items. Each top-level condition of a clause's requires and ensures, and each scenario as a whole, carries `because`: a quote copied from the text of the intent it checks; a quote not found verbatim in that text rejects the answer like any other invalid derivation. The prompts keep the one-line symbol notation for existing proofs. Every remove intent gets a proof, written from the feature's before, that the old behavior no longer happens; when the model cannot express it, derivation returns a decision for the reviewer and the proposal cannot be applied while it is open. Derivation never retires a proof: the proposal's supersedes is the union of replaces over the approved and amended intents, each new proof that takes the place of one lists it, and an existing proof the approved behavior breaks that no approved intent replaces comes back as a decision that sends the intent back to review with the proof added to its replaces. Every expression is parsed and validated. The proposal moves to proving. Without an LLM transport or a custom deriver, derive() throws.
- **P-007.I-07** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-07

### ✏️ F-026 Render a receipt (modify)

- Before: The receipt is Markdown for a pull request, written next to the proposal: the overall result and counts per verdict; the proposal and plan hashes; the Rust check with coverage, table digest and whether verdicts agree; the use-case diff, with each use case added, modified (before and after) or removed with the intents behind it, each replaced proof next to the proofs that take its place, each superseded proof that still passes, each regression and, after apply, the new baseline hash; a table of intents with verdict, evidence, confidence and what backs each; notes; each proof with verdict, evidence, method (exhaustive, samples with failure bound, traces), mutants killed, the formal statement in the readable notation inside a code block, counterexample, violating trace and notes; trusted pieces; where proof stops; not promised; and pending contradictions.
- After: The receipt is Markdown for a pull request, written next to the proposal: the overall result and counts per verdict; the proposal and plan hashes; the Rust check with coverage, table digest and whether verdicts agree; the feature diff, with each feature added, modified (before and after) or removed with the intents behind it, each replaced proof next to the proofs that take its place, each superseded proof that still passes, each regression and, after apply, the new baseline hash; a table of intents with verdict, evidence, confidence and what backs each; notes; each proof with verdict, evidence, method (exhaustive, samples with failure bound, traces), mutants killed, the formal statement in the readable notation inside a code block, counterexample, violating trace and notes; trusted pieces; where proof stops; not promised; and pending contradictions.
- **P-007.I-08** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-08

### ✏️ F-030 Run the pipeline from a CLI (modify)

- Before: The CLIs (lastro in TypeScript and .NET, lastro-go in Go) run init --model model.json [--approvals N], propose <prose-file> [--section <heading>] [--as <submitter>], status [<proposal>], review <proposal> --as <name> approve|approve-all|amend|reject|answer|comment|resolve, derive <proposal>, prove <proposal>, feedback <proposal>, apply <proposal>, regress and show <proof-id> [--json], which prints one proof's readable notation from the open proposal or from .lastro/proof/ (with --json, the text and the map from each line to its quote). Each prints one JSON object and keeps state in a workspace directory (default .lastro, --dir to change): config.json (models, subjects and the review block), usecases/, proposals/ with each proposal's receipt, and llm/. init --approvals writes review.approvals. Exit codes: 0 ok, 1 not ok (review pending, contradictions, failing proofs or regressions, apply refused), 2 usage or error, 3 an LLM answer is needed. derive refuses while review is pending and, on contradictions, writes the returned decisions into the proposal.
- After: The CLIs (lastro in TypeScript and .NET, lastro-go in Go) run init --model model.json [--approvals N], propose <prose-file> [--section <heading>] [--as <submitter>], status [<proposal>], review <proposal> --as <name> approve|approve-all|amend|reject|answer|comment|resolve, derive <proposal>, prove <proposal>, feedback <proposal>, apply <proposal>, regress and show <proof-id> [--json], which prints one proof's readable notation from the open proposal or from .lastro/proof/ (with --json, the text and the map from each line to its quote). Each prints one JSON object and keeps state in a workspace directory (default .lastro, --dir to change): config.json (models, subjects and the review block), features/, proposals/ with each proposal's receipt, and llm/. init --approvals writes review.approvals. Exit codes: 0 ok, 1 not ok (review pending, contradictions, failing proofs or regressions, apply refused), 2 usage or error, 3 an LLM answer is needed. derive refuses while review is pending and, on contradictions, writes the returned decisions into the proposal.
- **P-007.I-09** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-09

### ✏️ F-035 Use Lastro from TypeScript, .NET or Go (modify)

- Before: Three SDKs expose the same pipeline (propose against the use cases, review with threads, pending, derive, returnDecisions, prove with the regression run, apply, gap review) with the same entities (use case, proposal, intent, proof), wire format, canonical hashes, seeded sampling, verdicts, receipts and prompts. Cross-check tests compare the .NET and Go reports and hashes with the TypeScript SDK, and all three with the Rust prover, on the reference login and its planted bugs. The .NET and Go SDKs render every proof to the same readable notation as the TypeScript SDK, byte for byte, and their cross-check tests compare it for every proof in this repository.
- After: Three SDKs expose the same pipeline (propose against the features, review with threads, pending, derive, returnDecisions, prove with the regression run, apply, gap review) with the same entities (feature, proposal, intent, proof), wire format, canonical hashes, seeded sampling, verdicts, receipts and prompts. Cross-check tests compare the .NET and Go reports and hashes with the TypeScript SDK, and all three with the Rust prover, on the reference login and its planted bugs. The .NET and Go SDKs render every proof to the same readable notation as the TypeScript SDK, byte for byte, and their cross-check tests compare it for every proof in this repository. Every public type, function and field that said use case says feature, with no aliases.
- **P-007.I-10** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **P-007.I-25** `approved` The three SDKs rename every use-case type, function and field to feature with no deprecated aliases, and nothing in the repository says use case any more.
- Gains: P-007.PF-10, P-007.PF-25

### ✏️ F-036 Share one workspace across CLIs (modify)

- Before: The TypeScript, .NET and Go CLIs read and write the same .lastro/ files (config.json, usecases/, proof/, proposals/ and llm/), so one can propose, another review, and a third derive, prove and apply. A proposal approved by one SDK has a valid approval hash for the others, and proofs and baselines hash the same in all three.
- After: The TypeScript, .NET and Go CLIs read and write the same .lastro/ files (config.json, features/, proof/, proposals/ and llm/), so one can propose, another review, and a third derive, prove and apply. A proposal approved by one SDK has a valid approval hash for the others, and proofs and baselines hash the same in all three.
- **P-007.I-11** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-11

### ✏️ F-038 Explore the pipeline in the sandbox (modify)

- Before: A web app (Vite, React, shadcn/ui) runs the real TypeScript SDK and the WASM prover on a store-login example with its own use cases. Under the pipeline gates, a feedback banner says what Lastro needs next and from whom: the team when review is pending or the spec contradicts itself (with a button that sends the contradictions back as decisions), whoever writes the code when proofs fail or a regression appears (the agent brief with counterexamples, copyable, with the same count as the Prove gate), or that every gate passes. The prose panel shows the example as a proposal: the intent map and, in one tab, intents grouped by use case as changes (add, modify, remove) with a before and after diff and the proofs each replaces, intent cards (approve, amend, reject, comment) with each decision card under the first intent it affects that is not yet approved (or its first intent once all are), collapsed to its answer once settled, with reviewers Ana and Bruno and a one- or two-approval policy; edited prose is extracted again by Claude (the page's Claude on claude.ai, or a dev-server endpoint with ANTHROPIC_API_KEY), the review is carried over, and new proofs are derived. The code panel edits the implementation, and plants bugs shown as a diff. The contrast panel shows per-proof verdicts from both engines, regressions in the other use cases, mutants, runnable counterexamples, LSL and SMT-LIB2, the intent roll-up, trusted pieces, where proof stops, a production-trace toggle, a single-login runner and the receipt.
- After: A web app (Vite, React, shadcn/ui) runs the real TypeScript SDK and the WASM prover on a store-login example with its own features. Under the pipeline gates, a feedback banner says what Lastro needs next and from whom: the team when review is pending or the spec contradicts itself (with a button that sends the contradictions back as decisions), whoever writes the code when proofs fail or a regression appears (the agent brief with counterexamples, copyable, with the same count as the Prove gate), or that every gate passes. The prose panel shows the example as a proposal: the intent map and, in one tab, intents grouped by feature as changes (add, modify, remove) with a before and after diff and the proofs each replaces, intent cards (approve, amend, reject, comment) with each decision card under the first intent it affects that is not yet approved (or its first intent once all are), collapsed to its answer once settled, with reviewers Ana and Bruno and a one- or two-approval policy; edited prose is extracted again by Claude (the page's Claude on claude.ai, or a dev-server endpoint with ANTHROPIC_API_KEY), the review is carried over, and new proofs are derived. The code panel edits the implementation, and plants bugs shown as a diff. The contrast panel shows per-proof verdicts from both engines, regressions in the other features, mutants, runnable counterexamples, LSL and SMT-LIB2, the intent roll-up, trusted pieces, where proof stops, a production-trace toggle, a single-login runner and the receipt.
- **P-007.I-12** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-12

### ✏️ F-039 Gate an agent's code edits on reviewed intents (modify)

- Before: The Lastro plugin for Claude Code and Codex (plugins/lastro) is active in a repository that has .lastro/plugin.json. Its PreToolUse hook treats the first attempt to edit source code, in any mode (plan mode, auto mode, an informal plan or none), as the moment to extract intents: edit tools (Edit, Write, MultiEdit, NotebookEdit, apply_patch) on code outside .lastro/ and outside the configured allow globs are denied, with steps to write the change as prose in .lastro/proposals/<id>-<slug>.md, run lastro propose and start the user's review, unless the current proposal is approved, its proofs were derived from exactly its current intents and decisions, and its last proof run has not passed yet. Once every proof passes, the next source edit is a new change and is denied the same way. With gate "off" it never blocks. Proposals and handoff answers inside .lastro/ are always allowed; the proposal and use-case JSON files, receipts, config.json and the plugin's state are denied because only the CLI writes them; edits to .lastro/plugin.json ask the user in Claude Code and are denied in Codex. SessionStart adds the progress board and the rule that the agent is the author of the proposal and never approves it; UserPromptSubmit adds one short line (the board summary and that rule) only when the summary changed since the agent of that session last got it, and nothing otherwise.
- After: The Lastro plugin for Claude Code and Codex (plugins/lastro) is active in a repository that has .lastro/plugin.json. Its PreToolUse hook treats the first attempt to edit source code, in any mode (plan mode, auto mode, an informal plan or none), as the moment to extract intents: edit tools (Edit, Write, MultiEdit, NotebookEdit, apply_patch) on code outside .lastro/ and outside the configured allow globs are denied, with steps to write the change as prose in .lastro/proposals/<id>-<slug>.md, run lastro propose and start the user's review, unless the current proposal is approved, its proofs were derived from exactly its current intents and decisions, and its last proof run has not passed yet. Once every proof passes, the next source edit is a new change and is denied the same way. With gate "off" it never blocks. Proposals and handoff answers inside .lastro/ are always allowed; the proposal and feature JSON files, receipts, config.json and the plugin's state are denied because only the CLI writes them; edits to .lastro/plugin.json ask the user in Claude Code and are denied in Codex. SessionStart adds the progress board and the rule that the agent is the author of the proposal and never approves it; UserPromptSubmit adds one short line (the board summary and that rule) only when the summary changed since the agent of that session last got it, and nothing otherwise.
- **P-007.I-13** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-13

### ✏️ F-041 Prove the agent's implementation when it stops (modify)

- Before: With a derived proposal, the plugin's Stop hook runs the configured build command and lastro prove --stream with the configured arguments, appending the events to .lastro/plugin/progress.jsonl after a build event. Failing proofs or regressions in other use cases (or a failed build, recorded as a result event with its error) block the stop and return the failures and counterexamples to the agent as its next instruction, numbered against maxIterations (default 5) per proposal; after that the stop goes through and the user takes over. Passing proofs, or an unchanged code base whose last proof passed, end the turn. A code edit after a proof marks it stale in .lastro/plugin/state.json, so the next stop proves again.
- After: With a derived proposal, the plugin's Stop hook runs the configured build command and lastro prove --stream with the configured arguments, appending the events to .lastro/plugin/progress.jsonl after a build event. Failing proofs or regressions in other features (or a failed build, recorded as a result event with its error) block the stop and return the failures and counterexamples to the agent as its next instruction, numbered against maxIterations (default 5) per proposal; after that the stop goes through and the user takes over. Passing proofs, or an unchanged code base whose last proof passed, end the turn. A code edit after a proof marks it stale in .lastro/plugin/state.json, so the next stop proves again.
- **P-007.I-14** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-14

### ✏️ F-042 Show the proposal's progress board (modify)

- Before: The plugin renders, from the CLI's status output and the files in .lastro/, a board for the current proposal with the stages (intents extracted, decisions answered, intents approved per the policy, proofs derived, verification), the existing proofs its intents replace, any regression in other use cases, and one line per proof: ✓ proved, ≈ evidenced, ✗ violated with its counterexample, ! weak or vacuous, ○ pending, plus the beyond-proof intents and the next step. It is shown to the user after every lastro command and on every stop, added to the agent's context on session start (later prompts get its one-line summary when it changes), and printed by lastro-plugin.mjs board (or one line with --line, for a status line); lastro-plugin.mjs prove builds, proves and prints it.
- After: The plugin renders, from the CLI's status output and the files in .lastro/, a board for the current proposal with the stages (intents extracted, decisions answered, intents approved per the policy, proofs derived, verification), the existing proofs its intents replace, any regression in other features, and one line per proof: ✓ proved, ≈ evidenced, ✗ violated with its counterexample, ! weak or vacuous, ○ pending, plus the beyond-proof intents and the next step. It is shown to the user after every lastro command and on every stop, added to the agent's context on session start (later prompts get its one-line summary when it changes), and printed by lastro-plugin.mjs board (or one line with --line, for a status line); lastro-plugin.mjs prove builds, proves and prints it.
- **P-007.I-15** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-15

### ✏️ F-043 Stream a proof run as it happens (modify)

- Before: lastro prove --stream (TypeScript, Go and .NET CLIs) prints one compact JSON object per line instead of the single result: start (the proposal and the ids of the proofs it runs), progress every 100 runs of the code under proof, one proof event per proof, the proposal's own and every use case's regression proof alike (proof, role, verdict, passed, and the counterexample when there is one), crosscheck (enginesAgree) when the Rust prover ran, and result with the body prove prints without --stream. Exit codes and the files written are the same as without it. The Go and .NET tests compare their stream with the TypeScript CLI's on one workspace.
- After: lastro prove --stream (TypeScript, Go and .NET CLIs) prints one compact JSON object per line instead of the single result: start (the proposal and the ids of the proofs it runs), progress every 100 runs of the code under proof, one proof event per proof, the proposal's own and every feature's regression proof alike (proof, role, verdict, passed, and the counterexample when there is one), crosscheck (enginesAgree) when the Rust prover ran, and result with the body prove prints without --stream. Exit codes and the files written are the same as without it. The Go and .NET tests compare their stream with the TypeScript CLI's on one workspace.
- **P-007.I-16** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-16

### ✏️ F-045 Show approvals and proofs live beside the chat (modify)

- Before: The lastro-board mod for Claude Code (plugins/lastro-board) reads .lastro/ once a second when the session starts in a repository with a Lastro workspace: config, the current proposal, the use cases and the plugin's progress.jsonl. It opens a pane with the review (each decision answered or not, each intent with its approvals out of the policy's count and the proofs it replaces) and the proofs (○ pending, … running, ✓ proved, ≈ evidenced, ✗ violated with its counterexample, ! weak or vacuous, and the beyond-proof intents), updating each proof as the run under way reports it. Opening a proof shows its readable notation below its verdict and counterexample, while the list keeps one line per proof. It shows a one-line summary above the prompt and in the status line, and a toast when every intent is approved and when a proof run ends. /lastro-board opens the pane. It decides nothing and works only in Claude Code.
- After: The lastro-board mod for Claude Code (plugins/lastro-board) reads .lastro/ once a second when the session starts in a repository with a Lastro workspace: config, the current proposal, the features and the plugin's progress.jsonl. It opens a pane with the review (each decision answered or not, each intent with its approvals out of the policy's count and the proofs it replaces) and the proofs (○ pending, … running, ✓ proved, ≈ evidenced, ✗ violated with its counterexample, ! weak or vacuous, and the beyond-proof intents), updating each proof as the run under way reports it. Opening a proof shows its readable notation below its verdict and counterexample, while the list keeps one line per proof. It shows a one-line summary above the prompt and in the status line, and a toast when every intent is approved and when a proof run ends. /lastro-board opens the pane. It decides nothing and works only in Claude Code.
- **P-007.I-17** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-17

### ✏️ F-046 Store features and proposals (modify)

- Before: The workspace keeps one file per entity: each use case in .lastro/usecases/<id>-<slug>.json (id, slug, name, description, history), each proof of a use case in .lastro/proof/<proof-id>-<slug>.json and each proposal in .lastro/proposals/<id>-<slug>.json, with its receipt next to it. Use cases are numbered UC-001, UC-002... and proposals P-001, P-002... with the next free number, never reused even after a removal; intents and proofs are numbered inside their proposal (P-007.I-03, P-007.PF-05) and keep that id when a proof moves to its use case; proofs derived straight from a use case are numbered inside it (UC-003.PF-01). Slugs are kebab-case and stable: a rename changes only the name. intents.json, spec.json and proof.json are no longer written. A use case file that still carries a proofs list is read as before, and its proofs move to .lastro/proof/ the next time the workspace writes that use case.
- After: The workspace keeps one file per entity: each feature in .lastro/features/<id>-<slug>.json (id, slug, name, description, history), each proof of a feature in .lastro/proof/<proof-id>-<slug>.json and each proposal in .lastro/proposals/<id>-<slug>.json, with its receipt next to it. Features are numbered F-001, F-002... and proposals P-001, P-002... with the next free number, never reused even after a removal; intents and proofs are numbered inside their proposal (P-007.I-03, P-007.PF-05) and keep that id when a proof moves to its feature; proofs derived straight from a feature are numbered inside it (F-003.PF-01). Slugs are kebab-case and stable: a rename changes only the name. intents.json, spec.json and proof.json are no longer written. A feature file that still carries a proofs list is read as before, and its proofs move to .lastro/proof/ the next time the workspace writes that feature.
- **P-007.I-18** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **P-007.I-23** `approved` Each of this repository's use cases becomes the feature with the same number (UC-003 becomes F-003), every proof and proposal that names it is rewritten with the new id, and .lastro/usecases/ is removed; Lastro keeps no reader for the old layout.
- Gains: P-007.PF-18, P-007.PF-23

### ✏️ F-048 Track proposal status (modify)

- Before: A proposal has one status: open while its review is pending; changes-requested while a reviewer has an open thread; approved once approval succeeds; proving once its proofs are derived; proved when every proof, new and regression, passes; applied once apply has synced the use cases; closed when it is abandoned. status lists the proposals with their status, and status <proposal> its pending items. status <proposal> lists each intent that came back to review with its previous wording.
- After: A proposal has one status: open while its review is pending; changes-requested while a reviewer has an open thread; approved once approval succeeds; proving once its proofs are derived; proved when every proof, new and regression, passes; applied once apply has synced the features; closed when it is abandoned. status lists the proposals with their status, and status <proposal> its pending items. status <proposal> lists each intent that came back to review with its previous wording.
- **P-007.I-19** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-19

### ✏️ F-049 Keep proofs as regression tests (modify)

- Before: A proof that passed belongs to its use case, stored in its own file, .lastro/proof/<proof-id>-<slug>.json, with its id, slug, name, description, use case, model, subject, check, status and verdict, and the intent and proposal it came from when it came from one; the workspace finds a use case's proofs by their useCase field. Only passed proofs run as regression tests; a pending or failed proof derived from a use case does not. prove(proposal) runs the proposal's pending proofs and the proofs of every use case except the ones the proposal supersedes, so a change that breaks any use case fails as a regression, on a touched use case or not; a superseded proof that still passes is noted, since the behavior may not have changed; failures go back to the implementer through feedback. lastro regress runs every use case's proofs alone, for example in CI. A use case with no proofs yet is reported as unproved rather than failing.
- After: A proof that passed belongs to its feature, stored in its own file, .lastro/proof/<proof-id>-<slug>.json, with its id, slug, name, description, feature, model, subject, check, status and verdict, and the intent and proposal it came from when it came from one; the workspace finds a feature's proofs by their feature field. Only passed proofs run as regression tests; a pending or failed proof derived from a feature does not. prove(proposal) runs the proposal's pending proofs and the proofs of every feature except the ones the proposal supersedes, so a change that breaks any feature fails as a regression, on a touched feature or not; a superseded proof that still passes is noted, since the behavior may not have changed; failures go back to the implementer through feedback. lastro regress runs every feature's proofs alone, for example in CI. A feature with no proofs yet is reported as unproved rather than failing.
- **P-007.I-20** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-20

### ✏️ F-050 Apply a proposal (modify)

- Before: apply(proposal), in the library and as lastro apply <proposal>, refuses unless the proposal is approved, unchanged since approval, has no open decision, and every proof, new and regression, passes. It then writes each resulting use case (adds the use case file, replaces the description and name, or deletes the file of a removed use case), writes each passing proof to .lastro/proof/ as a regression test of its use case, deletes the files of the superseded proofs, appends the proposal id to each touched use case's history, records the new baseline hash in the receipt and sets the proposal's status to applied.
- After: apply(proposal), in the library and as lastro apply <proposal>, refuses unless the proposal is approved, unchanged since approval, has no open decision, and every proof, new and regression, passes. It then writes each resulting feature (adds the feature file, replaces the description and name, or deletes the file of a removed feature), writes each passing proof to .lastro/proof/ as a regression test of its feature, deletes the files of the superseded proofs, appends the proposal id to each touched feature's history, records the new baseline hash in the receipt and sets the proposal's status to applied.
- **P-007.I-21** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- Gains: P-007.PF-21

### ✏️ F-054 Derive proofs from the established features (modify)

- Before: lastro derive --usecases derives proofs straight from the established use cases, with no proposal and no intents: by default for every use case that has no proofs, or for the ids it is given (--usecases UC-003,UC-016). The derive step reads each use case's description, the models and subjects declared in .lastro/config.json and the proofs other use cases already have, and writes pending proofs numbered inside their use case (UC-003.PF-01) to .lastro/proof/, each top-level condition (and each scenario) with a `because` quote copied from the use case's description; a quote not found verbatim rejects the answer. A use case the models cannot express gets no proof and is listed as unprovable with the reason. A use case that already has proofs is refused: its proofs change only through a proposal. lastro prove --usecases runs the pending proofs of the use cases together with every passed proof. A pending proof that passes becomes passed and from then on runs as a regression test, in prove and in lastro regress. A pending proof that fails stays failed and is reported with the note that the code is the reference: either the description is wrong, and a proposal fixes it, or the code has a bug the user decides about; it never goes back to the code as feedback.
- After: lastro derive --features derives proofs straight from the established features, with no proposal and no intents: by default for every feature that has no proofs, or for the ids it is given (--features F-003,F-016). The derive step reads each feature's description, the models and subjects declared in .lastro/config.json and the proofs other features already have, and writes pending proofs numbered inside their feature (F-003.PF-01) to .lastro/proof/, each top-level condition (and each scenario) with a `because` quote copied from the feature's description; a quote not found verbatim rejects the answer. A feature the models cannot express gets no proof and is listed as unprovable with the reason. A feature that already has proofs is refused: its proofs change only through a proposal. lastro prove --features runs the pending proofs of the features together with every passed proof. A pending proof that passes becomes passed and from then on runs as a regression test, in prove and in lastro regress. A pending proof that fails stays failed and is reported with the note that the code is the reference: either the description is wrong, and a proposal fixes it, or the code has a bug the user decides about; it never goes back to the code as feedback. There is no --usecases option.
- **P-007.I-22** `approved` Everything this behavior names as a use case is named a feature (files, ids F-nnn, options, fields, prompts and text); the behavior itself does not change.
- **P-007.I-24** `approved` Every option that took use cases takes features; --usecases is removed with no notice or alias.
- Gains: P-007.PF-22, P-007.PF-24

## Proofs

- **P-007.PF-01** ✅ proved — After the rename to features, this still holds: For an accepted modify or remove, before is the feature's own description, copied by the SDK. (P-007.I-01, extraction_rules/extraction_rules)

  ```
  proof P-007.PF-01 on extraction_rules
  when
    -- "the behavior itself does not change"
    output.accepted
    -- "the behavior itself does not change"
    and input.change != "add"
  ensures
    -- "the behavior itself does not change"
    output.beforeFromFeature
  ```

- **P-007.PF-02** ✅ proved — After the rename to features, this still holds: Without replaced proofs, extraction accepts an add only for a new feature and a modify or remove only for an existing one. (P-007.I-02, extraction_rules/extraction_rules)

  ```
  proof P-007.PF-02 on extraction_rules
  when
    -- "the behavior itself does not change"
    input.replaces = "none"
  ensures
    -- "the behavior itself does not change"
    output.accepted exactly when (input.change = "add" exactly when not input.known)
  ```

- **P-007.PF-03** ✅ proved — After the rename to features, this still holds: Intents on one feature whose change kinds do not fit together (a remove mixed with a modify) come back as a decision instead of a refusal. (P-007.I-03, change_kinds/change_kinds)

  ```
  proof P-007.PF-03 on change_kinds
  when
    -- "the behavior itself does not change"
    input.second != "none"
    -- "the behavior itself does not change"
    and input.second != input.first
    -- "the behavior itself does not change"
    and input.options = 0
  ensures
    -- "the behavior itself does not change"
    not output.refused
    -- "the behavior itself does not change"
    and output.mixDecision
  ```

- **P-007.PF-04** ✅ proved — After the rename to features, this still holds: Amending an intent makes its feature's after stale, and so does rejecting it while another intent of that feature remains. (P-007.I-04, stale_after/stale_after)

  ```
  proof P-007.PF-04 on stale_after
  ensures
    -- "the behavior itself does not change"
    output.stale exactly when input.action = "amend" or (input.action = "reject" and input.sibling)
  ```

- **P-007.PF-05** ✅ proved — After the rename to features, this still holds: A proposal is ready exactly when every decision is answered, no thread is open, and each intent is rejected or approved or amended with the required approvals. (P-007.I-05, approval_policy/approval_policy)

  ```
  proof P-007.PF-05 on approval_policy
  ensures
    -- "the behavior itself does not change"
    output.ready exactly when input.answered and not input.threadOpen and (input.status = "rejected" or (input.status is one of {"approved", "amended"} and output.counted >= input.required))
  ```

- **P-007.PF-06** ✅ proved — After the rename to features, this still holds: An intent keeps its approvals across re-extraction exactly when its change, feature and description (ignoring case and spacing) are unchanged. (P-007.I-06, carry_review/carry_review)

  ```
  proof P-007.PF-06 on carry_review
  ensures
    -- "the behavior itself does not change"
    output.carried exactly when input.reviewed and input.sameChange and input.sameFeature and input.wording != "different"
  ```

- **P-007.PF-07** ✅ proved — After the rename to features, this still holds: A proof is superseded exactly when an approved or amended intent replaces it. (P-007.I-07, supersedes/supersedes)

  ```
  proof P-007.PF-07 on supersedes
  ensures
    -- "the behavior itself does not change"
    (output.first exactly when input.first is one of {"approved", "amended"})
    -- "the behavior itself does not change"
    and (output.second exactly when input.second is one of {"approved", "amended"})
  ```

- **P-007.PF-08** ✅ proved — After the rename to features, this still holds: The receipt shows each modified feature before and after. (P-007.I-08, receipt_sections/receipt_sections)

  ```
  proof P-007.PF-08 on receipt_sections
  ensures
    -- "the behavior itself does not change"
    output.showsDiff
  ```

- **P-007.PF-09** ✅ proved — After the rename to features, this still holds: The CLI exits 2 on usage errors (no command, an unknown one, a review without --as), 3 when an LLM answer is needed, 1 when not ok (a review pending) and 0 when ok. (P-007.I-09, cli_exits/cli_exits)

  ```
  proof P-007.PF-09 on cli_exits
  ensures
    -- "the behavior itself does not change"
    (input.situation is one of {"no-command", "unknown-command", "review-without-as"} implies output.exit = 2)
    -- "the behavior itself does not change"
    and (input.situation = "propose-unanswered" implies output.exit = 3)
    -- "the behavior itself does not change"
    and (input.situation is one of {"derive-pending", "status-open"} implies output.exit = 1)
    -- "the behavior itself does not change"
    and (input.situation = "status-empty" implies output.exit = 0)
  ```

- **P-007.PF-10** 🟡 evidenced — After the rename to features, this still holds: lastro-go show prints a labeled, quoted proof byte for byte as the TypeScript CLI does. (P-007.I-10, notation_parity/notation_parity)

  ```
  proof P-007.PF-10 on notation_parity
  -- "the behavior itself does not change"
  given
    input.cli = "go"
  expect
    output.same
  ```

- **P-007.PF-11** 🟡 evidenced — After the rename to features, this still holds: Proof files in the shared .lastro/proof/ layout are read as the feature's proofs. (P-007.I-11, proof_files/proof_files)

  ```
  proof P-007.PF-11 on proof_files
  -- "the behavior itself does not change"
  given
    input.legacy = false
    input.rewrite = false
  expect
    output.loaded = 1 and output.proofFiles = 1
  ```

- **P-007.PF-12** ✅ proved — After the rename to features, this still holds: Correct code tabulated over the whole space is proved by the prover, and both engines agree. (P-007.I-12, crosscheck/crosscheck)

  ```
  proof P-007.PF-12 on crosscheck
  when
    -- "the behavior itself does not change"
    input.table = "complete"
    -- "the behavior itself does not change"
    and not input.bug
  ensures
    -- "the behavior itself does not change"
    output.proved
    -- "the behavior itself does not change"
    and output.rustOk
    -- "the behavior itself does not change"
    and output.agree
    -- "the behavior itself does not change"
    and output.ok
  ```

- **P-007.PF-13** ✅ proved — After the rename to features, this still holds: The gate allows source edits exactly when the proposal is approved, has proofs and its last run has not passed (or is stale). (P-007.I-13, edit_gate/edit_gate)

  ```
  proof P-007.PF-13 on edit_gate
  ensures
    -- "the behavior itself does not change"
    output.allowEdit exactly when input.approved and input.proofs and not (input.run = "ok" and not input.stale)
  ```

- **P-007.PF-14** ✅ proved — After the rename to features, this still holds: With no derived proofs, the Stop hook neither proves nor blocks. (P-007.I-14, stop_hook/stop_hook)

  ```
  proof P-007.PF-14 on stop_hook
  when
    -- "the behavior itself does not change"
    not input.derived
  ensures
    -- "the behavior itself does not change"
    not output.block
    -- "the behavior itself does not change"
    and not output.proved
  ```

- **P-007.PF-15** ✅ proved — After the rename to features, this still holds: Each proof line shows ✓ proved, ≈ evidenced, ✗ violated with its counterexample, ! weak or vacuous, ○ pending. (P-007.I-15, board_mark/board_mark)

  ```
  proof P-007.PF-15 on board_mark
  ensures
    -- "the behavior itself does not change"
    (input.verdict = "proved" implies output.mark = "✓")
    -- "the behavior itself does not change"
    and (input.verdict = "evidenced" implies output.mark = "≈")
    -- "the behavior itself does not change"
    and (input.verdict = "violated" implies output.mark = "✗" and output.counterexample)
    -- "the behavior itself does not change"
    and (input.verdict is one of {"weak", "vacuous"} implies output.mark = "!")
    -- "the behavior itself does not change"
    and (input.verdict = "pending" implies output.mark = "○")
  ```

- **P-007.PF-16** ✅ proved — After the rename to features, this still holds: prove --stream prints one JSON object per line, starting with start and ending with result, which holds the body prove prints without --stream, with the same exit code. (P-007.I-16, stream/stream)

  ```
  proof P-007.PF-16 on stream
  ensures
    -- "the behavior itself does not change"
    output.sameExit
    -- "the behavior itself does not change"
    and output.oneObjectPerLine
    -- "the behavior itself does not change"
    and output.startFirst
    -- "the behavior itself does not change"
    and output.resultLast
    -- "the behavior itself does not change"
    and output.sameResult
  ```

- **P-007.PF-17** ✅ proved — After the rename to features, this still holds: The board carries a proof's notation exactly when the plugin wrote it for the current proposal, and keeps one row per proof. (P-007.I-17, board_notation/board_notation)

  ```
  proof P-007.PF-17 on board_notation
  ensures
    -- "the behavior itself does not change"
    (output.opensNotation exactly when input "the plugin wrote the notation" and input "for the current proposal")
    -- "the behavior itself does not change"
    and output.oneRowPerProof
  ```

- **P-007.PF-18** ✅ proved — After the rename to features, this still holds: The new feature's number is above every existing and reserved number. (P-007.I-18, next_feature_id/next_feature_id)

  ```
  proof P-007.PF-18 on next_feature_id
  ensures
    -- "the behavior itself does not change"
    output.next > input.a
    -- "the behavior itself does not change"
    and output.next > input.b
    -- "the behavior itself does not change"
    and output.next > (if input.hasReserved then input.reserved else 0)
  ```

- **P-007.PF-19** ✅ proved — After the rename to features, this still holds: A proposal is open or changes-requested until approved, then approved, proving and proved as its proofs pass; applied and closed are kept. (P-007.I-19, proposal_status/proposal_status)

  ```
  proof P-007.PF-19 on proposal_status
  ensures
    -- "the behavior itself does not change"
    output.status = (if input.terminal != "none" then if input.terminal = "applied" then "applied" else "closed" else if input.approved then if not input.proofs then "approved" else if input.run = "ok" and input.allPassed then "proved" else "proving" else if input.stale or input.raised then "changes-requested" else "open")
  ```

- **P-007.PF-20** ✅ proved — After the rename to features, this still holds: A run is ok exactly when the proposal's proofs and the features' kept proofs pass; a failing kept proof is a regression. (P-007.I-20, prove_run/prove_run)

  ```
  proof P-007.PF-20 on prove_run
  ensures
    -- "the behavior itself does not change"
    (output.ok exactly when input.proposalPasses and input.regressionPasses)
    -- "the behavior itself does not change"
    and (output.regression exactly when not input.regressionPasses)
  ```

- **P-007.PF-21** ✅ proved — After the rename to features, this still holds: apply goes through exactly when the proposal is approved, its baseline still matches and its last run passed. (P-007.I-21, apply_rules/apply_rules)

  ```
  proof P-007.PF-21 on apply_rules
  ensures
    -- "the behavior itself does not change"
    output.applied exactly when input.approved and input.sameBaseline and input.run = "passed"
  ```

- **P-007.PF-22** ✅ proved — After the rename to features, this still holds: Without ids, every feature with no passed proof that the models express gets a proof, with no proposal. (P-007.I-22, feature_derive/feature_derive)

  ```
  proof P-007.PF-22 on feature_derive
  when
    -- "the behavior itself does not change"
    not input.explicit
  ensures
    -- "the behavior itself does not change"
    not output.needsProposal
    -- "the behavior itself does not change"
    and not output.refused
    -- "the behavior itself does not change"
    and (output.derived exactly when not input.hasPassed and input.expressible)
  ```

- **P-007.PF-23** ✅ proved — After the rename to features, this still holds: The new feature takes the first number after the highest one in use, so no number is skipped. (P-007.I-23, next_feature_id/next_feature_id)

  ```
  proof P-007.PF-23 on next_feature_id
  ensures
    -- "Each of this repository's use cases becomes the feature with the same number (UC-003 becomes F-003), every proof and proposal that names it is rewritten with the new id, and .lastro/usecases/ is removed; Lastro keeps no reader for the old layout."
    output.next = input.a + 1 or output.next = input.b + 1 or output.next = (if input.hasReserved then input.reserved else 0) + 1 or output.next = 1
  ```

- **P-007.PF-24** ✅ proved — After the rename to features, this still holds: A derived proof is numbered after the feature's existing proofs (PF-01, or PF-02 after a pending one). (P-007.I-24, feature_derive/feature_derive)

  ```
  proof P-007.PF-24 on feature_derive
  ensures
    -- "Every option that took use cases takes features; --usecases is removed with no notice or alias."
    output.derived implies output.number = (if input.hasPending then 2 else 1)
  ```

- **P-007.PF-25** 🟡 evidenced — After the rename to features, this still holds: The .NET lastro show prints a labeled, quoted proof byte for byte as the TypeScript CLI does. (P-007.I-25, notation_parity/notation_parity)

  ```
  proof P-007.PF-25 on notation_parity
  -- "The three SDKs rename every use-case type, function and field to feature with no deprecated aliases, and nothing in the repository says use case any more."
  given
    input.cli = "dotnet"
  expect
    output.same
  ```

- **P-007.PF-26** ✅ proved — After the rename to features, this still holds: A remove of a known feature lists every proof of that feature as replaced, whatever the LLM wrote. (P-007.I-26, extraction_rules/extraction_rules)

  ```
  proof P-007.PF-26 on extraction_rules
  when
    -- "The extraction and survey prompts write and group features at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior as the code implements it."
    input.change = "remove"
    -- "The extraction and survey prompts write and group features at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior as the code implements it."
    and input.known
  ensures
    -- "The extraction and survey prompts write and group features at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior as the code implements it."
    output.accepted
    -- "The extraction and survey prompts write and group features at the level of a functionality: what the product lets its users do, in the business's words, with its complete behavior as the code implements it."
    and output.replacesAll
  ```

- **P-007.PF-27** ✅ proved — After the rename to features, this still holds: The extraction request lists the previous reviewed intents exactly when it is a re-extraction of a proposal with reviewed intents. (P-007.I-27, reextraction_request/reextraction_request)

  ```
  proof P-007.PF-27 on reextraction_request
  ensures
    -- "An intent modifies one or more existing features, adds a new one or removes one; a modify intent names every feature it changes, and each changed feature's new description combines all the intents that change it."
    output.listsReviewed exactly when input.reextract and input.anyReviewed
  ```


## Regression

182 feature proof(s) ran; 0 failed. Engines agree: yes.

- Unproved features (no proofs yet): F-033

## Formal coverage

24 intent(s) proved formally, 3 evidenced, 0 beyond proof.

- P-007.I-10 evidenced: P-007.PF-10: a scenario: empirical evidence
- P-007.I-11 evidenced: P-007.PF-11: a scenario: empirical evidence
- P-007.I-25 evidenced: P-007.PF-25: a scenario: empirical evidence

## Snapshots

- after examples `docs/P-007/F-001/I-01/after/examples-extraction_rules.json` sha256:c0a1b9c50143cd2a7ab34e80c917e791806ff94fbc0453dfbcd14f28af2a9052
- after examples `docs/P-007/F-001/I-01/after/examples-reextraction_request.json` sha256:828d2db177441b4c93f680fd7df7a7ebaccde179fa3203c72941aec00a7acf51
- after contract `docs/P-007/F-001/I-01/after/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- after contract `docs/P-007/F-001/I-01/after/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- before examples `docs/P-007/F-001/I-01/before/examples-extraction_rules.json` sha256:84a4626ecfbaba66cb83c6b5b3c0441ef95fbac3f31c9b2c0785dd4c956661f9
- before examples `docs/P-007/F-001/I-01/before/examples-reextraction_request.json` sha256:f5ac9534fbbf27a1b842c170c5c88f5f408d5132c9010eaf4da1b967c2e0708b
- before contract `docs/P-007/F-001/I-01/before/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- before contract `docs/P-007/F-001/I-01/before/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- after examples `docs/P-007/F-001/I-26/after/examples-extraction_rules.json` sha256:c0a1b9c50143cd2a7ab34e80c917e791806ff94fbc0453dfbcd14f28af2a9052
- after examples `docs/P-007/F-001/I-26/after/examples-reextraction_request.json` sha256:828d2db177441b4c93f680fd7df7a7ebaccde179fa3203c72941aec00a7acf51
- after contract `docs/P-007/F-001/I-26/after/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- after contract `docs/P-007/F-001/I-26/after/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- before examples `docs/P-007/F-001/I-26/before/examples-extraction_rules.json` sha256:84a4626ecfbaba66cb83c6b5b3c0441ef95fbac3f31c9b2c0785dd4c956661f9
- before examples `docs/P-007/F-001/I-26/before/examples-reextraction_request.json` sha256:f5ac9534fbbf27a1b842c170c5c88f5f408d5132c9010eaf4da1b967c2e0708b
- before contract `docs/P-007/F-001/I-26/before/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- before contract `docs/P-007/F-001/I-26/before/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- after examples `docs/P-007/F-001/I-27/after/examples-extraction_rules.json` sha256:c0a1b9c50143cd2a7ab34e80c917e791806ff94fbc0453dfbcd14f28af2a9052
- after examples `docs/P-007/F-001/I-27/after/examples-reextraction_request.json` sha256:828d2db177441b4c93f680fd7df7a7ebaccde179fa3203c72941aec00a7acf51
- after contract `docs/P-007/F-001/I-27/after/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- after contract `docs/P-007/F-001/I-27/after/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- before examples `docs/P-007/F-001/I-27/before/examples-extraction_rules.json` sha256:84a4626ecfbaba66cb83c6b5b3c0441ef95fbac3f31c9b2c0785dd4c956661f9
- before examples `docs/P-007/F-001/I-27/before/examples-reextraction_request.json` sha256:f5ac9534fbbf27a1b842c170c5c88f5f408d5132c9010eaf4da1b967c2e0708b
- before contract `docs/P-007/F-001/I-27/before/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- before contract `docs/P-007/F-001/I-27/before/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- after examples `docs/P-007/F-002/I-02/after/examples-extraction_rules.json` sha256:c0a1b9c50143cd2a7ab34e80c917e791806ff94fbc0453dfbcd14f28af2a9052
- after contract `docs/P-007/F-002/I-02/after/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- before examples `docs/P-007/F-002/I-02/before/examples-extraction_rules.json` sha256:84a4626ecfbaba66cb83c6b5b3c0441ef95fbac3f31c9b2c0785dd4c956661f9
- before contract `docs/P-007/F-002/I-02/before/model-extraction_rules.json` sha256:dabc11a55eb31ae84bc4b831c952d6643828e0a446f786ac98c481becaf1077a
- after examples `docs/P-007/F-003/I-03/after/examples-change_kinds.json` sha256:76a488ff278c388e10ca1af09d17e323ffceb595f0df1673cf0e202b046ae84a
- after examples `docs/P-007/F-003/I-03/after/examples-decision_answer.json` sha256:9f0f5982e87dbe1a462972227547e2db08e863f2b6dc69b47721bc7f17c348ea
- after contract `docs/P-007/F-003/I-03/after/model-change_kinds.json` sha256:0cf9cf07e6c0b2ade5bfb645c1bfbb7956fd71b5582521b06039594c7f310aa3
- after contract `docs/P-007/F-003/I-03/after/model-decision_answer.json` sha256:cef5cf49eeb5258cfd180fae9c2fb9239dfebe3cec656d166b9947469725e676
- before examples `docs/P-007/F-003/I-03/before/examples-change_kinds.json` sha256:935c9dbd0c85b4f4429dd767bc0d164b5ff639abb2288d977c216aac1e7bb0a4
- before examples `docs/P-007/F-003/I-03/before/examples-decision_answer.json` sha256:64f739148c2dcbc0a284566e6c6d502f49db88d9128ae736bd36e8d20d62f31b
- before contract `docs/P-007/F-003/I-03/before/model-change_kinds.json` sha256:0cf9cf07e6c0b2ade5bfb645c1bfbb7956fd71b5582521b06039594c7f310aa3
- before contract `docs/P-007/F-003/I-03/before/model-decision_answer.json` sha256:cef5cf49eeb5258cfd180fae9c2fb9239dfebe3cec656d166b9947469725e676
- after examples `docs/P-007/F-005/I-04/after/examples-stale_after.json` sha256:224d95daac4a3a483ca2fc76a99e578524aa08c855dc2dea421afc7a1cdc4814
- after contract `docs/P-007/F-005/I-04/after/model-stale_after.json` sha256:41eeac0becd39f5f53e99d71788da3ecd1389987446cac065349821f699e952d
- before examples `docs/P-007/F-005/I-04/before/examples-stale_after.json` sha256:440e70de19d578fe9d017beb39680d6736ddb8f2f2f4ef5d9cc51feaa5fb989b
- before contract `docs/P-007/F-005/I-04/before/model-stale_after.json` sha256:41eeac0becd39f5f53e99d71788da3ecd1389987446cac065349821f699e952d
- after examples `docs/P-007/F-009/I-05/after/examples-approval_policy.json` sha256:b8983ee6a99fd529eca4fb4d1b989a69aa7d5c8bab754ab7c80e9a170c88a499
- after examples `docs/P-007/F-009/I-05/after/examples-baseline_binding.json` sha256:aa49edbb16774424a73e0aaad2ae611a5e74a6ac0de7a2adc8798c1bfeb1024e
- after contract `docs/P-007/F-009/I-05/after/model-approval_policy.json` sha256:dfc708dcb57bcbdba4030ca747a395496df841ed064eb5e470638db24cee782c
- after contract `docs/P-007/F-009/I-05/after/model-baseline_binding.json` sha256:a92ce66f5123cb185b18a4601110a59cd25d48ea14a24cecd4c983e33a6b030c
- before examples `docs/P-007/F-009/I-05/before/examples-approval_policy.json` sha256:926e51359915457439e19b884822211d7584317af2df351c1a78cad4123d90b9
- before examples `docs/P-007/F-009/I-05/before/examples-baseline_binding.json` sha256:d118af01af5298dcd451457e312fe34274fdab6426c16a267459bcad7380e24f
- before contract `docs/P-007/F-009/I-05/before/model-approval_policy.json` sha256:dfc708dcb57bcbdba4030ca747a395496df841ed064eb5e470638db24cee782c
- before contract `docs/P-007/F-009/I-05/before/model-baseline_binding.json` sha256:a92ce66f5123cb185b18a4601110a59cd25d48ea14a24cecd4c983e33a6b030c
- after examples `docs/P-007/F-010/I-06/after/examples-carry_by_slug.json` sha256:b32184a0ebfce5006d8bfc328ce12c764905ecb56b1aecbdeebc990b99a31a4c
- after examples `docs/P-007/F-010/I-06/after/examples-carry_review.json` sha256:97803ab594380038d9403d8b4c62649adb047ffd0dd8399fd4e6037d915360e3
- after examples `docs/P-007/F-010/I-06/after/examples-previous_everywhere.json` sha256:526642132fecb0c5c7aff64cc7b376a83cf664b6211b6b238d02cd56a5276aef
- after examples `docs/P-007/F-010/I-06/after/examples-previous_wording.json` sha256:11dd7297c0b1a2d3d1d9c3ccf5ca32efa7fd76055f4c62280a548b419348b5b8
- after contract `docs/P-007/F-010/I-06/after/model-carry_by_slug.json` sha256:818f810cd5743236cbe434a345859e0afd2dfa8abe95033982f4f9e2d3389890
- after contract `docs/P-007/F-010/I-06/after/model-carry_review.json` sha256:4f5b8b2c6cfbdd16cb4eed16fb99c97a8680255c4f6dcc45fa05c9418c269beb
- after contract `docs/P-007/F-010/I-06/after/model-previous_everywhere.json` sha256:e441de8e347ad3f47691a574bd68222dc15af0be5b8d953b913efb71bd0c970b
- after contract `docs/P-007/F-010/I-06/after/model-previous_wording.json` sha256:576a80ae10c5506709276cd63fed5b01eae840d1c12bbdafcaa67033788218bd
- before examples `docs/P-007/F-010/I-06/before/examples-carry_by_slug.json` sha256:303d4a6617a0f228b28e1f45c0d8919f8fe12cce027ea3acb4f1e52fd06effb6
- before examples `docs/P-007/F-010/I-06/before/examples-carry_review.json` sha256:bb507795a654c57b24c5414bf13d953f953915bac940bbaa5af0a1ea08f78f95
- before examples `docs/P-007/F-010/I-06/before/examples-previous_everywhere.json` sha256:a51fda12830609e5ec9a49695ee6d91a254f708e831dc1aa0fa3e56012e8004a
- before examples `docs/P-007/F-010/I-06/before/examples-previous_wording.json` sha256:416bf8d454b4f906c82d0a33df376c9487492fca5fcaa0c4b3d83d724f82dc05
- before contract `docs/P-007/F-010/I-06/before/model-carry_by_slug.json` sha256:818f810cd5743236cbe434a345859e0afd2dfa8abe95033982f4f9e2d3389890
- before contract `docs/P-007/F-010/I-06/before/model-carry_review.json` sha256:4f5b8b2c6cfbdd16cb4eed16fb99c97a8680255c4f6dcc45fa05c9418c269beb
- before contract `docs/P-007/F-010/I-06/before/model-previous_everywhere.json` sha256:e441de8e347ad3f47691a574bd68222dc15af0be5b8d953b913efb71bd0c970b
- before contract `docs/P-007/F-010/I-06/before/model-previous_wording.json` sha256:576a80ae10c5506709276cd63fed5b01eae840d1c12bbdafcaa67033788218bd
- after examples `docs/P-007/F-013/I-07/after/examples-because_check.json` sha256:2bb2d9baf6e3edc322b1bfad331bb1bc0de5c794990b568698d4e85e4666e6c4
- after examples `docs/P-007/F-013/I-07/after/examples-prompt_notation.json` sha256:3af9193785f3dc613074bfa186dac6f03dbb50f77ed1280d83fbd36516dbec17
- after examples `docs/P-007/F-013/I-07/after/examples-supersedes.json` sha256:b755b0f39875126ef5bcd9b85c6a7303ab3cf662cd8408aa03ae13815ae49b08
- after contract `docs/P-007/F-013/I-07/after/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- after contract `docs/P-007/F-013/I-07/after/model-prompt_notation.json` sha256:c5c384ed636a450e079b2ba64cb5ff22a6dfa67ae8bdc34b2016737d4c763708
- after contract `docs/P-007/F-013/I-07/after/model-supersedes.json` sha256:cfaf69deab351c511bdbc9e2543fe1336dd0190710ee2e0f6a0c8fe14e8875dd
- before examples `docs/P-007/F-013/I-07/before/examples-because_check.json` sha256:6eea9b3bfb41926ae128c7df2a9227e0eb9712ead3bdc29383d225be3e040d72
- before examples `docs/P-007/F-013/I-07/before/examples-prompt_notation.json` sha256:2278724eddb854c8c99c6701ea5d76f891d372c57282926431e5d48374bacfd6
- before examples `docs/P-007/F-013/I-07/before/examples-supersedes.json` sha256:385cf0bcf6197646e977a7d23f948b802ad68bb62f42317b2058de4921162136
- before contract `docs/P-007/F-013/I-07/before/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- before contract `docs/P-007/F-013/I-07/before/model-prompt_notation.json` sha256:c5c384ed636a450e079b2ba64cb5ff22a6dfa67ae8bdc34b2016737d4c763708
- before contract `docs/P-007/F-013/I-07/before/model-supersedes.json` sha256:cfaf69deab351c511bdbc9e2543fe1336dd0190710ee2e0f6a0c8fe14e8875dd
- after examples `docs/P-007/F-026/I-08/after/examples-receipt_notation.json` sha256:8f886debfe9a5d0949605362f84238ede2b2a4155071eddba724481f94676965
- after examples `docs/P-007/F-026/I-08/after/examples-receipt_sections.json` sha256:06dc80f770c9695b90e25f0e1eeff72a20783b104e5826b8522413525e906400
- after contract `docs/P-007/F-026/I-08/after/model-receipt_notation.json` sha256:d41f3e3c7029d8021435b5d832e52d8eb4090a42be33ef27f575e8d23cdb3017
- after contract `docs/P-007/F-026/I-08/after/model-receipt_sections.json` sha256:1f69f9e9efa7a4dbf15339e3ef04f159036a4cf9a8390c1f709207a678339542
- before examples `docs/P-007/F-026/I-08/before/examples-receipt_notation.json` sha256:88c36fd5087c021b1900535090b01939b3ee284ad883ae5666ea30af50ccff08
- before examples `docs/P-007/F-026/I-08/before/examples-receipt_sections.json` sha256:5bbf7c96c0c6f19c0ea2a95f52d285f5a8b87d6c0badc1ef14b8456f39006d46
- before contract `docs/P-007/F-026/I-08/before/model-receipt_notation.json` sha256:d41f3e3c7029d8021435b5d832e52d8eb4090a42be33ef27f575e8d23cdb3017
- before contract `docs/P-007/F-026/I-08/before/model-receipt_sections.json` sha256:1f69f9e9efa7a4dbf15339e3ef04f159036a4cf9a8390c1f709207a678339542
- after examples `docs/P-007/F-030/I-09/after/examples-cli_exits.json` sha256:5357e57b0e6277daabdcc24a75fd6e68acd8af1577977258209ce0362474b91f
- after examples `docs/P-007/F-030/I-09/after/examples-show_command.json` sha256:9612ce371864d9386e140e07e63ed5597f20213eb1c32eebb50a4f07f7fdbf56
- after contract `docs/P-007/F-030/I-09/after/model-cli_exits.json` sha256:89bf97cbbf9e229ec40456e4d22829578facad36bb47bb2c9ffd4721b6615d57
- after contract `docs/P-007/F-030/I-09/after/model-show_command.json` sha256:913ec9192944a6764070a1baac8cc506b529b0d3393d6e4e42d11c1453880999
- before examples `docs/P-007/F-030/I-09/before/examples-cli_exits.json` sha256:f40453d095a36e12479354815e7c939bd1446cea93c96465c49b3e1984dcd621
- before examples `docs/P-007/F-030/I-09/before/examples-show_command.json` sha256:de55d1de910b868bda4872515e2a23ca73434241bf40f865e32a058a46ace4e7
- before contract `docs/P-007/F-030/I-09/before/model-cli_exits.json` sha256:89bf97cbbf9e229ec40456e4d22829578facad36bb47bb2c9ffd4721b6615d57
- before contract `docs/P-007/F-030/I-09/before/model-show_command.json` sha256:913ec9192944a6764070a1baac8cc506b529b0d3393d6e4e42d11c1453880999
- after examples `docs/P-007/F-035/I-10/after/examples-notation_parity.json` sha256:34a5b122b84b5371e02dc9d9c3ad839fdd3390e7512c4723ee1fe97ce4878f64
- after contract `docs/P-007/F-035/I-10/after/model-notation_parity.json` sha256:f90b9c05f39f1776d96fdef57382def7a64ee2d91cff00db0826806a765ce942
- before examples `docs/P-007/F-035/I-10/before/examples-notation_parity.json` sha256:922ae7e2e74211233f9b80ab508fe650bf103a951e943dee2281469ef35b4d2e
- before contract `docs/P-007/F-035/I-10/before/model-notation_parity.json` sha256:f90b9c05f39f1776d96fdef57382def7a64ee2d91cff00db0826806a765ce942
- after examples `docs/P-007/F-035/I-25/after/examples-notation_parity.json` sha256:34a5b122b84b5371e02dc9d9c3ad839fdd3390e7512c4723ee1fe97ce4878f64
- after contract `docs/P-007/F-035/I-25/after/model-notation_parity.json` sha256:f90b9c05f39f1776d96fdef57382def7a64ee2d91cff00db0826806a765ce942
- before examples `docs/P-007/F-035/I-25/before/examples-notation_parity.json` sha256:922ae7e2e74211233f9b80ab508fe650bf103a951e943dee2281469ef35b4d2e
- before contract `docs/P-007/F-035/I-25/before/model-notation_parity.json` sha256:f90b9c05f39f1776d96fdef57382def7a64ee2d91cff00db0826806a765ce942
- after examples `docs/P-007/F-036/I-11/after/examples-proof_files.json` sha256:ee5943f28cbdcdd234277ff1051bb4ef428dc1aa55aa856368e897bae62e3db3
- after contract `docs/P-007/F-036/I-11/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before examples `docs/P-007/F-036/I-11/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before contract `docs/P-007/F-036/I-11/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after examples `docs/P-007/F-038/I-12/after/examples-crosscheck.json` sha256:ebcc5b2108f216ce6b44fc465bed10be4795ead45ff3143f3f9240a321eae62c
- after contract `docs/P-007/F-038/I-12/after/model-crosscheck.json` sha256:973ebfd5516dc694169bf10286ba8e6eb58fc4c2dba4e83d9a784a92527c3436
- after examples `docs/P-007/F-039/I-13/after/examples-edit_gate.json` sha256:be32bdab600ef292389d632608a61fc50a677546a9e99212579b2b0dfe6411d4
- after contract `docs/P-007/F-039/I-13/after/model-edit_gate.json` sha256:bc3171cca261aaedd03644e57f3d9f788d2b4f230551b45fb62b1700462d9901
- before examples `docs/P-007/F-039/I-13/before/examples-edit_gate.json` sha256:9773d446eb569fa8bb9067bae4e72b3e6a0af155dc89947289b7f3914d890c40
- before contract `docs/P-007/F-039/I-13/before/model-edit_gate.json` sha256:bc3171cca261aaedd03644e57f3d9f788d2b4f230551b45fb62b1700462d9901
- after examples `docs/P-007/F-041/I-14/after/examples-edit_marks_stale.json` sha256:0ea83f97db08c54efbcd20b35cabd4566d0fb542a07c8590a9c74908d66c57bf
- after examples `docs/P-007/F-041/I-14/after/examples-stop_hook.json` sha256:c9e309ff4614be10780488a4bca8ffcec9a24a2b1e6e3660a10b6d5db4824f1c
- after contract `docs/P-007/F-041/I-14/after/model-edit_marks_stale.json` sha256:7c4d985959c9c7e8a9b06541ae33f8212eef38755fecb4fbaa54105fce2bef73
- after contract `docs/P-007/F-041/I-14/after/model-stop_hook.json` sha256:ae8b96676ddba6d0ab7679922a279dafcf5c960998a7007fd8216cb2f82d005e
- before examples `docs/P-007/F-041/I-14/before/examples-edit_marks_stale.json` sha256:4020a0cf3a9da811208f30ad9c0040157a1e9d9ca19387003f697fcac750caa1
- before examples `docs/P-007/F-041/I-14/before/examples-stop_hook.json` sha256:881c620deb1fd366800a3aaa1476949ff4447ba31faaafb9f67db01400fe3774
- before contract `docs/P-007/F-041/I-14/before/model-edit_marks_stale.json` sha256:7c4d985959c9c7e8a9b06541ae33f8212eef38755fecb4fbaa54105fce2bef73
- before contract `docs/P-007/F-041/I-14/before/model-stop_hook.json` sha256:ae8b96676ddba6d0ab7679922a279dafcf5c960998a7007fd8216cb2f82d005e
- after examples `docs/P-007/F-042/I-15/after/examples-board_mark.json` sha256:b44dbcd9015f90a60d679d7a116b5edf1a39b60f93ebccdbf52e08999e38ea9b
- after contract `docs/P-007/F-042/I-15/after/model-board_mark.json` sha256:1d3cca33d916eacebddc60e92765a92b37e582428ec4a821a0c63d557a97e92a
- before examples `docs/P-007/F-042/I-15/before/examples-board_mark.json` sha256:fb0806d56b6fa4ab266c8e5c9fc28e8fc8be59454518811fadfc97a6861ac7fb
- before contract `docs/P-007/F-042/I-15/before/model-board_mark.json` sha256:1d3cca33d916eacebddc60e92765a92b37e582428ec4a821a0c63d557a97e92a
- after examples `docs/P-007/F-043/I-16/after/examples-stream.json` sha256:986709903fceb3bc19e95daf15e18f991031a2fc917c42d72dad0fe042f9a76d
- after contract `docs/P-007/F-043/I-16/after/model-stream.json` sha256:8dc68a11dccab1df40b841abfa06d13c6a938b2635037e911e70e5143798d033
- before examples `docs/P-007/F-043/I-16/before/examples-stream.json` sha256:bed3fd4214a73abe46d7aef6ad52c10a58379e0d0e78af56304263010e5f432e
- before contract `docs/P-007/F-043/I-16/before/model-stream.json` sha256:8dc68a11dccab1df40b841abfa06d13c6a938b2635037e911e70e5143798d033
- after examples `docs/P-007/F-045/I-17/after/examples-board_notation.json` sha256:9aae6f88bfe68570b3037e57fb1b824b1041007d384468e701eb9ea9f2098567
- after contract `docs/P-007/F-045/I-17/after/model-board_notation.json` sha256:aa469a1f1fdabe722e221fe122a974eb6cd4adc1fbed4938b7ac97d41c6dce8d
- before examples `docs/P-007/F-045/I-17/before/examples-board_notation.json` sha256:ad72efd2b83ee1357cd103671c677bf96b93f3a0ca29b002d2b1f990d0492fc3
- before contract `docs/P-007/F-045/I-17/before/model-board_notation.json` sha256:aa469a1f1fdabe722e221fe122a974eb6cd4adc1fbed4938b7ac97d41c6dce8d
- after examples `docs/P-007/F-046/I-18/after/examples-next_feature_id.json` sha256:2537e44ac86b757d206f30bcb7cf1b0697ac9b5551e000a6c0163dc776300238
- after examples `docs/P-007/F-046/I-18/after/examples-proof_files.json` sha256:ee5943f28cbdcdd234277ff1051bb4ef428dc1aa55aa856368e897bae62e3db3
- after examples `docs/P-007/F-046/I-18/after/examples-slug_check.json` sha256:ed9e94ac7ae825637952739df1321683bff99335322d5634fafa3ee1ca53ad5c
- after contract `docs/P-007/F-046/I-18/after/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- after contract `docs/P-007/F-046/I-18/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-007/F-046/I-18/after/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- before examples `docs/P-007/F-046/I-18/before/examples-next_feature_id.json` sha256:c5d9018ad0223b722cab58141491a2d4fc2d291c80b4893da7420099e9903252
- before examples `docs/P-007/F-046/I-18/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-007/F-046/I-18/before/examples-slug_check.json` sha256:b172ef03a050dd900a593aa72f12efe8fce56baa814a2dce86871fff5157e306
- before contract `docs/P-007/F-046/I-18/before/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- before contract `docs/P-007/F-046/I-18/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-007/F-046/I-18/before/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- after examples `docs/P-007/F-046/I-23/after/examples-next_feature_id.json` sha256:2537e44ac86b757d206f30bcb7cf1b0697ac9b5551e000a6c0163dc776300238
- after examples `docs/P-007/F-046/I-23/after/examples-proof_files.json` sha256:ee5943f28cbdcdd234277ff1051bb4ef428dc1aa55aa856368e897bae62e3db3
- after examples `docs/P-007/F-046/I-23/after/examples-slug_check.json` sha256:ed9e94ac7ae825637952739df1321683bff99335322d5634fafa3ee1ca53ad5c
- after contract `docs/P-007/F-046/I-23/after/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- after contract `docs/P-007/F-046/I-23/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-007/F-046/I-23/after/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- before examples `docs/P-007/F-046/I-23/before/examples-next_feature_id.json` sha256:c5d9018ad0223b722cab58141491a2d4fc2d291c80b4893da7420099e9903252
- before examples `docs/P-007/F-046/I-23/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-007/F-046/I-23/before/examples-slug_check.json` sha256:b172ef03a050dd900a593aa72f12efe8fce56baa814a2dce86871fff5157e306
- before contract `docs/P-007/F-046/I-23/before/model-next_feature_id.json` sha256:4357eea8232bbf885859e5ee638035e4b2df3a9398988aececbda5bf42aa3d60
- before contract `docs/P-007/F-046/I-23/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-007/F-046/I-23/before/model-slug_check.json` sha256:92aabcfe103e382885ca17b70a3afc75bcc47ba1b061905cfb23973d73d983e1
- after examples `docs/P-007/F-048/I-19/after/examples-previous_everywhere.json` sha256:14c156710f5c40cbe75e446d24e556f106710881a3ba87105e9495269b030af4
- after examples `docs/P-007/F-048/I-19/after/examples-proposal_status.json` sha256:1009ec88d135238c88576d2adbc61ffe4f16f83094b4499becfcde8a30175e29
- after contract `docs/P-007/F-048/I-19/after/model-previous_everywhere.json` sha256:e441de8e347ad3f47691a574bd68222dc15af0be5b8d953b913efb71bd0c970b
- after contract `docs/P-007/F-048/I-19/after/model-proposal_status.json` sha256:5c46a9c69997af8d49289a5b0a88a8634ba6c05015ca98bb08a9048ae9f5000b
- before examples `docs/P-007/F-048/I-19/before/examples-previous_everywhere.json` sha256:6fa7fd80d134a72445a28b1e8515a9a248935f8de2f4782ea746af1035d9b2b6
- before examples `docs/P-007/F-048/I-19/before/examples-proposal_status.json` sha256:e49160e0b0fdd2e41e61ce46373e1796c997ba798cbbae3f96f3c0077c7c0e33
- before contract `docs/P-007/F-048/I-19/before/model-previous_everywhere.json` sha256:e441de8e347ad3f47691a574bd68222dc15af0be5b8d953b913efb71bd0c970b
- before contract `docs/P-007/F-048/I-19/before/model-proposal_status.json` sha256:5c46a9c69997af8d49289a5b0a88a8634ba6c05015ca98bb08a9048ae9f5000b
- after examples `docs/P-007/F-049/I-20/after/examples-proof_files.json` sha256:ee5943f28cbdcdd234277ff1051bb4ef428dc1aa55aa856368e897bae62e3db3
- after examples `docs/P-007/F-049/I-20/after/examples-prove_run.json` sha256:c18f624a16bb9875372e9e849044c49f498010b95b91a87ccd19de9c5eeaa02f
- after contract `docs/P-007/F-049/I-20/after/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- after contract `docs/P-007/F-049/I-20/after/model-prove_run.json` sha256:72dcd1670c3e78e0315f267eff36e76bc20f5b2c5d48bb7c607fc737b3c42ae4
- before examples `docs/P-007/F-049/I-20/before/examples-proof_files.json` sha256:3478a5846a82f82aa46b36aaeb650725c422f8ef6196d466f258763588434684
- before examples `docs/P-007/F-049/I-20/before/examples-prove_run.json` sha256:af91cce5c5a5577d8cd353d4c51c9362f720f7908cc512b03364cbf6b4b21bc8
- before contract `docs/P-007/F-049/I-20/before/model-proof_files.json` sha256:84d405bac87f027e31a625f211d12e1e1359c27b2ad7b79f9df2604d0fad81c5
- before contract `docs/P-007/F-049/I-20/before/model-prove_run.json` sha256:72dcd1670c3e78e0315f267eff36e76bc20f5b2c5d48bb7c607fc737b3c42ae4
- after examples `docs/P-007/F-050/I-21/after/examples-apply_proof_files.json` sha256:63cbeceed5ed098318564bad4a26cba525017a55e065459716b224fc1ca114d6
- after examples `docs/P-007/F-050/I-21/after/examples-apply_rules.json` sha256:05f481a7df9fc5accdef10c99fbedc7e593b3092d801d69629d7c0ce98969f2c
- after contract `docs/P-007/F-050/I-21/after/model-apply_proof_files.json` sha256:873a31b4cb4e4cd6059d0240758478d40bc4ec9acb34a0ee2a719056500f5772
- after contract `docs/P-007/F-050/I-21/after/model-apply_rules.json` sha256:ccc13425d09be27c3c96b1fdc02b3f31deb68b96cb76ec7a4012a94dc97b571d
- before examples `docs/P-007/F-050/I-21/before/examples-apply_proof_files.json` sha256:71257a1795420882671b8e9279ac65b235fc888d37c2e0835d0614aa1224611f
- before examples `docs/P-007/F-050/I-21/before/examples-apply_rules.json` sha256:07c955b31bae42205f6bd5cdf41d4c1dd867e2032860be7ce648299c76fe7da0
- before contract `docs/P-007/F-050/I-21/before/model-apply_proof_files.json` sha256:873a31b4cb4e4cd6059d0240758478d40bc4ec9acb34a0ee2a719056500f5772
- before contract `docs/P-007/F-050/I-21/before/model-apply_rules.json` sha256:ccc13425d09be27c3c96b1fdc02b3f31deb68b96cb76ec7a4012a94dc97b571d
- after examples `docs/P-007/F-054/I-22/after/examples-because_check.json` sha256:2bb2d9baf6e3edc322b1bfad331bb1bc0de5c794990b568698d4e85e4666e6c4
- after examples `docs/P-007/F-054/I-22/after/examples-feature_derive.json` sha256:8a04a7c1694ba693fbfbceb2ee74863cb57cd1810523522c3b5304ad9bceb6ce
- after examples `docs/P-007/F-054/I-22/after/examples-feature_prove.json` sha256:145bc10a09bc64e78aa3607fb978c946cca81a36a5a95155b4eb302f1f24b1f5
- after contract `docs/P-007/F-054/I-22/after/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- after contract `docs/P-007/F-054/I-22/after/model-feature_derive.json` sha256:e83d1431676a973eb423b35ef2c0fdc4f72fc5b3d6e0879d129b2b97f2a03365
- after contract `docs/P-007/F-054/I-22/after/model-feature_prove.json` sha256:b8eab64c26c71b569e6a5f5e6a46afe24a66d4afd78f123b7e52a4cc2bc9e17d
- before examples `docs/P-007/F-054/I-22/before/examples-because_check.json` sha256:6eea9b3bfb41926ae128c7df2a9227e0eb9712ead3bdc29383d225be3e040d72
- before examples `docs/P-007/F-054/I-22/before/examples-feature_derive.json` sha256:1108cf592b645edc88b804cb01195857bdceb16880714b7cfcc1da88b4a55d44
- before examples `docs/P-007/F-054/I-22/before/examples-feature_prove.json` sha256:5d6794cc8a223b93f93ebcff050e5dd3a288780418b98c20b806913966c44736
- before contract `docs/P-007/F-054/I-22/before/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- before contract `docs/P-007/F-054/I-22/before/model-feature_derive.json` sha256:e83d1431676a973eb423b35ef2c0fdc4f72fc5b3d6e0879d129b2b97f2a03365
- before contract `docs/P-007/F-054/I-22/before/model-feature_prove.json` sha256:b8eab64c26c71b569e6a5f5e6a46afe24a66d4afd78f123b7e52a4cc2bc9e17d
- after examples `docs/P-007/F-054/I-24/after/examples-because_check.json` sha256:2bb2d9baf6e3edc322b1bfad331bb1bc0de5c794990b568698d4e85e4666e6c4
- after examples `docs/P-007/F-054/I-24/after/examples-feature_derive.json` sha256:8a04a7c1694ba693fbfbceb2ee74863cb57cd1810523522c3b5304ad9bceb6ce
- after examples `docs/P-007/F-054/I-24/after/examples-feature_prove.json` sha256:145bc10a09bc64e78aa3607fb978c946cca81a36a5a95155b4eb302f1f24b1f5
- after contract `docs/P-007/F-054/I-24/after/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- after contract `docs/P-007/F-054/I-24/after/model-feature_derive.json` sha256:e83d1431676a973eb423b35ef2c0fdc4f72fc5b3d6e0879d129b2b97f2a03365
- after contract `docs/P-007/F-054/I-24/after/model-feature_prove.json` sha256:b8eab64c26c71b569e6a5f5e6a46afe24a66d4afd78f123b7e52a4cc2bc9e17d
- before examples `docs/P-007/F-054/I-24/before/examples-because_check.json` sha256:6eea9b3bfb41926ae128c7df2a9227e0eb9712ead3bdc29383d225be3e040d72
- before examples `docs/P-007/F-054/I-24/before/examples-feature_derive.json` sha256:1108cf592b645edc88b804cb01195857bdceb16880714b7cfcc1da88b4a55d44
- before examples `docs/P-007/F-054/I-24/before/examples-feature_prove.json` sha256:5d6794cc8a223b93f93ebcff050e5dd3a288780418b98c20b806913966c44736
- before contract `docs/P-007/F-054/I-24/before/model-because_check.json` sha256:0489c2ebbeb3d85384e7d93bc6b551a235c6b515e5276ae257092d4abdad782d
- before contract `docs/P-007/F-054/I-24/before/model-feature_derive.json` sha256:e83d1431676a973eb423b35ef2c0fdc4f72fc5b3d6e0879d129b2b97f2a03365
- before contract `docs/P-007/F-054/I-24/before/model-feature_prove.json` sha256:b8eab64c26c71b569e6a5f5e6a46afe24a66d4afd78f123b7e52a4cc2bc9e17d
- P-007.I-01 F-001 examples examples-extraction_rules.json: 0 row(s) changed
- P-007.I-01 F-001 examples examples-reextraction_request.json: 0 row(s) changed
- P-007.I-01 F-001 contract model-extraction_rules.json: 0 field change(s)
- P-007.I-01 F-001 contract model-reextraction_request.json: 0 field change(s)
- P-007.I-26 F-001 examples examples-extraction_rules.json: 0 row(s) changed
- P-007.I-26 F-001 examples examples-reextraction_request.json: 0 row(s) changed
- P-007.I-26 F-001 contract model-extraction_rules.json: 0 field change(s)
- P-007.I-26 F-001 contract model-reextraction_request.json: 0 field change(s)
- P-007.I-27 F-001 examples examples-extraction_rules.json: 0 row(s) changed
- P-007.I-27 F-001 examples examples-reextraction_request.json: 0 row(s) changed
- P-007.I-27 F-001 contract model-extraction_rules.json: 0 field change(s)
- P-007.I-27 F-001 contract model-reextraction_request.json: 0 field change(s)
- P-007.I-02 F-002 examples examples-extraction_rules.json: 0 row(s) changed
- P-007.I-02 F-002 contract model-extraction_rules.json: 0 field change(s)
- P-007.I-03 F-003 examples examples-change_kinds.json: 0 row(s) changed
- P-007.I-03 F-003 examples examples-decision_answer.json: 0 row(s) changed
- P-007.I-03 F-003 contract model-change_kinds.json: 0 field change(s)
- P-007.I-03 F-003 contract model-decision_answer.json: 0 field change(s)
- P-007.I-04 F-005 examples examples-stale_after.json: 0 row(s) changed
- P-007.I-04 F-005 contract model-stale_after.json: 0 field change(s)
- P-007.I-05 F-009 examples examples-approval_policy.json: 0 row(s) changed
- P-007.I-05 F-009 examples examples-baseline_binding.json: 0 row(s) changed
- P-007.I-05 F-009 contract model-approval_policy.json: 0 field change(s)
- P-007.I-05 F-009 contract model-baseline_binding.json: 0 field change(s)
- P-007.I-06 F-010 examples examples-carry_by_slug.json: 0 row(s) changed
- P-007.I-06 F-010 examples examples-carry_review.json: 0 row(s) changed
- P-007.I-06 F-010 examples examples-previous_everywhere.json: 0 row(s) changed
- P-007.I-06 F-010 examples examples-previous_wording.json: 0 row(s) changed
- P-007.I-06 F-010 contract model-carry_by_slug.json: 0 field change(s)
- P-007.I-06 F-010 contract model-carry_review.json: 0 field change(s)
- P-007.I-06 F-010 contract model-previous_everywhere.json: 0 field change(s)
- P-007.I-06 F-010 contract model-previous_wording.json: 0 field change(s)
- P-007.I-07 F-013 examples examples-because_check.json: 0 row(s) changed
- P-007.I-07 F-013 examples examples-prompt_notation.json: 0 row(s) changed
- P-007.I-07 F-013 examples examples-supersedes.json: 0 row(s) changed
- P-007.I-07 F-013 contract model-because_check.json: 0 field change(s)
- P-007.I-07 F-013 contract model-prompt_notation.json: 0 field change(s)
- P-007.I-07 F-013 contract model-supersedes.json: 0 field change(s)
- P-007.I-08 F-026 examples examples-receipt_notation.json: 0 row(s) changed
- P-007.I-08 F-026 examples examples-receipt_sections.json: 0 row(s) changed
- P-007.I-08 F-026 contract model-receipt_notation.json: 0 field change(s)
- P-007.I-08 F-026 contract model-receipt_sections.json: 0 field change(s)
- P-007.I-09 F-030 examples examples-cli_exits.json: 0 row(s) changed
- P-007.I-09 F-030 examples examples-show_command.json: 0 row(s) changed
- P-007.I-09 F-030 contract model-cli_exits.json: 0 field change(s)
- P-007.I-09 F-030 contract model-show_command.json: 0 field change(s)
- P-007.I-10 F-035 examples examples-notation_parity.json: 0 row(s) changed
- P-007.I-10 F-035 contract model-notation_parity.json: 0 field change(s)
- P-007.I-25 F-035 examples examples-notation_parity.json: 0 row(s) changed
- P-007.I-25 F-035 contract model-notation_parity.json: 0 field change(s)
- P-007.I-11 F-036 examples examples-proof_files.json: 0 row(s) changed
- P-007.I-11 F-036 contract model-proof_files.json: 0 field change(s)
- P-007.I-13 F-039 examples examples-edit_gate.json: 0 row(s) changed
- P-007.I-13 F-039 contract model-edit_gate.json: 0 field change(s)
- P-007.I-14 F-041 examples examples-edit_marks_stale.json: 0 row(s) changed
- P-007.I-14 F-041 examples examples-stop_hook.json: 0 row(s) changed
- P-007.I-14 F-041 contract model-edit_marks_stale.json: 0 field change(s)
- P-007.I-14 F-041 contract model-stop_hook.json: 0 field change(s)
- P-007.I-15 F-042 examples examples-board_mark.json: 0 row(s) changed
- P-007.I-15 F-042 contract model-board_mark.json: 0 field change(s)
- P-007.I-16 F-043 examples examples-stream.json: 0 row(s) changed
- P-007.I-16 F-043 contract model-stream.json: 0 field change(s)
- P-007.I-17 F-045 examples examples-board_notation.json: 0 row(s) changed
- P-007.I-17 F-045 contract model-board_notation.json: 0 field change(s)
- P-007.I-18 F-046 examples examples-next_feature_id.json: 0 row(s) changed
- P-007.I-18 F-046 examples examples-proof_files.json: 0 row(s) changed
- P-007.I-18 F-046 examples examples-slug_check.json: 0 row(s) changed
- P-007.I-18 F-046 contract model-next_feature_id.json: 0 field change(s)
- P-007.I-18 F-046 contract model-proof_files.json: 0 field change(s)
- P-007.I-18 F-046 contract model-slug_check.json: 0 field change(s)
- P-007.I-23 F-046 examples examples-next_feature_id.json: 0 row(s) changed
- P-007.I-23 F-046 examples examples-proof_files.json: 0 row(s) changed
- P-007.I-23 F-046 examples examples-slug_check.json: 0 row(s) changed
- P-007.I-23 F-046 contract model-next_feature_id.json: 0 field change(s)
- P-007.I-23 F-046 contract model-proof_files.json: 0 field change(s)
- P-007.I-23 F-046 contract model-slug_check.json: 0 field change(s)
- P-007.I-19 F-048 examples examples-previous_everywhere.json: 0 row(s) changed
- P-007.I-19 F-048 examples examples-proposal_status.json: 0 row(s) changed
- P-007.I-19 F-048 contract model-previous_everywhere.json: 0 field change(s)
- P-007.I-19 F-048 contract model-proposal_status.json: 0 field change(s)
- P-007.I-20 F-049 examples examples-proof_files.json: 0 row(s) changed
- P-007.I-20 F-049 examples examples-prove_run.json: 0 row(s) changed
- P-007.I-20 F-049 contract model-proof_files.json: 0 field change(s)
- P-007.I-20 F-049 contract model-prove_run.json: 0 field change(s)
- P-007.I-21 F-050 examples examples-apply_proof_files.json: 0 row(s) changed
- P-007.I-21 F-050 examples examples-apply_rules.json: 0 row(s) changed
- P-007.I-21 F-050 contract model-apply_proof_files.json: 0 field change(s)
- P-007.I-21 F-050 contract model-apply_rules.json: 0 field change(s)
- P-007.I-22 F-054 examples examples-because_check.json: 0 row(s) changed
- P-007.I-22 F-054 examples examples-feature_derive.json: 0 row(s) changed
- P-007.I-22 F-054 examples examples-feature_prove.json: 0 row(s) changed
- P-007.I-22 F-054 contract model-because_check.json: 0 field change(s)
- P-007.I-22 F-054 contract model-feature_derive.json: 0 field change(s)
- P-007.I-22 F-054 contract model-feature_prove.json: 0 field change(s)
- P-007.I-24 F-054 examples examples-because_check.json: 0 row(s) changed
- P-007.I-24 F-054 examples examples-feature_derive.json: 0 row(s) changed
- P-007.I-24 F-054 examples examples-feature_prove.json: 0 row(s) changed
- P-007.I-24 F-054 contract model-because_check.json: 0 field change(s)
- P-007.I-24 F-054 contract model-feature_derive.json: 0 field change(s)
- P-007.I-24 F-054 contract model-feature_prove.json: 0 field change(s)

## Decisions

- **D1** Should the ids change from UC-003 to F-003, or keep UC- and rename only the word? → F- ids, migrated on next write (iury)
- **D2** How long do --usecases and the old SDK names keep working? → Remove now (iury)

## Not promised

- No other behavior of any feature changes.
- Workspaces outside this repository are not migrated.
- Feature slugs do not change; only names and ids do.
- Proposals already applied are not rewritten except for the ids they name.

