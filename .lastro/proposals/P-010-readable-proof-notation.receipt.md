# Receipt: P-010 Show every proof as a readable rule next to the words it came from

Status: **applied** · submitted by claude · baseline `sha256:2443f196b30614500f4fdf88ec53d83ceb52a1c3704c0bee0b31696067466a25` · approval `sha256:e1f5dfbc7b8e4ff80ff3b658b5ac48c0ab4a50c5304a6bd6c4dde7b2eb3451fe`

Renders every proof in a deterministic, readable text notation (keyword style inspired by Cedar and Dogwood), with each condition next to a quote from the intent or feature it checks, in the review app, receipts, the chat review, the Lastro pane and lastro show; LSL stays the only stored format.

## Use cases

### ➕ UC-077 Read proofs as rules (add)

- After: renderProof(proof, model) renders one proof as readable text, deterministically and identically in the TypeScript, Go and .NET SDKs. A clause opens with `proof <id> on <model>`, then a `when` block with its requires (left out when there is none) and an `ensures` block; a scenario renders as `given` with each field of its input on its own line and `expect` with its expression. Each top-level `and` of a block is split into one condition per line; nested expressions stay on their line, in parentheses only where precedence needs them. Operators print as and, or, not, if … then … else …, implies, exactly when (iff), =, !=, <, <=, >, >=, +, -, *, is one of {…} (in), and a def call as name(args). Inputs print as input.<name> and outputs as output.<name>, or as their model label when one is declared (input "highest existing number"). Each condition with a `because` quote gets a comment line above it (-- "..."); proofs with no quotes render without comments. The notation is a view of LSL and is never parsed back. The docs have a page on reading it, with the operators table, whose examples run through the SDKs.
- **P-010.I-01** `approved` renderProof(proof, model) renders a clause as `proof <id> on <model>`, a `when` block with its requires (left out when there is none) and an `ensures` block, each top-level `and` split into one condition per line and nested expressions kept on their line, in parentheses only where precedence needs them.
- **P-010.I-02** `approved` A scenario renders as `given` with each field of its input on its own line, then `expect` with its expression.
- **P-010.I-03** `approved` Operators print as and, or, not, if … then … else …, implies, exactly when (iff), =, !=, <, <=, >, >=, +, -, *, is one of {…} (in), and a def call as name(args); inputs print as input.<name> and outputs as output.<name>.
- **P-010.I-09** `approved` The notation prints each condition's quote as a comment line above it (-- "..."); proofs derived before this change, which have no quotes, render without comments.
- **P-010.I-15** `approved` The docs gain a page on reading the notation, with the operators table, whose examples run through the SDKs.
- Gains: P-010.PF-01, P-010.PF-02, P-010.PF-03, P-010.PF-10, P-010.PF-11, P-010.PF-12, P-010.PF-18

### ✏️ UC-011 Declare the proof vocabulary (modify)

- Before: A model has a name, inputs and outputs, each a domain: bool, enum of strings or numbers, int with optional min and max, or string with optional examples; plus named defs (parameters and an LSL body). Bool, enum and bounded int domains are finite and enumerable in a fixed, sorted-key order; unbounded ints and strings are not. Facts supplied by trusted external pieces enter as inputs. A model with no outputs is rejected by plan validation.
- After: A model has a name, inputs and outputs, each a domain: bool, enum of strings or numbers, int with optional min and max, or string with optional examples; plus named defs (parameters and an LSL body). Bool, enum and bounded int domains are finite and enumerable in a fixed, sorted-key order; unbounded ints and strings are not. Facts supplied by trusted external pieces enter as inputs. A model with no outputs is rejected by plan validation. An input or output may carry an optional label, used only by the readable notation in place of its name; labels never change a domain, a verdict or a hash computed over proofs, and a model without labels renders as before.
- **P-010.I-04** `approved` An input or output of a model may have an optional label; the notation prints the label (input "highest existing number") instead of the name. Labels never change a domain, a verdict or a proof's hash, and a model without labels renders as before.
- Gains: P-010.PF-04

