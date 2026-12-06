# Rebuild the review app on shadcn/ui and AI Elements, and show each intent's behavior as a picture

A reviewer approves intents before any code exists, so the review app has to make the behavior an intent decides
easy to see, not only easy to read. Today every screen is prose, badges and tables drawn with a handful of
hand-written components. This change rebuilds the review app's layout on the current shadcn/ui components and its
AI Elements patterns, and gives every proposal and every intent a Behavior view: graphs, charts and statecharts that
show what the approved behavior will be. Nothing here judges code: proofs stay the only verdicts, and every picture
is evidence drawn from the same files the proofs are drawn from.

## One component kit, shared by the three apps

The review app, the sandbox and the docs site use one component kit, the workspace package `@lastro/ui` in
`packages/ui`, instead of each keeping its own hand-written components. The kit holds the shadcn/ui components
(sidebar, sheet, dialog, command palette, data table, chart, tooltip and the ones the apps already use) under
`packages/ui/src/components/ui`, and the AI Elements patterns under `packages/ui/src/components/ai-elements`: Trace
for steps, Code Block for code, proof expressions and diffs, Plan for a proposal's outline, Tool for a proof run,
Questionnaire for decisions, and the workflow Canvas, Node and Edge for graphs. It also holds the Behavior pictures
described below, so the sandbox can show them too. The components are copied as source, in the repository's existing
style, so every app builds offline with no registry call; the shadcn CLI's registry is only a convenience for whoever
adds a component later. Each copied component says in a header comment which shadcn or AI Elements page it came from,
so a person or a coding agent can add the next one from the same page. Charts use Recharts through the shadcn Chart
component, and graphs use React Flow through the Canvas pattern; nothing else new is added. The sandbox and the docs
site move to the kit with their pages, routes and behavior unchanged, and their Playwright tests keep passing.

## The new layout

The app opens on a sidebar with the inbox of what waits for the reviewer, the proposals, the features and the map
(from proposal P-008). The proposal page keeps its tabs (Intents, Decisions, Proofs, Timeline, Code) and adds a
Behavior tab. Selecting an intent opens it beside the list instead of on a new page, with its feature before and
after, its quote, the proofs it replaces and the review buttons, as today. A command palette (Ctrl+K or Cmd+K) jumps
to any proposal, intent, feature or proof by id or name. Every action keeps the keys P-008 gives it, and every screen
keeps the explanation P-008 adds. The review still goes through the TS SDK's `reviewProposal`; the layout changes
nothing in how a review is recorded.

## The Behavior view

Each intent gets a Behavior panel and each proposal a Behavior tab that put together the panels of its intents. A
panel shows the decided behavior with the picture that fits the model the intent's proofs run over:

- a decision table and a heat map of the verdict over the finite domain, when the clause ranges over declared
  inputs: each cell is one input combination, colored by what the rule says the output is, so the reviewer sees the
  whole space the proof will cover;
- a statechart drawn with nodes and edges, when the feature has a state-machine model (proposal P-006): states,
  events on the edges, the initial state, and the transitions the intent adds, changes or removes highlighted;
- a flow of steps, when the intent changes the order of actions in a scenario;
- a before and after pair of the same picture, when the intent modifies a feature that already has a model.

Before proofs are derived, the panel shows the feature's description before and after and says that the picture
appears once the proofs are derived. Next to each picture sits the rule in text, in the readable notation Lastro
uses to show proofs (`renderProof`, from proposal P-010), so the picture never stands alone. A picture is computed by the app from the proposal, the
models and the proofs; the same files always give the same picture.

## Views extracted with the intents

A view is the same intent shown as a picture instead of as text, so it is extracted with the intent, not by a step
of its own: Lastro keeps two AI steps, intent extraction and proof derivation. When `propose` extracts (or
re-extracts) a proposal, the extraction answer may give each intent one or more views bound to it, and the review
shows each intent's prose and its views together, the prose and the picture side by side and linked to each other.
A view is a small JSON document that names one picture from a fixed catalog and the fields it shows, never code and
never an expression to evaluate:

- for a change with something to see (a screen, a route, an app's layout): a before and after of the layout, where
  the before is the screen capture P-006 takes at extraction through the surface's driver, and the after is a
  wireframe the view composes from the kit's layout blocks (page, sidebar, header, card, table, form, button, chart,
  graph, text) with the parts the intent adds, changes or removes marked; once the proposal is proved, the screen
  captured on the new code takes the wireframe's place beside the before;
- for a change with nothing to see: a table, a heat map, a line or bar chart, a statechart, a flow of steps or a
  graph of nodes and edges, over the fields of the feature's model or, before a model exists, over the values the
  intent names.

The SDK validates every view against the catalog (and the model, when there is one), drops one that names an unknown
kind, block or field with a warning in the command's output, and stores the valid ones on their intent, so a view
is part of what the reviewer approves: the intent's hash covers its views, and a re-extraction that changes an
intent's views sends that intent back to review like a change to its text. Views decide no verdict and change no
proof. The review app draws an extracted view with the same components as the pictures it computes and labels it as
drawn by the AI; an extracted view never replaces a computed one, it only adds. The extraction prompt, its schema,
the catalog, the validation and the stored views are the same in the TypeScript, Go and .NET SDKs.

## How the AI reached the intents

When the workspace has the LLM handoff files of a proposal (they are local and never committed), the proposal page
shows the extraction and the derivation as a conversation: each request and answer as a message, the quote each
intent came from linked to the intent, rendered with the AI Elements message and Trace patterns from AI SDK message
parts. Without those files the section says that the transcript stays on the machine that ran the proposal.

## Tests

The review app's Playwright tests cover the new layout on the fixture workspace: the sidebar and inbox, the intent
opened beside the list, the command palette, the review keys, the Behavior tab with a heat map, a statechart and a
before and after pair, a proposed view and a dropped invalid one, and the conversation built from handoff files. The
conversation tests script the messages with the `@shadcn/helpers` AI SDK helper, so they need no model and no
network. No test writes a screenshot to the repository.

## Not promised

The Lastro pane in Claude Code keeps its own text views; it does not use these components. The Behavior view never decides a verdict and never replaces a
proof. Views add no AI step; they come with the intents and never write proofs or code. Lastro still never generates implementation code: a proposed view is data for the review app, not code.
