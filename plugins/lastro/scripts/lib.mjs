// The Lastro plugin's logic, shared by Claude Code and Codex. It never decides anything itself: every proposal,
// intent, decision and proof comes from the `lastro` CLI and the files it keeps in `.lastro/` and `docs/`. The plugin only
// reads them to (1) keep code edits behind an approved proposal with derived proofs, (2) run the proofs when the agent stops and hand the
// failures back, and (3) render the progress board people see.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml } from "./yaml.mjs";

/** The project's configuration at the repository root; the plugin's options are its `plugin` key. */
export const CONFIG_FILE = ".lastro.yaml";

/** Files only the CLI writes (relative to the workspace). The agent never edits them by hand. */
export const GENERATED = ["intents.json", "spec.json", "proof.json", "receipt.md"];

/** Files in the workspace only the CLI writes: the open proposals, their runs, stages and summaries, and the plugin's own. */
const isGenerated = (inWs) =>
  GENERATED.includes(inWs) || inWs.startsWith("plugin/") || (inWs.startsWith("proposals/") && (inWs.endsWith(".json") || inWs.endsWith(".summary.md") || inWs.endsWith(".runs.jsonl") || inWs.endsWith(".stages.jsonl")));

/** Files in docs/ only the CLI writes: the features with their map, proofs and demonstrations, the models and the subjects. A proposal's text and the guides are people's. */
const isGeneratedDoc = (inDocs) => inDocs.startsWith("features/") || inDocs.startsWith("models/") || inDocs.startsWith("subjects/");

export const DEFAULTS = {
  /** The command that runs the Lastro CLI: `lastro`, `npx lastro`, `lastro-go`, `node path/to/cli.js`... */
  cli: "lastro",
  /** The workspace folder, relative to the repository root. */
  dir: ".lastro",
  /** Shell command that builds the code under proof before proving (optional). */
  build: null,
  /** The arguments after `lastro prove`, e.g. "dist/fee.js --export shippingFee". Without it, none: the CLI proves the subjects in docs/subjects/. */
  prove: null,
  /** false: the plugin does nothing, as when .lastro.yaml has no `plugin` key; otherwise the hooks run. */
  enabled: true,
  /** Paths (globs, relative to the root) the gate never blocks. `.lastro/` proposals and handoff answers are always allowed. */
  allow: [],
  /** How many times the Stop hook sends failing proofs back to the agent before handing over to the user. */
  maxIterations: 5,
};

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

/** Finds the repository root that holds `.lastro.yaml`, walking up from `cwd`. */
export function findRoot(cwd) {
  let dir = resolve(cwd);
  for (;;) {
    if (existsSync(join(dir, CONFIG_FILE))) return dir;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return undefined;
  }
};

/**
 * .lastro.yaml as parsed; undefined when there is none. A file that is not valid YAML reads as { invalid: true }: the
 * plugin then keeps gating with its defaults, and the CLI says what is wrong with the file.
 */
