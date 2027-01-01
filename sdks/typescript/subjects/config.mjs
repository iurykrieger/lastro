// The project's configuration in .lastro.yaml and the subjects in docs/subjects (essential-config-in-lastro-yaml)
// as subjects Lastro can prove: each export takes a model's inputs (docs/models/M-<name>.json) and runs the real CLI
// (dist/src/cli.js, in process) or workspace on a throwaway repository, or reads this repository's own files. Build
// first with `npm run build -w lastro`.
import "./commands.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { main } from "../dist/src/cli.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { readProjectConfig, setYamlKey } from "../dist/src/workspace.js";
import { resolveLanguage } from "../dist/src/language.js";
import { createReviewApi } from "../dist/src/workspace.js";
import * as Lastro from "../dist/src/index.js";
import { otherCli } from "./toolchain.mjs";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const CLI = join(REPO, "sdks", "typescript", "dist", "src", "cli.js");

const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const PROSE = "Return the input unchanged.";
const extraction = (slug) => ({
  name: `Echo ${slug}`, slug, description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: slug, provability: "formal", beyondProofReason: "none", quote: PROSE, replaces: [] }],
  features: [{ slug, change: "add", name: `Echo ${slug}`, after: "The code returns its input unchanged." }],
});
const proof = (intent, subject = "toy", slug = "y-is-x") => ({
  intent, slug, name: "y is x", description: "y is always x.", model: "toy", subject, kind: "clause",
  requires: "", ensures: JSON.stringify({ op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] }), assumptions: [], inputJson: "", expect: "", replaces: [],
});
const ECHO = "export default ({ x }) => ({ y: x });\n";
const BROKEN = "export default ({ x }) => ({ y: x === 3 ? 4 : x });\n";

// Runs f on a throwaway git repository with the toy model, an echo and a broken subject, then deletes it.
async function withRoot(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-config-subject-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "echo.mjs"), ECHO);
    writeFileSync(join(root, "broken.mjs"), BROKEN);
    writeFileSync(join(root, "prose.md"), PROSE + "\n");
    const dir = join(root, ".lastro");
    const yamlPath = join(root, ".lastro.yaml");
    const c = {
      root,
      dir,
      yamlPath,
      cli: (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]),
      yaml: () => (existsSync(yamlPath) ? readFileSync(yamlPath, "utf8") : undefined),
      set: (path, value) => writeFileSync(yamlPath, setYamlKey(c.yaml() ?? "", path, value)),
    };
    return await f(c);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

async function answering(cli, argv, answer) {
  for (let k = 0; k < 5; k++) {
    const r = await cli(...argv);
    if (r.code !== 3) return r;
    writeFileSync(r.body.answer, JSON.stringify(answer(r.body.step)));
  }
  throw new Error("the CLI kept asking");
}

/** Proposes <slug> from prose.md; approved: reviewed by ana; derived: its one proof (on `subject`) derived. */
async function propose(c, slug, { approved = true, derived = true, subject = "toy", proofSlug = "y-is-x" } = {}) {
  writeFileSync(join(c.root, `${slug}.md`), PROSE + "\n");
  await answering(c.cli, ["propose", join(c.root, `${slug}.md`), "--as", "ana"], () => extraction(slug));
  if (!approved) return;
  await c.cli("review", `${slug}`, "--as", "ana", "approve-all");
  if (!derived) return;
  const r = await answering(c.cli, ["derive", `${slug}`], () => ({ proofs: [proof(`${slug}.I1`, subject, proofSlug)], decisions: [] }));
  if (r.code !== 0) throw new Error(`derive failed: ${JSON.stringify(r.body)}`);
}