### ✏️ UC-012 Write specs in LSL (modify)

- Before: LSL expressions are JSON: const, var (in.<input> or out.<output>, or a def parameter), call of a def, or op with args among and, or, not, implies, iff, eq, neq, lt, le, gt, ge, add, sub, mul, ite and in, each with a fixed arity. They are interpreted, never eval'ed, with strict typing (a non-boolean where a boolean is expected, or a non-number in arithmetic, is an error), unbound variables rejected, and recursion capped at depth 64. validateExpr checks shape, arity and variables against the model; show prints readable notation; toSmtLib compiles requires => ensures to an SMT-LIB2 script that asserts its negation.
- After: LSL expressions are JSON: const, var (in.<input> or out.<output>, or a def parameter), call of a def, or op with args among and, or, not, implies, iff, eq, neq, lt, le, gt, ge, add, sub, mul, ite and in, each with a fixed arity. They are interpreted, never eval'ed, with strict typing (a non-boolean where a boolean is expected, or a non-number in arithmetic, is an error), unbound variables rejected, and recursion capped at depth 64. validateExpr checks shape, arity and variables against the model; show prints a one-line symbol notation, used in the prompts sent to the LLM; renderProof prints the readable multi-line notation for people; toSmtLib compiles requires => ensures to an SMT-LIB2 script that asserts its negation. LSL is the only format the engines read, prove, hash and store: the readable notation is generated from it and never parsed back.
- **P-010.I-05** `approved` LSL remains the only format the engines read, prove, hash and store; the readable notation is generated from it deterministically and is never parsed back into LSL. show keeps the one-line symbol notation used in LLM prompts.
- Gains: P-010.PF-05, P-010.PF-20

### ✏️ UC-035 Use Lastro from TypeScript, .NET or Go (modify)

- Before: Three SDKs expose the same pipeline (propose against the use cases, review with threads, pending, derive, returnDecisions, prove with the regression run, apply, gap review) with the same entities (use case, proposal, intent, proof), wire format, canonical hashes, seeded sampling, verdicts, receipts and prompts. Cross-check tests compare the .NET and Go reports and hashes with the TypeScript SDK, and all three with the Rust prover, on the reference login and its planted bugs.
- After: Three SDKs expose the same pipeline (propose against the use cases, review with threads, pending, derive, returnDecisions, prove with the regression run, apply, gap review) with the same entities (use case, proposal, intent, proof), wire format, canonical hashes, seeded sampling, verdicts, receipts and prompts. Cross-check tests compare the .NET and Go reports and hashes with the TypeScript SDK, and all three with the Rust prover, on the reference login and its planted bugs. The .NET and Go SDKs render every proof to the same readable notation as the TypeScript SDK, byte for byte, and their cross-check tests compare it for every proof in this repository.
- **P-010.I-06** `approved` The TypeScript, Go and .NET SDKs render the same proof to the same text byte for byte, and their cross-check tests compare the notation for every proof in this repository.
- Gains: P-010.PF-06, P-010.PF-07

### ✏️ UC-013 Derive the proof plan (modify)

