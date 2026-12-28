# Lastro: notes for agents

Lastro turns prose into reviewed intents, derives proof obligations from them, and checks those
obligations against what the code actually does. Read `DESIGN.md` before changing semantics.

## Layout

Every SDK lives in `sdks/<language>`; a new language port goes there too.

- `crates/lastro-core`: Rust prover. Independent second engine; builds as a CLI (`lastro-prove`) and as WASM.
- `sdks/typescript`: TypeScript SDK (`lastro` on npm). Orchestrates extraction, review, plans, verification, receipts.
- `sdks/dotnet`: .NET SDK (`Lastro`, `Lastro.Claude`, `Lastro.Cli`). A port of the TS SDK with the same wire format,
  hashes, verdicts, receipts and prompts; the CLIs share one `.lastro/` workspace.
- `sdks/go`: Go SDK and `lastro-go` CLI. Same data model, hashes and `.lastro/` workspace as the TS SDK.
- `plugins/lastro`: one plugin for Claude Code and Codex (skills, hooks, progress board) that wraps the `lastro` CLI.
  Root marketplaces: `.claude-plugin/marketplace.json` (Claude Code) and `.agents/plugins/marketplace.json` (Codex).
  This repository enables both plugins for itself in `.claude/settings.json`; the `plugin` key of `.lastro.yaml` turns the plugin on: code edits wait for an approved proposal, as for any user of the plugin.
- `plugins/lastro-board`: a Claude Code mod (pane, band, toasts) that draws the same board live from `.lastro/`.
- `packages/ui`: `@lastro/ui`, the component kit the three apps share (shadcn/ui components, AI Elements patterns and
  Behavior pictures, copied as source with a header naming the page each came from; Tailwind preset and tokens).
  Add a component here, never inside one app.
- `apps/sandbox`: Vite + React + shadcn/ui sandbox (prose, code, contrast) running the real SDK and the WASM prover.
- `apps/review`: Vite + React + shadcn/ui web app to browse features, proofs and proposals and review intents together
  (approve, amend, reject, decisions, threads, after rewrites). A Vite plugin (`server/api.ts`) serves `.lastro/` (or `LASTRO_DIR`)
  through the TS SDK's `reviewProposal`; no review logic of its own. Playwright tests in `e2e/` run on a fixture workspace.
- `apps/docs`: Vite + React + shadcn/ui developer docs. Pages live in `src/pages`, the sidebar in `src/content/nav.ts`.
  Code samples come from `examples/shipping`, which `test/` runs through the real SDKs; the interactive examples in `src/live`
  run the real TS SDK and the WASM prover in the browser (build it with `npm run wasm` first); Playwright UI tests are in `e2e/`.

## Rules

- All repository content (code, comments, docs, commit messages) is in US English, except what Lastro writes for this
  repository: its project language is pt-BR (`.lastro.yaml`), so new proposals, intents, features and proofs
  (in `docs/features/`, `docs/proposals/` and `.lastro/proposals/`) are written in pt-BR. Earlier ones stay in English; the review app translates them on demand.
- Never `eval` spec expressions. LSL is a JSON AST; both engines interpret it.
- "Proved" means exhaustive over a finite declared domain. Anything sampled is "evidenced", never "proved".
- The TS engine and the Rust prover must agree verdict by verdict. When you change one, change the other
  and keep the cross-check test in `sdks/typescript/test/lastro.test.ts` green.
- The .NET SDK must match the TS SDK (hashes, verdicts, receipts, prompts and schemas). When you change semantics,
  a prompt or the CLI workspace in one, change the other; `sdks/dotnet/tests/Lastro.Tests/InteropTests.cs` checks it.
  Its proposal prompts are generated from the TS SDK: after changing one, run `node sdks/dotnet/tools/gen-prompts.mjs`.
- The Go SDK ports the TS engine and must produce identical reports and hashes (`sdks/go/crosscheck_test.go`).
  Its prompts are generated from the TS SDK: after changing a prompt or schema, run `go generate ./...` in `sdks/go`.
