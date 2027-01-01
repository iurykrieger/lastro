// Slugs and numbered ids (identificadores-curtos-e-slugs) as subjects Lastro can prove. Each export takes the inputs of
// its model (docs/models/M-id_*.json) and runs the real CLIs, engine and plugin in throwaway repositories.
import "./commands.mjs";
import { execFile, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import * as Lastro from "../dist/src/index.js";
import { handle } from "../../../plugins/lastro/scripts/lastro-plugin.mjs";
import { DERIVATION, EXTRACTION, MODEL } from "./cli-flow.mjs";
import { engineProgram, otherCli, REPO, toolsDir } from "./toolchain.mjs";

// Throwaway repositories ---------------------------------------------------------------------------------------------

const folders = [];
process.on("exit", () => folders.forEach((d) => {
  try {
    rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  } catch {
    // A program that ended a moment ago can still hold the folder on Windows; a leftover temp folder is harmless.
  }
}));
const temp = () => {
  const d = realpathSync.native(mkdtempSync(join(tmpdir(), "lastro-ids-")));
  folders.push(d);
  return d;
};
const memo = (f) => {
  const seen = new Map();
  return (...a) => {
    const key = JSON.stringify(a);
    if (!seen.has(key)) seen.set(key, f(...a));
    return seen.get(key);
  };
};
/** At most this many programs at once, whatever the number of cases. */
let free = Math.max(2, Math.floor(availableParallelism() / 2));
const waiting = [];
async function limited(f) {
  if (free === 0) await new Promise((go) => waiting.push(go));
  else free--;
  try {
    return await f();
  } finally {
    if (waiting.length) waiting.shift()();
    else free++;
  }
}

const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const commit = (root, message = "change") => {
  git(root, "add", "-A");
  git(root, "commit", "-qm", message);
};
const text = (...path) => readFileSync(join(...path), "utf8").replaceAll("\r\n", "\n");
const json = (...path) => JSON.parse(text(...path));
const put = (file, body) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof body === "string" ? body : `${JSON.stringify(body, null, 2)}\n`);
};

const { ANTHROPIC_API_KEY: _, ...plain } = process.env;
const env = () => ({ ...plain, LASTRO_PROGRAM: engineProgram(), LASTRO_TOOLS: toolsDir, LASTRO_REVIEWER: "bruno" });
const exec = (exe, args, cwd, input) => limited(() => new Promise((done, fail) => {
  const child = execFile(exe, args, { cwd, encoding: "utf8", env: env(), maxBuffer: 1 << 28 }, (e, stdout, stderr) => (e && typeof e.code !== "number" ? fail(e) : done({ code: e ? e.code : 0, stdout, stderr })));
  child.stdin.on("error", () => undefined);
  child.stdin.end(input ?? "");
}));
const cliOf = (sdk) => (sdk === "typescript" ? [process.execPath, [join(REPO, "sdks", "typescript", "dist", "src", "cli.js")]] : otherCli(sdk));
/** One command: the program itself, or the CLI of an SDK. */
async function lastro(root, args, sdk) {
  const [exe, pre] = sdk ? cliOf(sdk) : [engineProgram(), []];
  const r = await exec(exe, [...pre, ...args, "--llm", "handoff"], root);
  try {
    return { code: r.code, body: JSON.parse(r.stdout) };
  } catch {
    throw new Error(`lastro ${args.join(" ")} answered no JSON: ${r.stdout}${r.stderr}`);
  }
}
/** A command with an AI step, answered. */
async function answered(root, answer, ...args) {
  const r = await lastro(root, args);
  if (r.code !== 3) throw new Error(`lastro ${args.join(" ")}: ${JSON.stringify(r.body)}`);
  put(r.body.answer, answer);
  return must(root, ...args);
}
async function must(root, ...args) {
  const r = await lastro(root, args);
  if (r.body.error || r.body.status === "refused" || ![0, 1].includes(r.code)) throw new Error(`lastro ${args.join(" ")}: ${JSON.stringify(r.body)}`);
  return r.body;
}
/** Many calls of the engine in one program. */
async function engine(root, calls) {
  const r = await exec(engineProgram(), ["engine"], root, calls.map(([call, ...args]) => `${JSON.stringify({ call, args })}\n`).join(""));
  return r.stdout.trim().split("\n").map((l) => {
    const a = JSON.parse(l);
    if (a.error) throw new Error(a.error);
    return a.report;
  });
}
const onWorkspace = (root) => (method, ...args) => ["workspace", join(root, ".lastro"), method, ...args];