// I1, I18, I21, I22: what each key of .lastro.yaml gives, its defaults, and the old files that are not read.
export async function projectConfig({ languageSet, approvals, submitterSet, enforcementSet, legacy }) {
  return withRoot(async (c) => {
    const lines = [];
    if (languageSet) lines.push("language: pt-BR");
    if (approvals !== "absent" || submitterSet) lines.push("review:");
    if (approvals !== "absent") lines.push(`  approvals: ${approvals === "zero" ? 0 : 2}`);
    if (submitterSet) lines.push("  submitterCanApprove: false");
    if (enforcementSet) lines.push("proofs:", "  enforcement: warn");
    writeFileSync(c.yamlPath, lines.join("\n") + (lines.length ? "\n" : ""));
    if (legacy) {
      mkdirSync(c.dir, { recursive: true });
      writeFileSync(join(c.dir, "config.json"), JSON.stringify({ subjects: {}, review: { approvals: 3, submitterCanApprove: false }, language: "fr-FR" }));
      writeFileSync(join(c.dir, "plugin.json"), JSON.stringify({ enabled: true, cli: "lastro" }));
    }
    const ws = openWorkspace(c.dir);
    const cfg = ws.config();
    // A new proposal takes its policy from the configuration.
    await answering(c.cli, ["propose", join(c.root, "prose.md"), "--as", "ana"], () => extraction("echo"));
    const policy = ws.proposal("echo").policy;
    return {
      language: resolveLanguage(cfg.language).language,
      approvals: Math.min(3, policy.approvals),
      submitterCanApprove: policy.submitterCanApprove,
      enforcement: cfg.enforcement,
      pluginActive: !!cfg.plugin && cfg.plugin.enabled !== false,
      docs: (cfg.docs ?? "docs") === "docs" ? "docs" : "other",
      guides: ws.guidesFolder() === "docs/demonstrations" ? "docs/demonstrations" : "other",
    };
  });
}

// I2: an unknown key warns and the command runs; an invalid value or invalid YAML stops it with exit 2.
export async function configErrors({ problem }) {
  return withRoot(async (c) => {
    await c.cli("init");
    const yaml = c.yaml();
    if (problem === "unknown-key") writeFileSync(c.yamlPath, yaml + "colour: blue\n");
    if (problem === "bad-value") writeFileSync(c.yamlPath, yaml.replace("enforcement: required", "enforcement: strict"));
    if (problem === "bad-yaml") writeFileSync(c.yamlPath, yaml + "review: [open\n");
    const r = await c.cli("status");
    const text = [r.body.error ?? "", ...(r.body.warnings ?? [])].join("\n");
    return {
      exit: r.code,
      warned: (r.body.warnings ?? []).some((w) => w.includes("colour")),
      namesKey: problem === "unknown-key" ? text.includes("colour") : problem === "bad-value" ? text.includes("proofs.enforcement") : text.includes(".lastro.yaml"),
      listsValues: text.includes("required, warn, none"),
      ran: r.code !== 2 && typeof r.body.status === "string",
    };
  });
}

// I3: proposing, reviewing, deriving, proving and applying leave .lastro.yaml byte for byte as it was.
export async function configUntouched({ step }) {
  return withRoot(async (c) => {
    await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs");
    writeFileSync(c.yamlPath, `# ours\n${c.yaml()}colour: blue # an unknown key stays\n`);
    const before = c.yaml();
    const steps = ["propose", "review", "derive", "prove", "apply"];
    const upTo = steps.indexOf(step);
    await answering(c.cli, ["propose", join(c.root, "prose.md"), "--as", "ana"], () => extraction("echo"));
    if (upTo >= 1) await c.cli("review", "echo", "--as", "ana", "approve-all");
    if (upTo >= 2) await answering(c.cli, ["derive", "echo"], () => ({ proofs: [proof("echo.I1")], decisions: [] }));
    if (upTo >= 3) await c.cli("prove", "echo");
    if (upTo >= 4) {
      const r = await c.cli("apply", "echo");
      if (r.code !== 0) throw new Error(`apply failed: ${JSON.stringify(r.body)}`);
    }
    return { same: c.yaml() === before };
  });
}

// I4: init, config and the review app's language selector change only the key asked for, keeping comments and the rest.
export async function configWrites({ writer }) {
  return withRoot(async (c) => {
    await c.cli("init");
    const before = "# Lastro\nlanguage: en-US # the project's\n\nreview:\n  approvals: 1 # one is enough\n  submitterCanApprove: true\n\nproofs:\n  enforcement: required # required | warn | none\n";
    writeFileSync(c.yamlPath, before);
    let read;
    if (writer === "init") {
      await c.cli("init", "--approvals", "2");
      read = () => openWorkspace(c.dir).config().review.approvals === 2;
    } else if (writer === "config") {
      await c.cli("config", "language", "pt-BR");
      read = () => openWorkspace(c.dir).config().language === "pt-BR";
    } else {
      createReviewApi(c.dir).setLanguage("pt-BR");
      read = () => openWorkspace(c.dir).config().language === "pt-BR";
    }
    const a = before.split("\n");
    const b = c.yaml().split("\n");
    const changed = a.map((l, i) => (l === b[i] ? 0 : 1)).reduce((x, y) => x + y, 0);
    return {
      keyChanged: read(),
      commentsKept: a.filter((l) => l.includes("#")).every((l) => b.some((x) => x.includes(l.slice(l.indexOf("#"))))),
      restKept: a.length === b.length && changed === 1,
    };
  });
}

