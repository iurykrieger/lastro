// Faster proof runs (P-provar-mais-rapido): the code runs once per input, pairs of model and subject run at the same
// time, and a pair in which nothing changed is reused, as subjects Lastro can prove. Each export takes a model's inputs
// (docs/models/M-<name>.json) and runs the real SDK and CLIs (dist/, so build it first with `npm run build -w lastro`)
// on a throwaway workspace whose code notes every run in a log.
import { execFile } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as Lastro from "../dist/src/index.js";
import { main } from "../dist/src/cli.js";
import { native, programPath } from "../dist/src/tools.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { REPO, otherCli, runTool, setupError } from "./toolchain.mjs";

const op = (o, ...args) => ({ op: o, args });
const v = (name) => ({ var: name });
const Y = op("eq", v("out.y"), { const: true });
const POSITIVE = op("ge", v("in.x"), { const: 0 });
const MODEL = (name = "toy", max = 3) => ({ name, inputs: { x: { type: "int", min: 0, max } }, outputs: { y: { type: "bool" } } });
const clause = (ensures = Y, requires) => ({ kind: "clause", ...(requires ? { requires } : {}), ensures, assumptions: [] });
const proofOf = (id, over = {}) => ({ id, slug: id.slice(2).split(".")[0], name: id, description: `${id} holds`, intent: "P-000.I-01", feature: "F-checkout", model: "toy", subject: "toy", check: clause(), status: "passed", ...over });
const feature = (proofs) => ({ id: "F-checkout", slug: "checkout", name: "Checkout", description: "What checkout does.", proofs, history: [] });

// ---------------------------------------------------------------------------
// I-01: once per input
// ---------------------------------------------------------------------------

const DOOR = { kind: "machine", name: "door", state: { open: { type: "bool" } }, initial: { open: false }, events: { toggle: {} } };

/** The most times the code ran for one input, and whether the report is the one each proof gets when it runs alone. */
export async function runOnce({ proofs, code }) {
  const machine = proofs === "machine";
  const act = (input) => {
    if (code === "throws") throw new Error("boom");
    if (code === "setup") throw new Lastro.SetupError("no tool here");
    if (machine) return code === "violated" ? { open: false } : { open: !input.open };
    return { y: !(code === "violated" && input.x === 2) };
  };
  const list = [
    ...(proofs === "clause" || proofs === "both" ? [proofOf("P-a.F-checkout"), proofOf("P-b.F-checkout", { check: clause(Y, POSITIVE) })] : []),
    ...(proofs === "scenario" || proofs === "both" ? [1, 2, 2].map((x, i) => proofOf(`P-s${i}.F-checkout`, { check: { kind: "scenario", input: { x }, expect: Y, assumptions: [] } })) : []),
    ...(machine
      ? [
          proofOf("P-m.F-checkout", { model: "door", check: { kind: "machine", clause: "step", ensures: op("neq", v("out.open"), v("in.open")) } }),
          proofOf("P-r.F-checkout", { model: "door", check: { kind: "machine", clause: "reach", ensures: op("eq", v("in.open"), { const: true }) } }),
        ]
      : []),
  ];
  const run = async (some, subject) => (await Lastro.runProofs(some.map((proof) => ({ proof, role: "regression" })), { models: { toy: MODEL(), door: DOOR }, subjects: { toy: subject } })).outcomes;
  const runs = new Map();
  const outcomes = await run(list, (input) => {
    const key = JSON.stringify(input);
    runs.set(key, (runs.get(key) ?? 0) + 1);
    return act(input);
  });
  const alone = [];
  for (const p of list) alone.push(...(await run([p], act)));
  return { maxRuns: Math.max(0, ...runs.values()), sameReport: JSON.stringify(outcomes) === JSON.stringify(alone) };
}

// ---------------------------------------------------------------------------
// I-02: how many at once
// ---------------------------------------------------------------------------

export function chooseJobs({ flag, config, cores }) {
  try {
    return { jobs: native("resolveJobs", flag === "absent" ? undefined : flag, config === "absent" ? undefined : Number(config), cores), refused: false, showsValue: false };
  } catch (e) {
    return { jobs: 0, refused: true, showsValue: e.message.includes(`"${flag}"`) };
  }
}