/** A git repository with a workspace whose code echoes x, all of it on main. */
async function shop() {
  const root = temp();
  git(root, "init", "-q", "-b", "main");
  put(join(root, "model.json"), MODEL);
  put(join(root, "echo.mjs"), "export default ({ x }) => ({ y: x });\n");
  await must(root, "init", "--model", "model.json", "--subject", "echo.mjs");
  commit(root, "start");
  return root;
}
const template = memo(shop);
/** A copy of what a build made. */
async function copyOf(build) {
  const root = temp();
  cpSync(await build, root, { recursive: true });
  return root;
}

const NUMBERED = /^(P|F|PRF)([1-9]\d*)$/;
const ACRONYM = { proposal: "P", feature: "F", proof: "PRF" };
const numberOf = (id) => Number(NUMBERED.exec(id ?? "")?.[2] ?? 0);
const feature = (slug, proofs = [], more = {}) => ({ slug, name: slug, description: `What ${slug} does.`, proofs, history: [], ...more });
const proof = (slug, on, more = {}) => ({ slug, name: slug, description: "y is x.", intent: "start.I1", feature: on, model: "echo", subject: "echo", check: { kind: "clause", ensures: { op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] }, assumptions: [] }, status: "passed", verdict: "proved", evidence: "formal", ...more });
const intentOf = (slug, on, quote, change = "add") => ({ ...EXTRACTION.intents[0], slug, name: slug, description: quote, change, feature: on, affects: [{ feature: on, change, replaces: [] }], quote });
const extraction = (slug, intents, features, more = {}) => ({ ...EXTRACTION, name: slug, slug, intents, features, ...more });
const added = (slug) => ({ slug, change: "add", name: slug, after: `What ${slug} does.` });
/** A derived proof, which quotes the text it was derived from. */
const proofOut = (intent, on, slug, quote) => ({ ...DERIVATION.proofs[0], intent, feature: on, slug, name: slug, because: [quote] });

/** The items a command can be asked for: a proposal, a feature with a proof. `n` gives them this number. */
const draftOf = (slug, n) => ({ ...(n ? { id: `P${n}` } : {}), ...JSON.parse(DRAFT), slug, name: slug });
const DRAFT = JSON.stringify({ lastro: "proposal/v1", description: "", status: "draft", submittedBy: "ana", prose: "Something else.", intents: [], features: [], decisions: [], threads: [], notPromised: [], policy: { approvals: 1, submitterCanApprove: true }, proofs: [] });

// One proposal from draft to apply, every file on the way ------------------------------------------------------------

const MARK = "<!-- lastro: generated below from the proposal; edit the prose above -->";
const PROSE = "Echo the input. Never answer twice.";
/** Whether nothing in the text cites by number or with the old letters; an item's own id does not count. */
const bySlug = (body) => !/\b[PF]-[a-z0-9]|\b(PRF|P|F)\d+\b/.test(body.replace(/^ *"id": "(P|F|PRF)\d+",?$/gm, "").replace(/^Id: P\d+$/m, ""));
const generated = (body) => body.split("<!-- lastro: generated")[1] ?? "";