export function readConfig(root) {
  const path = join(root, CONFIG_FILE);
  if (!existsSync(path)) return undefined;
  try {
    const v = parseYaml(readFileSync(path, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return { invalid: true };
  }
}

const LEVELS = ["required", "warn", "none"];

/** A .lastro.yaml: `top`'s keys (a value or one level of keys), then the plugin's options under `plugin` (none: no key). */
export function yamlOf(plugin, top = {}) {
  const v = (x) => JSON.stringify(x);
  const lines = Object.entries(top).map(([k, x]) => (x && typeof x === "object" && !Array.isArray(x) ? [`${k}:`, ...Object.entries(x).map(([kk, xx]) => `  ${kk}: ${v(xx)}`)].join("\n") : `${k}: ${v(x)}`));
  if (plugin) lines.push("plugin:", ...Object.entries(plugin).map(([k, x]) => `  ${k}: ${v(x)}`));
  return lines.join("\n") + "\n";
}

export function loadWorkspace(cwd, env = process.env) {
  const root = findRoot(cwd);
  if (!root) return null;
  const yaml = readConfig(root) ?? {};
  const plugin = yaml.plugin && typeof yaml.plugin === "object" ? yaml.plugin : undefined;
  const config = { ...DEFAULTS, ...(plugin ?? {}) };
  // The plugin acts only where .lastro.yaml has a `plugin` key without `enabled: false` (or cannot be read).
  config.enabled = yaml.invalid ? true : !!plugin && plugin.enabled !== false;
  if (env.LASTRO_CLI) config.cli = env.LASTRO_CLI;
  const dir = resolve(root, config.dir);
  // The versioned folder (docs/ at the root, or the config's `docs`): features, models, subjects, proposals' text and guides.
  const docs = join(root, typeof yaml.docs === "string" ? yaml.docs : "docs");
  // How the proofs' results decide (proofs.enforcement): required, warn or none.
  const enforcement = LEVELS.includes(yaml.proofs?.enforcement) ? yaml.proofs.enforcement : "required";
  const language = typeof yaml.language === "string" ? yaml.language : undefined;
  return { root, dir, docs, config, enforcement, language, file: (name) => join(dir, name), doc: (...parts) => join(docs, ...parts), statePath: join(dir, "plugin", "state.json") };
}

// ---------------------------------------------------------------------------
// Plugin version (P-aviso-plugin-desatualizado): an installed copy older than the repository's misreads newer data.
// ---------------------------------------------------------------------------

const PLUGIN_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** The installed plugin's version, from the manifest it ships with; null when unreadable. */
export function installedVersion(pluginRoot = PLUGIN_ROOT) {
  for (const m of [".claude-plugin", ".codex-plugin"]) {
    const v = readJson(join(pluginRoot, m, "plugin.json"))?.version;
    if (typeof v === "string") return v;
  }
  return null;
}

/** The version of the lastro plugin this repository publishes in a root marketplace (Claude Code or Codex); null when none. */
export function repoPluginVersion(root) {
  for (const f of [join(".claude-plugin", "marketplace.json"), join(".agents", "plugins", "marketplace.json")]) {
    const entry = readJson(join(root, f))?.plugins?.find?.((p) => p?.name === "lastro");
    const source = typeof entry?.source === "string" ? entry.source : entry?.source?.path;
    if (typeof source !== "string") continue;
    const v = installedVersion(resolve(root, source));
    if (v) return v;
  }
  return null;
}

const triple = (v) => String(v).split("-")[0].split(".").map((n) => Number(n) || 0);

/** a < b by major, minor and patch; a pre-release suffix is ignored. */
export function olderThan(a, b) {
  const [x, y] = [triple(a), triple(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/** Runs the CLI in the repository root; every command prints one JSON object. */
export function runCli(ws, args, opts = {}) {
  const cmd = `${ws.config.cli} ${args} --dir ${shellQuote(ws.dir)}`;
  const r = spawnSync(cmd, { cwd: ws.root, shell: true, encoding: "utf8", env: opts.env ?? process.env, timeout: opts.timeout ?? 120_000 });
  let body;
  try {
    body = JSON.parse(r.stdout);
  } catch {
    body = { error: (r.stderr || r.stdout || r.error?.message || "no output").trim() };
  }
  return { code: r.status ?? 2, body, command: cmd };
}

/**
 * Quotes a path for the shell that runs the CLI. cmd.exe on Windows keeps single quotes as part of the argument, so
 * there the path goes between double quotes (a Windows path cannot hold one); elsewhere a simple path goes bare and
 * any other between single quotes, each single quote in it escaped.
 */
export const shellQuote = (s, platform = process.platform) =>
  platform === "win32" ? `"${s}"` : /^[\w./:@-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;

export function readState(ws) {
  return readJson(ws.statePath) ?? { attempts: 0, dirty: false, proposalHash: null };
}

export function writeState(ws, state) {
  mkdirSync(dirname(ws.statePath), { recursive: true });
  writeFileSync(ws.statePath, JSON.stringify(state, null, 2) + "\n");
}

/** A proposal's file in `.lastro/proposals/`, without its ending. `P-<slug>` is the name of before, until a command writes it. */
const proposalFile = (ws, ref) => [ref, ref.replace(/^P-/i, ""), `P-${ref}`].find((n) => existsSync(ws.file(join("proposals", `${n}.json`))));

/** The proposal files of `.lastro/proposals/`: not their demonstrations nor their runs. */
export function proposalFiles(ws) {
  try {
    return readdirSync(ws.file("proposals")).filter((f) => /^[a-z0-9-]+\.json$/i.test(f)).sort();
  } catch {
    return [];
  }
}

/** The proposal the CLI keeps for `ref`, its slug ("shipping-fee") or its id ("P12"), read straight from `.lastro/proposals/<slug>.json`. */
export function readProposal(ws, ref) {
  if (!ref) return undefined;
  const name = proposalFile(ws, ref);
  if (name) return readJson(ws.file(join("proposals", `${name}.json`)));
  if (!/^P[1-9]\d*$/i.test(ref)) return undefined;
  return proposalFiles(ws).map((f) => readJson(ws.file(join("proposals", f)))).find((p) => p?.id === ref.toUpperCase());
}

/** What a file next to a proposal's holds (`<slug>.demonstrations.json`). */
export const besideProposal = (ws, slug, ending) => ws.file(join("proposals", `${proposalFile(ws, slug) ?? slug}.${ending}`));

/** An intent or a decision as cited inside its proposal: "P12.I3", "i3" and "I-03" are all "I3". */
export const shortId = (id) => id.slice(id.lastIndexOf(".") + 1).replace(/^([ID])-?0*(\d+)$/i, (_, l, n) => `${l.toUpperCase()}${n}`);

/** The features with their proofs, each read from its folder (`docs/features/<slug>/<slug>.json` and `proofs/`), for the proofs an intent replaces. */
function readFeatures(ws) {
  const root = ws.doc("features");
  if (!existsSync(root)) return [];
  const json = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => readJson(join(dir, f))).filter(Boolean) : []);
  return readdirSync(root)
    .sort()
    .map((d) => {
      const f = [`${d}.json`, `F-${d}.json`].map((n) => join(root, d, n)).find((n) => existsSync(n));
      const u = f && readJson(f);
      return u && { ...u, proofs: json(join(root, d, "proofs")).map((x) => ({ ...x, feature: u.slug })) };
    })
    .filter(Boolean);
}

// A code edit after the last run makes it stale until the next one.
const staleOf = (proposal, state) => !!proposal.lastRun && state.dirty && state.proposalHash === proposal.hash;

/**
 * The proposal the plugin works on, among the open ones in list order (by file name): the last one being implemented
 * (its phase allows code edits), else the last open one.
 */
export function currentOf(open, state) {
  return open.findLast((p) => allowsCodeEdits(phaseOf(p, staleOf(p, state)))) ?? open.at(-1);
}

/**
 * Where the current proposal (see currentOf; `id` pins one, open or not) stands. Phases, in order:
 *   no-workspace · no-proposal · review-pending · needs-proofs · implementing · failed · passed
 */
export function snapshot(ws, id) {
  if (!existsSync(join(ws.root, CONFIG_FILE))) return { phase: "no-workspace", ws };
  const list = runCli(ws, "status");
  const open = (Array.isArray(list.body.proposals) ? list.body.proposals : [])
    .filter((p) => p.status !== "applied" && p.status !== "closed")
    .map((p) => readProposal(ws, p.slug))
    .filter(Boolean);
  const state = readState(ws);
  const proposal = id ? readProposal(ws, id) : currentOf(open, state);
  if (!proposal) return { phase: "no-proposal", ws, cliError: list.body.error };

  const status = runCli(ws, `status ${proposal.slug}`);
  const pending = Array.isArray(status.body.pending) ? status.body.pending : [];
  const run = proposal.lastRun;
  const stale = staleOf(proposal, state);

  const stage = status.body.proposal?.stage ?? null;
  return { phase: phaseOf(proposal, stale), ws, proposal, stage, pending: proposal.hash ? [] : pending, run: run && !stale ? run : null, stale, state, features: readFeatures(ws), cliError: status.body.error };
}

/** The phase of an open proposal: a draft, whether it is approved, has proofs, and how its last run (unless stale) went. */
export function phaseOf(proposal, stale = false) {
  const run = proposal.lastRun;
  if (proposal.status === "draft") return "draft";
  if (!proposal.hash) return "review-pending";
  if (!proposal.proofs?.length) return "needs-proofs";
  if (!run || stale) return "implementing";
  return run.ok ? "passed" : "failed";
}

/** Sealed (as the SDK's isSealed): a linked pull request, none open, one merged. A sealed proposal is never amended. */
export function isSealed(p) {
  const prs = p?.pullRequests ?? [];
  return prs.length > 0 && !prs.some((x) => x.state === "open") && prs.some((x) => x.state === "merged");
}

/**
 * Brings the states of the current proposal's open pull requests up to date with `gh pr view` (LASTRO_GH names
 * another command), recording each change with `lastro link`. Best effort: gh missing or failing changes nothing.
 */
export function refreshPullRequests(ws, proposal, env = process.env) {
  const open = (proposal?.pullRequests ?? []).filter((x) => x.state === "open");
  let changed = false;
  for (const pr of open) {
    const r = spawnSync(`${env.LASTRO_GH || "gh"} pr view ${shellQuote(pr.url)} --json state`, { cwd: ws.root, shell: true, encoding: "utf8", timeout: 15_000 });
    let state;
    try {
      state = String(JSON.parse(r.stdout).state).toLowerCase();
    } catch {
      continue;
    }
    if (state !== "merged" && state !== "closed") continue;
    if (runCli(ws, `link ${proposal.slug} ${shellQuote(pr.url)} --state ${state}`).code === 0) changed = true;
  }
  return changed;
}
/**
 * The gate lets the agent edit source code only while the current proposal is being implemented. Under enforcement
 * `none` it lets them through once the proposal is approved, with or without proofs, until it is applied.
 */
export const allowsCodeEdits = (phase, level = "required") =>
  level === "none" ? ["needs-proofs", "implementing", "failed", "passed"].includes(phase) : phase === "implementing" || phase === "failed";

/** The next thing to do, as an instruction for the agent. */
export function nextStep(s) {
  const cli = s.ws?.config.cli ?? "lastro";
  const id = s.proposal?.slug ?? "<proposal>";
  switch (s.phase) {
    case "no-workspace":
      return `Set up the workspace first: draft the model of the decision core with the user, then run \`${cli} init --model <model.json>\`.`;
    case "no-proposal":
      return s.features?.length
        ? `Write the proposed change as prose in docs/proposals/<slug>.md and run \`${cli} propose docs/proposals/<slug>.md\`.`
        : `No feature is recorded yet. If the repository already has code, start with \`${cli} scan\` and \`${cli} bootstrap\` (lastro \`bootstrap\` skill); otherwise write the first change as prose in docs/proposals/<slug>.md and run \`${cli} propose\` on it.`;
    case "draft":
      return `${id} is a draft: keep iterating on its prose in docs/proposals/${id}.md with \`${cli} draft\`, without asking for a review. Once the plan is formal, run \`${cli} propose docs/proposals/${id}.md\` to extract its intents for the user's review.`;
    case "review-pending":
      return `The user reviews the proposal like a pull request, in the review UI (\`${cli} ui ${id}\` prints its address): answer each open decision, then approve, amend or reject each intent. Without the UI, ask in the chat and record only the user's own answers (\`${cli} review ${id} --as <user> ...\`).`;
    case "needs-proofs":
      return `Every intent is reviewed. Derive the proofs with \`${cli} derive ${id}\`.`;
    case "implementing":
      return "Implement the approved intents, then end your turn: the proofs run when you stop.";
    case "failed":
      return s.proposal?.origin?.kind === "bootstrap"
        ? "This bootstrap's proofs describe the code as it is: do not change the code. Show the user each failing proof; on their word amend the intent (the reading was wrong) or reject it (the code has a bug to fix in a later proposal), then derive and prove again."
        : "Fix the code until every proof passes, without breaking the features' proofs.";
    case "passed": {
      const due = evidenceDue(s.proposal);
      // apply refuses a run that reused results of earlier ones.
      const apply = `${s.proposal?.lastRun?.outcomes?.some((x) => x.reusedFrom) ? `the proofs run once more with \`${cli} prove ${id} --fresh\` (the last run reused earlier results), and ` : ""}the user applies it with \`${cli} apply ${id}\`.`;
      if (due.signoffs.length || due.unexpected.length || due.changesRequested.length)
        return `Every proof passes, and the reviewers still owe the evidence review: show the user the snapshots, the unexpected changes and the sign-offs due (\`${cli} review ${id} --as <user> signoff <I> | request-changes <I> <note> | accept <U>\`, recording only the user's own answers). Then ${apply}`;
      return `Every proof passes. ${apply[0].toUpperCase()}${apply.slice(1)}`;
    }
  }
}

// ---------------------------------------------------------------------------
// The progress board
// ---------------------------------------------------------------------------

const VERDICT_MARK = { proved: "✓", evidenced: "≈", violated: "✗", vacuous: "!", weak: "!", "not-run": "⏸" };

/** An id as cited inside the proposal: "shipping-fee.I3" reads "I3"; anything else stays. */
const short = (s, id) => (/\.[ID]-?\d+$/.test(id) ? shortId(id) : id);

/** An intent goes forward once it has the approvals the proposal's policy requires, like a pull request. */
function approvalsOf(p, i) {
  if (i.status !== "approved" && i.status !== "amended") return 0;
  return (i.approvals ?? []).filter((a) => p.policy?.submitterCanApprove !== false || a !== p.submittedBy).length;
}
const requiredOf = (p) => Math.max(1, Number(p?.policy?.approvals ?? 1));
const isApproved = (p, i) => approvalsOf(p, i) >= requiredOf(p);

/**
 * What the reviewers still owe after the proof run (the SDK's dueOf): sign-offs of the intents beyond proof for human
 * judgment, unexpected changes not accepted, and intents a reviewer requested changes on.
 */
export function evidenceDue(p) {
  if (!p?.lastRun) return { signoffs: [], unexpected: [], changesRequested: [] };
  const need = requiredOf(p);
  const judgment = (p.intents ?? []).filter((i) => i.status !== "rejected" && i.provability === "beyond-proof" && i.beyondProofReason === "human-judgment").map((i) => i.id);
  const signoffs = p.signoffs ?? [];
  const changesRequested = judgment.filter((i) => signoffs.some((x) => x.intent === i && x.verdict === "changes-requested"));
  const due = judgment.filter((i) => !changesRequested.includes(i) && new Set(signoffs.filter((x) => x.intent === i && x.verdict === "signed-off").map((x) => x.by)).size < need);
  const unexpected = (p.unexpected ?? []).filter((u) => new Set(u.acceptedBy ?? []).size < need).map((u) => u.id);
  return { signoffs: due, unexpected, changesRequested };
}

/** Counts for the one-line view and for tests. */
export function tally(s) {
  const p = s.proposal;
  const intents = p?.intents ?? [];
  const decisions = p?.decisions ?? [];
  const proofs = p?.proofs ?? [];
  const own = (s.run?.outcomes ?? []).filter((o) => o.role === "proposal");
  const passed = own.filter((o) => o.passed).length;
  return {
    intents: intents.length,
    approved: intents.filter((i) => isApproved(p, i)).length,
    rejected: intents.filter((i) => i.status === "rejected").length,
    decisions: decisions.length,
    answered: decisions.filter((d) => d.chosen !== undefined && d.chosen !== null).length,
    proofs: proofs.length,
    passed: s.run ? passed : 0,
    failed: s.run ? own.length - passed : 0,
    // Proofs that could not run here are counted apart from the ones the change broke (P-aplicar-com-regressoes-de-ambiente).
    regressions: (s.run?.outcomes ?? []).filter((o) => o.role === "regression" && !o.passed && o.verdict !== "not-run").length,
    notRun: (s.run?.outcomes ?? []).filter((o) => o.role !== "superseded" && o.verdict === "not-run").length,
  };
}

// ---------------------------------------------------------------------------
// The project's language (P-013): `.lastro.yaml` `language`. The board, the status line and the Markdown
// review show their labels in it when Lastro ships it (en-US, pt-BR), in en-US otherwise. What people and the AI
// wrote (names, descriptions, quotes), ids and commands stay as they are; so do the instructions to the agent.
// ---------------------------------------------------------------------------

const PT_BR = {
  "not set up": "não configurado",
  "no proposal yet": "nenhuma proposta ainda",
  "waiting for the user's review": "esperando a revisão do usuário",
  "reviewed, proofs not derived yet": "revisada, provas ainda não derivadas",
  "proofs ready, implementation in progress": "provas prontas, implementação em andamento",
  "proofs FAILED": "provas FALHARAM",
  "all proofs PASSED": "todas as provas PASSARAM",
  "draft, still being discussed (no review yet)": "rascunho, ainda em discussão (sem revisão)",
  new: "novo",
  changed: "alterado",
  removed: "removido",
  "review {approved}/{intents} intents approved · {answered}/{decisions} decisions answered": "revisão {approved}/{intents} intents aprovados · {answered}/{decisions} decisões respondidas",
  "{approved}/{intents} intents approved · proofs not derived yet": "{approved}/{intents} intents aprovados · provas ainda não derivadas",
  "{n} proofs pending": "{n} provas pendentes",
  "proofs {passed}/{proofs} passed": "provas {passed}/{proofs} passaram",
  "{n} failed": "{n} falharam",
  "{n} regressions": "{n} regressões",
  PASSED: "PASSOU",
  FAILED: "FALHOU",
  "{n} intent": "{n} intent",
  "{n} intents": "{n} intents",
  "{n} feature": "{n} feature",
  "{n} features": "{n} features",
  "{id} {name}, for review:": "{id} {name}, para revisão:",
  "{intents} on {features}, {approved} approved · {open} of {decisions} decisions open": "{intents} em {features}, {approved} aprovados · {open} de {decisions} decisões abertas",
  Decisions: "Decisões",
  "(recommended)": "(recomendada)",
  amended: "emendado",
  approved: "aprovado",
  rejected: "rejeitado",
  "{n}/{required} approvals": "{n}/{required} aprovações",
  "to review": "a revisar",
  "description stale": "descrição desatualizada",
  "Derived proofs": "Provas derivadas",
  "Open threads": "Threads abertas",
  "on {target}": "em {target}",
  "Intents      {n} extracted on {features}": "Intents      {n} extraídos em {features}",
  "Intents      none yet": "Intents      nenhum ainda",
  "Decisions    {answered}/{decisions} answered": "Decisões     {answered}/{decisions} respondidas",
  "Approval     {approved}/{intents} intents approved": "Aprovação    {approved}/{intents} intents aprovados",
  ", {n} rejected": ", {n} rejeitados",
  "Proofs       {n} derived": "Provas       {n} derivadas",
  "Proofs       not derived": "Provas       não derivadas",
  "Verification {passed}/{proofs} passed": "Verificação  {passed}/{proofs} passaram",
  ", {n} failed": ", {n} falharam",
  ", {n} regressions": ", {n} regressões",
  "Verification not run": "Verificação  não executada",
  "Decisions to make": "Decisões a tomar",
  Proofs: "Provas",
  "Regressions (features' proofs this change broke)": "Regressões (provas de features que esta mudança quebrou)",
  "Not run here (not a failure of the code)": "Não rodaram aqui (não é falha do código)",
  "not run here, waived by {by}: {reason}": "não rodou aqui, dispensada por {by}: {reason}",
  ", {n} not run here": ", {n} não rodaram aqui",
  "{n} not run here": "{n} não rodaram aqui",
  "{id} is replaced by this change but still passes: the behavior may not have changed": "{id} é substituída por esta mudança mas ainda passa: o comportamento pode não ter mudado",
  "Next:": "Próximo passo:",
  "{id} beyond proof ({reason}): needs a human sign-off": "{id} além da prova ({reason}): precisa do aceite de uma pessoa",
  "no proposal to review.": "nenhuma proposta para revisar.",
};
const TEXTS = { "pt-BR": PT_BR };

/** The language the plugin's labels are shown in: the project's, when Lastro ships it; en-US otherwise. */
export function textLanguage(ws) {
  const tag = ws?.language;
  if (typeof tag !== "string") return "en-US";
  const [l, ...r] = tag.split("-");
  const norm = [l.toLowerCase(), ...r.map((x) => (x.length === 2 ? x.toUpperCase() : x))].join("-");
  return TEXTS[norm] ? norm : "en-US";
}

/** A label in the project's language (the English text is the key; `{name}` holes come from vars). */
function tr(s, en, vars) {
  const text = TEXTS[textLanguage(s?.ws)]?.[en] ?? en;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text;
}

const PHASE_LABEL = {
  "no-workspace": "not set up",
  "no-proposal": "no proposal yet",
  draft: "draft, still being discussed (no review yet)",
  "review-pending": "waiting for the user's review",
  "needs-proofs": "reviewed, proofs not derived yet",
  implementing: "proofs ready, implementation in progress",
  failed: "proofs FAILED",
  passed: "all proofs PASSED",
};
const phaseLabel = (s) => tr(s, PHASE_LABEL[s.phase]);

/** One line, for a status line or a short system message. */
export function renderLine(s) {
  const t = tally(s);
  const head = s.proposal ? `Lastro ${s.proposal.slug}` : "Lastro";
  switch (s.phase) {
    case "no-workspace":
    case "no-proposal":
    case "draft":
      return `${head} · ${phaseLabel(s)}`;
    case "review-pending":
      return `${head} · ${tr(s, "review {approved}/{intents} intents approved · {answered}/{decisions} decisions answered", t)}`;
    case "needs-proofs":
      return `${head} · ${tr(s, "{approved}/{intents} intents approved · proofs not derived yet", t)}`;
    case "implementing":
      return `${head} · ${tr(s, "{n} proofs pending", { n: t.proofs })} · ○ ${t.proofs}`;
    default:
      return `${head} · ${tr(s, "proofs {passed}/{proofs} passed", t)}${t.failed ? ` · ✗ ${tr(s, "{n} failed", { n: t.failed })}` : ""}${t.regressions ? ` · ✗ ${tr(s, "{n} regressions", { n: t.regressions })}` : ""}${t.notRun ? ` · ⏸ ${tr(s, "{n} not run here", { n: t.notRun })}` : ""} · ${tr(s, s.phase === "passed" ? "PASSED" : "FAILED")}`;
  }
}

/** Board width: long statements wrap under their text instead of running past the terminal's edge. */
const BOARD_WIDTH = 100;

/** Word-wraps one board line: `first` prefixes its first line, `rest` the lines that continue it. */
export function wrap(text, first, rest, width = BOARD_WIDTH) {
  const lines = [];
  let line = first;
  let empty = true;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!empty && line.length + 1 + word.length > width) {
      lines.push(line);
      line = rest + word;
    } else line += (empty || line.endsWith(" ") ? "" : " ") + word;
    empty = false;
  }
  lines.push(line);
  return lines;
}

const plural = (n, word, s) => tr(s, n === 1 ? `{n} ${word}` : `{n} ${word}s`, { n });

const CHANGE_LABEL = { add: "new", modify: "changed", remove: "removed" };

/** Every feature an intent affects, the first one first (`also` holds the others). */
export const affectsOf = (i) => [i, ...(i.also ?? [])];

/** One line per feature an intent affects: its id, name and change, then the sentence that changes when `sentences`. */
function affectLines(s, i, sentences) {
  return affectsOf(i).map((a) => {
    const c = s.proposal.features.find((x) => x.feature === a.feature);
    const head = `${a.feature}${c ? ` ${c.name}` : ""} (${tr(s, CHANGE_LABEL[a.change ?? c?.change])}${c?.stale ? `, ${tr(s, "description stale")}` : ""})`;
    const flat = (x) => (x ?? "").replace(/\s+/g, " ").trim();
    const before = flat(a.sentence?.before);
    const text = [before && `~~${before}~~`, flat(a.sentence?.after)].filter(Boolean).join(" ");
    return sentences && text ? `${head}: ${text}` : head;
  });
}

/** One proof in the readable notation, from `lastro show <id> --json`; undefined when the CLI cannot show it. */
export function notationOf(s, id) {
  if (!s.ws?.config?.cli) return undefined;
  const r = runCli(s.ws, `show ${id} --json`);
  return r.code === 0 && typeof r.body.text === "string" ? r.body.text : undefined;
}

/** A proof's notation as a code block under a list item, indented by `pad`. */
function notationBlock(s, id, pad) {
  const text = notationOf(s, id);
  return text ? [`${pad}\`\`\``, ...text.split("\n").map((x) => `${pad}${x}`), `${pad}\`\`\``] : [];
}

/** The proofs an intent breaks on purpose, with what each one guaranteed. */
function replacedLines(s, i) {
  const all = (s.features ?? []).flatMap((u) => u.proofs ?? []);
  return affectsOf(i).flatMap((a) => a.replaces ?? []).map((r) => {
    const old = all.find((x) => x.slug === r.proof);
    return { id: r.proof, line: `replaces ${r.proof}${old ? ` (${old.description})` : ""}: ${r.reason}` };
  });
}

/** Where a bootstrap intent was read: its confidence, files, tests and commits. */
function groundsLine(g) {
  const parts = [`${g.confidence} confidence`];
  if (g.files?.length) parts.push(`files ${g.files.map((f) => `\`${f}\``).join(", ")}`);
  if (g.tests?.length) parts.push(`tests ${g.tests.map((t) => `\`${t}\``).join(", ")}`);
  if (g.commits?.length) parts.push(`commits ${g.commits.map((c) => `\`${c.slice(0, 7)}\``).join(", ")}`);
  return `↳ ${parts.join("; ")}`;
}

/** Word-level diff (longest common subsequence): [{ op: "same" | "add" | "del", text }]. */
export function wordDiff(before, after) {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--) L[x][y] = a[x] === b[y] ? L[x + 1][y + 1] + 1 : Math.max(L[x + 1][y], L[x][y + 1]);
  const out = [];
  const push = (op, text) => (out.at(-1)?.op === op ? (out.at(-1).text += ` ${text}`) : out.push({ op, text }));
  let x = 0, y = 0;
  while (x < n && y < m) {
    if (a[x] === b[y]) (push("same", a[x]), x++, y++);
    else if (L[x + 1][y] >= L[x][y + 1]) push("del", a[x++]);
    else push("add", b[y++]);
  }
  while (x < n) push("del", a[x++]);
  while (y < m) push("add", b[y++]);
  return out;
}

/** Why an approved intent came back to review, and what changed since the approval, as Markdown lines. */
function previousLines(p, i) {
  if (!i.previous) return [];
  const slugs = affectsOf(i).map((a) => p.features.find((c) => c.feature === a.feature)?.slug ?? a.feature);
  const then = i.previous.features ?? [i.previous.feature];
  const who = i.previous.approvals.join(", ") || "the reviewer";
  const list = (xs) => xs.map((x) => `\`${x}\``).join(", ");
  const entered = slugs.filter((x) => !then.includes(x));
  const left = then.filter((x) => !slugs.includes(x));
  const several = then.length > 1 || slugs.length > 1;
  const moves = several ? [entered.length && `now also affects ${list(entered)}`, left.length && `no longer affects ${list(left)}`].filter(Boolean).join("; ") : "";
  const same = i.previous.description.replace(/\s+/g, " ").trim().toLowerCase() === i.description.replace(/\s+/g, " ").trim().toLowerCase();
  if (same && moves) return [`↺ came back only because the features it affects changed: ${moves}; the text is what ${who} approved`];
  if (same && !entered.length) return [`↺ came back because its views changed since ${who} approved them; the text is the same`];
  if (same) return [`↺ came back only because it moved from feature \`${i.previous.feature}\` to \`${slugs[0]}\`; the text is what ${who} approved`];
  const diff = wordDiff(i.previous.description, i.description).map((d) => (d.op === "add" ? `**${d.text}**` : d.op === "del" ? `~~${d.text}~~` : d.text)).join(" ");
  return [`↺ came back because its text changed since ${who} approved it: ${diff}${moves ? `; it ${moves}` : ""}`];
}

