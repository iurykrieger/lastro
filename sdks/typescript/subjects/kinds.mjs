// P-025 (intent kinds) as subjects Lastro can prove, for the SDK: extraction records an intent's kinds under the hash,
// each kind requires one type of demonstration, `lastro demonstrate` hands the agent kinds, required demonstrations
// and the repository's guides, refuses an incomplete answer and waits for the required ones before a feature's global
// demonstration; plus the facts that keep the three SDKs and the docs in step. The models are in docs/models/M-ik_*.json.
import "./commands.mjs";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../dist/src/cli.js";
import { asked, holdsText } from "./toolchain.mjs";
import { setYamlKey } from "../dist/src/workspace.js";
import {
  DEFAULT_POLICY,
  DEMONSTRATION_KINDS,
  INTENT_KINDS,
  KIND_REQUIRES,
  approveProposal,
  checkDemonstrations,
  demonstrateTargets,
  proposalFromExtraction,
  requiredDemonstrations,
  reviewProposal,
} from "../dist/src/index.js";

const REPO = join(fileURLToPath(new URL("..", import.meta.url)), "..", "..");
const read = (...p) => {
  const f = join(REPO, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};
const SHIPPING = join(REPO, "apps", "docs", "examples", "shipping");
const prose = () => readFileSync(join(SHIPPING, "prose.md"), "utf8");
/** The shipping example's extraction answer (four intents adding F-001), its decision taken out. */
const answer = () => ({ ...JSON.parse(readFileSync(join(SHIPPING, "answers", "propose.json"), "utf8")), decisions: [] });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function extracted(kinds) {
  const out = answer();
  if (kinds !== undefined) out.intents[0].kinds = kinds;
  return proposalFromExtraction({ slug: "p-001", prose: prose(), submittedBy: "ana", features: [], policy: DEFAULT_POLICY }, out);
}
const approvalHash = (p) => approveProposal(reviewProposal(p, "ana").approveAll().done(), []).hash;

// I1, I2: an answer gives the first intent one known kind, several (out of order), an unknown one, an empty list,
// or none at all.
const KINDS_IN = { one: ["logic"], several: ["tests", "ui", "logic"], unknown: ["ui", "pixels"], empty: [], absent: undefined };
export function extractKinds({ kinds }) {
  try {
    const p = extracted(KINDS_IN[kinds]);
    const got = p.intents[0].kinds;
    const want = KINDS_IN[kinds] && INTENT_KINDS.filter((k) => KINDS_IN[kinds].includes(k));
    return { accepted: true, recorded: !!want && same(got, want), hashed: approvalHash(p) !== approvalHash(extracted(["data"])), none: got === undefined };
  } catch {
    return { accepted: false, recorded: false, hashed: false, none: false };
  }
}

// I2: the demonstration each intent kind requires, as the SDK computes it for an intent of that kind alone.
export function kindRequires({ kind }) {
  const r = requiredDemonstrations([kind]);
  return { requires: r.length === 1 && r[0] === KIND_REQUIRES[kind] ? r[0] : "none" };
}

// I3: an intent's required demonstrations for any set of kinds.
export function required(input) {
  const r = requiredDemonstrations(INTENT_KINDS.filter((k) => input[k]));
  return { ...Object.fromEntries(DEMONSTRATION_KINDS.map((k) => [k, r.includes(k)])), count: r.length };
}

/**
 * One `lastro demonstrate` round on a fresh repository holding the shipping example: the first intent's kinds, the
 * guides folder (default, or one .lastro.yaml names) and the guides written there. Returns the agent's request.
 */
async function demonstrateRequest({ kinds, folder, guides, setup }) {
  const dir = mkdtempSync(join(tmpdir(), "lastro-kinds-"));
  const ws = ["--dir", join(dir, ".lastro"), "--llm", "handoff"];
  writeFileSync(join(dir, "prose.md"), prose());
  await main(["init", ...ws]);
  let r = await main(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  const out = answer();
  if (kinds.length) out.intents[0].kinds = kinds;
  writeFileSync(r.body.answer, JSON.stringify(out));
  await main(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  if (folder !== "docs/demonstrations") {
    writeFileSync(join(dir, ".lastro.yaml"), setYamlKey(readFileSync(join(dir, ".lastro.yaml"), "utf8"), ["demonstrations", "guides"], folder));
  }
  mkdirSync(join(dir, folder), { recursive: true });
  for (const [kind, text] of Object.entries(guides)) writeFileSync(join(dir, folder, `D-${kind}.md`), text);
  r = await main(["demonstrate", "shipping-fee", ...(setup ? ["--setup"] : []), ...ws]);
  return JSON.parse(JSON.parse(readFileSync(r.body.request, "utf8")).user);
}

// I4: the request gives each intent its kinds and required demonstrations, and the guide of each required type from
// the repository's guides folder. The first intent's kinds are ui and/or logic; the others have none.
export async function request({ ui, logic, folder, present }) {
  const kinds = [...(ui ? ["ui"] : []), ...(logic ? ["logic"] : [])];
  const dirName = folder === "default" ? "docs/demonstrations" : "guides/demos";
  const texts = present ? { screenshot: "# Screenshot\nPlaywright, 1280x800.", examples: "# Examples\nA table of inputs." } : {};
  const ask = await demonstrateRequest({ kinds, folder: dirName, guides: texts, setup: false });
  const first = (t) => t.intent === "shipping-fee.I1";
  const others = ask.targets.filter((t) => !first(t));
  const one = ask.targets.find(first);
  const guides = ask.guides ?? [];
  return {
    kinds: !!one && same(one.kinds, kinds.length ? kinds : undefined) && others.every((t) => t.kinds === undefined),
    required: !!one && same(one.required, kinds.length ? requiredDemonstrations(kinds) : undefined) && others.every((t) => t.required === undefined),
    fromFolder: guides.every((g) => g.path === `${dirName}/D-${g.kind}.md` && (present ? g.content === texts[g.kind] && !g.missing : g.missing === true && g.content === "")),
    guides: guides.length,
  };
}

// I5: a required screenshot whose guide is present or not, in a build or a --setup round.
export async function missingGuide({ present, task }) {
  const ask = await demonstrateRequest({ kinds: ["ui"], folder: "docs/demonstrations", guides: present ? { screenshot: "# Screenshot" } : {}, setup: task === "setup" });
  const g = (ask.guides ?? []).find((x) => x.kind === "screenshot");
  return { missing: g?.missing === true, asksToWrite: /write each guide marked missing/.test(ask.task) && ask.task.includes("docs/demonstrations/D-screenshot.md") };
}

// I6: an intent that requires a screenshot (kinds ui) or nothing (no kinds) is answered with a built examples
// demonstration and a screenshot built, failed with a failing step, failed without one, skipped, or absent.
const demo = (kind, status, extra = {}) => ({ intent: "p-001.I1", feature: "f-001", kind, title: "t", status, captions: { before: "b", after: "a" }, before: [], after: [], rows: [], tools: [], steps: [], ...extra });
const SHOT = {
  built: demo("screenshot", "built", { after: [".lastro/demonstrations/p-001/checkout.png"] }),
  "failed-with-step": demo("screenshot", "failed", { steps: [{ step: "Start the shop", ok: false, missing: "a start command" }] }),
  "failed-without-step": demo("screenshot", "failed", { steps: [{ step: "Read the code", ok: true, missing: "" }] }),
  skipped: demo("screenshot", "skipped"),
  absent: undefined,
};
export function refuse({ required: req, answer: a }) {
  const p = extracted(req === "screenshot" ? ["ui"] : undefined);
  const targets = demonstrateTargets(p, { proposal: p.slug, demonstrations: [] }).filter((t) => t.intent === "p-001.I1");
  const demos = [demo("examples", "built", { rows: [{ input: "subtotal 120", before: "15", after: "0", changed: true }] }), ...(SHOT[a] ? [SHOT[a]] : [])].map((d) => ({ ...d, feature: targets[0].feature }));
  try {
    checkDemonstrations(p, targets, { demonstrations: demos, tools: [] });
    return { accepted: true, namesMissing: false };
  } catch (e) {
    return { accepted: false, namesMissing: String(e.message).includes("p-001.I1: no screenshot demonstration, which its kinds require") };
  }
}

// I7: a feature of n intents, each of kinds ui (or none), with a built screenshot and/or a built examples
// demonstration; and maybe its global demonstration already built.
export function globalTarget({ n, ui1, shot1, other1, ui2, shot2, other2, hasGlobal }) {
  const spec = [
    { ui: ui1, shot: shot1, other: other1 },
    { ui: ui2, shot: shot2, other: other2 },
  ].slice(0, n);
  const intents = spec.map((s, k) => ({ id: `p-001.I${k + 1}`, feature: "f-001", status: "approved", change: "modify", ...(s.ui ? { kinds: ["ui"] } : {}) }));
  const p = { slug: "p-001", intents, features: [{ feature: "f-001", change: "modify", intents: intents.map((i) => i.id) }] };
  const built = (intent, kind) => ({ ...demo(kind, "built"), intent });
  const demonstrations = spec.flatMap((s, k) => [...(s.shot ? [built(intents[k].id, "screenshot")] : []), ...(s.other ? [built(intents[k].id, "examples")] : [])]);
  if (hasGlobal) demonstrations.push({ ...demo("flowchart", "built"), intent: "" });
  return { target: demonstrateTargets(p, { proposal: p.slug, demonstrations }).some((t) => t.intent === "" && t.feature === "f-001") };
}

// I12 to I14: the guides folder, the docs and the three SDKs.
const TABLE = Object.entries(KIND_REQUIRES);
const LABEL = { screenshot: "Screenshot", recording: "Recording", data: "Data", examples: "Examples", statechart: "State machine", sequence: "Sequence", api: "API contract", terminal: "Terminal" };
/** The kind -> demonstration pairs a source file states, as `"<kind>": "<demonstration>"`, `["<kind>"] = "<demonstration>"` or `<kind>: "<demonstration>"`. */
const pairsIn = (text) => [...text.matchAll(/["[]?"?([a-z]+)"?\]?\s*[:=]\s*"([a-z]+)"/g)].map((m) => [m[1], m[2]]).filter(([k]) => INTENT_KINDS.includes(k));
const sameTable = (text) => {
  const pairs = pairsIn(text);
  return TABLE.every(([k, d]) => pairs.some(([pk, pd]) => pk === k && pd === d)) && pairs.every(([k, d]) => KIND_REQUIRES[k] === d);
};
const listed = (text) => INTENT_KINDS.every((k) => text.includes(`"${k}"`)) && text.includes(`"tests"`);
/** The SDK keeps no copy of what the AI is asked: the engine gives it. */
const asksTheEngine = (sdk) => ["propose", "demonstrate"].every((step) => !holdsText(sdk, asked(step).slice(0, 80)));
const FACTS = {
  "readme-kinds-table": () => {
    const readme = read("docs", "demonstrations", "README.md");
    return TABLE.every(([k, d]) => new RegExp(`^\\| \`${k}\` \\|[^\\n]*\\| ${LABEL[d]} \\(\\[D-${d}\\.md\\]`, "m").test(readme));
  },
  "guide-per-demonstration-kind": () => DEMONSTRATION_KINDS.every((k) => existsSync(join(REPO, "docs", "demonstrations", `D-${k}.md`))),
  "docs-kinds": () => {
    const page = read("apps", "docs", "src", "pages", "cli.tsx");
    return /Intent kinds and required demonstrations/.test(page) && TABLE.every(([k, d]) => page.includes(`[<C>${k}</C>,`) && page.includes(`"${LABEL[d]}"]`)) && page.includes("docs/demonstrations/") && page.includes("demonstrations.guides");
  },
  "docs-example-runs": () => {
    const t = read("apps", "docs", "test", "kinds.test.mjs");
    return existsSync(join(SHIPPING, "kinds.ts")) && /examples\/shipping\/kinds\.ts/.test(t) && /requiredFor\(/.test(t) && /guidesFor\(/.test(t) && read("apps", "docs", "src", "pages", "cli.tsx").includes("examples/shipping/kinds.ts?raw");
  },
  "ts-kinds": () => sameTable(read("sdks", "typescript", "src", "kinds.ts")) && listed(read("sdks", "typescript", "src", "kinds.ts")),
  "go-kinds": () => sameTable(read("sdks", "go", "kinds.go")) && listed(read("sdks", "go", "kinds.go")),
  "dotnet-kinds": () => sameTable(read("sdks", "dotnet", "src", "Lastro", "IntentKinds.cs")) && listed(read("sdks", "dotnet", "src", "Lastro", "IntentKinds.cs")),
  "dotnet-prompts-generated": () => asksTheEngine("dotnet"),
  "go-prompts-generated": () => asksTheEngine("go"),
  "ts-tests": () => {
    const t = read("sdks", "typescript", "test", "kinds.test.ts");
    return [/unknown kind/, /at least one kind/, /requiredDemonstrations\(/, /which its kinds require/, /missing: true/].every((r) => r.test(t));
  },
  "dotnet-tests": () => {
    const t = read("sdks", "dotnet", "tests", "Lastro.Tests", "InteropTests.cs") + read("sdks", "dotnet", "tests", "Lastro.Tests", "crosscheck.mjs");
    return [/BothSdksAgreeOnIntentKindsAndRequiredDemonstrations/, /BothClisHandOverKindsAndGuides/, /refusals/, /RequiredDemonstrations\(/, /which its kinds require/, /demonstrationGuides\(/].every((r) => r.test(t));
  },
  "go-tests": () => {
    const t = read("sdks", "go", "kinds_crosscheck_test.go");
    return [/func TestIntentKindsMatchTS/, /RequiredDemonstrations\(/, /which its kinds require/, /missing/, /unknown kind|pixels/].every((r) => r.test(t));
  },
};
export function facts({ fact }) {
  return { holds: FACTS[fact]() };
}
