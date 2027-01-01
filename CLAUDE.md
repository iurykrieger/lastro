# Lastro: notes for agents

Lastro turns prose into reviewed intents, derives proof obligations from them, and checks those
obligations against what the code actually does. Read `DESIGN.md` before changing semantics.

## Layout

Every SDK lives in `sdks/<language>`; a new language port goes there too.

- `crates/lastro-core`: the engine, in Rust: the only place a verdict is decided, and the only copy of the pipeline (`src/pipeline`:
  proposals, review, derivation, hashes, receipts, notation, config; `src/text`: prompts and schemas; `src/host`: the CLI, the runners
  of each language and the review server). Builds as the program `lastro` and as WASM (for TypeScript, without `src/host`); hosts
  talk to it through the protocol in `session.rs`.
- `sdks/typescript` (`lastro` on npm), `sdks/dotnet` (`Lastro`, `Lastro.Claude`, `Lastro.Cli`) and `sdks/go` (with `lastro-go`): thin
  SDKs. Each has its language's types and functions (a `call` to the engine), runs the application's code and calls the chosen AI.
  Their CLIs start the same program.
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
- `apps/desktop`: the Windows app (Tauri): a window on the persistent review server, in the tray, with notices and updates. What it
  decides is in `crates/lastro-core/src/host/desktop.rs`; `src/` carries it out, and `ui/` has only the pages for when there is no
  server to show. Never add a review screen here. Playwright: `pages` runs anywhere, `app` drives the real window on Windows.
- `apps/docs`: Vite + React + shadcn/ui developer docs. Pages live in `src/pages`, the sidebar in `src/content/nav.ts`.
  Code samples come from `examples/shipping`, which `test/` runs through the real SDKs; the interactive examples in `src/live`
  run the real TS SDK and the WASM prover in the browser (build it with `npm run wasm` first); Playwright UI tests are in `e2e/`.

## Rules

- All repository content (code, comments, docs, commit messages) is in US English, except what Lastro writes for this
  repository: its project language is pt-BR (`.lastro.yaml`), so new proposals, intents, features and proofs
  (in `docs/features/`, `docs/proposals/` and `.lastro/proposals/`) are written in pt-BR. Earlier ones stay in English; the review app translates them on demand.
- Never `eval` spec expressions. LSL is a JSON AST; the engine interprets it.
- "Proved" means exhaustive over a finite declared domain. Anything sampled is "evidenced", never "proved".
- Verdicts are decided in `crates/lastro-core` alone. Never decide one in an SDK, and never fall back to other means when
  the engine is missing: `prove` and `regress` stop with an error.
- What the three SDKs do is written once, in `crates/lastro-core`. Never add logic to an SDK: add a call in `pipeline/calls.rs` (pure)
  or `host/calls.rs` (files, processes) and expose it in the three. A new field of the data model needs its place in the Go and .NET
  types (`RoundTripTests`, `roundtrip_test.go`); `sdks/typescript/test/pieces.fixture.json` checks that the three answer the same.
- LSL is the only language of proofs. A new construct enters only when the engine evaluates it and translates it to at least one of
  SMT-LIB and Lean, and it reads the same in the notation.
- Verification is deterministic: fixed seeds, canonical JSON, hashes over frozen artifacts.
- Lastro's only AI steps are intent extraction and proof derivation. Never add code generation to the SDK:
  implementations come from any agent or person, and Lastro judges them. `lastro demonstrate` is no AI step: it always
  hands the calling agent the work of building evidence (demonstrations), and only checks and keeps what it built.