/**
 * The review as Markdown, for the agent to show the user as-is: the open decisions, then each intent once, with the
 * features it affects and the sentence it changes in each, the quote it came from and the proofs it replaces. Every
 * item starts with a list marker, so chat apps that join single newlines still show one per line.
 */
export function renderReview(s) {
  const p = s.proposal;
  if (!p) return `Lastro: ${tr(s, "no proposal to review.")} ${nextStep(s)}`;
  const required = requiredOf(p);
  const open = p.decisions.filter((d) => d.chosen === undefined || d.chosen === null);
  const t = tally(s);
  const out = [
    `**${tr(s, "{id} {name}, for review:", { id: p.slug, name: p.name })}** ${tr(s, "{intents} on {features}, {approved} approved · {open} of {decisions} decisions open", { intents: plural(t.intents, "intent", s), features: plural(p.features.length, "feature", s), approved: t.approved, open: open.length, decisions: t.decisions })}`,
  ];
  if (p.origin?.kind === "bootstrap")
    out.push("", `_Bootstrap: read from ${p.origin.head ? `commit ${p.origin.head.slice(0, 12)}` : "the working tree"}${p.origin.scope?.length ? `, scope ${p.origin.scope.join(", ")}` : ""}. Each intent is what the code does today; check its grounds._`);
  if (open.length) {
    out.push("", `**${tr(s, "Decisions")}**`, "");
    for (const d of open) {
      out.push(`- **${d.id}** ${d.question}`);
      d.options.forEach((o, n) => out.push(`  ${n}. ${o.label ?? o}${o.consequence ? `: ${o.consequence}` : ""}${n === d.recommended ? ` _${tr(s, "(recommended)")}_` : ""}`));
    }
  }
  const status = (i) =>
    tr(s, isApproved(p, i) ? (i.status === "amended" ? "amended" : "approved") : i.status === "rejected" ? "rejected" : required > 1 ? "{n}/{required} approvals" : "to review", { n: approvalsOf(p, i), required });
  if (p.intents.length) out.push("", "**Intents**", "");
  for (const i of p.intents) {
    out.push(`- **${short(s, i.id)}** ${i.description} _(${status(i)})_`);
    for (const l of previousLines(p, i)) out.push(`  ${l}`);
    if (i.grounds) out.push(`  ${groundsLine(i.grounds)}`);
    else if (i.source?.quote) out.push(`  > ${i.source.quote.replace(/\s+/g, " ").trim()}`);
    for (const l of affectLines(s, i, true)) out.push(`  - ${l}`);
    for (const r of replacedLines(s, i)) out.push(`  - ⚠ ${r.line}`, ...notationBlock(s, r.id, "    "));
  }
  if (p.proofs?.length) {
    out.push("", `**${tr(s, "Derived proofs")}**`, "");
    for (const pr of p.proofs) out.push(`- **${pr.slug}** ${pr.description} _(${short(s, pr.intent ?? pr.feature)})_`, ...notationBlock(s, pr.slug, "  "));
  }
  const threads = (p.threads ?? []).filter((x) => !x.resolved);
  if (threads.length) {
    out.push("", `**${tr(s, "Open threads")}**`, "");
    for (const x of threads) out.push(`- **${x.id}** ${tr(s, "on {target}", { target: short(s, x.on) })}, ${x.by}: ${x.comments.at(-1)?.text ?? ""}`);
  }
  const notRun = notRunLines(s);
  if (notRun.length) out.push("", `**${tr(s, "Not run here (not a failure of the code)")}**`, "", ...notRun.map((l) => `- ${l}`));
  out.push(...evidenceLines(s));
  return out.join("\n");
}