const story = memo(async () => {
  const root = await shop();
  const dir = join(root, ".lastro");
  const at = {};
  const seen = (what, file, slug, body = text(file)) => {
    const name = basename(file).replace(/\.(json|md|summary\.md|lastro-bundle\.json)$/, "").replace(/\.summary$/, "");
    at[what] = {
      name: name === slug ? "slug" : NUMBERED.test(name) ? "numbered" : "prefixed",
      refsBySlug: bySlug(body),
      place: file.startsWith(join(root, "docs")) ? "docs" : file.startsWith(dir) ? "lastro" : "other",
    };
  };
  const ledger = () => json(root, ".git", "lastro", "numbers.json").docs;
  const moments = {};

  // An established feature, proved straight from its description.
  await engine(root, [onWorkspace(root)("writeFeature", feature("checkout"))]);
  await answered(root, { unprovable: [], proofs: [{ ...proofOut("", "checkout", "same-total", "What checkout does.") }] }, "derive", "--features", "checkout");
  const derived = join(root, "docs", "features", "checkout", "proofs", "same-total.json");
  seen("derived-proof", derived, "same-total");
  moments["derived-proof-written"] = json(derived).id;
  await must(root, "prove", "--features");
  commit(root, "checkout");

  // A plan the plugin captured, and a draft somebody wrote.
  put(join(root, ".lastro.yaml"), `${text(root, ".lastro.yaml")}\nplugin:\n  enabled: true\n  cli: ${JSON.stringify(`"${engineProgram()}"`)}\n`);
  const plan = "# Faster checkout\n\nMake the checkout faster.";
  handle("PostToolUse", { cwd: root, tool_name: "ExitPlanMode", tool_input: { plan }, tool_response: { plan } }, {});
  seen("plan", join(root, "docs", "proposals", "faster-checkout.md"), "faster-checkout");
  moments["plan-draft"] = json(dir, "proposals", "faster-checkout.json").id;
  put(join(root, "docs", "proposals", "gift-wrapping.md"), "Wrap gifts.\n");
  moments["proposal-draft"] = (await must(root, "draft", "docs/proposals/gift-wrapping.md", "--as", "ana")).proposal.id;
  for (const s of ["faster-checkout", "gift-wrapping"]) for (const f of readdirSync(join(dir, "proposals"))) if (f.startsWith(s)) rmSync(join(dir, "proposals", f));

  // The proposal: two features to add, one of them by an intent that is rejected.
  put(join(root, "echo.md"), `${PROSE}\n`);
  const reading = extraction("echo-back", [intentOf("echo-input", "echo", "Echo the input."), intentOf("once", "single-answer", "Never answer twice.")], [added("echo"), added("single-answer")]);
  moments["proposal-created"] = (await answered(root, reading, "propose", "echo.md", "--as", "ana")).proposal.id;
  const record = join(dir, "proposals", "echo-back.json");
  const doc = join(root, "docs", "proposals", "echo-back.md");
  seen("proposal", doc, "echo-back", generated(text(doc)));
  const gate = handle("PreToolUse", { cwd: root, tool_name: "Edit", tool_input: { file_path: join(root, "echo.mjs") } }, {}).hookSpecificOutput?.permissionDecisionReason ?? "";
  const inReview = json(record).features[0];
  const before = ledger();
  await must(root, "review", "echo-back", "--as", "bruno", "reject", "I2", "not now");
  await must(root, "review", "echo-back", "--as", "bruno", "rewrite", "single-answer", "Nothing.").catch(() => undefined);
  await must(root, "review", "echo-back", "--as", "bruno", "approve", "I1");
  await answered(root, { ...DERIVATION, proofs: [proofOut("echo-back.I1", "echo", "same", "Echo the input.")] }, "derive", "echo-back");
  const proofInReview = json(record).proofs[0];
  await must(root, "prove", "echo-back", "--fresh");
  const spent = ["P", "F", "PRF"].reduce((n, k) => n + ledger()[k] - before[k], 0);
  seen("record", record, "echo-back");
  seen("summary", join(dir, "proposals", "echo-back.summary.md"), "echo-back");
  const bundle = await must(root, "export", "echo-back");
  seen("bundle", bundle.file, "echo-back", Object.keys(json(bundle.file).files ?? {}).join("\n"));
  const proved = await copyOf(root);

  await must(root, "apply", "echo-back");
  const applied = join(root, "docs", "features", "echo", "echo.json");
  const appliedProof = join(root, "docs", "features", "echo", "proofs", "same.json");
  for (const k of ["feature", "applied-feature"]) seen(k, applied, "echo");
  for (const k of ["proof", "applied-proof"]) seen(k, appliedProof, "same");
  seen("applied-proposal", doc, "echo-back", generated(text(doc)));
  moments["feature-applied"] = json(applied).id;
  moments["proof-applied"] = json(appliedProof).id;
  const onFile = { proposal: /^Id: (P\d+)$/m.exec(text(doc))?.[1], feature: json(applied).id, proof: json(appliedProof).id };
  const appliedRoot = await copyOf(root);

  // What the gate says once the proofs pass: the edit amends the proposal, by its document's name.
  const p = json(dir, "proposals", "echo-back.json");
  put(record, { ...p, status: "proving" });
  const named = handle("PreToolUse", { cwd: root, tool_name: "Edit", tool_input: { file_path: join(root, "echo.mjs") } }, {}).hookSpecificOutput?.permissionDecisionReason ?? "";
  const path = /docs[\\/]proposals[\\/]([\w-]+)\.md/.exec(named) ?? /docs[\\/]proposals[\\/]([\w-]+)\.md/.exec(gate);
  at["gate-message"] = { name: path?.[1] === "echo-back" ? "slug" : "prefixed", refsBySlug: bySlug(gate + named), place: "docs" };
  put(record, p);

  // Amended: the same file, once more.
  put(doc, text(doc).replace(PROSE, `${PROSE} Say so.`));
  await answered(root, reading, "propose", "docs/proposals/echo-back.md", "--as", "ana");
  const documents = readdirSync(join(root, "docs", "proposals")).filter((f) => f.includes("echo-back"));
  seen("amended-proposal", documents.length === 1 ? join(root, "docs", "proposals", documents[0]) : "two files", "echo-back", generated(text(doc)));
  return { at, moments, inReview, proofInReview, spent, onFile, proved, applied: appliedRoot };
});

/** I1: what each file is called, where it is, and that it cites the others by slug. */
export async function fileNames({ file }) {
  return (await story()).at[file];
}

