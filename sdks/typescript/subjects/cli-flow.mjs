// One proposal through the eight commands of the CLI's flow, from init to share, in a throwaway workspace. The subjects
// of engine.mjs run it with each package's CLI and compare it with what the CLI answered before it was one Rust program
// (test/cli-flow.fixture.json, recorded with the TypeScript CLI of that time).
import "./commands.mjs";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const MODEL = { name: "echo", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const PROSE = "Return the input unchanged.";
const EXTRACTION = {
  name: "Echo", slug: "echo", problem: "Nothing echoes.", description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: "echo", affects: [{ feature: "echo", change: "add", replaces: [] }], provability: "formal", beyondProofReason: "none", quote: PROSE, replaces: [], kinds: ["logic"], views: [] }],
  features: [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }],
};
const LSL = JSON.stringify({ op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] });
const DERIVATION = {
  decisions: [],
  proofs: [{ intent: "echo.I1", feature: "echo", slug: "same", name: "Same", description: "y is x.", model: "echo", subject: "echo", kind: "clause", requires: "", ensures: LSL, assumptions: [], inputJson: "", expect: "", because: ["y is always x"], replaces: [], clauseKind: "", surfaceJson: "", stepsJson: "", actionsJson: "", tolerance: 0 }],
};
export const COMMANDS = ["init", "propose", "review", "derive", "prove", "regress", "apply", "share"];

/** The files of a folder, by relative path. */
export function filesOf(root) {
  const all = readdirSync(root, { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => statSync(join(root, f)).isFile()).sort();
  return Object.fromEntries(all.map((f) => [f, readFileSync(join(root, f), "utf8")]));
}
export function writeFiles(root, files) {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), text);
  }
}

/** Runs the flow with `exe ...pre <command>`: what each command answered, and the workspace once approved. */
export function cliFlow(exe, pre, env = process.env) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "lastro-flow-")));
  const { ANTHROPIC_API_KEY: _, ...rest } = env;
  const plain = (text) => [root, root.replaceAll("\\", "\\\\"), root.replaceAll("\\", "/")].reduce((t, r) => t.replaceAll(r, "<root>"), text)
    .replaceAll("\\\\", "/").replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<time>").replaceAll(/127\.0\.0\.1:\d+/g, "<address>").replaceAll(/\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g, "<id>").replaceAll(/-[0-9a-f]{12}(?=\.(request|answer))/g, "-<hash>");
  const out = {};
  const run = (name, ...args) => {
    const r = spawnSync(exe, [...pre, ...args], { cwd: root, encoding: "utf8", env: { ...rest, LASTRO_REVIEWER: "bruno", LASTRO_REVIEW_APP: join(root, "app"), LASTRO_REVIEW_URL: "https://review.example" } });
    if (r.error) throw r.error;
    (out[name] ??= []).push({ code: r.status, answer: plain(r.stdout.trim()), ...(r.stdout.trim() ? {} : { error: plain(r.stderr.trim()) }) });
    return r;
  };
  const answered = (name, answer, ...args) => {
    const r = run(name, ...args);
    writeFileSync(JSON.parse(r.stdout).answer, JSON.stringify(answer));
    run(name, ...args);
  };
  try {
    writeFiles(root, { "model.json": JSON.stringify(MODEL), "echo.md": `${PROSE}\n`, "echo.mjs": "export default ({ x }) => ({ y: x });\n", "app/index.html": "<!doctype html>" });
    run("init", "init", "--model", "model.json", "--subject", "echo.mjs");
    answered("propose", EXTRACTION, "propose", "echo.md", "--as", "ana", "--llm", "handoff");
    run("review", "review", "echo", "--as", "bruno", "approve", "I1");
    const approved = filesOf(root);
    answered("derive", DERIVATION, "derive", "echo", "--llm", "handoff");
    run("prove", "prove", "echo", "--fresh");
    run("apply", "apply", "echo");
    run("regress", "regress");
    run("share", "share", "echo", "--intents", "I1");
    return { out, approved };
  } finally {
    try {
      process.kill(JSON.parse(readFileSync(join(root, ".lastro", "plugin", "ui.json"), "utf8")).pid); // the server share started
    } catch {
      // none is running
    }
    try {
      rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch {
      // A program that ended a moment ago can still hold the folder on Windows; a leftover temp folder is harmless.
    }
  }
}
export { DERIVATION, EXTRACTION, MODEL, PROSE };
