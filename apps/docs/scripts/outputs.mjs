// Regenerates src/content/outputs.ts: the real output of the TypeScript CLI and the Lastro plugin on
// examples/shipping, with paths shortened to /home/you/shop. Run it after changing the CLI or the plugin:
//   npm run build -w lastro && node apps/docs/scripts/outputs.mjs
// test/walkthrough.test.mjs and plugins/lastro/test check that the docs still match.
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");
const example = join(here, "..", "examples", "shipping");
const cli = join(repo, "sdks", "typescript", "dist", "src", "cli.js");
const { handle } = await import(pathToFileURL(join(repo, "plugins", "lastro", "scripts", "lastro-plugin.mjs")).href);
const { loadWorkspace, renderBoard, snapshot } = await import(pathToFileURL(join(repo, "plugins", "lastro", "scripts", "lib.mjs")).href);

const dir = mkdtempSync(join(tmpdir(), "lastro-docs-"));
for (const f of ["model.json", "prose.md", "shipping.mjs", "shipping-buggy.mjs"]) copyFileSync(join(example, f), join(dir, f));
const env = { ...process.env };
delete env.ANTHROPIC_API_KEY;
// On Windows the paths come JSON-escaped with backslashes: they read as the same POSIX paths.
const short = (s) =>
  s
    .split(JSON.stringify(dir).slice(1, -1)).join("/home/you/shop")
    .split(dir).join("/home/you/shop")
    .replace(/\/home\/you\/shop((?:\\\\[^"\\\s]+)+)/g, (_, rest) => "/home/you/shop" + rest.split("\\\\").join("/"))
    .split(`node ${cli}`).join("lastro");
const run = (...args) => {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd: dir, env, encoding: "utf8" });
  return { code: r.status, text: short(r.stdout.trim()), body: JSON.parse(r.stdout) };
};

const OUT = {};
OUT.init = run("init", "--model", "model.json").text;
let r = run("propose", "prose.md", "--as", "ana");
OUT.proposeNeedsLlm = r.text;
copyFileSync(join(example, "answers", "propose.json"), r.body.answer);
OUT.proposed = run("propose", "prose.md", "--as", "ana").text;
run("review", "shipping-fee", "--as", "ana", "answer", "D1", "1");
OUT.reviewed = run("review", "shipping-fee", "--as", "ana", "approve-all").text;
r = run("derive", "shipping-fee");
OUT.deriveNeedsLlm = r.text;
copyFileSync(join(example, "answers", "proofs.json"), r.body.answer);
OUT.derived = run("derive", "shipping-fee").text;
// `lastro show` prints plain text; --json is the same with the map from each line to its quote.
const SHOW = short(spawnSync(process.execPath, [cli, "show", "non-member-pays-15"], { cwd: dir, env, encoding: "utf8" }).stdout.trimEnd());
OUT.showJson = run("show", "non-member-pays-15", "--json").text;
OUT.notProved = run("prove", "shipping-fee", "./shipping-buggy.mjs").text;
const streamed = spawnSync(process.execPath, [cli, "prove", "shipping-fee", "./shipping-buggy.mjs", "--stream"], { cwd: dir, env, encoding: "utf8" });
const STREAM = short(streamed.stdout.trim());
// The time is this machine's: one value stands for it.
const TESTS = run("tests", "free-from-100", "--failed").text.replace(/"ms": [\d.]+/g, '"ms": 0.04').replace(/"at": "[^"]+"/, '"at": "2027-01-04T14:05:09.120Z"');
OUT.feedback = run("feedback", "shipping-fee").text;
OUT.proved = run("prove", "shipping-fee", "./shipping.mjs").text;
const SUMMARY = short(readFileSync(join(dir, ".lastro", "proposals", "shipping-fee.summary.md"), "utf8").trim());
OUT.applied = run("apply", "shipping-fee").text;
OUT.status = run("status").text;
OUT.regress = run("regress", "./shipping.mjs").text;
const FEATURE = readFileSync(join(dir, "docs", "features", "charge-shipping", "charge-shipping.json"), "utf8").trim();
const PROOF = readFileSync(join(dir, "docs", "features", "charge-shipping", "proofs", "free-from-100.json"), "utf8").trim();
const DERIVE_REQUEST_KEYS = Object.keys(JSON.parse(readFileSync(r.body.request, "utf8")));

// The plugin's board on the same example, at three moments.
const pdir = mkdtempSync(join(tmpdir(), "lastro-docs-plugin-"));
for (const f of ["model.json", "shipping.mjs", "shipping-buggy.mjs"]) copyFileSync(join(example, f), join(pdir, f));
mkdirSync(join(pdir, "docs", "proposals"), { recursive: true });
copyFileSync(join(example, "prose.md"), join(pdir, "docs", "proposals", "shipping-fee.md"));
const prun = (...args) => JSON.parse(spawnSync(process.execPath, [cli, ...args], { cwd: pdir, env, encoding: "utf8" }).stdout);
prun("init", "--model", "model.json");
// The plugin acts where .lastro.yaml has a plugin key.
appendFileSync(join(pdir, ".lastro.yaml"), `plugin:\n  cli: ${JSON.stringify(`node ${cli}`)}\n  prove: ./shipping-buggy.mjs\n`);
r = prun("propose", "docs/proposals/shipping-fee.md", "--as", "ana");
copyFileSync(join(example, "answers", "propose.json"), r.answer);
prun("propose", "docs/proposals/shipping-fee.md", "--as", "ana");
const board = () => renderBoard(snapshot(loadWorkspace(pdir))).split(`node ${cli}`).join("lastro");
const BOARDS = { review: board() };
prun("review", "shipping-fee", "--as", "ana", "answer", "D1", "1");
prun("review", "shipping-fee", "--as", "ana", "approve-all");
r = prun("derive", "shipping-fee");
copyFileSync(join(example, "answers", "proofs.json"), r.answer);
prun("derive", "shipping-fee");
BOARDS.implementing = board();
BOARDS.failed = handle("Stop", { cwd: pdir }, { LASTRO_HARNESS: "claude" }).systemMessage.split(`node ${cli}`).join("lastro");

const ts = `// Real output of the TypeScript CLI on apps/docs/examples/shipping (paths shortened to /home/you/shop).
// Regenerate with \`node apps/docs/scripts/outputs.mjs\`; test/walkthrough.test.mjs replays the same commands and asserts the
// parts the docs rely on.
export const OUT = ${JSON.stringify(OUT, null, 2)};

export const SUMMARY = ${JSON.stringify(SUMMARY)};

export const FEATURE = ${JSON.stringify(FEATURE)};

export const PROOF = ${JSON.stringify(PROOF)};

// \`lastro show non-member-pays-15\` on the same example: one proof in the readable notation.
export const SHOW = ${JSON.stringify(SHOW)};

export const DERIVE_REQUEST_KEYS = ${JSON.stringify(DERIVE_REQUEST_KEYS)};

// \`lastro tests free-from-100 --failed\` after the buggy code ran.
export const TESTS = ${JSON.stringify(TESTS)};

// The plugin progress board on the same example (plugins/lastro); plugins/lastro/test checks these against the real board.
export const BOARDS = ${JSON.stringify(BOARDS)};

// \`lastro prove shipping-fee ./shipping-buggy.mjs --stream\` on the same example; test/walkthrough.test.mjs replays it.
export const STREAM = ${JSON.stringify(STREAM)};
`;
writeFileSync(join(here, "..", "src", "content", "outputs.ts"), ts);
console.log("wrote src/content/outputs.ts");