- What the framework keeps is versioned in `docs/` at the root: `docs/features/` (the map `index.json` and one folder per
  feature), `docs/proposals/<slug>.md` (each proposal's text, id, intents and, once applied, the slugs of the features and
  proofs it produced), `docs/models/M-<name>.json`, `docs/subjects/S-<name>.json` and `docs/demonstrations/D-<kind>.md` (how this repository
  demonstrates each kind). `.lastro.yaml` at the root holds the configuration a person decides (language, review policy,
  `proofs.enforcement`, the plugin's options; versioned). `.lastro/` holds, out of git, each machine's work in progress: open proposals
  (`.lastro/proposals/<slug>.json` with runs, stages, summary), before/after snapshots, demonstration outputs and LLM
  handoff files. `lastro share` writes there the proposal's document to publish, with its images
  (`.lastro/share/`). Never commit those, and never write framework files anywhere else.
- Lastro's own features live one folder each, `docs/features/<slug>/`: `<slug>.json` (`id`, `slug`, `name`,
  `description`, `history`), each description stating the complete behavior as the source implements it, the feature's
  proofs one per file in `proofs/<proof-slug>.json`, and the after demonstrations of its last change in
  `demonstrations/`; its feature-map links (`surfaces`, `dependsOn`) live in `docs/features/index.json`. Features are flat,
  and only the CLI writes them (`apply`, `derive --features`, `prove --features`). When a change adds, alters or removes
  behavior, it goes through a proposal. A **slug** names each proposal, feature and
  proof (files, folders, branch, every reference, the review app's addresses): stable kebab-case, unique per kind in the whole
  repository, with no prefix. Its **id** is a short label to cite and sort by, never a reference: `P12`, `F81`, `PRF412`. The CLI
  gives it (a proposal when it is created, a feature or a proof when it is applied) and may change it when two branches took the
  same number; it is outside approvals and baselines. Every command takes either. Models and guides keep `M-<name>` and `D-<kind>`.
  An intent is one decision with every feature it affects (the first one inline, the others in `also`; read them with
  `affectsOf`), never one intent per feature; its proofs stay per feature.
  Intents and decisions are numbered inside their proposal (`I1`, `D1`; stored as `<slug>.I1`, cited outside it as `P12.I1`).
  `lastro worktree <proposal>` opens a proposal's branch and worktree, both named by its slug, from main.
- Stay harness-agnostic: no dependency on a specific agent product. New surfaces wrap `createLastro`.
- When you change the CLI, an SDK's public API or a verdict, update `apps/docs` in the same change
  (`npm run test:examples -w @lastro/docs` catches drift in the quickstart and the library examples).
- UI changes (sandbox, docs, review) come with Playwright tests. Never commit screenshots.

## Commands

```sh
cargo test -p lastro-core && cargo clippy -p lastro-core --all-targets -- -D warnings
cargo build --release -p lastro-core   # the `lastro` program: the CLI, and the engine of the Go and .NET SDKs
./target/release/lastro engine install # Z3, cvc5 and Lean 4 in ~/.lastro/tools (or LASTRO_TOOLS)
npm install && npm run wasm          # builds sdks/typescript/wasm/lastro_core.wasm
npm test -w lastro                   # SDK tests (needs the engine: npm run wasm)
npm run sandbox                      # dev server for the sandbox
npm run docs                         # dev server for the docs (apps/docs)
npm run build -w lastro && npm run test:examples -w @lastro/docs   # docs examples through the real SDK
npm run test:e2e -w @lastro/docs     # docs UI tests (Playwright)
npm run build:ui                     # the review app `lastro ui` serves (needed by npm run review too)
npm run review                       # the review app on this repository's .lastro/ (LASTRO_DIR=... for another)
npm run test:e2e -w @lastro/review   # review app UI tests (Playwright, on a fixture workspace)
npm run app -w @lastro/desktop       # builds the desktop app, without the installer (Windows; needs the program and build:ui)
npm run test:pages -w @lastro/desktop && npm run test:app -w @lastro/desktop   # desktop app UI tests (Playwright)
npm test -w @lastro/plugin           # Claude Code / Codex plugin hooks, through the real CLI
claude plugin test plugins/lastro-board   # the Claude Code mod's tests
dotnet test sdks/dotnet          # .NET SDK tests (needs the program; comparisons need the TS build)
(cd sdks/go && go test ./...)    # Go SDK tests (needs the program; comparisons need the TS build)
npm run build:sandbox && npm run test:e2e -w @lastro/sandbox   # sandbox UI tests (Playwright)
node sdks/typescript/dist/src/cli.js prove   # Lastro's own proofs (docs/models, subjects in sdks/typescript/subjects, plugins/lastro/subjects and apps/review/subjects)
```
