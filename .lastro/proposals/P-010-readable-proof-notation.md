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
