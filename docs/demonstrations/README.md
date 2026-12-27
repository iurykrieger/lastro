# Building demonstrations in this repository

`lastro demonstrate <P>` hands the calling agent the work of showing each intent before and after. These files say how
to do that in this repository: one file per demonstration kind, and this one for what they share.

| Kind | File | Use it when the intent |
| --- | --- | --- |
| Screenshot | [D-screenshot.md](D-screenshot.md) | changes how a screen looks |
| Recording | [D-recording.md](D-recording.md) | changes a flow across screens, or is a feature's global walkthrough |
| Flowchart | [D-flowchart.md](D-flowchart.md) | changes a rule with branches or a pipeline of steps |
| Sequence | [D-sequence.md](D-sequence.md) | changes an exchange between parts (CLI, agent, server, app) |
| State machine | [D-statechart.md](D-statechart.md) | changes the states something goes through |
| Data | [D-data.md](D-data.md) | changes the shape of a file, schema or payload |
| Examples | [D-examples.md](D-examples.md) | changes an output for given inputs |
| Terminal | [D-terminal.md](D-terminal.md) | changes what a command prints, or adds tests |
| API contract | [D-api.md](D-api.md) | changes a request or response |

## Intent kinds

Each intent carries one or more kinds from Lastro's fixed list (P-intent-kinds). Lastro defines the kinds and the demonstration
each one requires; this folder says how this repository builds each demonstration. An intent's required
demonstrations are the union of what its kinds require: `lastro demonstrate` hands the agent each intent's `kinds`,
its `required` demonstrations and the guide of each, and refuses an answer that leaves a required one out (built, or
failed with the steps that show why).

| Intent kind | Changes | Requires |
| --- | --- | --- |
| `ui` | how a screen looks | Screenshot ([D-screenshot.md](D-screenshot.md)) |
| `flow` | how a person moves from one step or screen to another | Recording ([D-recording.md](D-recording.md)) |
| `data` | the shape of a file, schema or payload | Data ([D-data.md](D-data.md)) |
| `logic` | a rule, or the output for given inputs | Examples ([D-examples.md](D-examples.md)) |
| `lifecycle` | the states something goes through | State machine ([D-statechart.md](D-statechart.md)) |
| `integration` | a dependency, or an exchange with another part or system | Sequence ([D-sequence.md](D-sequence.md)) |
| `api` | a request or a response | API contract ([D-api.md](D-api.md)) |
| `command` | what a command prints | Terminal ([D-terminal.md](D-terminal.md)) |
| `tests` | the tests | Terminal ([D-terminal.md](D-terminal.md)) |

No kind requires a flowchart: build one when it helps. This folder is the default guides folder
(`docs/demonstrations`); another repository names its own in `.lastro.yaml`:
`demonstrations.guides: docs/demos`. A required demonstration whose guide is missing reaches the agent
marked `missing`, and `lastro demonstrate <P> --setup` asks it to write that guide first.

## Where files go

Everything goes under `.lastro/demonstrations/<P>/`, and nowhere else. Name files `<intent>-<what>-before.<ext>` and
`<intent>-<what>-after.<ext>`; a feature's global demonstration uses the feature id (`F-102-walkthrough-after.webm`).
List the paths, relative to the repository root, in the answer's `before` and `after`. A side that does not exist (the
before of a new feature) stays empty. The folder is this machine's work in
progress and stays out of git: never commit it.

## Before and after

- **After** is the working tree as the proposal leaves it.
- **Before** is the last commit without the proposal's changes. Find it with
  `git log --oneline -- <paths the change touches>` and take the parent of the first commit of the change. Check it out
  in a separate worktree, never in place: `git worktree add --detach ../lastro-before <commit>`. Then run
  `npm install` and the same build as for the after.
- Remove that worktree when you are done: `git worktree remove ../lastro-before`.

## Starting the apps

Each app is built from the repository root:

| App | Build | Serve |
| --- | --- | --- |
| Review app | `npm run build -w lastro && npm run build:ui -w @lastro/review` | `node sdks/typescript/dist/src/cli.js ui --serve --port <N> --idle 0 --dir <workspace>` |
| Docs | `npm run wasm && npm run build -w @lastro/docs` | `cd apps/docs && npx vite preview --host 127.0.0.1 --port <N> --strictPort` |
| Sandbox | `npm run build:sandbox` | `cd apps/sandbox && npx vite preview --host 127.0.0.1 --port <N> --strictPort` |

- Set `LASTRO_REVIEWER=<name>` for the review app, or actions are refused.
- Use a different port for the before and the after (for example 5242 and 5241), and leave any running review on 5240
  alone.
- Serve the production build, not the dev server: it is what the UI tests use.
- There is no staging deployment. Everything runs locally.

## Data to show

The docs and the sandbox carry their own examples and need no workspace. The rest of this section is about the review app.

The real `.lastro/` rarely has what a screen needs: failing runs, demonstrations, threads, several reviewers. Use the
review app's fixture workspace, `apps/review/e2e/.work/.lastro`. Running `npm run test:e2e -w @lastro/review` once
writes it (`resetWorkspace` in `apps/review/e2e/fixture.ts`). Its proposals cover the usual cases:

- P-002: in review, with demonstrations;
- P-003: proof runs with failures;
- P-004: payloads;
- P-005: proofs and sentences.

For the before app, use a copy of that workspace without `*.demonstrations.json` and `demonstrations/`: builds older
than P-review-like-a-pull-request read those files as proposals and fail.

## Tools

The tools file `.lastro/demonstrations/setup.json` records what this repository has. Check each tool before
answering.

| Id | Tool | Here |
| --- | --- | --- |
| `code` | Reading the code | always ready |
| `app` | Starting the app | ready: see the table above |
| `browser` | A browser driver | ready: Playwright with Chromium, from `apps/review`'s dev dependencies |
| `video` | A video encoder | ready: Playwright's `recordVideo` writes WebM; ffmpeg is not needed |
| `gh` | A signed-in GitHub CLI | check with `gh auth status` |
| `staging` | A staging address | missing: there is none |

A demonstration you cannot build is answered as `failed`, with every step you tried and what was missing. Never
answer it with a picture of something else.

## Pitfalls learned on P-review-like-a-pull-request

1. **Shared befores.** Each intent's before shows the same part of the screen as its after. One shared generic
   page shows nothing ([D-screenshot.md](D-screenshot.md)).
2. **Page tours.** A feature's global walkthrough interacts: it clicks the menu, opens intents, switches view
   modes and opens the viewer ([D-recording.md](D-recording.md)).
3. **Old servers and new files.** Servers older than P-review-like-a-pull-request fail on `*.demonstrations.json`. Serve the before on a
   copy of the workspace without them.
4. **Files outside the folder.** Demonstration files go only under `.lastro/demonstrations/<P>/`. Keep scripts,
   manifests and scratch output out of the repository.

## Speed

The waiting is what makes a demonstration slow, not the browser:

- Launch one browser and take the shots in parallel, one page each (`Promise.all`), instead of one after another.
- Wait for the element the intent changes (`locator.waitFor()`), never for `networkidle` or a fixed time.
- Start each app once and reuse it for every intent of the proposal.
- Only a recording needs pauses, because a person watches it.

## Scripts

Node scripts that use Playwright resolve it from the review app:
`createRequire("<repo>/apps/review/package.json")("@playwright/test")`. Keep them in your scratch space, never in
the repository.