// I19: init writes .lastro.yaml with the language, the review policy and the enforcement level in a new project;
// in one that has it, init keeps what is there; --approvals writes review.approvals.
export async function initYaml({ fresh, approvalsFlag }) {
  return withRoot(async (c) => {
    if (!fresh) writeFileSync(c.yamlPath, "# mine\nlanguage: pt-BR\n");
    const r = await c.cli("init", ...(approvalsFlag ? ["--approvals", "2"] : []));
    if (r.code !== 0) throw new Error(`init failed: ${JSON.stringify(r.body)}`);
    const yaml = c.yaml() ?? "";
    return {
      created: existsSync(c.yamlPath),
      language: /^language: \S+/m.test(yaml),
      review: /^review:\n {2}approvals: \d+\n {2}submitterCanApprove: (true|false)/m.test(yaml),
      enforcement: /^proofs:\n {2}enforcement: (required|warn|none)/m.test(yaml),
      approvals: Math.min(3, openWorkspace(c.dir).config().review.approvals),
      kept: fresh || (yaml.startsWith("# mine\n") && /^language: pt-BR$/m.test(yaml)),
    };
  });
}

// I5, I6, I7: prove and regress exit 1 on a failure only under required (the default); the verdict stays ok: false.
export async function enforcementExit({ level, fails, command }) {
  return withRoot(async (c) => {
    await c.cli("init", "--model", join(c.root, "model.json"), "--subject", command === "prove" && fails ? "./broken.mjs" : "./echo.mjs");
    await propose(c, "echo");
    let r;
    if (command === "regress") {
      await c.cli("prove", "echo");
      const applied = await c.cli("apply", "echo");
      if (applied.code !== 0) throw new Error(`apply failed: ${JSON.stringify(applied.body)}`);
      if (fails) await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./broken.mjs");
    }
    if (level !== "absent") c.set(["proofs", "enforcement"], level);
    r = command === "prove" ? await c.cli("prove", "echo") : await c.cli("regress");
    return { exit: r.code, okFalse: r.body.ok === false, level: r.body.enforcement };
  });
}

// I5, I8: apply by enforcement level, after the checks every level keeps (approved, same baseline).
export async function applyEnforcement({ approved, sameBaseline, level, derived, run }) {
  return withRoot(async (c) => {
    await c.cli("init", "--model", join(c.root, "model.json"), "--subject", run === "failed" ? "./broken.mjs" : "./echo.mjs");
    await propose(c, "echo", { approved, derived });
    if (approved && derived && run !== "none") await c.cli("prove", "echo");
    if (!sameBaseline) openWorkspace(c.dir).writeFeature({ slug: "other", name: "Other", description: "Another feature.", history: [], proofs: [] });
    c.set(["proofs", "enforcement"], level);
    const r = await c.cli("apply", "echo");
    return { applied: r.code === 0 && r.body.status === "applied" };
  });
}