- Before: derive(proposal) requires an approved proposal and asks the LLM (step "derive") with the models declared in .lastro/config.json, each touched use case's before and after with its approved and amended intents, the existing proofs of those use cases, each decision's question and answer (the chosen or else the recommended option) and notPromised. It writes pending proofs into the proposal, numbered P-n.PF-nn: each has a slug, name and description, the intent and use case it checks, the model and subject it runs against, and a check that is either a clause (requires and ensures in LSL, assumptions used) or a scenario (concrete input and an LSL expect); plus assumptions and beyondProof items. Every remove intent gets a proof, written from the use case's before, that the old behavior no longer happens; when the model cannot express it, derivation returns a decision for the reviewer and the proposal cannot be applied while it is open. Derivation never retires a proof: the proposal's supersedes is the union of replaces over the approved and amended intents, each new proof that takes the place of one lists it, and an existing proof the approved behavior breaks that no approved intent replaces comes back as a decision that sends the intent back to review with the proof added to its replaces. Every expression is parsed and validated. The proposal moves to proving. Without an LLM transport or a custom deriver, derive() throws.
- After: derive(proposal) requires an approved proposal and asks the LLM (step "derive") with the models declared in .lastro/config.json, each touched use case's before and after with its approved and amended intents, the existing proofs of those use cases, each decision's question and answer (the chosen or else the recommended option) and notPromised. It writes pending proofs into the proposal, numbered P-n.PF-nn: each has a slug, name and description, the intent and use case it checks, the model and subject it runs against, and a check that is either a clause (requires and ensures in LSL, assumptions used) or a scenario (concrete input and an LSL expect); plus assumptions and beyondProof items. Each top-level condition of a clause's requires and ensures, and each scenario as a whole, carries `because`: a quote copied from the text of the intent it checks; a quote not found verbatim in that text rejects the answer like any other invalid derivation. The prompts keep the one-line symbol notation for existing proofs. Every remove intent gets a proof, written from the use case's before, that the old behavior no longer happens; when the model cannot express it, derivation returns a decision for the reviewer and the proposal cannot be applied while it is open. Derivation never retires a proof: the proposal's supersedes is the union of replaces over the approved and amended intents, each new proof that takes the place of one lists it, and an existing proof the approved behavior breaks that no approved intent replaces comes back as a decision that sends the intent back to review with the proof added to its replaces. Every expression is parsed and validated. The proposal moves to proving. Without an LLM transport or a custom deriver, derive() throws.
- **P-010.I-07** `approved` When deriving a proposal's proofs, the derive step writes `because` for each top-level condition of a clause's requires and ensures, and for a scenario as a whole: a quote from the intent's text. A quote that is not found verbatim in that text rejects the derivation like any other invalid answer.
- **P-010.I-16** `approved` The prompts sent to the LLM keep the one-line symbol notation; the only prompt change is derive asking for the quotes.
- Gains: P-010.PF-08, P-010.PF-19

### ✏️ UC-054 Derive proofs from the established use cases (modify)

- Before: lastro derive --usecases derives proofs straight from the established use cases, with no proposal and no intents: by default for every use case that has no proofs, or for the ids it is given (--usecases UC-003,UC-016). The derive step reads each use case's description, the models and subjects declared in .lastro/config.json and the proofs other use cases already have, and writes pending proofs numbered inside their use case (UC-003.PF-01) to .lastro/proof/. A use case the models cannot express gets no proof and is listed as unprovable with the reason. A use case that already has proofs is refused: its proofs change only through a proposal. lastro prove --usecases runs the pending proofs of the use cases together with every passed proof. A pending proof that passes becomes passed and from then on runs as a regression test, in prove and in lastro regress. A pending proof that fails stays failed and is reported with the note that the code is the reference: either the description is wrong, and a proposal fixes it, or the code has a bug the user decides about; it never goes back to the code as feedback.
- After: lastro derive --usecases derives proofs straight from the established use cases, with no proposal and no intents: by default for every use case that has no proofs, or for the ids it is given (--usecases UC-003,UC-016). The derive step reads each use case's description, the models and subjects declared in .lastro/config.json and the proofs other use cases already have, and writes pending proofs numbered inside their use case (UC-003.PF-01) to .lastro/proof/, each top-level condition (and each scenario) with a `because` quote copied from the use case's description; a quote not found verbatim rejects the answer. A use case the models cannot express gets no proof and is listed as unprovable with the reason. A use case that already has proofs is refused: its proofs change only through a proposal. lastro prove --usecases runs the pending proofs of the use cases together with every passed proof. A pending proof that passes becomes passed and from then on runs as a regression test, in prove and in lastro regress. A pending proof that fails stays failed and is reported with the note that the code is the reference: either the description is wrong, and a proposal fixes it, or the code has a bug the user decides about; it never goes back to the code as feedback.
- **P-010.I-08** `approved` lastro derive --usecases writes the same `because` quotes, taken from the feature's description, and rejects the answer when a quote is not found verbatim in it.
- Gains: P-010.PF-09

### ➕ UC-078 See each proof next to the words it checks (add)