/** The code of the throwaway workspaces: it notes its runs in LOG, behaves as MODE says, and with WAIT stays until another pair is running too (or WAIT milliseconds pass). */
const CODE = `import { appendFileSync, readFileSync } from "node:fs";
const LOG = process.env.SPEED_LOG;
const note = (what, name) => appendFileSync(LOG, JSON.stringify({ what, name, pid: process.pid }) + "\\n");
const running = () => { const on = new Set(); for (const l of readFileSync(LOG, "utf8").split("\\n").filter(Boolean)) { const e = JSON.parse(l); e.what === "start" ? on.add(e.name) : on.delete(e.name); } return on; };
const act = (name) => async ({ x }) => {
  note("start", name);
  const until = Date.now() + Number(process.env.SPEED_WAIT || 0);
  while (Date.now() < until && !readFileSync(LOG, "utf8").includes("met") ) {
    if (running().size > 1) { note("met", ""); break; }
    await new Promise((r) => setTimeout(r, 10));
  }
  note("end", name);
  const mode = (process.env.SPEED_MODE || "").split(":");
  if (mode[0] === name) {
    if (mode[1] === "throws") throw new Error("boom");
    if (mode[1] === "setup") throw Object.assign(new Error("no tool here"), { name: "LastroSetupError" });
    if (mode[1] === "violated") return { y: x !== 0 };
  }
  return { y: true };
};
export const a = act("a"), b = act("b"), c = act("c");
`;