/** I3: when a number is given. An item in review has a slug and none. */
export async function when({ moment }) {
  const s = await story();
  const asNew = (x) => ({ numbered: "id" in x, markedNew: !("id" in x) && !!x.slug, spent: 0 });
  if (moment === "feature-in-review") return asNew(s.inReview);
  if (moment === "proof-in-review") return asNew(s.proofInReview);
  if (moment === "intent-rejected") return { numbered: false, markedNew: false, spent: s.spent };
  return { numbered: NUMBERED.test(s.moments[moment] ?? ""), markedNew: false, spent: 0 };
}

/** I2: the number is in the item's own file. */
export async function onFile({ kind }) {
  return { hasId: (await story()).onFile[kind]?.replace(/\d+$/, "") === ACRONYM[kind] };
}

// Slugs and the form of an id ----------------------------------------------------------------------------------------

/** I1: a slug is unique among the things of its kind. */
export async function slugUnique({ kind, taken }) {
  const slug = "same-slug";
  const root = await copyOf(template());
  const at = onWorkspace(root);
  const other = { proposal: "feature", feature: "proof", proof: "proposal" }[kind];
  const has = taken === "same-kind" ? kind : taken === "other-kind" ? other : "";
  const make = { proposal: at("writeProposal", draftOf(slug)), feature: at("writeFeature", feature(slug)), proof: at("writeFeature", feature("checkout", [proof(slug, "checkout")])) };
  if (has) await engine(root, [make[has]]);
  const reading = extraction(kind === "proposal" ? slug : "change", [intentOf("echo-input", kind === "feature" ? slug : "echo", "Echo the input.")], [added(kind === "feature" ? slug : "echo")]);
  put(join(root, "echo.md"), "Echo the input.\n");
  try {
    const r = await answered(root, reading, "propose", "echo.md", "--as", "ana");
    if (kind !== "proof") return { accepted: r.proposal.slug === reading.slug && r.features[0].slug === reading.features[0].slug };
    await must(root, "review", "change", "--as", "bruno", "approve-all");
    const d = await answered(root, { ...DERIVATION, proofs: [proofOut("change.I1", "echo", slug, "Echo the input.")] }, "derive", "change");
    return { accepted: d.status === "derived" };
  } catch (e) {
    if (!/already|names existing/.test(e.message)) throw e;
    return { accepted: false };
  }
}

/** I2: letters of the kind and a number, nothing between them and no zeros before. */
export const format = ({ text: t }) => ({ isId: Lastro.isId(t) });

const inARow = memo(async () => {
  const n = Array.from({ length: 120 }, (_, k) => String(k).padStart(3, "0"));
  const write = {
    proposal: n.map((k) => ["writeProposal", draftOf(`p-${k}`)]),
    feature: n.map((k) => ["writeFeature", feature(`f-${k}`)]),
    proof: [["writeFeature", feature("f", n.map((k) => proof(`x-${k}`, "f")))]],
  };
  const roots = Object.fromEntries(await Promise.all(Object.entries(write).map(async ([kind, calls]) => {
    const root = temp();
    put(join(root, ".lastro.yaml"), "language: en-US\n");
    await engine(root, calls.map((c) => onWorkspace(root)(...c)));
    return [kind, root];
  })));
  const file = { proposal: (k) => `.lastro/proposals/p-${k}.json`, feature: (k) => `docs/features/f-${k}/f-${k}.json`, proof: (k) => `docs/features/f/proofs/x-${k}.json` };
  return (kind, k) => json(roots[kind], file[kind](n[k])).id;
});
/** I2: the nth item of a kind has its letters and n. */
export async function render({ kind, number }) {
  const m = NUMBERED.exec((await inARow())(kind, number - 1));
  return { acronym: m?.[1] ?? "other", number: Number(m?.[2] ?? 0) };
}

const twelve = memo(async () => {
  const n = Array.from({ length: 12 }, (_, k) => k + 1);
  const quotes = n.map((k) => `Rule number ${k}.`);
  const reading = extraction("rules", n.map((k) => intentOf(`rule-${k}`, "echo", quotes[k - 1])), [added("echo")], { decisions: n.map((k) => ({ slug: `d-${k}`, name: `d-${k}`, question: `Which ${k}?`, options: [{ label: "a", consequence: "a" }, { label: "b", consequence: "b" }], recommended: 0, intents: [`rule-${k}`] })) });
  const p = Lastro.proposalFromExtraction({ slug: "rules", prose: quotes.join(" "), submittedBy: "ana", features: [], policy: { approvals: 1, submitterCanApprove: true } }, reading);
  const root = temp();
  put(join(root, ".lastro.yaml"), "language: en-US\n");
  await engine(root, [onWorkspace(root)("writeProposal", { ...p, id: "P12" })]);
  return { p: { ...p, id: "P12" }, doc: text(root, "docs", "proposals", "rules.md") };
});
/** I2: intents and decisions count from 1 inside their proposal; outside it, an intent is cited with it. */
export async function inProposal({ what, position, place }) {
  const { p, doc } = await twelve();
  const item = (what === "intent" ? p.intents : p.decisions)[position - 1];
  const inside = what === "intent" ? [...doc.matchAll(/^- \*\*(\S+)\*\*/gm)][position - 1][1] : item.id;
  const cite = place === "inside" ? inside : item.id;
  const own = cite.split(".").at(-1);
  // The citation with the number finds the same intent.
  const same = what === "decision" || Lastro.itemOf([p], "proposal", "P12")?.intents.some((i) => i.id === `rules.${own}`);
  return { letter: ["I", "D"].includes(own[0]) ? own[0] : "other", number: same ? Number(own.slice(1)) : 0, citesProposal: cite.startsWith("rules.") };
}