/** One line per proof that could not run on this machine: ⏸, its note, and who waived it and why. */
function notRunLines(s) {
  const waivers = s.proposal?.waivers ?? [];
  return (s.run?.outcomes ?? [])
    .filter((o) => o.role !== "superseded" && o.verdict === "not-run")
    .map((o) => {
      const w = waivers.find((x) => x.proof === o.proof);
      return `⏸ ${short(s, o.proof)} ${o.feature}${o.note ? `: ${o.note}` : ""}${w ? ` · ${tr(s, "not run here, waived by {by}: {reason}", w)}` : ""}`;
    });
}

/** The before and after evidence: the snapshots' paths, the unexpected changes and the sign-offs still due. */
export function evidenceLines(s) {
  const p = s.proposal;
  if (!p) return [];
  const out = [];
  const snaps = p.snapshots ?? [];
  if (snaps.length) {
    out.push("", `**Snapshots** (in \`.lastro/\`; open them to compare before and after)`, "");
    for (const x of snaps) out.push(`- \`${x.path}\` (${x.kind}, ${x.side}${x.intent !== "repository" ? `, ${short(s, x.intent)}` : ""})`);
    for (const c of (p.comparisons ?? []).filter((c) => c.diff?.length || c.changedRows?.length || c.pixelShare))
      out.push(`  - ${short(s, c.intent)} ${c.name}: ${c.pixelShare !== undefined ? `${(c.pixelShare * 100).toFixed(2)}% of pixels changed` : c.diff ? `${c.diff.length} field change(s)${c.breaking ? ", breaking" : ""}` : `${c.changedRows.length} example(s) changed`}`);
  }
  const due = evidenceDue(p);
  const unexpected = p.unexpected ?? [];
  if (unexpected.length) {
    out.push("", "**Unexpected changes** (an output changed where no approved intent applies)", "");
    for (const u of unexpected)
      out.push(`- **${u.id}** ${short(s, u.intent)} ${JSON.stringify(u.input)}: ${JSON.stringify(u.before)} → ${JSON.stringify(u.after)} _(${due.unexpected.includes(u.id) ? "to accept" : `accepted by ${u.acceptedBy.join(", ")}`})_`);
  }
  if (due.signoffs.length || due.changesRequested.length) {
    out.push("", "**Sign-offs due** (intents beyond proof: look at their before and after snapshots)", "");
    for (const i of due.signoffs) out.push(`- **${short(s, i)}** waits for a sign-off or a request for changes`);
    for (const i of due.changesRequested) out.push(`- **${short(s, i)}** changes requested: ${(p.signoffs ?? []).filter((x) => x.intent === i && x.verdict === "changes-requested").map((x) => `${x.by}: ${x.note ?? ""}`).join("; ")}`);
  }
  return out;
}