- After: The review app shows each proof in the readable notation under the intent it checks. Hovering or focusing a condition highlights its `because` quote in the intent's text (or in the feature's description for a proof derived from a feature), and a toggle switches the proof between the notation and its raw LSL JSON.
- **P-010.I-10** `approved` The review app shows each proof in the notation under the intent it checks; hovering or focusing a condition highlights its quote in the intent's text, and a toggle shows the raw LSL JSON instead.
- Gains: P-010.PF-13

### ✏️ UC-026 Render a receipt (modify)

- Before: The receipt is Markdown for a pull request, written next to the proposal: the overall result and counts per verdict; the proposal and plan hashes; the Rust check with coverage, table digest and whether verdicts agree; the use-case diff, with each use case added, modified (before and after) or removed with the intents behind it, each replaced proof next to the proofs that take its place, each superseded proof that still passes, each regression and, after apply, the new baseline hash; a table of intents with verdict, evidence, confidence and what backs each; notes; each proof with verdict, evidence, method (exhaustive, samples with failure bound, traces), mutants killed, formal statement, counterexample, violating trace and notes; trusted pieces; where proof stops; not promised; and pending contradictions.
- After: The receipt is Markdown for a pull request, written next to the proposal: the overall result and counts per verdict; the proposal and plan hashes; the Rust check with coverage, table digest and whether verdicts agree; the use-case diff, with each use case added, modified (before and after) or removed with the intents behind it, each replaced proof next to the proofs that take its place, each superseded proof that still passes, each regression and, after apply, the new baseline hash; a table of intents with verdict, evidence, confidence and what backs each; notes; each proof with verdict, evidence, method (exhaustive, samples with failure bound, traces), mutants killed, the formal statement in the readable notation inside a code block, counterexample, violating trace and notes; trusted pieces; where proof stops; not promised; and pending contradictions.
- **P-010.I-11** `approved` The receipt prints each proof's formal statement in the readable notation inside a code block, instead of the one-line symbol statement.
- Gains: P-010.PF-14

### ✏️ UC-040 Review intents like a pull request (modify)

- Before: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md and run lastro propose (answering handoffs itself). Whenever a lastro command leaves a proposal with intents or decisions waiting for the reviewer (a new proposal, a re-extraction, or a derivation that sends intents back), the PostToolUse hook starts lastro ui for that proposal and tells the agent to open its address in the browser built into its app (such as Claude Desktop's) and wait; when the agent has no browser of its own the hook opens the address in the system's default browser. It opens the page once per proposal and again only when something new waits. The agent does not ask decisions and intents in the chat: it says in one line that the review is open, with the address, and waits. The reviewer approves, amends, rejects and answers in the UI, which records each action through the SDK as the reviewer (LASTRO_REVIEWER or git, never an agent's name); once lastro status shows the review complete, lastro derive writes the proposal's proofs and implementation starts, the gate refusing source edits until then. When the UI cannot start (no Node, or no free port), the hook says so and the chat review is used: the plugin renders the review as Markdown, the agent asks the user every open decision and, per intent with the proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers.
- After: The plugin's propose skill has the agent write the change as prose in .lastro/proposals/<id>-<slug>.md and run lastro propose (answering handoffs itself). Whenever a lastro command leaves a proposal with intents or decisions waiting for the reviewer (a new proposal, a re-extraction, or a derivation that sends intents back), the PostToolUse hook starts lastro ui for that proposal and tells the agent to open its address in the browser built into its app (such as Claude Desktop's) and wait; when the agent has no browser of its own the hook opens the address in the system's default browser. It opens the page once per proposal and again only when something new waits. The agent does not ask decisions and intents in the chat: it says in one line that the review is open, with the address, and waits. The reviewer approves, amends, rejects and answers in the UI, which records each action through the SDK as the reviewer (LASTRO_REVIEWER or git, never an agent's name); once lastro status shows the review complete, lastro derive writes the proposal's proofs and implementation starts, the gate refusing source edits until then. When the UI cannot start (no Node, or no free port), the hook says so and the chat review is used: the plugin renders the review as Markdown, the agent asks the user every open decision and, per intent with the proofs it replaces, approve, request changes (amend) or reject, recording only the user's answers with lastro review --as <user>. The PreToolUse hook makes every lastro review command that approves, answers, amends or rejects show a Claude Code permission prompt, and denies it in both harnesses when --as names an agent (claude, codex, agent, assistant, ai, bot). With a policy above one approval the board shows each intent's approvals out of the required number and the proposal waits for the other reviewers. The rendered review shows each replaced proof, and after derivation each derived proof, in the readable notation with its quotes.
- **P-010.I-12** `approved` The plugin's review rendered in the chat shows the notation for the proofs an intent replaces and, after derivation, for the proofs derived from the approved intents.
- Gains: P-010.PF-15

