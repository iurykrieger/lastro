# Lastro

**Lastro** (Portuguese for "backing", as in the reserves behind a currency) gives a plan written in prose a
deterministic backing: intents a human reviewed, proof obligations derived from them, and a reproducible check
of those obligations against what the program actually does.

It follows the ideas of GitHub Next's [PDD Kit](https://githubnext.com/projects/pdd-kit/) (Proof Driven
Development): review moves up from code to intent, and every result says plainly whether it is **proved**,
**proved under trusted assumptions**, **evidenced** to a stated confidence, or **beyond proof**.

```
prose ──extract──▶ intents ──review──▶ approved intents (hash)
                                            │
                                     derive ▼
                         proof plan (LSL clauses, trusted pieces, scenarios, beyond-proof)
                                            │
code / production traces ──────── verify ───┼──▶ lastro-core (the engine, in Rust)
                                            ▼
                                        receipt
```

## What is in this repository

| Path | What it is |
|---|---|
| [`crates/lastro-core`](crates/lastro-core) | The engine, in Rust: every verdict, and the whole pipeline (proposals, review, derivation, receipts, the CLI, the server of the review app). It enumerates the declared input space, or asks Z3, cvc5 or Lean 4 when it is too large. Ships as a program and as WASM. |
| [`sdks/typescript`](sdks/typescript) | TypeScript SDK (`lastro`), a thin layer over the engine: types and functions, a runner for your code, Claude adapters, and `checkProof` for your own tests. |
| [`sdks/dotnet`](sdks/dotnet) | .NET SDK and tool: the same thin layer for C#, over the same program. |
| [`sdks/go`](sdks/go) | Go SDK and the `lastro-go` CLI: the same thin layer for Go, over the same program. |
| [`plugins/lastro`](plugins/lastro) | Plugin for Claude Code and Codex: each implementation proposal becomes intents the user reviews like a pull request; approved intents become proofs in the repository, and the code is checked against them when the agent stops, with a progress board. Install in Claude Code with `/plugin marketplace add iurykrieger/lastro` and `/plugin install lastro@lastro`; this repository enables it for itself in `.claude/settings.json`. |
| [`plugins/lastro-board`](plugins/lastro-board) | Claude Code mod: a pane beside the chat with each intent's approvals and each proof passing live (from `lastro prove --stream`), a band above the prompt and toasts. |
| [`apps/sandbox`](apps/sandbox) | Interactive sandbox built with shadcn/ui: the prose and its intents, the generated code, and a contrast section that proves one against the other live. |
| [`apps/review`](apps/review) | Web app built with shadcn/ui to browse the features, their proofs and the proposals, and to review intents together like a pull request: a diff per feature, approvals per reviewer under the policy, decisions and threads. It reads and writes `.lastro/` through the TypeScript SDK. |
| [`apps/docs`](apps/docs) | Developer docs site built with shadcn/ui: getting started, concepts, the CLI, examples for every SDK, and interactive examples that run the real SDK and engine in the browser. Its examples run in CI, so the docs stay true. Published at [iurykrieger.github.io/lastro](https://iurykrieger.github.io/lastro/). |

## Quick start

Requires Rust (with the `wasm32-unknown-unknown` target) and Node 20+.

```sh
npm install
npm test            # cargo tests, the engine as WASM, SDK tests
npm run sandbox     # opens the sandbox on http://localhost:5173
npm run docs        # opens the developer docs on http://localhost:5174
npm run review      # opens the review app on this repository's .lastro/, on http://localhost:5175
```

The sandbox walks through a store login. Things to try:

- **Edit the business rule** in the prose panel. Claude re-extracts the intents (your earlier review is kept where
  nothing changed), derives new proof obligations, and they run against the current code, so you see which proofs
  break. Fix the code by hand (or paste the "Feedback for the coding agent" into any agent) and watch them pass.
  This needs Claude: it works in the sandbox published on claude.ai, or locally with `ANTHROPIC_API_KEY` set.
- **Review as a team**: switch between Ana and Bruno and set the policy to two approvals per intent.
- **Plant a bug** in the code panel and watch the clause that catches it fail, with a counterexample you can run.
- **Approve the AI's wrong version of I5** in the prose panel: the plan changes, and the reference code now violates it.
- **Turn on the production trace**: the model still proves, but the trusted piece T2 (bcrypt) is broken by a real run.
- Open the **Receipt** tab for the Markdown that would go into a pull request.

## The interface

Lastro does two AI things: it extracts intents from prose, and it derives the proofs. Everything else is
deterministic. It never writes the implementation: any coding agent (Claude Code, Codex, ...) or a person does,
and Lastro judges the result. The same pipeline is available as a library and as a CLI, so it fits a script,
a CI job, an app or any agent harness.

```
You ──plan──▶ intents ──review (your policy)──▶ spec ──prove──▶ proof + receipt
                 ▲                                │               │
                 └──── contradictions: decisions ─┘               └── failures ──▶ whoever writes the code
```

### Library

```ts
import { createLastro, agentFeedback } from "lastro";
import { claudeAsk } from "lastro/claude";            // or any AskJson transport

const lastro = createLastro({ model, ask: claudeAsk(), requiredApprovals: 2 }); // your team's policy; default 1

let intents = await lastro.plan(prose);               // AI: extract reviewable intents
intents = lastro.review(intents, "ana").approveAll().amend("I5", "...").done();
intents = lastro.review(intents, "bruno").approveAll().done();
lastro.pending(intents);                              // [] once the policy is met

const spec = await lastro.spec(intents);              // AI: derive clauses; then validated, checked for contradictions
if (!spec.ok) intents = lastro.returnDecisions(spec); // contradictions come back as decisions;
                                                      // each answer becomes an intent to approve

const proof = await lastro.prove(spec, decideLogin);  // deterministic: the engine tries every input
proof.ok;                                             // gate a merge on it
proof.receipt;                                        // Markdown for the pull request
agentFeedback(proof);                                 // failures with counterexamples, for the coding agent
```

### CLI (any harness)

Every command prints one JSON object and keeps state in `.lastro/`. Exit codes: 0 ok, 1 not ok, 2 error,
3 an LLM answer is needed.

```sh
lastro init --model model.json --approvals 1   # also installs Z3, cvc5 and Lean 4, once per machine
lastro plan prose.md                      # extract intents (--section <heading> for one part of a document)
lastro review --as ana approve-all        # approve | amend | reject | answer
lastro spec                               # derive the formal spec; contradictions become decisions
lastro prove ./decide-login.js            # proof.json + receipt.md; exit 1 with failures
lastro feedback                           # the failures as a brief for the coding agent
```

The AI steps run on the Anthropic API when `ANTHROPIC_API_KEY` is set. Otherwise (`--llm handoff`) the CLI
writes the request (instructions, data and JSON Schema) to `.lastro/llm/`, exits 3, and the calling agent
answers with its own model and runs the command again. No API key or harness-specific plugin is needed.

Every feature of the framework, with its complete current behavior and the proofs that guard it, has its own folder in [`docs/features/`](docs/features), and each change is written as a proposal in [`docs/proposals/`](docs/proposals). Only `docs/` and `.lastro.yaml` (the configuration) are versioned; `.lastro/` is each machine's work in progress.

See [`DESIGN.md`](DESIGN.md) for the semantics of each verdict and where proof stops.

## Status

v0. "Proved" means the code was checked on every input of a finite declared domain. A GitHub Action is the next step. The Claude adapters are typed against the Anthropic SDK but have not
been exercised against the live API yet.
