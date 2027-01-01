// The recorded tests of each run (gravar-os-testes-de-cada-execucao) as subjects Lastro can prove. Each export takes the
// inputs of its model (docs/models/M-<name>.json) and runs the real CLIs on a throwaway workspace whose code notes, in a
// log of its own, each input it ran on, what it answered and what it printed.
import { execFile, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import * as Lastro from "../dist/src/index.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { dotnetCode } from "./engine.mjs";
import { engineProgram, otherCli, REPO, runTool, setupError } from "./toolchain.mjs";

const op = (o, ...args) => ({ op: o, args });
const v = (name) => ({ var: name });
const is = (name, value) => op("eq", v(name), { const: value });
const clause = (ensures, requires) => ({ kind: "clause", ...(requires ? { requires } : {}), ensures, assumptions: [] });
const memo = (f) => {
  const kept = new Map();
  return (key) => kept.get(key) ?? kept.set(key, f(key)).get(key);
};
const same = (a, b) => Lastro.canonicalJson(a) === Lastro.canonicalJson(b);

const X = { type: "int", min: 0, max: 3 };
const BOOL = { type: "bool" };
const TOY = { name: "toy", inputs: { x: X }, outputs: { y: BOOL } };
const DOOR = { kind: "machine", name: "toy", state: { open: BOOL, uses: X }, initial: { open: false, uses: 0 }, events: { toggle: {} } };
const proof = (slug, check, over = {}) => ({ id: "PRF1", slug, name: slug, description: `${slug} holds.`, intent: "p-000.I1", feature: "checkout", model: "toy", subject: "toy", check, status: "passed", ...over });

/** The code of a workspace: `act` is its body; it notes each run in LOG with a number of its own, and prints it. */
const codeOf = (act) => `import { appendFileSync } from "node:fs";
const act = (input) => { ${act} };
export default (input) => {
  const text = \`ran \${JSON.stringify(input)} \${Math.random()}\`;
  const note = (rest) => appendFileSync(process.env.TESTS_LOG, JSON.stringify({ input, text, ...rest }) + "\\n");
  if (!globalThis.quiet) console.log(text);
  try { const output = act(input); note({ output }); return output; } catch (e) { note({ error: e.message }); throw e; }
};
`;

const cliOf = (cli) => (cli === "typescript" ? [process.execPath, [join(REPO, "sdks", "typescript", "dist", "src", "cli.js")]] : otherCli(cli));

/** Runs f on a workspace with these models and proofs: `own` are the proposal's, `kept` the feature's. */
async function withTests({ models = { toy: TOY }, code = codeOf("return { y: true };"), subjects, own = [], kept = [] }, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-tests-"));
  try {
    const [dir, log] = [join(root, ".lastro"), join(root, "log.jsonl")];
    const env = { ...process.env, TESTS_LOG: log, LASTRO_PROGRAM: engineProgram() };
    const run = (cli, args) =>
      new Promise((done, fail) => {
        const [exe, pre] = cliOf(cli);
        execFile(exe, [...pre, ...args], { cwd: root, encoding: "utf8", env, maxBuffer: 1 << 28 }, (e, stdout, stderr) =>
          e && typeof e.code !== "number" ? fail(e.code === "ENOENT" ? setupError(`${exe} is not on PATH`) : e) : done({ code: e ? e.code : 0, stdout, stderr }));
      });
    const lastro = async (cli, ...args) => {
      const r = await run(cli, [...args, "--dir", dir, "--llm", "handoff"]);
      try {
        return { code: r.code, body: JSON.parse(r.stdout) };
      } catch {
        throw new Error(`${args.join(" ")} answered no JSON: ${r.stdout}${r.stderr}`);
      }
    };
    writeFileSync(log, "");
    writeFileSync(join(root, "code.mjs"), code);
    writeFileSync(join(root, "rules.txt"), "one\n");
    const init = await lastro("typescript", "init");
    if (init.code !== 0) throw new Error(`init failed: ${JSON.stringify(init.body)}`);
    const ws = openWorkspace(dir);
    ws.writeConfig({ models, subjects: subjects ?? Object.fromEntries(Object.keys(models).map((m) => [m, { module: "./code.mjs", sources: ["*.mjs", "*.txt"] }])) });
    ws.writeFeature({ slug: "checkout", name: "Checkout", description: "What checkout does.", proofs: kept, history: [] });
    const features = ws.features();
    let p = Lastro.proposalFromExtraction(
      { slug: "change", prose: "Change the checkout.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: true } },
      {
        name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
        intents: [{ slug: "the-change", name: "The change", description: "The checkout changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] }],
        features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }],
      },
    );
    p = Lastro.approveProposal(Lastro.reviewProposal(p, "bruno").approveAll().done(), features);
    p.proofs = own.map((x) => ({ ...x, intent: p.intents[0].id, status: "pending" }));
    ws.writeProposal(p);
    const shown = async (slug, ...args) => (await lastro("typescript", "tests", slug, ...args)).body;
    const ran = () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    return await f({ root, dir, ws, lastro, run, shown, ran, clear: () => writeFileSync(log, "") });
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

// ---------------------------------------------------------------------------
// I1: every test is recorded
// ---------------------------------------------------------------------------

const TOGGLE = "if (input.uses > 1) return null;";
const ACTS = {
  toy: { right: "return { y: true };", wrong: "return { y: input.x !== 1 };", throws: "if (input.x === 1) throw new Error('boom'); return { y: true };" },
  door: { right: `${TOGGLE} return { open: !input.open, uses: input.uses + 1 };`, wrong: `${TOGGLE} return { open: input.open, uses: input.uses + 1 };`, throws: "throw new Error('boom');" },
};
const KINDS = {
  clause: clause(is("out.y", true)),
  scenario: { kind: "scenario", input: { x: 1 }, expect: is("out.y", true), assumptions: [] },
  machine: { kind: "machine", clause: "step", ensures: op("neq", v("out.open"), v("in.open")) },
};
const judged = (o) => ({ verdict: o.verdict, counterexample: o.counterexample, note: o.note });

export async function testsRecorded({ kind, role, code }) {
  const machine = kind === "machine";
  const act = ACTS[machine ? "door" : "toy"][code === "prints" ? "right" : code];
  const source = codeOf(act).replace("if (!globalThis.quiet)", code === "prints" ? "" : "if (input.x === 1 || input.uses === 1)");
  const it = proof("it", KINDS[kind]);
  const models = { toy: machine ? DOOR : TOY, other: { ...TOY, name: "other" } };
  const subjects = { toy: { module: "./code.mjs" }, other: { module: "./other.mjs" } };
  // A proposal has a proof of its own, here one of another model, when the recorded one is a feature's.
  const proofs = role === "proposal" ? { own: [it] } : { kept: [it], own: [proof("ours", KINDS.clause, { model: "other", subject: "other" })] };
  return withTests({ models, subjects, code: source, ...proofs }, async ({ root, ws, lastro, shown, ran }) => {
    writeFileSync(join(root, "other.mjs"), "export default () => ({ y: true });\n");
    runTool("git", ["init", "-q"], { cwd: root });
    await lastro("typescript", "prove", "change", "--fresh");
    const got = (await shown("it")).tests ?? [];
    // A scenario's tests are only the one of its input; the run keeps the others too.
    const kept = readFileSync(join(root, ".lastro", "tests", "change", "1.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((t) => t.model.name === "toy").rows;
    const log = ran();
    const of = (t) => log.find((r) => same(r.input, t.input));
    const printed = (r) => (code === "prints" || r.input.x === 1 || r.input.uses === 1 ? `${r.text}\n` : undefined);
    const outcome = ws.proposal("change").lastRun.outcomes.find((o) => o.proof === "it");
    // The same check through the SDK, which records nothing.
    const act2 = new Function("input", act);
    const alone = (await Lastro.runProofs([{ proof: it, role }], { models, subjects: { toy: act2 } })).outcomes[0];
    const status = runTool("git", ["status", "--porcelain", "-uall"], { cwd: root });
    return {
      every: got.length === (kind === "scenario" ? 1 : log.length) && kept.length === log.length && new Set(kept.map((t) => Lastro.canonicalJson(t.input))).size === log.length,
      exact: got.every((t) => of(t) && (of(t).error !== undefined || same(t.output ?? null, of(t).output))),
      error: got.some((t) => t.error !== undefined) && got.every((t) => t.error === of(t)?.error),
      printed: got.every((t) => t.printed === printed(of(t))),
      timed: got.every((t) => typeof t.ms === "number" && t.ms >= 0),
      sameVerdict: same(judged(outcome), judged(alone)),
      outOfGit: readdirSync(join(root, ".lastro", "tests", "change")).length === 1 && !status.includes("tests/"),
    };
  });
}

// What the code prints, by input: 0 to 2 on stdout and 3 to 5 on stderr, each in a letter of its own. PrintExample.cs is it in .NET.
const LENGTHS = { short: 5, limit: 20_000, over: 20_001 };
const PRINTS = {
  typescript: (root) => {
    writeFileSync(join(root, "print.mjs"), `export default ({ x }) => { const text = String.fromCharCode(97 + x).repeat([5, 20000, 20001][x % 3]); (x < 3 ? process.stdout : process.stderr).write(text); return { y: true }; };\n`);
    return { module: "./print.mjs" };
  },
  go: (root) => {
    const [sdk, dir] = [join(REPO, "sdks", "go"), join(root, "gocode")];
    mkdirSync(dir);
    writeFileSync(join(dir, "go.mod"), `${readFileSync(join(sdk, "go.mod"), "utf8").replace(/^module .*/m, "module gocode")}\nrequire github.com/iurykrieger/lastro/sdks/go v0.0.0\n\nreplace github.com/iurykrieger/lastro/sdks/go => ${sdk.replaceAll("\\", "/")}\n`);
    copyFileSync(join(sdk, "go.sum"), join(dir, "go.sum"));
    writeFileSync(join(dir, "main.go"), `package main

import (
	"fmt"
	"os"
	"strings"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

func print(in lastro.Env) (lastro.Env, error) {
	x := int(in["x"].(float64))
	to := os.Stdout
	if x > 2 {
		to = os.Stderr
	}
	fmt.Fprint(to, strings.Repeat(string(rune('a'+x)), []int{5, 20000, 20001}[x%3]))
	return lastro.Env{"y": true}, nil
}

func main() { lastro.Serve(map[string]lastro.Subject{"Print": print}) }
`);
    return { module: "./gocode", export: "Print" };
  },
  dotnet: () => ({ module: dotnetCode(), export: "Lastro.Tests.PrintExample.Print" }),
};
const printed = memo((language) => {
  if (language === "dotnet") process.env.LASTRO_DOTNET = otherCli("dotnet")[1][0]; // the .NET package's runner
  const models = { toy: { ...TOY, inputs: { x: { type: "int", min: 0, max: 5 } } } };
  return withTests({ models, subjects: {}, own: [proof("it", KINDS.clause)] }, async ({ root, ws, lastro, shown }) => {
    ws.writeConfig({ models, subjects: { toy: PRINTS[language](root) } });
    const r = await lastro("typescript", "prove", "change");
    const { tests } = await shown("it");
    if (!tests) throw new Error(`${language}: ${JSON.stringify(r.body)}`);
    return { tests, verdict: ws.proposal("change").lastRun.outcomes[0].verdict };
  });
});
export async function testsPrinted({ language, to, length }) {
  const { tests, verdict } = await printed(language);
  const x = (to === "stderr" ? 3 : 0) + Object.keys(LENGTHS).indexOf(length);
  const t = tests.find((t) => t.input.x === x);
  const text = t.printed ?? "";
  return { kept: text.length, own: text === String.fromCharCode(97 + x).repeat(text.length), notice: t.cut === LENGTHS[length] && length === "over", verdictKept: verdict === "proved" };
}

// A subject that runs a CLI as the ones of this repository do: with commands.mjs.
const COMMANDS = { answers: ["config", "language"], refused: ["no-such-command"] };
const commanded = memo((cli) => {
  const [exe, pre] = cliOf(cli);
  const code = `import { execFile } from "node:child_process";
import ${JSON.stringify(pathToFileURL(join(REPO, "sdks", "typescript", "subjects", "commands.mjs")).href)};
const RUN = ${JSON.stringify(Object.values(COMMANDS).map((c) => [...pre, ...c]))};
export default ({ x }) => new Promise((done) => execFile(${JSON.stringify(exe)}, RUN[x % 2], () => done({ y: true })));
`;
  return withTests({ code, own: [proof("it", KINDS.clause)] }, async ({ lastro, run, shown }) => {
    await lastro("typescript", "prove", "change");
    const { tests } = await shown("it");
    const direct = await Promise.all(Object.values(COMMANDS).map((c) => run(cli, c)));
    return Object.keys(COMMANDS).map((_, i) => ({ line: `$ ${[exe, ...pre, ...Object.values(COMMANDS)[i]].join(" ")}`, printed: tests[i].printed ?? "", direct: direct[i] }));
  });
});
export async function testsOfCommands({ cli, command }) {
  const { line, printed, direct } = (await commanded(cli))[Object.keys(COMMANDS).indexOf(command)];
  if ((direct.code === 0) !== (command === "answers")) throw new Error(`${command} exited with ${direct.code}`);
  const lines = printed.trimEnd().split("\n");
  return { command: lines[0] === line, exit: lines.at(-1) === `exit ${direct.code}`, text: direct.stdout.length > 0 && printed.includes(direct.stdout.trimEnd()) };
}

export async function testsKept({ runs, applied }) {
  return withTests({ own: [proof("it", KINDS.clause)] }, async ({ lastro, shown }) => {
    const done = async (...args) => {
      const r = await lastro("typescript", ...args);
      if (r.code !== 0) throw new Error(`${args.join(" ")}: ${JSON.stringify(r.body)}`);
    };
    for (let i = 0; i < runs; i++) await done("prove", "change", "--fresh");
    if (applied) await done("apply", "change");
    const all = [];
    for (let i = 1; i <= runs; i++) all.push((await shown("it", "--run", String(i))).status === "tests");
    return { kept: all.filter(Boolean).length, last: all.at(-1) };
  });
}

export async function testsReused({ first, option, changed }) {
  const models = { toy: TOY, other: { ...TOY, name: "other" } };
  const kept = [proof("it", KINDS.clause)];
  return withTests({ models, kept, own: [proof("new", KINDS.clause, { model: "other", subject: "other" })] }, async ({ root, lastro, shown, ran, clear }) => {
    await lastro("typescript", ...(first === "prove" ? ["prove", "change"] : ["regress"]));
    const before = first === "prove" ? (await shown("it")).tests : undefined;
    const texts = new Set(ran().map((r) => `${r.text}\n`));
    clear();
    if (changed) appendFileSync(join(root, "rules.txt"), "two\n");
    const began = new Date().toISOString();
    await lastro("typescript", "prove", "change", ...(option === "fresh" ? ["--fresh"] : []));
    const now = await shown("it");
    const tests = now.tests ?? [];
    const own = tests.every((t) => texts.has(t.printed)) && (!before || same(before, tests));
    return { reused: now.reusedFrom !== undefined, recorded: tests.length === 4, same: own, dated: typeof now.reusedFrom === "string" && now.reusedFrom <= began };
  });
}

// ---------------------------------------------------------------------------
// I2: the expected beside the obtained
// ---------------------------------------------------------------------------

const two = (o) => op(o, v("out.n"), { const: 2 });
const WHEN = is("in.when", true);
const LINES = {
  eq: two("eq"), neq: two("neq"), lt: two("lt"), le: two("le"), gt: two("gt"), ge: two("ge"),
  "exactly-when": op("iff", two("eq"), WHEN), flag: is("out.ok", true), "flag-exactly-when": op("iff", is("out.ok", true), WHEN), other: op("or", is("out.ok", true), two("eq")),
};
const lines = memo(() => {
  const inputs = { n: X, ok: BOOL, when: BOOL };
  const models = { toy: { name: "toy", inputs, outputs: { n: X, ok: BOOL } } };
  const own = Object.entries(LINES).map(([name, e]) => proof(name, clause(e)));
  return withTests({ models, code: codeOf("return { n: input.n, ok: input.ok };"), own }, async ({ lastro, shown }) => {
    await lastro("typescript", "prove", "change");
    const of = async (name) => [name, { tests: (await shown(name)).tests, text: JSON.stringify((await lastro("typescript", "show", name, "--json")).body) }];
    return Object.fromEntries(await Promise.all(Object.keys(LINES).map(of)));
  });
});
const SAID = { expected: ["2", "≠ 2", "< 2", "≤ 2", "> 2", "≥ 2", "true", "false"], obtained: ["0", "1", "2", "3", "true", "false"] };
export async function testsLines({ line, n, ok, when }) {
  const { tests, text } = (await lines())[line];
  const found = tests.find((t) => same(t.input, { n, ok, when }));
  const [l] = found.lines;
  const said = (k) => (SAID[k].includes(l[k]) ? l[k] : "something else");
  return { expected: said("expected"), obtained: said("obtained"), passed: l.passed && found.passed, text: found.lines.length === 1 && text.includes(JSON.stringify(l.line).slice(1, -1)) };
}

const STEPS = { step: KINDS.machine.ensures, invariant: op("lt", v("in.uses"), { const: 3 }), reach: is("in.open", true) };
const RULES = { clause: KINDS.clause, guarded: clause(is("out.y", true), op("ge", v("in.x"), { const: 2 })), scenario: KINDS.scenario };
/** Codes that break each rule in its own way; `throws` and `outside` also break where the guarded rule does not look. */
const BREAKS = {
  toy: { right: ACTS.toy.right, wrong: "return { y: ![1, 2].includes(input.x) };", throws: "if (input.x < 3) throw new Error('boom'); return { y: true };", outside: "return { y: input.x < 3 ? 7 : true };" },
  step: ACTS.door, reach: { ...ACTS.door }, invariant: { ...ACTS.door, wrong: "if (input.uses > 2) return null; return { open: !input.open, uses: input.uses + 1 };" },
};
export async function testsResults({ kind, code }) {
  const machine = kind in STEPS;
  const act = (machine ? BREAKS[kind][code] : BREAKS.toy[code]) ?? "return { open: !input.open, uses: 9 };";
  const own = [proof("it", machine ? { kind: "machine", clause: kind, ensures: STEPS[kind] } : RULES[kind])];
  return withTests({ models: { toy: machine ? DOOR : TOY }, code: codeOf(act), own }, async ({ ws, lastro, shown }) => {
    await lastro("typescript", "prove", "change");
    const { tests, failed } = await shown("it");
    const bad = tests.filter((t) => !t.passed);
    if (bad.length !== failed) throw new Error(`${failed} failed, but ${bad.length} do not pass`);
    const rule = (t) => (kind === "guarded" ? t.applies === t.input.x >= 2 : machine ? t.applies || t.output === null || kind === "reach" : t.applies);
    return {
      violated: ws.proposal("change").lastRun.outcomes[0].verdict === "violated",
      anyFailed: bad.length > 0,
      applies: tests.some((t) => t.applies) && tests.every(rule),
      consistent: tests.every((t) => t.passed === (!t.applies || (t.lines.every((l) => l.passed) && t.error === undefined && t.problem === undefined))),
    };
  });
}

// ---------------------------------------------------------------------------
// I3: the command
// ---------------------------------------------------------------------------

const answers = memo(() =>
  withTests({ own: [proof("ours", KINDS.clause)], kept: [proof("theirs", KINDS.clause)] }, async ({ root, lastro }) => {
    // Three runs, in each of which another input fails; the second as Lastro left it before it recorded the tests.
    for (const x of [1, 2, 3]) {
      writeFileSync(join(root, "code.mjs"), codeOf(`return { y: input.x !== ${x} };`));
      await lastro("typescript", "prove", "change", "--fresh");
    }
    rmSync(join(root, ".lastro", "tests", "change", "2.jsonl"));
    const all = {};
    for (const cli of ["typescript", "go", "dotnet"])
      for (const [name, slug] of Object.entries({ proposal: "ours", feature: "theirs", missing: "nowhere" }))
        await Promise.all(
          Object.entries({ last: [], first: ["--run", "1"], absent: ["--run", "9"], unrecorded: ["--run", "2"] }).flatMap(([run, args]) =>
            [false, true].map(async (failed) => (all[[cli, name, run, failed]] = await lastro(cli, "tests", slug, ...args, ...(failed ? ["--failed"] : [])))),
          ),
        );
    return all;
  }),
);
export async function testsCommand({ cli, proof, run, failed }) {
  const { code, body } = (await answers())[[cli, proof, run, failed]];
  const tests = body.tests ?? [];
  const [n, x] = { last: [3, 3], first: [1, 1] }[run] ?? [];
  const texts = ["line", "expected", "obtained"];
  return {
    code,
    rightRun: body.run === n && tests.length > 0 && tests.every((t) => t.output.y === (t.input.x !== x)),
    onlyFailed: tests.length > 0 && tests.every((t) => !t.passed),
    all: tests.length === 4 && body.total === 4,
    complete: tests.length > 0 && tests.every((t) => t.input && t.output && t.printed.startsWith(`ran ${JSON.stringify(t.input)}`) && typeof t.ms === "number" && t.lines.length === 1 && t.lines.every((l) => texts.every((k) => typeof l[k] === "string") && typeof l.passed === "boolean")),
    saysWhy: body.status === "no-tests" && /has no recorded tests/.test(body.error),
  };
}

const USAGE = "tests <proof> [--run <n>] [--failed]";
export async function testsUsage({ cli }) {
  const [exe, pre] = cliOf(cli);
  const docs = readFileSync(join(REPO, "apps", "docs", "src", "pages", "cli.tsx"), "utf8");
  return { usage: spawnSync(exe, [...pre, "help"], { encoding: "utf8" }).stdout.includes(USAGE), docs: docs.includes(USAGE) };
}