### ✏️ UC-045 Show approvals and proofs live beside the chat (modify)

- Before: The lastro-board mod for Claude Code (plugins/lastro-board) reads .lastro/ once a second when the session starts in a repository with a Lastro workspace: config, the current proposal, the use cases and the plugin's progress.jsonl. It opens a pane with the review (each decision answered or not, each intent with its approvals out of the policy's count and the proofs it replaces) and the proofs (○ pending, … running, ✓ proved, ≈ evidenced, ✗ violated with its counterexample, ! weak or vacuous, and the beyond-proof intents), updating each proof as the run under way reports it. It shows a one-line summary above the prompt and in the status line, and a toast when every intent is approved and when a proof run ends. /lastro-board opens the pane. It decides nothing and works only in Claude Code.
- After: The lastro-board mod for Claude Code (plugins/lastro-board) reads .lastro/ once a second when the session starts in a repository with a Lastro workspace: config, the current proposal, the use cases and the plugin's progress.jsonl. It opens a pane with the review (each decision answered or not, each intent with its approvals out of the policy's count and the proofs it replaces) and the proofs (○ pending, … running, ✓ proved, ≈ evidenced, ✗ violated with its counterexample, ! weak or vacuous, and the beyond-proof intents), updating each proof as the run under way reports it. Opening a proof shows its readable notation below its verdict and counterexample, while the list keeps one line per proof. It shows a one-line summary above the prompt and in the status line, and a toast when every intent is approved and when a proof run ends. /lastro-board opens the pane. It decides nothing and works only in Claude Code.
- **P-010.I-13** `approved` In the Lastro pane in Claude Code, opening a proof shows its notation below its verdict and counterexample; the board keeps one line per proof.
- Gains: P-010.PF-16

### ✏️ UC-030 Run the pipeline from a CLI (modify)

- Before: The CLIs (lastro in TypeScript and .NET, lastro-go in Go) run init --model model.json [--approvals N], propose <prose-file> [--section <heading>] [--as <submitter>], status [<proposal>], review <proposal> --as <name> approve|approve-all|amend|reject|answer|comment|resolve, derive <proposal>, prove <proposal>, feedback <proposal>, apply <proposal> and regress. Each prints one JSON object and keeps state in a workspace directory (default .lastro, --dir to change): config.json (models, subjects and the review block), usecases/, proposals/ with each proposal's receipt, and llm/. init --approvals writes review.approvals. Exit codes: 0 ok, 1 not ok (review pending, contradictions, failing proofs or regressions, apply refused), 2 usage or error, 3 an LLM answer is needed. derive refuses while review is pending and, on contradictions, writes the returned decisions into the proposal.
- After: The CLIs (lastro in TypeScript and .NET, lastro-go in Go) run init --model model.json [--approvals N], propose <prose-file> [--section <heading>] [--as <submitter>], status [<proposal>], review <proposal> --as <name> approve|approve-all|amend|reject|answer|comment|resolve, derive <proposal>, prove <proposal>, feedback <proposal>, apply <proposal>, regress and show <proof-id> [--json], which prints one proof's readable notation from the open proposal or from .lastro/proof/ (with --json, the text and the map from each line to its quote). Each prints one JSON object and keeps state in a workspace directory (default .lastro, --dir to change): config.json (models, subjects and the review block), usecases/, proposals/ with each proposal's receipt, and llm/. init --approvals writes review.approvals. Exit codes: 0 ok, 1 not ok (review pending, contradictions, failing proofs or regressions, apply refused), 2 usage or error, 3 an LLM answer is needed. derive refuses while review is pending and, on contradictions, writes the returned decisions into the proposal.
- **P-010.I-14** `approved` lastro show <proof-id> prints one proof's notation, from the open proposal or from .lastro/proof/, and --json returns the text with the map from each line to its quote.
- Gains: P-010.PF-17