- Verification is deterministic: fixed seeds, canonical JSON, hashes over frozen artifacts.
- Lastro's only AI steps are intent extraction and proof derivation. Never add code generation to the SDK:
  implementations come from any agent or person, and Lastro judges them. `lastro demonstrate` is no AI step: it always
  hands the calling agent the work of building evidence (demonstrations), and only checks and keeps what it built.
- What the framework keeps is versioned in `docs/` at the root: `docs/features/` (the map `index.json` and one folder per
  feature), `docs/proposals/P-<slug>.md` (each proposal's text, intents and, once applied, the ids of the features and
  proofs it produced), `docs/models/M-<name>.json`, `docs/subjects/S-<name>.json` and `docs/demonstrations/D-<kind>.md` (how this repository
  demonstrates each kind). `.lastro.yaml` at the root holds the configuration a person decides (language, review policy,
  `proofs.enforcement`, the plugin's options; versioned). `.lastro/` holds, out of git, each machine's work in progress: open proposals
  (`.lastro/proposals/P-<slug>.json` with runs, stages, receipts), before/after snapshots, demonstration outputs and LLM
  handoff files. `lastro share` writes there the proposal's document to publish, with its images
  (`.lastro/share/`). Never commit those, and never write framework files anywhere else.
- Lastro's own features live one folder each, `docs/features/<slug>/`: `F-<slug>.json` (`id`, `slug`, `name`,
  `description`, `history`), each description stating the complete behavior as the source implements it, the feature's
  proofs one per file in `proofs/P-<proof-slug>.F-<slug>.json`, and the after demonstrations of its last change in
  `demonstrations/`; its feature-map links (`surfaces`, `dependsOn`) live in `docs/features/index.json`. Features are flat,
  and only the CLI writes them (`apply`, `derive --features`, `prove --features`). When a change adds, alters or removes
  behavior, it goes through a proposal. Ids are the kind and the slug (`F-<slug>`, `P-<slug>`, `M-<name>`, `D-<kind>`,
  `P-<proof-slug>.F-<feature-slug>`); slugs are stable kebab-case, unique per kind (a proof's within its feature).
  An intent is one decision with every feature it affects (the first one inline, the others in `also`; read them with
  `affectsOf`), never one intent per feature; its proofs stay per feature.
  Intents stay numbered inside their proposal (`P-<slug>.I-01`).
- Stay harness-agnostic: no dependency on a specific agent product. New surfaces wrap `createLastro`.
- When you change the CLI, an SDK's public API or a verdict, update `apps/docs` in the same change
  (`npm run test:examples -w @lastro/docs` catches drift in the quickstart and the library examples).
- UI changes (sandbox, docs, review) come with Playwright tests. Never commit screenshots.

## Commands

```sh
cargo test -p lastro-core && cargo clippy -p lastro-core -- -D warnings
npm install && npm run wasm          # builds sdks/typescript/wasm/lastro_core.wasm
npm test -w lastro                   # SDK tests, including the Rust cross-check
npm run sandbox                      # dev server for the sandbox
npm run docs                         # dev server for the docs (apps/docs)
npm run build -w lastro && npm run test:examples -w @lastro/docs   # docs examples through the real SDK
npm run test:e2e -w @lastro/docs     # docs UI tests (Playwright)
npm run review                       # the review app on this repository's .lastro/ (LASTRO_DIR=... for another)
npm run test:e2e -w @lastro/review   # review app UI tests (Playwright, on a fixture workspace)
npm test -w @lastro/plugin           # Claude Code / Codex plugin hooks, through the real CLI
claude plugin test plugins/lastro-board   # the Claude Code mod's tests
dotnet test sdks/dotnet          # .NET SDK tests (cross-checks need the TS build and lastro-prove)
cargo build --release -p lastro-core && (cd sdks/go && go test ./...)   # Go SDK, cross-checked with TS and Rust
npm run build:sandbox && npm run test:e2e -w @lastro/sandbox   # sandbox UI tests (Playwright)
node sdks/typescript/dist/src/cli.js prove   # Lastro's own proofs (.lastro/models, subjects in sdks/typescript/subjects, plugins/lastro/subjects and apps/review/subjects)
```
