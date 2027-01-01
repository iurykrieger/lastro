/** The docs' table of contents: sidebar, search, and previous/next links all read from here. */
export interface NavPage {
  slug: string;
  title: string;
  description: string;
  /** Extra words for search. */
  keywords?: string;
}

export interface NavSection {
  title: string;
  pages: NavPage[];
}

export const NAV: NavSection[] = [
  {
    title: "Getting started",
    pages: [
      { slug: "introduction", title: "Introduction", description: "What Lastro is, what it is not, and how the pieces fit.", keywords: "overview pdd proof driven development" },
      { slug: "installation", title: "Installation", description: "Build the SDKs, the CLIs and the engine from the repository.", keywords: "install setup npm go dotnet cargo wasm" },
      { slug: "quickstart", title: "Quickstart", description: "From a paragraph of prose to a proved, applied change in nine commands.", keywords: "tutorial walkthrough shipping example cli" },
      { slug: "bootstrap", title: "Existing repositories", description: "Read an existing codebase and its history into features and proofs you review.", keywords: "bootstrap scan survey existing repository legacy codebase commit history baseline brownfield" },
    ],
  },
  {
    title: "Examples",
    pages: [
      { slug: "examples/overview", title: "Try it in the browser", description: "Live examples running the real SDK and engine in your browser.", keywords: "interactive playground live demo wasm" },
      { slug: "examples/shipping", title: "Fix the shipping fee", description: "Change the code with controls and watch the proof, the feedback and the receipt.", keywords: "interactive playground off by one feedback receipt" },
      { slug: "examples/login", title: "Run one login", description: "Follow one request through the login and see which clauses apply to it.", keywords: "interactive request flow clause applies explainRun" },
      { slug: "examples/bugs", title: "Plant a bug", description: "Six realistic bugs, the clause that catches each one, and the counterexample.", keywords: "interactive bug mutant counterexample vacuous" },
      { slug: "examples/review", title: "Review it yourself", description: "Approve, amend, reject and answer decisions, and see which code passes.", keywords: "interactive review amend reject decision quiz" },
      { slug: "examples/trust", title: "Trusted pieces and traces", description: "Proved under assumptions, and a production trace that breaks a proved clause.", keywords: "interactive assumptions trusted trace production" },
    ],
  },
  {
    title: "Concepts",
    pages: [
      { slug: "concepts/pipeline", title: "The pipeline", description: "Propose, review, derive, prove, apply: what is AI, what is deterministic, and who writes the code.", keywords: "flow stages harness agnostic" },
      { slug: "concepts/proposals", title: "Features and proposals", description: "Features with their regression proofs, and proposals whose intents add, change or remove them.", keywords: "feature proposal intent proof replaces baseline apply regression threads stage stages graph" },
      { slug: "concepts/intents", title: "Prose and intents", description: "How prose becomes reviewable intents, each anchored to the words it came from.", keywords: "extract intent map quote kind provability" },
      { slug: "concepts/review", title: "Review and approval policy", description: "Approve, amend, reject; how many approvals an intent needs; approval by hash.", keywords: "approve amend reject policy requiredApprovals approve hash carry review" },
      { slug: "concepts/decisions", title: "Decisions", description: "Ambiguities and contradictions come back as decision cards; answers become intents.", keywords: "decision card contradiction consistency question" },
      { slug: "concepts/spec", title: "Model and formal spec", description: "The model, LSL clauses, trusted pieces, scenarios and what is beyond proof.", keywords: "model domain lsl clause assumption scenario trusted beyond proof plan" },
      { slug: "concepts/notation", title: "Reading proofs", description: "The readable notation: each proof as a rule, one condition per line, under the words it comes from.", keywords: "notation show render readable rule because quote label operators precedence" },
      { slug: "concepts/verdicts", title: "Proved, trusted, evidenced", description: "What each verdict promises, and where proof stops.", keywords: "proved evidenced trusted assumptions violated vacuous weak mutants gap rule of three" },
      { slug: "concepts/receipts", title: "Summary and feedback", description: "The short summary for a pull request and the failure brief for whoever writes the code.", keywords: "summary problem receipt markdown agent feedback failures counterexample two engines" },
    ],
  },
  {
    title: "Runtime and evidence",
    pages: [
      { slug: "runtime/feature-map", title: "Features and the feature map", description: "Surfaces, dependencies, lastro map and the features a change affects.", keywords: "feature map surfaces screen route command api dependsOn affected unreachable bootstrap surfaces" },
      { slug: "runtime/state-machines", title: "State machines", description: "Actors, interleavings, invariants, induction, counterexamples and statecharts.", keywords: "state machine actors race interleaving invariant step reach bfs smt induction random walk statechart mermaid explore" },
      { slug: "runtime/drivers", title: "Drivers", description: "Drive web, Android, iOS, HTTP and commands over WebDriver, Appium, HTTP or JSON lines.", keywords: "driver webdriver appium http jsonlines electron android ios driven scenario property action sequence" },
      { slug: "runtime/evidence", title: "Before and after evidence", description: "Snapshots, structural diffs, unexpected changes and sign-offs before a proposal is proved.", keywords: "snapshot before after screenshot contract data examples diff breaking unexpected change signoff accept request changes reference" },
    ],
  },
  {
    title: "CLI",
    pages: [
      { slug: "cli/overview", title: "Commands", description: "init, config language, propose, status, review, share, derive, prove, feedback, apply and regress, with their JSON and exit codes.", keywords: "share chat phone document publish commands flags exit codes json derive features demonstrate demonstrations intent kinds required guides language locale pt-BR" },
      { slug: "cli/workspace", title: "The .lastro/ workspace", description: "Every file the CLI writes, and how the three CLIs share one workspace.", keywords: "workspace files config features proposals proofs receipt" },
      { slug: "cli/llm", title: "LLM handoff", description: "Run the two AI steps on the Anthropic API, or hand them to the calling agent's own model.", keywords: "handoff anthropic api key agent harness claude code codex exit 3" },
    ],
  },
  {
    title: "Plugins and apps",
    pages: [
      { slug: "plugins/agents", title: "Claude Code and Codex", description: "Review the agent's proposal as intents, then check its code against the proofs before it stops.", keywords: "plugin claude code codex hooks skills gate stop progress board pull request review agent" },
      { slug: "plugins/review-app", title: "Review app", description: "Browse features, proofs and proposals, and review intents together like a pull request.", keywords: "web app ui review collaborative reviewers approve amend reject threads diff features proposals" },
      { slug: "plugins/desktop", title: "Desktop app", description: "The review app in a Windows app of its own, always open in the tray.", keywords: "windows native tray notification installer update tauri" },
    ],
  },
  {
    title: "SDKs",
    pages: [
      { slug: "sdks/typescript", title: "TypeScript", description: "createLastro, review, spec, prove, and the building blocks underneath.", keywords: "node npm createLastro claudeAsk ts" },
      { slug: "sdks/go", title: "Go", description: "lastro.New, subjects in any language, and the lastro-go CLI.", keywords: "golang ProcessSubject TableSubject lastro-go" },
      { slug: "sdks/dotnet", title: ".NET", description: "LastroClient, Lastro.Claude and the lastro .NET tool.", keywords: "csharp c# dotnet nuget LastroClient" },
      { slug: "sdks/tests", title: "Proofs in your tests", description: "Check a proof from any test framework, and give the proofs the test cases you already have.", keywords: "unit test integration jest vitest xunit checkProof cases onlyCases" },
      { slug: "sdks/interop", title: "Interoperability", description: "Same wire format, hashes and verdicts across SDKs, checked in CI.", keywords: "cross check hashes canonical json interop" },
    ],
  },
  {
    title: "Reference",
    pages: [
      { slug: "reference/lsl", title: "LSL", description: "The Lastro Spec Language: a JSON AST, never evaluated as code.", keywords: "operators ops expression json ast smt-lib" },
      { slug: "reference/data-model", title: "Data model", description: "Domains, intents, decisions, plans and reports as JSON.", keywords: "types schema domain json intent artifact proof plan report" },
      { slug: "reference/engine", title: "The engine", description: "lastro-core: what gives every verdict, as a process and as WASM.", keywords: "rust prover lastro-core wasm lastro engine coverage" },
    ],
  },
];

export const PAGES: NavPage[] = NAV.flatMap((s) => s.pages);
export const sectionOf = (slug: string) => NAV.find((s) => s.pages.some((p) => p.slug === slug));