// I9, I10: under warn or none, what apply does with a proof that did not pass, and what it records.
export async function applyUnpassed({ level, proof: state, regressionFails, provedLater }) {
  return withRoot(async (c) => {
    // echo already has a passing regression proof (subject toy); the new proposal's proof is on subject two.
    await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs");
    await propose(c, "echo");
    await c.cli("prove", "echo");
    if ((await c.cli("apply", "echo")).code !== 0) throw new Error("the first apply failed");
    await c.cli("init", "--model", join(c.root, "model.json"), "--subject", state === "failed" ? "./broken.mjs" : "./echo.mjs", "--subject-name", "two");
    if (regressionFails) await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./broken.mjs", "--subject-name", "toy");
    await propose(c, "next", { subject: "two", proofSlug: "next-y-is-x" });
    if (state !== "not-run") await c.cli("prove", "next");
    c.set(["proofs", "enforcement"], level);
    const applied = await c.cli("apply", "next");
    // Under warn, a proposal that never ran is refused: nothing was applied, so its proof is still pending.
    if (applied.code !== 0 && level === "warn" && state === "not-run")
      return { status: "pending", countsProved: false, runsAsRegression: false, afterProve: "pending", regressionKept: existsSync(join(c.root, "docs", "features", "echo", "proofs", "y-is-x.json")), listed: false, mdLevel: false, recordLevel: false, mdLists: false, recordLists: false };
    if (applied.code !== 0) throw new Error(`apply refused: ${JSON.stringify(applied.body)}`);
    const id = "next-y-is-x";
    const old = "y-is-x";
    const statusOf = (pid, slug) => JSON.parse(readFileSync(join(c.root, "docs", "features", slug, "proofs", `${pid}.json`), "utf8")).status;
    const status = statusOf(id, "next");
    // Which proofs a regression run runs: the SDK's regress, on the workspace's own subjects.
    const ws = openWorkspace(c.dir);
    const cfg = ws.config();
    const subjects = {};
    for (const [n, ref] of Object.entries(cfg.subjects)) subjects[n] = (await import(pathToFileURL(join(c.root, ref.module)).href)).default;
    const runs = (await Lastro.regress(ws.features(), { subjects, models: cfg.models })).outcomes.some((x) => x.proof === id);
    const md = readFileSync(join(c.root, "docs", "proposals", "next.md"), "utf8");
    const record = JSON.parse(readFileSync(join(c.dir, "proposals", "next.json"), "utf8")).appliedWith ?? {};
    const levelLine = `enforcement \`${level}\``;
    const unpassed = applied.body.unpassed ?? [];
    const listsAll = (text) => unpassed.length > 0 && unpassed.every((p) => text.includes(`\`${p}\``));
    let afterProve = status === "passed" ? "regression" : "pending";
    if (provedLater) {
      await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs", "--subject-name", "two");
      await c.cli("prove", "--features");
      afterProve = statusOf(id, "next") === "passed" ? "regression" : "pending";
    }
    return {
      status: status === "passed" ? "regression" : "pending",
      countsProved: status === "passed",
      runsAsRegression: runs,
      afterProve,
      regressionKept: existsSync(join(c.root, "docs", "features", "echo", "proofs", `${old}.json`)) && statusOf(old, "echo") === "passed",
      listed: unpassed.includes(id) || (state === "passed" && unpassed.length > 0),
      mdLevel: md.includes(levelLine),
      recordLevel: record.enforcement === level,
      mdLists: listsAll(md),
      recordLists: unpassed.length > 0 && unpassed.every((p) => (record.unpassed ?? []).includes(p)),
    };
  });
}

// I16, I23: one file per subject in docs/subjects; adding one (by init, or by a bootstrap's apply) changes no other
// subject file and nothing in .lastro.yaml, and the workspace (what derive and prove read) reads them all.
export async function subjectFiles({ existing, via }) {
  return withRoot(async (c) => {
    await c.cli("init");
    for (let k = 0; k < existing; k++) await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs", "--subject-name", `old${k}`);
    const folder = join(c.root, "docs", "subjects");
    const snapshot = () => Object.fromEntries((existsSync(folder) ? readdirSync(folder) : []).map((f) => [f, readFileSync(join(folder, f), "utf8")]));
    const before = snapshot();
    const yaml = c.yaml();
    if (via === "init") await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs", "--subject-name", "fresh");
    else {
      // What `lastro apply` does with a bootstrap's reviewed setup (cli.ts, case "apply").
      const ws = openWorkspace(c.dir);
      const cfg = ws.config();
      ws.writeConfig({ ...cfg, models: { ...cfg.models, toy: MODEL }, subjects: { ...cfg.subjects, fresh: { module: "./echo.mjs" } } });
    }
    const after = snapshot();
    return {
      files: Math.min(3, Object.keys(after).length),
      named: Object.entries(after).every(([f, t]) => f === `S-${JSON.parse(t).name}.json`),
      othersChanged: Object.entries(before).some(([f, t]) => after[f] !== t),
      read: Math.min(3, Object.keys(openWorkspace(c.dir).config().subjects).length),
      inYaml: c.yaml() !== yaml || /fresh|echo\.mjs/.test(c.yaml()),
    };
  });
}