const STAGES = [
  ["proposed", "Proposed"],
  ["in-review", "In review"],
  ["implementing", "Implementing"],
  ["testing", "Testing"],
  ["done", "Done"],
];

/** The proposal's stage (P-017, from `lastro status`) as one line, the current stage marked, like the SDK's stageLine. */
export function stageLine(stage) {
  if (!stage) return "";
  if (stage.stage === "draft") return "● Draft, iterating · not ready for review";
  const k = STAGES.findIndex(([id]) => id === stage.stage);
  const line = STAGES.map(([, label], i) => `${i < k ? "✓" : i === k ? "●" : "○"} ${label}${i === k && stage.outcome ? ` (${stage.outcome})` : ""}`).join(" › ");
  return stage.closed ? `${line} · closed` : line;
}

/** What the code did on the counterexample: its output, or the error it threw. */
const happened = (c) => (c.error !== undefined ? `threw ${JSON.stringify(c.error)}` : JSON.stringify(c.output));

/** The full board: stages, the review while it is open, and one line per proof. */
export function renderBoard(s) {
  if (s.phase === "no-workspace") return `Lastro · ${phaseLabel(s)}\n${nextStep(s)}`;
  const p = s.proposal;
  const t = tally(s);
  const out = [`Lastro${p ? ` · ${p.slug} ${p.name}` : ""} · ${phaseLabel(s)}`, ...(s.stage ? [`Stage: ${stageLine(s.stage)}`] : []), ""];
  const reviewDone = !!p?.hash;
  const stage = (done, current, label) => out.push(`  ${done ? "✓" : current ? "▸" : "○"} ${label}`);
  stage(!!p, s.phase === "no-proposal", t.intents ? tr(s, "Intents      {n} extracted on {features}", { n: t.intents, features: plural(p.features.length, "feature", s) }) : tr(s, "Intents      none yet"));
  stage(!!p && t.decisions === t.answered, s.phase === "review-pending", tr(s, "Decisions    {answered}/{decisions} answered", t));
  stage(reviewDone, s.phase === "review-pending", `${tr(s, "Approval     {approved}/{intents} intents approved", t)}${t.rejected ? tr(s, ", {n} rejected", { n: t.rejected }) : ""}`);
  stage(!!t.proofs, s.phase === "needs-proofs", t.proofs ? tr(s, "Proofs       {n} derived", { n: t.proofs }) : tr(s, "Proofs       not derived"));
  stage(
    s.phase === "passed",
    ["implementing", "failed"].includes(s.phase),
    s.run ? `${tr(s, "Verification {passed}/{proofs} passed", t)}${t.failed ? tr(s, ", {n} failed", { n: t.failed }) : ""}${t.regressions ? tr(s, ", {n} regressions", { n: t.regressions }) : ""}${t.notRun ? tr(s, ", {n} not run here", { n: t.notRun }) : ""}` : tr(s, "Verification not run"),
  );

  if (s.phase === "review-pending") {
    const open = p.decisions.filter((d) => d.chosen === undefined || d.chosen === null);
    if (open.length) {
      out.push("", `  ${tr(s, "Decisions to make")}`);
      for (const d of open) out.push(`    ? ${d.id} ${d.question}`, ...d.options.map((o, i) => `        ${i}. ${o.label ?? o}${i === d.recommended ? ` ${tr(s, "(recommended)")}` : ""}`));
    }
    const required = requiredOf(p);
    if (p.intents.length) out.push("", "  Intents");
    for (const i of p.intents) {
      const id = short(s, i.id);
      const mark = isApproved(p, i) ? "✓" : i.status === "rejected" ? "✗" : "○";
      const votes = required > 1 && i.status !== "rejected" ? ` (${tr(s, "{n}/{required} approvals", { n: approvalsOf(p, i), required })})` : "";
      const indent = `    ${" ".repeat(mark.length + id.length + 2)}`;
      out.push(...wrap(`${mark} ${id}${votes} ${i.description}`, "    ", indent));
      for (const l of affectLines(s, i, false)) out.push(...wrap(l, indent, `${indent}  `));
      for (const r of replacedLines(s, i)) out.push(...wrap(`⚠ ${r.line}`, indent, `${indent}  `));
    }
  }

  if (t.proofs) {
    out.push("", `  ${tr(s, "Proofs")}`);
    const results = new Map((s.run?.outcomes ?? []).filter((o) => o.role === "proposal").map((o) => [o.proof, o]));
    for (const x of p.proofs) {
      const r = results.get(x.slug);
      const mark = r ? (VERDICT_MARK[r.verdict] ?? "?") : "○";
      const verdict = r ? r.verdict : "pending";
      const id = x.slug;
      out.push(...wrap(`${x.description} [${short(s, x.intent)}]`, `    ${mark} ${id} ${verdict.padEnd(9)} `, `    ${" ".repeat(mark.length + id.length + 12)}`));
      if (r?.counterexample) out.push(`        counterexample ${JSON.stringify(r.counterexample.input)} → ${happened(r.counterexample)}`);
    }
    for (const i of p.intents.filter((i) => i.provability === "beyond-proof" && i.status !== "rejected"))
      out.push(`    – ${tr(s, "{id} beyond proof ({reason}): needs a human sign-off", { id: short(s, i.id), reason: i.beyondProofReason })}`);
  }
  if (s.run) {
    const regressions = s.run.outcomes.filter((o) => o.role === "regression" && !o.passed && o.verdict !== "not-run");
    if (regressions.length) {
      out.push("", `  ${tr(s, "Regressions (features' proofs this change broke)")}`);
      for (const r of regressions) out.push(`    ✗ ${r.proof} ${r.feature}${r.counterexample ? ` counterexample ${JSON.stringify(r.counterexample.input)} → ${happened(r.counterexample)}` : ""}`);
    }
    const notRun = notRunLines(s);
    if (notRun.length) out.push("", `  ${tr(s, "Not run here (not a failure of the code)")}`, ...notRun.map((l) => `    ${l}`));
    for (const id of s.run.replacedStillPass ?? []) out.push(`    ! ${tr(s, "{id} is replaced by this change but still passes: the behavior may not have changed", { id })}`);
  }
  if (s.phase !== "passed" || p) out.push("", `${tr(s, "Next:")} ${nextStep(s)}`);
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// Paths touched by an edit tool (Claude Code: Edit/Write/MultiEdit/NotebookEdit; Codex: apply_patch)
// ---------------------------------------------------------------------------

export function editedPaths(toolInput) {
  const out = new Set();
  for (const k of ["file_path", "notebook_path", "path"]) if (typeof toolInput?.[k] === "string") out.add(toolInput[k]);
  const visit = (v) => {
    if (typeof v === "string") {
      for (const m of v.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)) out.add(m[1].trim());
      for (const m of v.matchAll(/^\*\*\* Move to: (.+)$/gm)) out.add(m[1].trim());
    } else if (v && typeof v === "object") for (const x of Object.values(v)) visit(x);
  };
  visit(toolInput);
  return [...out];
}