## Proofs

- **P-010.PF-01** ✅ proved — Every clause starts with its header, has a when block exactly when it has requires, then an ensures block, with one line per top-level condition. (P-010.I-01, notation_layout/notation_layout)

  ```
  proof P-010.PF-01 on notation_layout
  ensures
    -- "renders a clause as `proof <id> on <model>`"
    output.header
    -- "a `when` block with its requires (left out when there is none)"
    and (output.whenLine exactly when input.hasRequires)
    -- "an `ensures` block"
    and output.ensuresLine
    -- "each top-level `and` split into one condition per line"
    and output "condition lines" = (if input.hasRequires then input "top-level parts of requires" else 0) + input "top-level parts of ensures"
  ```

- **P-010.PF-02** ✅ proved — A scenario prints given, then one line per input field, then expect with its expression. (P-010.I-02, notation_scenario/notation_scenario)

  ```
  proof P-010.PF-02 on notation_scenario
  ensures
    -- "A scenario renders as `given`"
    output.givenLine
    -- "with each field of its input on its own line"
    and output "field lines" = input "input fields"
    -- "then `expect` with its expression"
    and output.expectLine
  ```

- **P-010.PF-03** ✅ proved — Every LSL operator, a def call, an input and an output print in the form the intent lists. (P-010.I-03, notation_operator/notation_operator)

  ```
  proof P-010.PF-03 on notation_operator
  ensures
    -- "Operators print as and"
    (input.op = "and" implies output.form = "and")
    -- "or"
    and (input.op = "or" implies output.form = "or")
    -- "not"
    and (input.op = "not" implies output.form = "not")
    -- "if … then … else …"
    and (input.op = "ite" implies output.form = "if then else")
    -- "implies"
    and (input.op = "implies" implies output.form = "implies")
    -- "exactly when (iff)"
    and (input.op = "iff" implies output.form = "exactly when")
    -- "="
    and (input.op = "eq" implies output.form = "=")
    -- "!="
    and (input.op = "neq" implies output.form = "!=")
    -- "<"
    and (input.op = "lt" implies output.form = "<")
    -- "<="
    and (input.op = "le" implies output.form = "<=")
    -- ">"
    and (input.op = "gt" implies output.form = ">")
    -- ">="
    and (input.op = "ge" implies output.form = ">=")
    -- "+"
    and (input.op = "add" implies output.form = "+")
    -- "-"
    and (input.op = "sub" implies output.form = "-")
    -- "*"
    and (input.op = "mul" implies output.form = "*")
    -- "is one of {…} (in)"
    and (input.op = "in" implies output.form = "is one of")
    -- "a def call as name(args)"
    and (input.op = "call" implies output.form = "name(args)")
    -- "inputs print as input.<name>"
    and (input.op = "input" implies output.form = "input.<name>")
    -- "outputs as output.<name>"
    and (input.op = "output" implies output.form = "output.<name>")
  ```

- **P-010.PF-04** ✅ proved — A label prints in place of the name exactly when the model gives one, and the plan hash and the verdict stay the same. (P-010.I-04, label_effect/label_effect)

  ```
  proof P-010.PF-04 on label_effect
  ensures
    -- "the notation prints the label (input "highest existing number") instead of the name"
    (output.printsLabel exactly when input.labeled)
    -- "Labels never change a domain, a verdict or a proof's hash"
    and output.sameHash
    -- "Labels never change a domain, a verdict or a proof's hash"
    and output.sameVerdict
  ```