// The next number ----------------------------------------------------------------------------------------------------

const MAINS = [0, 1, 2, 3, 4];
/** For one highest number on main: a repository with one workspace folder for each other case, asked all at once. */
const nextOn = memo(async (main, removed) => {
  const root = temp();
  git(root, "init", "-q", "-b", "main");
  const cases = Object.keys(ACRONYM).flatMap((kind) => MAINS.flatMap((reserved) => MAINS.map((others) => ({ kind, reserved, others, folder: `${kind}-${reserved}-${others}` }))));
  const of = (c, kind) => (kind === c.kind ? main : c.others);
  const files = (c) => ({
    ...(of(c, "proposal") ? { "docs/proposals/old.md": `Old.\n\n${MARK}\n\nId: P${of(c, "proposal")}\n` } : {}),
    ...(of(c, "feature") ? { "docs/features/old/old.json": { id: `F${of(c, "feature")}`, slug: "old", name: "Old", description: "Old.", history: [] } } : {}),
    ...(of(c, "proof") ? { "docs/features/kept/proofs/old.json": { id: `PRF${of(c, "proof")}`, slug: "old" } } : {}),
  });
  for (const c of cases) {
    put(join(root, c.folder, ".lastro.yaml"), "language: en-US\n");
    for (const [f, body] of Object.entries(files(c))) put(join(root, c.folder, f), body);
  }
  commit(root);
  if (removed) {
    for (const c of cases) rmSync(join(root, c.folder, "docs"), { recursive: true, force: true });
    git(root, "commit", "-qam", "remove", "--allow-empty");
  }
  // What the other worktrees of the computer reserved.
  put(join(root, ".git", "lastro", "numbers.json"), Object.fromEntries(cases.map((c) => [`${c.folder}/docs`, { main: "", P: 0, F: 0, PRF: 0, [ACRONYM[c.kind]]: c.reserved, given: c.reserved ? { [`${ACRONYM[c.kind]}${c.reserved}`]: "elsewhere" } : {} }])));
  await engine(root, cases.map((c) => {
    const at = onWorkspace(join(root, c.folder));
    return c.kind === "proposal" ? at("writeProposal", draftOf("fresh")) : at("writeFeature", feature("fresh", c.kind === "proof" ? [proof("fresh", "fresh")] : []));
  }));
  const file = { proposal: ".lastro/proposals/fresh.json", feature: "docs/features/fresh/fresh.json", proof: "docs/features/fresh/proofs/fresh.json" };
  return Object.fromEntries(cases.map((c) => [c.folder, numberOf(json(root, c.folder, file[c.kind]).id)]));
});
/** I2, I4: one more than the highest ever on main or reserved on this computer, whatever the other kinds have. */
export async function next({ kind, main, reserved, others, removed }) {
  return { next: (await nextOn(main, removed))[`${kind}-${reserved}-${others}`] };
}

/** I4: worktrees that ask at the same time get different numbers. */
export async function reserve({ worktrees }) {
  const root = await copyOf(template());
  const names = Array.from({ length: worktrees }, (_, k) => `tree-${k}`);
  for (const n of names) git(root, "worktree", "add", "-q", "-b", n, join(root, "trees", n));
  const ids = await Promise.all(names.map(async (n) => {
    const at = join(root, "trees", n);
    put(join(at, "docs", "proposals", `idea-${n}.md`), "An idea.\n");
    return (await must(at, "draft", `docs/proposals/idea-${n}.md`, "--as", "ana")).proposal.id;
  }));
  return { distinct: new Set(ids).size === worktrees && ids.every((id) => NUMBERED.test(id)) };
}

