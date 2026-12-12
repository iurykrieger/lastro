# Show every proof as a readable rule next to the words it came from

A reviewer approves intents in prose, and Lastro then derives the proofs that will judge the code. Today the reviewer
sees each proof only as its LSL JSON or as a one-line string of symbols (`(out.next > in.a) ∧ (out.next > in.b)`),
with no link back to the sentence it checks. The reviewer cannot tell, without reading JSON, whether the rule Lastro
will check is the rule they asked for. Lastro therefore shows every proof in a readable text notation, inspired by
the keyword style of policy languages such as Cedar and Dogwood, with each condition next to the words of the intent
it comes from. LSL stays the only format the engines read, prove, hash and store: the notation is a view of it,
generated deterministically, and it is never parsed back.

## The notation

`renderProof(proof, model)` renders one proof as text. A clause opens with `proof <id> on <model>`, then a `when` block
with its requires (omitted when there is none) and an `ensures` block. A scenario renders as `given` with the
input's fields one per line and `expect` with its expression. Every top-level `and` of a block is split into one
condition per line; nested expressions stay on their line, in parentheses only where precedence needs them.
Operators are words or ASCII signs a reader knows: `and`, `or`, `not`, `if … then … else …`, `implies`,
`exactly when` (for iff), `=`, `!=`, `<`, `<=`, `>`, `>=`, `+`, `-`, `*`, `is one of {…}` (for in), and a call of a
def prints as `name(args)`. Inputs print as `input.<name>` and outputs as `output.<name>`; when the model gives an
input or output a `label`, the label prints instead, as `input "highest existing number"`. Labels are optional and
display-only: they never change a domain, a verdict or a proof's hash, and models without labels render as before.
The same proof always renders to the same text, byte for byte, in the TypeScript, Go and .NET SDKs; their
cross-check tests compare the notation for every proof in this repository.

## Each condition next to its words

When Lastro derives proofs, the derive step also writes, for each condition line of a clause (each top-level part of
requires and ensures) and for a scenario as a whole, `because`: a quote from the intent's text or, for proofs
derived from established features, from the feature's description. Lastro checks that each quote occurs in that
text verbatim, as it checks the quotes of intents in the prose, and rejects the derivation when one does not, as it
rejects any other invalid answer. The
notation prints each quote as a comment above its condition (`-- "above every existing and reserved number"`).
Proofs derived before this change have no quotes and render without comments.

## Where the notation shows

- The review app shows each proof in the notation, under the intent it checks; hovering or focusing a condition
  highlights its quote in the intent's text, and a toggle shows the raw LSL JSON instead.
- The receipt prints each proof's formal statement in the notation, in a code block, instead of the symbol line.
- The plugin's review in the chat shows the notation for the proofs an intent replaces and for the proofs derived
  after approval.
- The Lastro pane in Claude Code shows the notation when the reviewer opens a proof, below its verdict and
  counterexample; the board keeps one line per proof.
- `lastro show <proof-id>` prints one proof's notation (from the open proposal or from .lastro/proof/), and
  `--json` returns the text with the line-to-quote map.
- The docs gain a page on reading the notation, with the operators table, and their examples run through the SDKs.