- **P-010.PF-05** 🟡 evidenced — The derive prompt, which shows existing proofs, writes them in the symbol notation, not the readable one. (P-010.I-05, prompt_notation/prompt_notation)

  ```
  proof P-010.PF-05 on prompt_notation
  -- "show keeps the one-line symbol notation used in LLM prompts"
  given
    input.step = "derive"
  expect
    not output.readable
  ```

- **P-010.PF-06** 🟡 evidenced — lastro-go show prints a labeled, quoted proof byte for byte as the TypeScript CLI does. (P-010.I-06, sdk_parity/sdk_parity)

  ```
  proof P-010.PF-06 on sdk_parity
  -- "The TypeScript, Go and .NET SDKs render the same proof to the same text byte for byte"
  given
    input.cli = "go"
  expect
    output.same
  ```

- **P-010.PF-07** 🟡 evidenced — The .NET lastro show prints a labeled, quoted proof byte for byte as the TypeScript CLI does. (P-010.I-06, sdk_parity/sdk_parity)

  ```
  proof P-010.PF-07 on sdk_parity
  -- "The TypeScript, Go and .NET SDKs render the same proof to the same text byte for byte"
  given
    input.cli = "dotnet"
  expect
    output.same
  ```

- **P-010.PF-08** ✅ proved — When derive's answer has quotes, it is accepted exactly when there is one per condition and each is found verbatim in the intent's text, and the accepted quotes are kept. (P-010.I-07, because_check/because_check)

  ```
  proof P-010.PF-08 on because_check
  when
    -- "When deriving a proposal's proofs"
    input.source = "intent"
    -- "the derive step writes `because`"
    and input.quote != "none"
  ensures
    -- "A quote that is not found verbatim in that text rejects the derivation like any other invalid answer"
    (output.accepted exactly when input.quote = "verbatim" and input "quotes per condition" = "exact")
    -- "a quote from the intent's text"
    and (output.accepted implies output.quotesKept)
  ```

- **P-010.PF-09** ✅ proved — When derive --usecases' answer has quotes, it is accepted exactly when there is one per condition and each is found verbatim in the use case's description, and the accepted quotes are kept. (P-010.I-08, because_check/because_check)

  ```
  proof P-010.PF-09 on because_check
  when
    -- "lastro derive --usecases"
    input.source = "usecase"
    -- "writes the same `because` quotes"
    and input.quote != "none"
  ensures
    -- "rejects the answer when a quote is not found verbatim in it"
    (output.accepted exactly when input.quote = "verbatim" and input "quotes per condition" = "exact")
    -- "taken from the feature's description"
    and (output.accepted implies output.quotesKept)
  ```

- **P-010.PF-10** ✅ proved — With quotes, every condition line of a clause has one comment line. (P-010.I-09, notation_layout/notation_layout)

  ```
  proof P-010.PF-10 on notation_layout
  when
    -- "The notation prints each condition's quote"
    input.quoted
  ensures
    -- "as a comment line above it (-- "...")"
    output "comment lines" = output "condition lines"
  ```

- **P-010.PF-11** ✅ proved — A clause without quotes prints no comment line. (P-010.I-09, notation_layout/notation_layout)

  ```
  proof P-010.PF-11 on notation_layout
  when
    -- "proofs derived before this change, which have no quotes"
    not input.quoted
  ensures
    -- "render without comments"
    output "comment lines" = 0
  ```

- **P-010.PF-12** ✅ proved — A quoted scenario prints its quote as a comment line right above given. (P-010.I-09, notation_scenario/notation_scenario)

  ```
  proof P-010.PF-12 on notation_scenario
  when
    -- "The notation prints each condition's quote"
    input.quoted
  ensures
    -- "as a comment line above it (-- "...")"
    output.commentAboveGiven
  ```

- **P-010.PF-13** ✅ proved — The review app highlights a condition's quote in the intent's text exactly when the quote is there, however the text is spaced. (P-010.I-10, review_quote/review_quote)

  ```
  proof P-010.PF-13 on review_quote
  ensures
    -- "hovering or focusing a condition highlights its quote in the intent's text"
    output.highlighted exactly when input "the quote is in the intent's text"
  ```