/** I4: another item reached main with the numbers this worktree has. */
export async function clash({ main, command }) {
  const root = await copyOf(template());
  const tree = join(root, "tree");
  git(root, "worktree", "add", "-q", "-b", "mine", tree);
  const items = (at, slug, n) => [at("writeProposal", draftOf(slug, n)), at("writeFeature", feature(slug, [proof(`${slug}-proof`, slug, { id: `PRF${n}` })], { id: `F${n}` }))];
  await engine(root, items(onWorkspace(tree), "mine", 5));
  if (main !== "free") {
    await engine(root, items(onWorkspace(root), main === "same-item" ? "mine" : "theirs", 5));
    commit(root, "theirs");
  }
  const { body } = await lastro(tree, command === "writes" ? ["link", "mine", "https://example.com/pull/1"] : ["status", "mine"]);
  const files = (at, slug) => [numberOf(/^Id: (P\d+)$/m.exec(text(at, "docs", "proposals", `${slug}.md`))?.[1]), numberOf(json(at, "docs", "features", slug, `${slug}.json`).id), numberOf(json(at, "docs", "features", slug, "proofs", `${slug}-proof.json`).id)];
  const now = files(tree, "mine");
  if (new Set(now).size !== 1) throw new Error(`the three kinds differ: ${now}`);
  const told = body.renumbered ?? [];
  return {
    renumbered: now[0] !== 5,
    nextFree: now[0] === 6,
    told: told.length === 3 && told.every((t) => t.slug.startsWith("mine") && t.from.endsWith("5") && t.to.endsWith("6")),
    mainKept: main === "free" || files(root, main === "same-item" ? "mine" : "theirs").every((n) => n === 5),
  };
}

/** I4: a proposal from another computer keeps its number unless another one here has it. */
export async function importTaken({ taken }) {
  const from = (await story()).proved;
  const { file } = await must(from, "export", "echo-back", "--out", join(temp(), "x.lastro-bundle.json"));
  const id = json(from, ".lastro", "proposals", "echo-back.json").id;
  const root = await copyOf(template());
  // The same features as there, since an approval is bound to them.
  cpSync(join(from, "docs", "features"), join(root, "docs", "features"), { recursive: true });
  if (taken) await engine(root, [onWorkspace(root)("writeProposal", { ...draftOf("mine"), id })]);
  const r = await must(root, "import", file);
  const p = json(root, ".lastro", "proposals", "echo-back.json");
  return { renumbered: p.id !== id && r.renumbered?.[0].to === p.id, approvalValid: Lastro.isProposalApproved(p) };
}