/** Runs f on a throwaway workspace with one toy pair per name; the environment the code reads is put back afterwards. */
async function withPairs({ names = ["a"], refs = {}, max = 3, yaml = "" }, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-speed-"));
  const saved = Object.fromEntries(["SPEED_LOG", "SPEED_MODE", "SPEED_WAIT", "LASTRO_PROGRAM"].map((k) => [k, process.env[k]]));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "code.mjs"), CODE);
    writeFileSync(join(root, "src", "rules.txt"), "one\n");
    const cli = (...argv) => main([...argv, "--dir", dir, "--llm", "handoff"]);
    const init = await cli("init");
    if (init.code !== 0) throw new Error(`init failed: ${JSON.stringify(init.body)}`);
    if (yaml) appendFileSync(join(root, ".lastro.yaml"), yaml);
    const ws = openWorkspace(dir);
    ws.writeConfig({ models: Object.fromEntries(names.map((n) => [n, MODEL(n, max)])), subjects: Object.fromEntries(names.map((n) => [n, { module: "./src/code.mjs", export: n, ...refs[n] }])) });
    ws.writeFeature(feature(names.map((n) => proofOf(`P-${n}.F-checkout`, { model: n, subject: n }))));
    const log = join(root, "log.jsonl");
    writeFileSync(log, "");
    process.env.SPEED_LOG = log;
    const c = {
      root, dir, ws, cli,
      events: () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)),
      clear: () => writeFileSync(log, ""),
      mode: (m) => (m ? (process.env.SPEED_MODE = m) : delete process.env.SPEED_MODE),
    };
    return await f(c);
  } finally {
    for (const [k, was] of Object.entries(saved)) if (was === undefined) delete process.env[k]; else process.env[k] = was;
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

/** The whole report of regress is the same with one process and with `jobs`. */
export async function parallelReport({ code, jobs }) {
  return withPairs({ names: ["a", "b", "c"] }, async ({ cli, mode }) => {
    mode(`b:${code}`);
    const one = await cli("regress", "--jobs", "1");
    const many = await cli("regress", "--jobs", String(jobs));
    const fails = code !== "passes";
    if ((one.body.failures.length + one.body.notRun.length > 0) !== fails && code !== "throws") throw new Error(`the code did not behave as ${code}: ${JSON.stringify(one.body)}`);
    return { same: JSON.stringify(many) === JSON.stringify(one) };
  });
}

/** Whether an exclusive subject ran with no other at the same time, and whether two others ran together, each in its process. */
export async function exclusiveAlone({ jobs, exclusive }) {
  return withPairs({ names: ["a", "b", "c"], max: 0, refs: exclusive ? { a: { exclusive: true } } : {} }, async ({ cli, events }) => {
    // Long enough for two processes to start on a busy machine; short when no two may meet.
    process.env.SPEED_WAIT = jobs > 1 ? "20000" : "50";
    if ((await cli("regress", "--jobs", String(jobs))).code !== 0) throw new Error("regress failed");
    const on = new Map();
    let together = false;
    let separate = false;
    let alone = true;
    for (const e of events()) {
      if (e.what === "end") on.delete(e.name);
      if (e.what !== "start") continue;
      if (on.size) {
        together = true;
        separate ||= [...on.values()].every((pid) => pid !== e.pid);
        if (exclusive && (e.name === "a" || on.has("a"))) alone = false;
      }
      on.set(e.name, e.pid);
    }
    return { alone, together, separate };
  });
}

const VALUES = { 1: "1", 8: "8", 0: "0", "-1": "-1", 1.5: "1.5", text: "many" };
export async function jobsConfig({ value }) {
  return withPairs({ yaml: "" }, async ({ root, dir, cli }) => {
    const text = `proofs:\n  enforcement: required\n${value === "absent" ? "" : `  jobs: ${VALUES[value]}\n`}`;
    writeFileSync(join(root, ".lastro.yaml"), text);
    const r = await cli("regress");
    const error = r.code === 2 ? r.body.error : "";
    return { accepted: r.code === 0, jobs: r.code === 0 ? openWorkspace(dir).config().jobs ?? 0 : 0, namesKey: error.includes("proofs.jobs"), showsValue: error.includes(VALUES[value]) };
  });
}

// ---------------------------------------------------------------------------
// I-03: only what changed
// ---------------------------------------------------------------------------

/** An approved proposal that changes the checkout, with one proof on the pair a. */
function proposal(ws, subject = "a") {
  const features = ws.features();
  let p = Lastro.proposalFromExtraction(
    { id: "P-change", prose: "Change the checkout.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: true } },
    {
      name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
      intents: [{ slug: "the-change", name: "The change", description: "The checkout changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] }],
      features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }],
    },
  );
  p = Lastro.approveProposal(Lastro.reviewProposal(p, "bruno").approveAll().done(), features);
  p.proofs = [proofOf("P-new.F-checkout", { intent: p.intents[0].id, model: "a", subject, status: "pending", check: clause(Y, POSITIVE) })];
  ws.writeProposal(p);
  return p.id;
}

const SOURCES = { a: { sources: ["src/**"] } };
const JOBS = { "jobs-1": "1", "jobs-2": "2", "jobs-0": "0", "jobs-1.5": "1.5", "jobs-x": "x" };

/** prove and regress on a pair that a passed run lets them reuse. */
export async function cliRunOptions({ command, option }) {
  return withPairs({ refs: SOURCES }, async ({ ws, cli, events, clear }) => {
    const argv = command === "prove" ? ["prove", proposal(ws)] : ["regress"];
    if ((await cli(...argv)).code !== 0) throw new Error(`${command} failed`);
    clear();
    const jobs = JOBS[option];
    const r = await cli(...argv, ...(jobs ? ["--jobs", jobs] : option === "fresh" ? ["--fresh"] : []));
    return { exit: r.code, showsValue: r.code === 2 && r.body.error.includes(`"${jobs}"`), ran: events().length > 0 };
  });
}

export async function reuseRules({ sources, changed, last, fresh }) {
  return withPairs({ refs: sources ? SOURCES : {} }, async ({ root, ws, cli, events, clear, mode }) => {
    const id = proposal(ws);
    const outcomes = () => ws.proposal(id).lastRun.outcomes;
    const began = new Date().toISOString();
    if (last !== "none") await cli("prove", id);
    const before = last === "none" ? [] : outcomes();
    if (last === "failed" || last === "not-run") {
      // The same files, but the code failed the last time it ran.
      mode(last === "failed" ? "a:violated" : "a:setup");
      if ((await cli("prove", id, "--fresh")).code === 0) throw new Error(`the run passed instead of ${last}`);
      mode();
    }
    const ended = new Date().toISOString();
    if (changed === "source") writeFileSync(join(root, "src", "rules.txt"), "two\n");
    if (changed === "subject") ws.writeConfig({ models: ws.models(), subjects: { a: { ...ws.subjects().a, exclusive: true } } });
    if (changed === "model") ws.writeConfig({ models: { a: MODEL("a", 4) }, subjects: ws.subjects() });
    if (changed === "proofs") {
      const p = ws.proposal(id);
      p.proofs[0].check = clause(op("iff", Y, POSITIVE));
      ws.writeProposal(p);
    }
    if (changed === "engine") {
      // The same engine with one byte more at the end: another build.
      const copy = join(root, process.platform === "win32" ? "engine.exe" : "engine");
      writeFileSync(copy, Buffer.concat([readFileSync(programPath()), Buffer.from([0])]), { mode: 0o755 });
      process.env.LASTRO_PROGRAM = copy;
    }
    clear();
    const r = await cli("prove", id, ...(fresh ? ["--fresh"] : []));
    const now = outcomes();
    const reused = r.body.reused ?? [];
    const plain = (list) => JSON.stringify(list.map(({ reusedFrom, ...x }) => x));
    return {
      ran: events().length > 0,
      marked: now.every((x) => x.reusedFrom && reused.some((y) => y.proof === x.proof)),
      dated: reused.length > 0 && reused.every((x) => x.at >= began && x.at <= ended),
      sameVerdicts: plain(now) === plain(before),
      keptInWorkspace: existsSync(ws.file("reuse.json")) && readFileSync(join(root, ".gitignore"), "utf8").includes(".lastro/"),
    };
  });
}

export async function applyReused({ level, reused }) {
  return withPairs({ refs: SOURCES }, async ({ ws, cli }) => {
    const id = proposal(ws);
    ws.setConfigKey(["proofs", "enforcement"], level);
    await cli("prove", id);
    if (reused) await cli("prove", id);
    const r = await cli("apply", id);
    return { applied: r.code === 0, asksFresh: JSON.stringify(r.body).includes("prove --fresh") };
  });
}

// ---------------------------------------------------------------------------
// The Go and .NET CLIs do the same
// ---------------------------------------------------------------------------

/** The code the three CLIs prove, as a module and as a program that answers in JSON lines (Go's --cmd). SpeedExample.cs is the same code in .NET. */
const TOY = `import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
const LOG = process.env.SPEED_LOG;
const note = (e) => appendFileSync(LOG, JSON.stringify(e) + "\\n");
const count = (what) => { const t = readFileSync(LOG, "utf8"); return t.slice(0, t.lastIndexOf("\\n") + 1).split("\\n").filter(Boolean).filter((l) => JSON.parse(l).what === what).length; };
export async function toy({ x }) {
  note({ what: "start", name: x, pid: process.pid });
  for (const until = Date.now() + Number(process.env.SPEED_WAIT || 0); Date.now() < until && !count("met"); await new Promise((r) => setTimeout(r, 10)))
    if (count("start") - count("end") > 1) { note({ what: "met" }); break; }
  note({ what: "end", name: x, pid: process.pid });
  return { y: process.env.SPEED_MODE !== "violated" || x !== 0 };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for await (const line of createInterface({ input: process.stdin })) console.log(JSON.stringify(await toy(JSON.parse(line))));
`;

let testDll;
/** The .NET test assembly, which has SpeedExample; built when it is missing. */
function dotnetToy() {
  if (testDll) return testDll;
  const project = join(REPO, "sdks", "dotnet", "tests", "Lastro.Tests");
  const dll = join(project, "bin", "Debug", "net8.0", "Lastro.Tests.dll");
  if (!existsSync(dll)) runTool("dotnet", ["build", project]);
  return (testDll = dll);
}

/** Runs one case with a CLI and gives what a person sees of it, without dates and paths. */
async function speedCase(sdk, which) {
  const [exe, pre] = sdk === "ts" ? [process.execPath, [join(REPO, "sdks", "typescript", "dist", "src", "cli.js")]] : otherCli(sdk);
  const code = sdk === "dotnet" ? [dotnetToy(), "--export", "Lastro.Tests.SpeedExample.Toy"] : sdk === "go" ? ["--cmd", "node src/toy.mjs"] : [];
  const root = mkdtempSync(join(tmpdir(), "lastro-speed-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "toy.mjs"), TOY);
    writeFileSync(join(root, "src", "rules.txt"), "one\n");
    if ((await main(["init", "--dir", dir, "--llm", "handoff"])).code !== 0) throw new Error("init failed");
    if (which === "bad-config") writeFileSync(join(root, ".lastro.yaml"), "proofs:\n  jobs: 1.5\n");
    const ws = openWorkspace(dir);
    // Each model has inputs of its own: the same code at the same input would run only once for the three.
    const names = ["a", "b", "c"];
    if (which !== "bad-config") {
      const models = Object.fromEntries(names.map((n, i) => [n, { ...MODEL(n), inputs: { x: { type: "int", min: i * 10, max: i * 10 + 1 } } }]));
      const ref = { module: "./src/toy.mjs", export: "toy", ...(which === "no-sources" ? {} : { sources: ["src/**"] }), ...(which === "exclusive" ? { exclusive: true } : {}) };
      ws.writeConfig({ models, subjects: { toy: ref } });
      ws.writeFeature(feature(names.map((n) => proofOf(`P-${n}.F-checkout`, { model: n }))));
    }
    const log = join(root, "log.jsonl");
    const run = async (args, env = {}) => {
      writeFileSync(log, "");
      const needsCode = args[0] !== "apply";
      // An earlier run can end in this same millisecond; its date must still be before this one's.
      await new Promise((r) => setTimeout(r, 2));
      const began = new Date().toISOString();
      const r = await new Promise((done, fail) =>
        execFile(exe, [...pre, ...args, ...(needsCode ? code : []), "--dir", dir], { cwd: root, encoding: "utf8", env: { ...process.env, SPEED_LOG: log, ...env, PATH: `${dirname(process.execPath)}${process.platform === "win32" ? ";" : ":"}${process.env.PATH}` } },
          (e, stdout, stderr) => (e && typeof e.code !== "number" ? fail(e.code === "ENOENT" ? setupError(`${exe} is not on PATH`) : e) : done({ code: e ? e.code : 0, stdout, stderr }))));
      let body;
      try {
        body = JSON.parse(r.stdout);
      } catch {
        throw new Error(`${sdk} ${args.join(" ")} answered no JSON: ${r.stdout}${r.stderr}`);
      }
      let on = 0;
      let most = 0;
      const events = readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      for (const e of events) most = Math.max(most, (on += e.what === "start" ? 1 : e.what === "end" ? -1 : 0));
      const { status, error, problems, failures, notRun, regressions, reused } = body;
      return {
        code: r.code, status, error, problems, failures, notRun, regressions,
        // Without the wait, whether two runs met depends on the machine.
        ...(env.SPEED_WAIT ? { together: most > 1 } : {}),
        runs: events.filter((e) => e.what === "start").length,
        reused: reused?.map((x) => ({ proof: x.proof, earlier: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x.at) && x.at < began })),
      };
    };
    const summary = (id) => readFileSync(join(dir, "proposals", `${id}.summary.md`), "utf8");
    // One after the other, no wait is needed; at the same time, long enough for the processes to start on a busy machine.
    if (which === "jobs") return [await run(["regress", "--jobs", "3"], { SPEED_WAIT: "20000", SPEED_MODE: "violated" }), await run(["regress", "--jobs", "1"], { SPEED_WAIT: "50" })];
    if (which === "exclusive") return [await run(["regress", "--jobs", "3"], { SPEED_WAIT: "50" })];
    if (which === "bad-jobs") return [await run(["regress", "--jobs", "1.5"]), await run(["regress", "--jobs", "0"])];
    if (which === "bad-config") return [await run(["regress"])];
    if (which === "apply-reused") {
      const id = proposal(ws, "toy");
      const proved = [await run(["prove", id]), await run(["prove", id])];
      if (proved[0].code !== 0) throw new Error(`${sdk} did not prove: ${JSON.stringify(proved)}`);
      return [...proved, summary(id), await run(["apply", id])];
    }
    const first = await run(["regress"]);
    if (which === "changed") writeFileSync(join(root, "src", "rules.txt"), "two\n");
    return [first, await run(["regress", ...(which === "fresh" ? ["--fresh"] : [])])];
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const typescript = new Map();
export async function speedParity({ sdk, case: which }) {
  if (!typescript.has(which)) typescript.set(which, JSON.stringify(await speedCase("ts", which)));
  const theirs = JSON.stringify(await speedCase(sdk, which));
  if (theirs !== typescript.get(which)) console.error(`${which}\n  ts  ${typescript.get(which)}\n  ${sdk} ${theirs}`);
  return { same: theirs === typescript.get(which) };
}