- **P-010.PF-14** ✅ proved — For a clause or a scenario, the receipt prints the proof's notation in a code block and no symbol statement. (P-010.I-11, receipt_notation/receipt_notation)

  ```
  proof P-010.PF-14 on receipt_notation
  ensures
    -- "prints each proof's formal statement in the readable notation inside a code block"
    output.codeBlock
    -- "instead of the one-line symbol statement"
    and not output.symbolLine
  ```

- **P-010.PF-15** ✅ proved — The plugin's review shows the notation of a replaced proof exactly when the intent replaces one, and of the derived proofs exactly when they are derived. (P-010.I-12, plugin_review_notation/plugin_review_notation)

  ```
  proof P-010.PF-15 on plugin_review_notation
  ensures
    -- "shows the notation for the proofs an intent replaces"
    (output.showsReplaced exactly when input "the intent replaces a proof")
    -- "after derivation, for the proofs derived from the approved intents"
    and (output.showsDerived exactly when input "the proofs are derived")
  ```

- **P-010.PF-16** ✅ proved — The board carries a proof's notation exactly when the plugin wrote it for the current proposal, and keeps one row per proof. (P-010.I-13, board_notation/board_notation)

  ```
  proof P-010.PF-16 on board_notation
  ensures
    -- "opening a proof shows its notation"
    (output.opensNotation exactly when input "the plugin wrote the notation" and input "for the current proposal")
    -- "the board keeps one line per proof"
    and output.oneRowPerProof
  ```

- **P-010.PF-17** ✅ proved — For a proof in .lastro/proof/ or in a proposal, show exits 0 with the notation, and adds the line-to-quote map exactly with --json; an unknown id exits 1. (P-010.I-14, show_command/show_command)

  ```
  proof P-010.PF-17 on show_command
  ensures
    -- "lastro show <proof-id> prints one proof's notation"
    (output "exit code" = 0 exactly when input.where != "missing")
    -- "lastro show <proof-id> prints one proof's notation"
    and (input.where = "missing" implies output "exit code" = 1)
    -- "from the open proposal or from .lastro/proof/, and --json returns the text with the map from each line to its quote"
    and (input.where != "missing" implies output.printsNotation and (output.hasLines exactly when input.json))
  ```

- **P-010.PF-18** 🟡 evidenced — The reading-proofs page is in the docs and its examples are what the SDK renders. (P-010.I-15, docs_notation/docs_notation)

  ```
  proof P-010.PF-18 on docs_notation
  -- "The docs gain a page on reading the notation, with the operators table, whose examples run through the SDKs"
  given
    input.page = "concepts/notation"
  expect
    output.listed and output.examplesMatch
  ```

- **P-010.PF-19** ✅ proved — No prompt carries the readable notation, and a prompt asks for quotes exactly when it is a derive step. (P-010.I-16, prompt_notation/prompt_notation)

  ```
  proof P-010.PF-19 on prompt_notation
  ensures
    -- "The prompts sent to the LLM keep the one-line symbol notation"
    not output.readable
    -- "the only prompt change is derive asking for the quotes"
    and (output.asksQuotes exactly when input.step != "extract")
  ```

- **P-010.PF-20** 🟡 evidenced — Every SDK reads, proves and hashes the proof's LSL; a label changes nothing the engines see. (P-010.I-05, label_effect/label_effect)

  ```
  proof P-010.PF-20 on label_effect
  -- "LSL remains the only format the engines read, prove, hash and store"
  given
    input.labeled = true
    input.where = "input"
  expect
    output.sameHash and output.sameVerdict
  ```


## Regression

162 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Decisions

- **D1** Should the proofs already in .lastro/proof/ get their quotes now, or only proofs derived from now on? → Backfill once (Iury Krieger)

## Not promised

- The Rust prover does not render the notation; it only reads LSL.
- The notation cannot be edited or parsed back into a proof.
- Labels and quotes do not make a proof stronger: the verdict still comes only from LSL.
- No Dogwood or Cedar policies are produced or accepted.

