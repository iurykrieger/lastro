# Lastro design (v0)

> **Lastro** is what backs something. A plan written in prose is non-deterministic and read by an AI. Lastro gives it
> a deterministic backing: intents a human reviewed, proofs derived from them, and a reproducible check against what
> the program actually does.

Direct inspiration: [PDD Kit (GitHub Next and Microsoft Research)](https://githubnext.com/projects/pdd-kit/).

## 1. What we take from PDD Kit

| PDD Kit idea | In Lastro |
|---|---|
| Human review moves from code up to **intent** | The reviewable artifact is the list of intents, not the code or the proof |
| Intent artifact with an **intent map** (each requirement tied to the user's words) | Every intent carries `source.quote` plus offsets into the original prose |
| **Decision cards**: one question, options with consequences, one recommended | Native `DecisionCard`; ambiguity becomes a question, never a silent guess |
| Formalizable parts become `requires/ensures` contracts; the rest becomes a tested informal spec | `Clause` (formal) and `Scenario` Given/When/Then (empirical) |
| External dependencies become uninterpreted functions with a trusted contract | The decision core receives external facts as **inputs**; each fact is an `Assumption` (trusted piece) |
| **Trust card**: you accept X; if it is wrong, Y breaks; checked by tests Z | `Assumption { youAccept, ifWrong, checkedBy[] }` |
| **Mutation check** against vibe verification | Every clause must reject at least one mutant, or it is reported as `weak` |
| Contradictions in the spec go back to the team as a decision | The consistency check emits a `DecisionCard` |
| **Receipt** in the PR | `renderReceipt()` in Markdown, with hashes and the Rust cross-check |
| Evidence labels: formal (proof) vs empirical (tests are evidence, not proof) | Every result carries `evidence: "formal" | "empirical" | "trusted" | "none"` |

## 2. Pipeline

1. **Extract** (non-deterministic). An `IntentExtractor` (a Claude adapter is included) reads the prose and returns
   intents with quotes, kind, proposed provability and open questions.
2. **Review** (human). Approve, reject, amend, answer decision cards. This is where "the AI misunderstood" is caught
   early. `approve()` then computes a **canonical hash** of the artifact; everything after is tied to it.
3. **Derive** (non-deterministic, but gated). A `ProofDeriver` turns approved intents into a `ProofPlan` written in
   **LSL** (Lastro Spec Language, a JSON AST that is never `eval`ed). `validatePlan()` checks deterministically that
   only approved intents are cited, every approved intent has an obligation or a beyond-proof reason, and every
   expression uses only model variables.
4. **Verify** (deterministic). The plan is checked against the program's **definitive output**: a function of the
   program (`subject`) and/or recorded production traces. Two engines run it: the TypeScript engine and the
   independent Rust prover `lastro-core`. The proofs of one model on one subject run together: the code runs once per
   distinct input and that table serves every clause, every scenario and the Rust prover. Those pairs run at the same time,
   each in its own process, and one in which nothing it declares to depend on changed can be reused, marked with its date.
5. **Receipt**. Per intent: the level of assurance and what it rests on.

Lastro's only agentic steps are 1 and 3. Writing the implementation is out of scope: any coding agent or a
person does it, and `prove()` judges the result. Its failures (clause, intents, counterexample) are plain data,
and `agentFeedback()` renders them as a brief any agent can act on.

**Review policy.** The team sets how many distinct reviewers must approve each intent when it creates the SDK
(`createLastro({ requiredApprovals })`, default 1). Amending an intent resets the other approvals.

**Contradictions.** After derivation, a consistency check looks for inputs where the clauses cannot all hold.
Each contradiction returns to the team as a decision card (`returnDecisions`). Answering it adds an intent that
records the decision, and that intent goes through review like any other before the spec is derived again.

**Interfaces.** The library (`createLastro`) and the CLI (`lastro plan | review | spec | prove | feedback`) are
the same pipeline. The CLI keeps state as JSON in `.lastro/` and can hand the two AI steps to the calling agent's
own model (`--llm handoff`), so it works from any harness without an API key. The Go SDK (`sdks/go`, CLI
`lastro-go`) is a port of the same pipeline with the same hashes and `.lastro/` files; its tests run the TS SDK
and require identical reports, so either SDK can pick up a workspace the other started.

**Agent plugins.** `plugins/lastro` is one plugin for Claude Code and Codex over the CLI. In a repository with
the `plugin` key of `.lastro.yaml`, the agent's proposal becomes intents the user reviews like a pull request (the agent is the
author and never approves); code edits wait until the intents are approved and the spec matches the review; and when
the agent stops, a hook proves the code and returns failing proofs to it. The plugin holds no semantics of its own.

## 3. Proved vs confidence: verdict semantics

| Verdict | When | Label |
|---|---|---|
| `proved` | Checked for **every** input in the declared domain (exhaustive enumeration today, SMT next) | formal |
| `proved-under-assumptions` | Proved, but depends on trusted pieces (for example, that bcrypt compares correctly) | formal + trusted |
| `evidenced` | Domain too large or infinite: deterministic sampling (fixed seed) found no failure. With *N* failure-free samples, the failure rate is at most 3/N at 95% confidence (rule of three) | empirical |
| `violated` | A counterexample was found; it is in the receipt | formal or empirical |
| `vacuous` / `weak` | The if-part is never true, or no mutant was rejected: the clause proves nothing useful | gap |
| `beyond-proof` | The intent falls in one of the categories where proof stops and needs human sign-off | none |
| `gap` | An approved intent with no obligation | none |

"Proved" in v0 means **proof by exhaustion over a finite declared domain**. It is a real proof, not a sample, but it
holds for the model. The bridge between the model and the world is the trusted pieces, which the receipt lists one
by one.

## 4. Where proof stops

| `BeyondProofReason` | Example | What Lastro does |
|---|---|---|
| `external-code` | bcrypt, the database driver, the JWT library | becomes an `Assumption` backed by tests |
| `world-facts` | database contents, the clock | becomes a model input plus an `Assumption` |
| `termination-timing` | "must answer in 200 ms", a hung query | `beyond-proof`; may get an empirical scenario |
| `human-judgment` | "the error message must be clear" | `beyond-proof`; human sign-off in the receipt |
| `unstated` | a requirement nobody wrote down | listed under **Not promised** |

The receipt never hides these parts: they appear as trusted or beyond proof, with the reason.

## 5. The Rust prover (`lastro-core`)

`lastro-core` is a second, independent implementation of the LSL semantics. It does not trust the caller's claims:

- It receives the model, the clauses and a **table** of input/output rows. It enumerates the declared input space
  itself and reports coverage (`rows`, `space`, `missing`, out-of-domain and nondeterministic rows).
- It says `proved` only when the table covers every point of the space. A partial table yields `evidenced` and
  `ok: false`.
- Per clause it checks violation, vacuity and mutants (boolean negation, every other constant for domains with at
  most 16 values, integer ±1), and it runs a pairwise consistency check that reports contradictory clauses.
- It returns a SHA-256 digest of the table, so a receipt names exactly what was checked.

It builds as a native CLI (`lastro-prove`, JSON on stdin) and as `wasm32-unknown-unknown` with a small raw ABI
(`lastro_alloc`, `lastro_free`, `lastro_prove`). The SDK loads it with `loadRustProver()` and builds the table with
`tabulate()`. The test suite asserts that both engines agree verdict by verdict on the reference login and on every
planted bug.

## 6. The sandbox

`apps/sandbox` is the review surface. It has three parts:

- **Pipeline and feedback** (top): the stages from the PDD flow, and one banner saying what Lastro needs next and
  from whom (the team's review, a contradiction, or failures with counterexamples for whoever writes the code).
- **Prose**: the text with the intent map highlighted, and intent cards (approve, amend, reject) with each decision
  card shown under the intents it affects that still wait for approval.
  The text is editable: Claude re-extracts intents, `carryReview()` keeps the reviewer's verdicts for intents that
  did not change, and once the review is done Claude derives a new plan, which runs against the current code.
- **Code**: the implementation, editable, with one-click planted bugs shown as a diff, and the feedback the proofs
  would hand to a coding agent.
- **Contrast**: per-clause verdicts from both engines, mutants, counterexamples you can run, LSL and SMT-LIB2,
  the intent roll-up, trusted pieces, where proof stops, a single-login runner and the receipt.

Every verdict on screen comes from the real SDK and the WASM prover running in the page. The LLM steps live in the
SDK as transport-free prompts and checks (`src/llm/llm.ts`, `AskJson`): the sandbox plugs in the page's Claude on
claude.ai, or a dev-server endpoint over the Anthropic API locally. Claude's answers are never trusted directly:
quotes are anchored, LSL is validated, and generated code only counts through the proofs it passes.

## 7. Out of scope for v0

- Proving arbitrary TypeScript directly. v0 proves the **decision core** (a pure function over facts), as PDD Kit
  does with `decide_login`; side effects sit behind trusted pieces.
- Unbounded string domains: empirical evidence only.

## 8. Next steps

1. SMT backend (Z3 via WASM) using `toSmtLib`.
2. An MCP server over the same pipeline, for harnesses that prefer tools over a CLI.
3. Native bindings for `lastro-core` (N-API, PyO3) so other language SDKs share the prover.
4. A comprehension quiz generated from the clauses, to confirm the reviewer understood what they approved.