// I15, I17: this repository's own configuration.
export function repoConfig({ part }) {
  if (part === "yaml") {
    const { config, warnings } = readProjectConfig(readFileSync(join(REPO, ".lastro.yaml"), "utf8"));
    const p = config.plugin ?? {};
    return { holds: !warnings.length && config.language === "pt-BR" && config.review?.approvals === 1 && config.review?.submitterCanApprove === true && config.proofs?.enforcement === "required" && p.enabled !== false && !!p.cli && !!p.build };
  }
  if (part === "subjects") {
    const folder = join(REPO, "docs", "subjects");
    const files = readdirSync(folder);
    return {
      holds: files.length > 0 && files.every((f) => {
        const s = JSON.parse(readFileSync(join(folder, f), "utf8"));
        return f === `S-${s.name}.json` && existsSync(join(REPO, s.module));
      }),
    };
  }
  const tracked = execFileSync("git", ["ls-files", ".lastro"], { cwd: REPO, encoding: "utf8" }).trim();
  return { holds: tracked === "" && execFileSync("git", ["ls-files", ".lastro.yaml"], { cwd: REPO, encoding: "utf8" }).trim() === ".lastro.yaml" };
}

// I24: the Go and .NET CLIs read the same .lastro.yaml with the same defaults, warnings and errors as the TS one.
const PARITY_CASES = {
  empty: "",
  full: "language: pt-BR\nreview:\n  approvals: 2\n  submitterCanApprove: false\nproofs:\n  enforcement: warn\ndocs: docs\ndemonstrations:\n  guides: how/demos\nplugin:\n  cli: lastro\n  allow: [docs/**]\n  maxIterations: 3\n",
  "unknown-key": "colour: blue\nreview:\n  quorum: 2\n",
  "bad-value": "proofs:\n  enforcement: strict\n",
  "bad-yaml": "review: [open\n",
};
function runTool(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", shell: process.platform === "win32", ...opts });
  return { code: r.status, out: r.stdout };
}
// The Go CLI built once per run (`go run` turns every nonzero exit into 1).
let goBinary;
function goCli() {
  if (!goBinary) {
    goBinary = join(mkdtempSync(join(tmpdir(), "lastro-go-")), process.platform === "win32" ? "lastro-go.exe" : "lastro-go");
    const r = spawnSync("go", ["build", "-o", goBinary, "./cmd/lastro-go"], { cwd: join(REPO, "sdks", "go"), encoding: "utf8" });
    if (r.status !== 0) throw new Error(`go build failed: ${r.stderr}`);
  }
  return goBinary;
}
export function sdkConfigParity({ case: which }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-config-parity-"));
  try {
    mkdirSync(join(root, ".lastro"), { recursive: true });
    writeFileSync(join(root, ".lastro.yaml"), PARITY_CASES[which]);
    const dir = join(root, ".lastro");
    const ts = runTool(process.execPath, [CLI, "config", "--dir", dir], { shell: false });
    const go = runTool(goCli(), ["config", "--dir", dir], { shell: false });
    const [exe, pre] = otherCli("dotnet");
    const dotnet = runTool(exe, [...pre, "config", "--dir", dir], { shell: false });
    const same = (o) => o.code === ts.code && o.out === ts.out;
    return { goSame: same(go), dotnetSame: same(dotnet) };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// I25: the hashes carry no configuration. A proposal approved and applied in a workspace, then its .lastro.yaml
// rewritten (comments, key order, a plugin block) and its subjects written again in docs/subjects, keeps its proof's
// hash, its approval (the reviewed part hashes the same) and its baseline.
export async function configHashes({ artifact }) {
  return withRoot(async (c) => {
    await c.cli("init", "--model", join(c.root, "model.json"), "--subject", "./echo.mjs");
    await propose(c, "echo");
    await c.cli("prove", "echo");
    if ((await c.cli("apply", "echo")).code !== 0) throw new Error("apply failed");
    const ws = openWorkspace(c.dir);
    const read = {
      proof: () => Lastro.hashOf(ws.features()[0].proofs[0]),
      approval: () => (Lastro.isProposalApproved(ws.proposal("echo")) ? ws.proposal("echo").hash : "not approved"),
      baseline: () => Lastro.baselineOf(ws.features()),
    }[artifact];
    const before = read();
    writeFileSync(c.yamlPath, "# moved\nproofs:\n  enforcement: required\nreview:\n  submitterCanApprove: true\n  approvals: 1\nlanguage: en-US\nplugin:\n  cli: lastro\n");
    rmSync(join(c.root, "docs", "subjects"), { recursive: true, force: true });
    ws.writeConfig({ models: ws.models(), subjects: { toy: { module: "./echo.mjs" } } });
    return { same: read() === before && before !== "not approved" };
  });
}
