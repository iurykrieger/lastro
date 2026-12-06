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

- **P-010.PF-06** 🟡 evidenced — lastro-go show prints a labeled, quoted proof byte for byte as the TypeScript CLI does. (P-010.I-06, notation_parity/notation_parity)

  ```
  proof P-010.PF-06 on notation_parity
  -- "The TypeScript, Go and .NET SDKs render the same proof to the same text byte for byte"
  given
    input.cli = "go"
  expect
    output.same
  ```

- **P-010.PF-07** 🟡 evidenced — The .NET lastro show prints a labeled, quoted proof byte for byte as the TypeScript CLI does. (P-010.I-06, notation_parity/notation_parity)

  ```
  proof P-010.PF-07 on notation_parity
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

## Formal coverage

13 intent(s) proved formally, 3 evidenced, 0 beyond proof.

- P-010.I-05 evidenced: P-010.PF-05: a scenario: empirical evidence; P-010.PF-20: a scenario: empirical evidence
- P-010.I-06 evidenced: P-010.PF-06: a scenario: empirical evidence; P-010.PF-07: a scenario: empirical evidence
- P-010.I-15 evidenced: P-010.PF-18: a scenario: empirical evidence

## Snapshots

- after examples `docs/P-010/UC-011/I-04/after/examples-domain_kinds.json` sha256:34472ac394855c72264f1b9d4caa82372c24ad43c82b68ff0bf14a50933d8930
- after examples `docs/P-010/UC-011/I-04/after/examples-label_effect.json` sha256:2b178bca9f78816eaf30e4fbfde32d5ba3aeb4953739c98bfa4fbc8a9d28bf25
- after contract `docs/P-010/UC-011/I-04/after/model-domain_kinds.json` sha256:18d3fdf8496f1ff3c338c72db3c9fd466b9e9ab496288fffcaa09079b2163927
- after contract `docs/P-010/UC-011/I-04/after/model-label_effect.json` sha256:efc2106daa2e71e001c5f8c623da980c86a78d512e1cbad2c0f8f5a93ce9769e
- before examples `docs/P-010/UC-011/I-04/before/examples-domain_kinds.json` sha256:91d17175bd3f8767466ffd92024c7bbb01087c46bb2601a0cad2f5b75e161e2e
- before contract `docs/P-010/UC-011/I-04/before/model-domain_kinds.json` sha256:18d3fdf8496f1ff3c338c72db3c9fd466b9e9ab496288fffcaa09079b2163927
- after examples `docs/P-010/UC-012/I-05/after/examples-label_effect.json` sha256:47b36cf6835306c8e71201c9ba3dd409ee79fdac658b376ee9eef11002a4cfb2
- after examples `docs/P-010/UC-012/I-05/after/examples-lsl_eval.json` sha256:67af1996558da100546db4d0552d3be6150a9f917ec810ce47a394fe72e1e191
- after examples `docs/P-010/UC-012/I-05/after/examples-prompt_notation.json` sha256:0de27a497759b52364abdaea6d4ee8b8f70a822131acbb7d243358f58e21f031
- after contract `docs/P-010/UC-012/I-05/after/model-label_effect.json` sha256:efc2106daa2e71e001c5f8c623da980c86a78d512e1cbad2c0f8f5a93ce9769e
- after contract `docs/P-010/UC-012/I-05/after/model-lsl_eval.json` sha256:ed00056c077ea583e552c2a34f68243f0e0694bb2da709ddf3fa11ae3de21406
- after contract `docs/P-010/UC-012/I-05/after/model-prompt_notation.json` sha256:55e63d4ec7ab65d8d7196e69024d6961ff12cc9a2e1766da0ef5e34da236d5f9
- before examples `docs/P-010/UC-012/I-05/before/examples-lsl_eval.json` sha256:4de7154557d3802863aa950fbe3d20805027d909666193e4d12cb7fa8db6fe16
- before contract `docs/P-010/UC-012/I-05/before/model-lsl_eval.json` sha256:ed00056c077ea583e552c2a34f68243f0e0694bb2da709ddf3fa11ae3de21406
- after examples `docs/P-010/UC-013/I-07/after/examples-because_check.json` sha256:d81fea72dd69f0e9ea4bd021f93bb40a690f0d57e6ef99fa1b9c7b3d3ec254af
- after examples `docs/P-010/UC-013/I-07/after/examples-prompt_notation.json` sha256:a5682ffd525b9d8ce8165e38ff3ed9f9394139b78582f31db178b97308ab0962
- after examples `docs/P-010/UC-013/I-07/after/examples-supersedes.json` sha256:b755b0f39875126ef5bcd9b85c6a7303ab3cf662cd8408aa03ae13815ae49b08
- after contract `docs/P-010/UC-013/I-07/after/model-because_check.json` sha256:3b98ffc327c53becc50d7d59009f750b3be75ba2a5f202ad97c846f1a4262c2c
- after contract `docs/P-010/UC-013/I-07/after/model-prompt_notation.json` sha256:55e63d4ec7ab65d8d7196e69024d6961ff12cc9a2e1766da0ef5e34da236d5f9
- after contract `docs/P-010/UC-013/I-07/after/model-supersedes.json` sha256:cfaf69deab351c511bdbc9e2543fe1336dd0190710ee2e0f6a0c8fe14e8875dd
- before examples `docs/P-010/UC-013/I-07/before/examples-supersedes.json` sha256:385cf0bcf6197646e977a7d23f948b802ad68bb62f42317b2058de4921162136
- before contract `docs/P-010/UC-013/I-07/before/model-supersedes.json` sha256:cfaf69deab351c511bdbc9e2543fe1336dd0190710ee2e0f6a0c8fe14e8875dd
- after examples `docs/P-010/UC-013/I-16/after/examples-because_check.json` sha256:d81fea72dd69f0e9ea4bd021f93bb40a690f0d57e6ef99fa1b9c7b3d3ec254af
- after examples `docs/P-010/UC-013/I-16/after/examples-prompt_notation.json` sha256:a5682ffd525b9d8ce8165e38ff3ed9f9394139b78582f31db178b97308ab0962
- after examples `docs/P-010/UC-013/I-16/after/examples-supersedes.json` sha256:b755b0f39875126ef5bcd9b85c6a7303ab3cf662cd8408aa03ae13815ae49b08
- after contract `docs/P-010/UC-013/I-16/after/model-because_check.json` sha256:3b98ffc327c53becc50d7d59009f750b3be75ba2a5f202ad97c846f1a4262c2c
- after contract `docs/P-010/UC-013/I-16/after/model-prompt_notation.json` sha256:55e63d4ec7ab65d8d7196e69024d6961ff12cc9a2e1766da0ef5e34da236d5f9
- after contract `docs/P-010/UC-013/I-16/after/model-supersedes.json` sha256:cfaf69deab351c511bdbc9e2543fe1336dd0190710ee2e0f6a0c8fe14e8875dd
- before examples `docs/P-010/UC-013/I-16/before/examples-supersedes.json` sha256:385cf0bcf6197646e977a7d23f948b802ad68bb62f42317b2058de4921162136
- before contract `docs/P-010/UC-013/I-16/before/model-supersedes.json` sha256:cfaf69deab351c511bdbc9e2543fe1336dd0190710ee2e0f6a0c8fe14e8875dd
- after examples `docs/P-010/UC-026/I-11/after/examples-receipt_notation.json` sha256:8f886debfe9a5d0949605362f84238ede2b2a4155071eddba724481f94676965
- after examples `docs/P-010/UC-026/I-11/after/examples-receipt_sections.json` sha256:06dc80f770c9695b90e25f0e1eeff72a20783b104e5826b8522413525e906400
- after contract `docs/P-010/UC-026/I-11/after/model-receipt_notation.json` sha256:d41f3e3c7029d8021435b5d832e52d8eb4090a42be33ef27f575e8d23cdb3017
- after contract `docs/P-010/UC-026/I-11/after/model-receipt_sections.json` sha256:1f69f9e9efa7a4dbf15339e3ef04f159036a4cf9a8390c1f709207a678339542
- before examples `docs/P-010/UC-026/I-11/before/examples-receipt_sections.json` sha256:5bbf7c96c0c6f19c0ea2a95f52d285f5a8b87d6c0badc1ef14b8456f39006d46
- before contract `docs/P-010/UC-026/I-11/before/model-receipt_sections.json` sha256:1f69f9e9efa7a4dbf15339e3ef04f159036a4cf9a8390c1f709207a678339542
- after examples `docs/P-010/UC-030/I-14/after/examples-cli_exits.json` sha256:5357e57b0e6277daabdcc24a75fd6e68acd8af1577977258209ce0362474b91f
- after examples `docs/P-010/UC-030/I-14/after/examples-show_command.json` sha256:9612ce371864d9386e140e07e63ed5597f20213eb1c32eebb50a4f07f7fdbf56
- after contract `docs/P-010/UC-030/I-14/after/model-cli_exits.json` sha256:89bf97cbbf9e229ec40456e4d22829578facad36bb47bb2c9ffd4721b6615d57
- after contract `docs/P-010/UC-030/I-14/after/model-show_command.json` sha256:913ec9192944a6764070a1baac8cc506b529b0d3393d6e4e42d11c1453880999
- before examples `docs/P-010/UC-030/I-14/before/examples-cli_exits.json` sha256:f40453d095a36e12479354815e7c939bd1446cea93c96465c49b3e1984dcd621
- before contract `docs/P-010/UC-030/I-14/before/model-cli_exits.json` sha256:89bf97cbbf9e229ec40456e4d22829578facad36bb47bb2c9ffd4721b6615d57
- after examples `docs/P-010/UC-035/I-06/after/examples-notation_parity.json` sha256:34a5b122b84b5371e02dc9d9c3ad839fdd3390e7512c4723ee1fe97ce4878f64
- after contract `docs/P-010/UC-035/I-06/after/model-notation_parity.json` sha256:f90b9c05f39f1776d96fdef57382def7a64ee2d91cff00db0826806a765ce942
- after examples `docs/P-010/UC-040/I-12/after/examples-came_back.json` sha256:5b01f53f8268311a1b087c311c39eb8700ebe7d4a64866de572e1eb806ee4d33
- after examples `docs/P-010/UC-040/I-12/after/examples-edit_gate.json` sha256:be32bdab600ef292389d632608a61fc50a677546a9e99212579b2b0dfe6411d4
- after examples `docs/P-010/UC-040/I-12/after/examples-plugin_review_notation.json` sha256:ab7b5fb79ba5aae8208372de12807062b9a368ff4a0dc4ba5251af89dd734ead
- after examples `docs/P-010/UC-040/I-12/after/examples-review_guard.json` sha256:75135bbfca5c65640ffc610ae6054ad1fb720bfccec415deb29b35f170e553bc
- after examples `docs/P-010/UC-040/I-12/after/examples-review_ui_open.json` sha256:2f05342b121fd37a7f790cd3788ae87e7f424d22406ab9083c57d513b33690c2
- after examples `docs/P-010/UC-040/I-12/after/examples-ui_reviewer.json` sha256:e859bd87eab91a2752a2e0c7323ab3c3a651d394a06bf8c82d89d1e556238c33
- after examples `docs/P-010/UC-040/I-12/after/examples-ui_tests.json` sha256:129fa52ff47d803801750bdc79dfd972c187c4217937d4e4efb73e5db622f01a
- after contract `docs/P-010/UC-040/I-12/after/model-came_back.json` sha256:db6ab658b6b11a5a45d961402a9206ce23b3389302060681382320e1732506f4
- after contract `docs/P-010/UC-040/I-12/after/model-edit_gate.json` sha256:bc3171cca261aaedd03644e57f3d9f788d2b4f230551b45fb62b1700462d9901
- after contract `docs/P-010/UC-040/I-12/after/model-plugin_review_notation.json` sha256:9368d8b84cc70eaf2e77fd20fddc0207e027ad18d81d6edfddf0e8dee53b3f49
- after contract `docs/P-010/UC-040/I-12/after/model-review_guard.json` sha256:7814070f052492a22c7040acba8a7b3f87950d33ff0110e8aa2135306bbaa7d1
- after contract `docs/P-010/UC-040/I-12/after/model-review_ui_open.json` sha256:22f35fc26ab1ce16dec00676e4f80c32140468bec56bbcba4f425946a270749f
- after contract `docs/P-010/UC-040/I-12/after/model-ui_reviewer.json` sha256:f2e11e349c12733b6a06e121812b1442b1471fa0948b4ddcb55206248dc318b9
- after contract `docs/P-010/UC-040/I-12/after/model-ui_tests.json` sha256:0460ce6173d3d27157c8b97efe2199d70c8c82729a56781ab0c9943f7d79d0cb
- before examples `docs/P-010/UC-040/I-12/before/examples-came_back.json` sha256:c6a89a597b6976235f47c566344be265f12d84b24f0639b2b46af8b2bdd32a52
- before examples `docs/P-010/UC-040/I-12/before/examples-edit_gate.json` sha256:9773d446eb569fa8bb9067bae4e72b3e6a0af155dc89947289b7f3914d890c40
- before examples `docs/P-010/UC-040/I-12/before/examples-review_guard.json` sha256:4eb69c890f63085b9d82cadac62222859bc21f4a1737485e268c6ada5b59535e
- before examples `docs/P-010/UC-040/I-12/before/examples-review_ui_open.json` sha256:8b663a6afcf498d92d08f2f0b68298a43dd11456af4af93632fdbbf5cdc61a71
- before examples `docs/P-010/UC-040/I-12/before/examples-ui_reviewer.json` sha256:57294e3133cc24471cd65bf664830ec6673f776d5117b0e55c116e09dfcf6b2f
- before examples `docs/P-010/UC-040/I-12/before/examples-ui_tests.json` sha256:c8426cf8ac4b31545d48f9fd18b956976b3e23ea50c3784fa08cb331ffa7f5b0
- before contract `docs/P-010/UC-040/I-12/before/model-came_back.json` sha256:db6ab658b6b11a5a45d961402a9206ce23b3389302060681382320e1732506f4
- before contract `docs/P-010/UC-040/I-12/before/model-edit_gate.json` sha256:bc3171cca261aaedd03644e57f3d9f788d2b4f230551b45fb62b1700462d9901
- before contract `docs/P-010/UC-040/I-12/before/model-review_guard.json` sha256:7814070f052492a22c7040acba8a7b3f87950d33ff0110e8aa2135306bbaa7d1
- before contract `docs/P-010/UC-040/I-12/before/model-review_ui_open.json` sha256:22f35fc26ab1ce16dec00676e4f80c32140468bec56bbcba4f425946a270749f
- before contract `docs/P-010/UC-040/I-12/before/model-ui_reviewer.json` sha256:f2e11e349c12733b6a06e121812b1442b1471fa0948b4ddcb55206248dc318b9
- before contract `docs/P-010/UC-040/I-12/before/model-ui_tests.json` sha256:0460ce6173d3d27157c8b97efe2199d70c8c82729a56781ab0c9943f7d79d0cb
- after examples `docs/P-010/UC-045/I-13/after/examples-board_notation.json` sha256:9aae6f88bfe68570b3037e57fb1b824b1041007d384468e701eb9ea9f2098567
- after contract `docs/P-010/UC-045/I-13/after/model-board_notation.json` sha256:aa469a1f1fdabe722e221fe122a974eb6cd4adc1fbed4938b7ac97d41c6dce8d
- after examples `docs/P-010/UC-054/I-08/after/examples-because_check.json` sha256:d81fea72dd69f0e9ea4bd021f93bb40a690f0d57e6ef99fa1b9c7b3d3ec254af
- after examples `docs/P-010/UC-054/I-08/after/examples-usecase_derive.json` sha256:0cac6fa2cb905f4031d40653fba40321edb62645daf01b744dd1846ec94779f9
- after examples `docs/P-010/UC-054/I-08/after/examples-usecase_prove.json` sha256:347c267e1485d9c6e09fba8e2d15129fbaba6e784da560cd9283a1ee121674e7
- after contract `docs/P-010/UC-054/I-08/after/model-because_check.json` sha256:3b98ffc327c53becc50d7d59009f750b3be75ba2a5f202ad97c846f1a4262c2c
- after contract `docs/P-010/UC-054/I-08/after/model-usecase_derive.json` sha256:6535a558f1a1ac01577f5cb50a4b0d4c3468859731b3dec067a1e9a9005e5f0c
- after contract `docs/P-010/UC-054/I-08/after/model-usecase_prove.json` sha256:51162912cd688ee1dde842147ada1893ea4812a7ee04bc9ee10e6391bce72cd1
- before examples `docs/P-010/UC-054/I-08/before/examples-usecase_derive.json` sha256:8d47f7a070afb2ed0d3cb0c8aa96f10bd54a69424259f9e0c5cae139fe694def
- before examples `docs/P-010/UC-054/I-08/before/examples-usecase_prove.json` sha256:d7ad964ce02f6d8da03f2049fc1058dfe951762c247fd117a3b83f821117a352
- before contract `docs/P-010/UC-054/I-08/before/model-usecase_derive.json` sha256:6535a558f1a1ac01577f5cb50a4b0d4c3468859731b3dec067a1e9a9005e5f0c
- before contract `docs/P-010/UC-054/I-08/before/model-usecase_prove.json` sha256:51162912cd688ee1dde842147ada1893ea4812a7ee04bc9ee10e6391bce72cd1
- after examples `docs/P-010/UC-077/I-01/after/examples-docs_notation.json` sha256:e72f15964dd9af4c5967f01dfeed2ea7f0bd5822d831130f62d78b672f7755ab
- after examples `docs/P-010/UC-077/I-01/after/examples-notation_layout.json` sha256:3bf081e6f28573933aa1678402d51eba84cdd8ef947d488f67a4652a2d5ed593
- after examples `docs/P-010/UC-077/I-01/after/examples-notation_operator.json` sha256:f640e9b0dddfffcad4af4a697da853aa8ec4a1b32038af01e65fa1fd0febf144
- after examples `docs/P-010/UC-077/I-01/after/examples-notation_scenario.json` sha256:a2a0f675da0aebdf99a0147c9fed4855c1845a3662105a2d7412e9c995b0082c
- after contract `docs/P-010/UC-077/I-01/after/model-docs_notation.json` sha256:603574fcb84a6cc8ceb56f37512457b03a913bf690cbe2ea887d604d02219189
- after contract `docs/P-010/UC-077/I-01/after/model-notation_layout.json` sha256:cad748e77446fdaa9edbff36f5376284b8f84e186502635e2f0de9e0c3afee1c
- after contract `docs/P-010/UC-077/I-01/after/model-notation_operator.json` sha256:a1641b89c2c26aaf195764c7f716e95c1b51ce6eb76d973c71eef010957c8994
- after contract `docs/P-010/UC-077/I-01/after/model-notation_scenario.json` sha256:a77cc324a0805a644bb9dd791a61b26af4d00a694aa54dbb7be6802938a88a21
- after examples `docs/P-010/UC-077/I-02/after/examples-docs_notation.json` sha256:e72f15964dd9af4c5967f01dfeed2ea7f0bd5822d831130f62d78b672f7755ab
- after examples `docs/P-010/UC-077/I-02/after/examples-notation_layout.json` sha256:3bf081e6f28573933aa1678402d51eba84cdd8ef947d488f67a4652a2d5ed593
- after examples `docs/P-010/UC-077/I-02/after/examples-notation_operator.json` sha256:f640e9b0dddfffcad4af4a697da853aa8ec4a1b32038af01e65fa1fd0febf144
- after examples `docs/P-010/UC-077/I-02/after/examples-notation_scenario.json` sha256:a2a0f675da0aebdf99a0147c9fed4855c1845a3662105a2d7412e9c995b0082c
- after contract `docs/P-010/UC-077/I-02/after/model-docs_notation.json` sha256:603574fcb84a6cc8ceb56f37512457b03a913bf690cbe2ea887d604d02219189
- after contract `docs/P-010/UC-077/I-02/after/model-notation_layout.json` sha256:cad748e77446fdaa9edbff36f5376284b8f84e186502635e2f0de9e0c3afee1c
- after contract `docs/P-010/UC-077/I-02/after/model-notation_operator.json` sha256:a1641b89c2c26aaf195764c7f716e95c1b51ce6eb76d973c71eef010957c8994
- after contract `docs/P-010/UC-077/I-02/after/model-notation_scenario.json` sha256:a77cc324a0805a644bb9dd791a61b26af4d00a694aa54dbb7be6802938a88a21
- after examples `docs/P-010/UC-077/I-03/after/examples-docs_notation.json` sha256:e72f15964dd9af4c5967f01dfeed2ea7f0bd5822d831130f62d78b672f7755ab
- after examples `docs/P-010/UC-077/I-03/after/examples-notation_layout.json` sha256:3bf081e6f28573933aa1678402d51eba84cdd8ef947d488f67a4652a2d5ed593
- after examples `docs/P-010/UC-077/I-03/after/examples-notation_operator.json` sha256:f640e9b0dddfffcad4af4a697da853aa8ec4a1b32038af01e65fa1fd0febf144
- after examples `docs/P-010/UC-077/I-03/after/examples-notation_scenario.json` sha256:a2a0f675da0aebdf99a0147c9fed4855c1845a3662105a2d7412e9c995b0082c
- after contract `docs/P-010/UC-077/I-03/after/model-docs_notation.json` sha256:603574fcb84a6cc8ceb56f37512457b03a913bf690cbe2ea887d604d02219189
- after contract `docs/P-010/UC-077/I-03/after/model-notation_layout.json` sha256:cad748e77446fdaa9edbff36f5376284b8f84e186502635e2f0de9e0c3afee1c
- after contract `docs/P-010/UC-077/I-03/after/model-notation_operator.json` sha256:a1641b89c2c26aaf195764c7f716e95c1b51ce6eb76d973c71eef010957c8994
- after contract `docs/P-010/UC-077/I-03/after/model-notation_scenario.json` sha256:a77cc324a0805a644bb9dd791a61b26af4d00a694aa54dbb7be6802938a88a21
- after examples `docs/P-010/UC-077/I-09/after/examples-docs_notation.json` sha256:e72f15964dd9af4c5967f01dfeed2ea7f0bd5822d831130f62d78b672f7755ab
- after examples `docs/P-010/UC-077/I-09/after/examples-notation_layout.json` sha256:3bf081e6f28573933aa1678402d51eba84cdd8ef947d488f67a4652a2d5ed593
- after examples `docs/P-010/UC-077/I-09/after/examples-notation_operator.json` sha256:f640e9b0dddfffcad4af4a697da853aa8ec4a1b32038af01e65fa1fd0febf144
- after examples `docs/P-010/UC-077/I-09/after/examples-notation_scenario.json` sha256:a2a0f675da0aebdf99a0147c9fed4855c1845a3662105a2d7412e9c995b0082c
- after contract `docs/P-010/UC-077/I-09/after/model-docs_notation.json` sha256:603574fcb84a6cc8ceb56f37512457b03a913bf690cbe2ea887d604d02219189
- after contract `docs/P-010/UC-077/I-09/after/model-notation_layout.json` sha256:cad748e77446fdaa9edbff36f5376284b8f84e186502635e2f0de9e0c3afee1c
- after contract `docs/P-010/UC-077/I-09/after/model-notation_operator.json` sha256:a1641b89c2c26aaf195764c7f716e95c1b51ce6eb76d973c71eef010957c8994
- after contract `docs/P-010/UC-077/I-09/after/model-notation_scenario.json` sha256:a77cc324a0805a644bb9dd791a61b26af4d00a694aa54dbb7be6802938a88a21
- after examples `docs/P-010/UC-077/I-15/after/examples-docs_notation.json` sha256:e72f15964dd9af4c5967f01dfeed2ea7f0bd5822d831130f62d78b672f7755ab
- after examples `docs/P-010/UC-077/I-15/after/examples-notation_layout.json` sha256:3bf081e6f28573933aa1678402d51eba84cdd8ef947d488f67a4652a2d5ed593
- after examples `docs/P-010/UC-077/I-15/after/examples-notation_operator.json` sha256:f640e9b0dddfffcad4af4a697da853aa8ec4a1b32038af01e65fa1fd0febf144
- after examples `docs/P-010/UC-077/I-15/after/examples-notation_scenario.json` sha256:a2a0f675da0aebdf99a0147c9fed4855c1845a3662105a2d7412e9c995b0082c
- after contract `docs/P-010/UC-077/I-15/after/model-docs_notation.json` sha256:603574fcb84a6cc8ceb56f37512457b03a913bf690cbe2ea887d604d02219189
- after contract `docs/P-010/UC-077/I-15/after/model-notation_layout.json` sha256:cad748e77446fdaa9edbff36f5376284b8f84e186502635e2f0de9e0c3afee1c
- after contract `docs/P-010/UC-077/I-15/after/model-notation_operator.json` sha256:a1641b89c2c26aaf195764c7f716e95c1b51ce6eb76d973c71eef010957c8994
- after contract `docs/P-010/UC-077/I-15/after/model-notation_scenario.json` sha256:a77cc324a0805a644bb9dd791a61b26af4d00a694aa54dbb7be6802938a88a21
- after examples `docs/P-010/UC-078/I-10/after/examples-review_quote.json` sha256:d827afc95a0b20938cf7afd875d7409bcb0ddd88720b30574b158c8a980f07ca
- after contract `docs/P-010/UC-078/I-10/after/model-review_quote.json` sha256:70d412664d942641a0067213131fdfa5a0255734160ccb1437a51ecf1499c67d
- P-010.I-04 UC-011 examples examples-domain_kinds.json: 0 row(s) changed
- P-010.I-04 UC-011 contract model-domain_kinds.json: 0 field change(s)
- P-010.I-05 UC-012 examples examples-lsl_eval.json: 0 row(s) changed
- P-010.I-05 UC-012 contract model-lsl_eval.json: 0 field change(s)
- P-010.I-07 UC-013 examples examples-supersedes.json: 0 row(s) changed
- P-010.I-07 UC-013 contract model-supersedes.json: 0 field change(s)
- P-010.I-16 UC-013 examples examples-supersedes.json: 0 row(s) changed
- P-010.I-16 UC-013 contract model-supersedes.json: 0 field change(s)
- P-010.I-11 UC-026 examples examples-receipt_sections.json: 0 row(s) changed
- P-010.I-11 UC-026 contract model-receipt_sections.json: 0 field change(s)
- P-010.I-14 UC-030 examples examples-cli_exits.json: 0 row(s) changed
- P-010.I-14 UC-030 contract model-cli_exits.json: 0 field change(s)
- P-010.I-12 UC-040 examples examples-came_back.json: 0 row(s) changed
- P-010.I-12 UC-040 examples examples-edit_gate.json: 0 row(s) changed
- P-010.I-12 UC-040 examples examples-review_guard.json: 0 row(s) changed
- P-010.I-12 UC-040 examples examples-review_ui_open.json: 0 row(s) changed
- P-010.I-12 UC-040 examples examples-ui_reviewer.json: 0 row(s) changed
- P-010.I-12 UC-040 examples examples-ui_tests.json: 0 row(s) changed
- P-010.I-12 UC-040 contract model-came_back.json: 0 field change(s)
- P-010.I-12 UC-040 contract model-edit_gate.json: 0 field change(s)
- P-010.I-12 UC-040 contract model-review_guard.json: 0 field change(s)
- P-010.I-12 UC-040 contract model-review_ui_open.json: 0 field change(s)
- P-010.I-12 UC-040 contract model-ui_reviewer.json: 0 field change(s)
- P-010.I-12 UC-040 contract model-ui_tests.json: 0 field change(s)
- P-010.I-08 UC-054 examples examples-usecase_derive.json: 0 row(s) changed
- P-010.I-08 UC-054 examples examples-usecase_prove.json: 0 row(s) changed
- P-010.I-08 UC-054 contract model-usecase_derive.json: 0 field change(s)
- P-010.I-08 UC-054 contract model-usecase_prove.json: 0 field change(s)

## Decisions

- **D1** Should the proofs already in .lastro/proof/ get their quotes now, or only proofs derived from now on? → Backfill once (Iury Krieger)

## Not promised

- The Rust prover does not render the notation; it only reads LSL.
- The notation cannot be edited or parsed back into a proof.
- Labels and quotes do not make a proof stronger: the verdict still comes only from LSL.
- No Dogwood or Cedar policies are produced or accepted.