The prompts sent to the LLM keep the current symbol line, so this change does not alter extraction or derivation
beyond asking derive for the quotes.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-read-proofs-as-rules` (approved): renderProof(proof, model) renders a clause as `proof <id> on <model>`, a `when` block with its requires (left out when there is none) and an `ensures` block, each top-level `and` split into one condition per line and nested expressions kept on their line, in parentheses only where precedence needs them.
- **I-02** add `F-read-proofs-as-rules` (approved): A scenario renders as `given` with each field of its input on its own line, then `expect` with its expression.
- **I-03** add `F-read-proofs-as-rules` (approved): Operators print as and, or, not, if … then … else …, implies, exactly when (iff), =, !=, <, <=, >, >=, +, -, *, is one of {…} (in), and a def call as name(args); inputs print as input.<name> and outputs as output.<name>.
- **I-04** modify `F-declare-proof-model` (approved): An input or output of a model may have an optional label; the notation prints the label (input "highest existing number") instead of the name. Labels never change a domain, a verdict or a proof's hash, and a model without labels renders as before.
- **I-05** modify `F-write-specs-in-lsl` (approved): LSL remains the only format the engines read, prove, hash and store; the readable notation is generated from it deterministically and is never parsed back into LSL. show keeps the one-line symbol notation used in LLM prompts.
- **I-06** modify `F-use-sdk-in-typescript-dotnet-go` (approved): The TypeScript, Go and .NET SDKs render the same proof to the same text byte for byte, and their cross-check tests compare the notation for every proof in this repository.
- **I-07** modify `F-derive-proof-plan` (approved): When deriving a proposal's proofs, the derive step writes `because` for each top-level condition of a clause's requires and ensures, and for a scenario as a whole: a quote from the intent's text. A quote that is not found verbatim in that text rejects the derivation like any other invalid answer.
- **I-08** modify `F-derive-proofs-from-use-cases` (approved): lastro derive --usecases writes the same `because` quotes, taken from the feature's description, and rejects the answer when a quote is not found verbatim in it.
- **I-09** add `F-read-proofs-as-rules` (approved): The notation prints each condition's quote as a comment line above it (-- "..."); proofs derived before this change, which have no quotes, render without comments.
- **I-10** add `F-see-proofs-next-to-their-words` (approved): The review app shows each proof in the notation under the intent it checks; hovering or focusing a condition highlights its quote in the intent's text, and a toggle shows the raw LSL JSON instead.
- **I-11** modify `F-render-receipt` (approved): The receipt prints each proof's formal statement in the readable notation inside a code block, instead of the one-line symbol statement.
- **I-12** modify `F-review-intents-like-a-pull-request` (approved): The plugin's review rendered in the chat shows the notation for the proofs an intent replaces and, after derivation, for the proofs derived from the approved intents.
- **I-13** modify `F-show-live-board-in-claude-code` (approved): In the Lastro pane in Claude Code, opening a proof shows its notation below its verdict and counterexample; the board keeps one line per proof.
- **I-14** modify `F-run-pipeline-from-cli` (approved): lastro show <proof-id> prints one proof's notation, from the open proposal or from .lastro/proof/, and --json returns the text with the map from each line to its quote.
- **I-15** add `F-read-proofs-as-rules` (approved): The docs gain a page on reading the notation, with the operators table, whose examples run through the SDKs.
- **I-16** modify `F-derive-proof-plan` (approved): The prompts sent to the LLM keep the one-line symbol notation; the only prompt change is derive asking for the quotes.

## Applied

- add `F-read-proofs-as-rules`
- modify `F-declare-proof-model`
- modify `F-write-specs-in-lsl`
- modify `F-use-sdk-in-typescript-dotnet-go`
- modify `F-derive-proof-plan`
- modify `F-derive-proofs-from-use-cases`
- add `F-see-proofs-next-to-their-words`
- modify `F-render-receipt`
- modify `F-review-intents-like-a-pull-request`
- modify `F-show-live-board-in-claude-code`
- modify `F-run-pipeline-from-cli`

Proofs:

- `P-clause-layout.F-read-proofs-as-rules`
- `P-scenario-layout.F-read-proofs-as-rules`
- `P-operator-forms.F-read-proofs-as-rules`
- `P-labels-print-only.F-declare-proof-model`
- `P-prompts-keep-lsl-symbols.F-write-specs-in-lsl`
- `P-go-renders-the-same.F-use-sdk-in-typescript-dotnet-go`
- `P-dotnet-renders-the-same.F-use-sdk-in-typescript-dotnet-go`
- `P-derive-quotes-verbatim.F-derive-proof-plan`
- `P-usecase-quotes-verbatim.F-derive-proofs-from-use-cases`
- `P-quotes-as-comments.F-read-proofs-as-rules`
- `P-no-quotes-no-comments.F-read-proofs-as-rules`
- `P-scenario-quote-on-top.F-read-proofs-as-rules`
- `P-highlight-the-quote.F-see-proofs-next-to-their-words`
- `P-receipt-prints-notation.F-render-receipt`
- `P-chat-review-notation.F-review-intents-like-a-pull-request`
- `P-pane-opens-notation.F-show-live-board-in-claude-code`
- `P-show-prints-notation.F-run-pipeline-from-cli`
- `P-docs-page.F-read-proofs-as-rules`
- `P-only-derive-asks-quotes.F-derive-proof-plan`
- `P-lsl-stays-the-source.F-write-specs-in-lsl`