/** I4: other numbers change no approval, baseline, proof or reference. */
export async function notSigned({ renumbered, sdk }) {
  const root = await copyOf((await story()).proved);
  const other = (file) => put(file, text(file).replace(/^( *"id": "(?:P|F|PRF))(\d+)"/m, (_, a, n) => `${a}${Number(n) + 70}"`));
  const has = (k) => renumbered === k || renumbered === "all";
  const record = join(root, ".lastro", "proposals", "echo-back.json");
  const on = join(root, "docs", "features", "checkout");
  const slugs = () => JSON.stringify([json(record), json(on, "checkout.json"), json(on, "proofs", "same-total.json")], (k, v) => (k === "id" && NUMBERED.test(v) ? undefined : v));
  const before = slugs();
  if (has("proposal")) other(record);
  if (has("feature")) other(join(on, "checkout.json"));
  if (has("proof")) other(join(on, "proofs", "same-total.json"));
  const refsKept = slugs() === before && text(record) + text(on, "checkout.json") + text(on, "proofs", "same-total.json") !== "";
  const status = await lastro(root, ["status", "echo-back"], sdk);
  // Applying needs the approval, the baseline it was read against, and a run whose proofs are still these.
  const apply = await lastro(root, ["apply", "echo-back"], sdk);
  const said = JSON.stringify(apply.body);
  return { approvalValid: status.body.proposal.approved, sameBaseline: apply.code === 0 || !/baseline/.test(said), proofsKept: apply.code === 0, refsKept };
}

// What commands accept -----------------------------------------------------------------------------------------------

/** I5: each kind by its number in any case, its slug, or how it was called before. */
export async function lookup({ sdk, kind, form }) {
  const s = await story();
  const root = s.applied;
  const slug = { proposal: "echo-back", feature: "echo", proof: "same" }[kind];
  const id = s.onFile[kind];
  const ref = { id, "id-lower": id.toLowerCase(), slug, "old-prefixed": { proposal: `P-${slug}`, feature: `F-${slug}`, proof: `P-${slug}.F-echo` }[kind], unknown: { proposal: "P999", feature: "F999", proof: "PRF999" }[kind] }[form];
  const { body } = await lastro(root, { proposal: ["status", ref], feature: ["derive", "--features", ref], proof: ["show", ref, "--json"] }[kind], sdk);
  if (kind === "proposal") return { found: body.proposal?.slug === slug };
  if (kind === "proof") return { found: body.proof === slug || body.proof?.slug === slug };
  // A feature with passed proofs is refused by its slug: the command found it and wrote nothing.
  return { found: JSON.stringify(body).includes(`${slug} already has proofs`) };
}

// Branches and worktrees ---------------------------------------------------------------------------------------------

/** I6: the branch and the worktree of a proposal, by its slug. */
export async function worktree({ branch }) {
  const root = await copyOf(template());
  await engine(root, [onWorkspace(root)("writeProposal", draftOf("review-from-the-chat"))]);
  const slug = "review-from-the-chat";
  const main = git(root, "rev-parse", "main");
  git(root, "checkout", "-q", "-b", "elsewhere");
  git(root, "commit", "-q", "--allow-empty", "-m", "not on main");
  if (branch === "foreign") git(root, "branch", slug);
  if (branch === "own") await must(root, "worktree", slug);
  const state = () => [git(root, "for-each-ref"), git(root, "worktree", "list", "--porcelain")].join("\n");
  const before = state();
  const { code, body } = await lastro(root, ["worktree", slug]);
  const folder = body.folder ?? "";
  return {
    action: code !== 0 ? "refused" : body.status,
    branchIsSlug: body.branch === slug && !!folder && git(folder, "symbolic-ref", "--short", "HEAD") === slug,
    folderIsSlug: basename(folder) === slug,
    fromMain: !!folder && git(folder, "rev-parse", "HEAD") === main,
    saysWhere: !!folder && existsSync(folder),
    untouched: state() === before,
  };
}

/** I6: a session that opened its own branch keeps it, and the proposal says which. */
export async function sessionBranch({ branch }) {
  const name = { "tool-name": "claude/keen-austin-031992", "another-name": "my-work" }[branch];
  const root = await copyOf(template());
  git(root, "checkout", "-q", "-b", name);
  put(join(root, "docs", "proposals", "idea.md"), "An idea.\n");
  await must(root, "draft", "docs/proposals/idea.md", "--as", "ana");
  const { proposal } = await must(root, "status", "idea");
  return { renamed: git(root, "symbolic-ref", "--short", "HEAD") !== name, recorded: json(root, ".lastro", "proposals", "idea.json").branch === name, shown: proposal.branch === name };
}

// The conversion -----------------------------------------------------------------------------------------------------

const DESCRIPTION = "What the P-old rule of F-checkout does.";
const oldFiles = (slug) => ({
  [`docs/features/${slug}/F-${slug}.json`]: { id: `F-${slug}`, slug, name: slug, description: DESCRIPTION, history: [`P-${slug}`] },
  [`docs/features/${slug}/proofs/P-${slug}.F-${slug}.json`]: { id: `P-${slug}.F-${slug}`, ...proof(slug, slug), feature: undefined, intent: `P-${slug}.I-01` },
  [`docs/proposals/P-${slug}.md`]: `${DESCRIPTION}\n\n${MARK}\n\n## Intents\n\n- **I-01** add \`F-${slug}\` (approved): ${DESCRIPTION}\n`,
});
const converted = memo(async (entered, slugFirst) => {
  const [mine, other] = slugFirst ? ["aaa", "bbb"] : ["bbb", "aaa"];
  const root = temp();
  git(root, "init", "-q", "-b", "main");
  put(join(root, "model.json"), MODEL);
  put(join(root, "echo.mjs"), "export default ({ x }) => ({ y: x });\n");
  const steps = { before: [[mine], [other]], "same-commit": [[mine, other]], after: [[other], [mine]] }[entered];
  for (const slugs of steps) {
    for (const s of slugs) for (const [f, body] of Object.entries(oldFiles(s))) put(join(root, f), body);
    const all = readdirSync(join(root, "docs", "features")).filter((s) => !s.includes("."));
    put(join(root, "docs", "features", "index.json"), { features: all.map((s) => ({ id: `F-${s}`, slug: s, name: s, surfaces: [], dependsOn: [] })) });
    commit(root, slugs.join());
  }
  await must(root, "init", "--model", "model.json", "--subject", "echo.mjs");
  const read = (s) => ({ proposal: text(root, "docs", "proposals", `${s}.md`), feature: json(root, "docs", "features", s, `${s}.json`), proof: json(root, "docs", "features", s, "proofs", `${s}.json`) });
  const files = readdirSync(join(root, "docs"), { recursive: true }).map((f) => basename(f));
  return { mine: read(mine), other: read(other), slug: mine, clean: !files.some((f) => /^[PF]-/.test(f)) };
});
/** I9: numbers by the order of entry, slugs without letters, and what people wrote as it was. */
export async function convert({ kind, entered, slugFirst }) {
  const c = await converted(entered, slugFirst);
  const n = (x) => numberOf(kind === "proposal" ? /^Id: (P\d+)$/m.exec(x.proposal)?.[1] : x[kind].id);
  const [a, b] = [n(c.mine), n(c.other)];
  if (a + b !== 3) throw new Error(`numbers ${a} and ${b}`);
  const refs = { proposal: generated(c.mine.proposal).replaceAll(DESCRIPTION, ""), feature: JSON.stringify(c.mine.feature.history), proof: c.mine.proof.intent }[kind];
  return {
    lowerNumber: a < b,
    prefixGone: c.clean && refs.includes(c.slug) && bySlug(refs.replace(/^Id: P\d+$/m, "")),
    proseKept: { proposal: c.mine.proposal.split(DESCRIPTION).length === 3 && c.mine.proposal.startsWith(DESCRIPTION), feature: c.mine.feature.description === DESCRIPTION, proof: c.mine.proof.description === "y is x." }[kind],
  };
}

const OLD_OPEN = JSON.parse(readFileSync(new URL("../test/cli-flow-before.fixture.json", import.meta.url), "utf8"));
/** I9: an open proposal from before is converted by the first command that writes it, and its approval stays as it was. */
export async function convertOpen({ sdk, approval, command }) {
  const root = temp();
  git(root, "init", "-q", "-b", "main");
  for (const [f, body] of Object.entries(OLD_OPEN)) put(join(root, f), body);
  commit(root);
  const old = join(root, ".lastro", "proposals", "P-echo.json");
  const p = json(old);
  if (approval === "stale") put(old, { ...p, intents: p.intents.map((i) => ({ ...i, description: "Something nobody approved." })) });
  if (approval === "none") put(old, { ...p, hash: undefined, status: "open", intents: p.intents.map((i) => ({ ...i, status: "proposed", approvals: [] })) });
  await lastro(root, command === "writes" ? ["link", "echo", "https://example.com/pull/1"] : ["status", "echo"], sdk);
  const now = join(root, ".lastro", "proposals", "echo.json");
  const done = existsSync(now) && !existsSync(old) && NUMBERED.test(json(now).id) && bySlug(text(now)) && existsSync(join(root, "docs", "proposals", "echo.md")) && !existsSync(join(root, "docs", "proposals", "P-echo.md"));
  if (!done && !existsSync(old)) throw new Error("half converted");
  return { converted: done, approvalValid: Lastro.isProposalApproved(Lastro.modernProposal(json(done ? now : old))) };
}

const own = memo(() => {
  const docs = join(REPO, "docs");
  const slugs = readdirSync(join(docs, "features")).filter((f) => !f.endsWith(".json"));
  const features = slugs.map((s) => ({ file: `${s}.json`, body: text(docs, "features", s, `${s}.json`) }));
  const proofs = slugs.flatMap((s) => (existsSync(join(docs, "features", s, "proofs")) ? readdirSync(join(docs, "features", s, "proofs")).map((file) => ({ file, body: text(docs, "features", s, "proofs", file) })) : []));
  const names = readdirSync(join(docs, "proposals"));
  // Plans written by hand are prose alone: only what Lastro keeps has a number.
  const proposals = names.filter((f) => f.endsWith(".md")).map((file) => ({ file, body: text(docs, "proposals", file) })).filter((x) => x.body.includes("<!-- lastro: generated"));
  return { features, proofs, proposals, names };
});
/** I9: this repository, converted. */
export function repo({ check }) {
  const { features, proofs, proposals, names } = own();
  const json = [...features, ...proofs].map((x) => ({ ...x, item: JSON.parse(x.body) }));
  const kinds = [json.slice(0, features.length).map((x) => x.item), json.slice(features.length).map((x) => x.item), proposals.map((x) => ({ slug: x.file.slice(0, -3), id: /^Id: (P\d+)$/m.exec(generated(x.body))?.[1] }))];
  const unique = (l) => new Set(l).size === l.length;
  const reference = (r) => /^[a-z0-9]+(-[a-z0-9]+)*(\.I\d+)?$/.test(r);
  const holds = {
    "no-prefix": [...features, ...proofs].every((x) => !/^[PF]-/.test(x.file)) && names.every((f) => !/^P-/.test(f)) && json.every((x) => x.file === `${x.item.slug}.json`),
    "slugs-unique": kinds.every((l) => unique(l.map((x) => x.slug))),
    "only-markdown": names.every((f) => f.endsWith(".md")),
    "every-item-numbered": kinds.every((l, k) => l.length > 0 && l.every((x) => x.id?.replace(/[1-9]\d*$/, "") === ["F", "PRF", "P"][k])),
    "numbers-unique": kinds.every((l) => unique(l.map((x) => x.id))),
    "refs-by-slug": json.every(({ item }) => [item.intent, item.feature, ...(item.history ?? []), ...(item.replaces ?? []).map((r) => r.proof)].every((r) => r === undefined || (typeof r === "string" ? reference(r) : reference(r.proposal ?? "x")))),
  }[check];
  return { holds };
}