export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      re += glob[i + 2] === "/" ? "(?:.*/)?" : ".*";
      i += glob[i + 2] === "/" ? 2 : 1;
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/** How the gate treats one path: "free" (always allowed), "generated" (CLI only), "config", or "code". */
export function classify(ws, cwd, p) {
  const abs = isAbsolute(p) ? p : resolve(cwd, p);
  const rel = relative(ws.root, abs).split(sep).join("/");
  if (rel.startsWith("..")) return "free"; // outside the repository
  if (rel === CONFIG_FILE) return "config";
  const inWs = relative(ws.dir, abs).split(sep).join("/");
  if (!inWs.startsWith("..")) {
    if (isGenerated(inWs)) return "generated";
    return "free"; // handoff answers, notes
  }
  const inDocs = relative(ws.docs, abs).split(sep).join("/");
  if (!inDocs.startsWith("..")) {
    if (isGeneratedDoc(inDocs)) return "generated";
    return "free"; // proposals' text, demonstration guides
  }
  if (ws.config.allow.some((g) => globToRegExp(g).test(rel))) return "free";
  return "code";
}

/** A `lastro review` command that records the user's approval or answer. */
const AGENT_AS = /--as[\s=]+["']?(claude|codex|agent|assistant|ai|bot)\b/i;

/**
 * The review actions a command records under an agent's name. An agent answers a comment in its thread (`reply`);
 * anything else would review its own proposal.
 */
export function agentActions(raw) {
  const cmd = raw.replace(/"[^"]*"|'[^']*'/g, (q) => q.replace(/[\n;&|]/g, " "));
  return [...cmd.matchAll(/(?:\blastro(?:-go)?\b|cli\.js\b)[^\n;&|]*?\breview\b([^\n;&|]*)/g)]
    .filter(([, rest]) => AGENT_AS.test(rest))
    .map(([, rest]) => rest.replace(/--[a-z-]+(?:\s+|=)("[^"]*"|'[^']*'|\S+)/g, " ").trim().split(/\s+/)[1] ?? "");
}

export function isReviewCommand(raw) {
  // What separates commands counts only outside quotes: a quoted phrase may hold it.
  const cmd = raw.replace(/"[^"]*"|'[^']*'/g, (q) => q.replace(/[\n;&|]/g, " "));
  return /\blastro(?:-go)?\b[^\n;&|]*\breview\b[^\n;&|]*\b(?:approve|approve-all|answer|amend|reject|resolve|rewrite|recombine|signoff|request-changes|accept|reference)\b/.test(cmd) || /cli\.js\b[^\n;&|]*\breview\b/.test(cmd);
}

export const isLastroCommand = (cmd) => /\blastro(?:-go)?\b|lastro[/\\].*cli\.js/.test(cmd);
