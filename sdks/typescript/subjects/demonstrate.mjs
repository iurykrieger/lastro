// P-024's SDK side as subjects Lastro can prove: which demonstrations `lastro demonstrate` asks for (D1), where it
// keeps them, how Request changes blocks approval (D4), and the feature sentence extraction records (D5), through the
// real SDK and CLI; plus the facts that keep the Go and .NET SDKs in step. The models are in docs/models/M-pr_*.json.
import "./commands.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../dist/src/cli.js";
import { asked, holdsText } from "./toolchain.mjs";
import { DEFAULT_POLICY, approveProposal, checkDemonstrations, demonstrateTargets, mergeDemonstrations, pendingProposal, proposalFromExtraction, reviewProposal } from "../dist/src/index.js";

const REPO = join(fileURLToPath(new URL("..", import.meta.url)), "..", "..");
const read = (...p) => {
  const f = join(REPO, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};
const SHIPPING = join(REPO, "apps", "docs", "examples", "shipping");
const answer = () => JSON.parse(readFileSync(join(SHIPPING, "answers", "propose.json"), "utf8"));
const prose = () => readFileSync(join(SHIPPING, "prose.md"), "utf8");

/** A proposal of one feature (charge-shipping) with n intents, all approved. */
function proposal(n) {
  const intents = Array.from({ length: n }, (_, i) => ({ id: `p-001.I${i + 1}`, feature: "charge-shipping", status: "approved", change: "modify" }));
  return { slug: "p-001", intents, features: [{ feature: "charge-shipping", change: "modify", intents: intents.map((i) => i.id) }, { feature: "f-002", change: "modify", intents: [] }] };
}
const demo = (intent, status, extra = {}) => ({ intent, feature: "charge-shipping", kind: "examples", title: "t", status, captions: { before: "b", after: "a" }, before: [], after: [], rows: [], tools: [], steps: [], ...extra });

// I13: a feature's global demonstration is asked for only once each of its n intents has a built demonstration, and
// while the global one is missing or stale.
export function globalTarget({ n, built1, built2, built3, hasGlobal, stale }) {
  const p = proposal(n);
  const built = [built1, built2, built3];
  const demonstrations = p.intents.map((i, k) => demo(i.id, built[k] ? "built" : "failed"));
  if (hasGlobal) demonstrations.push(demo("", "built", stale ? { stale: true } : {}));
  const targets = demonstrateTargets(p, { proposal: p.slug, demonstrations });
  return { target: targets.some((t) => t.intent === "" && t.feature === "charge-shipping") };
}

// I13: trying one demonstration again marks its feature's global demonstration stale, so the next round builds it again.
export function globalStale({ retry }) {
  const p = proposal(2);
  const set = { proposal: p.slug, demonstrations: [demo("p-001.I1", "built"), demo("p-001.I2", "built"), demo("", "built")] };
  const targets = retry === "none" ? [] : [{ intent: retry === "same-feature" ? "p-001.I1" : "p-001.I9", feature: retry === "same-feature" ? "charge-shipping" : "f-002" }];
  const out = { demonstrations: targets.map((t) => ({ ...demo(t.intent, "built"), feature: t.feature, rows: [{ input: "a", before: "1", after: "2", changed: true }] })), tools: [] };
  const merged = mergeDemonstrations(set, { tools: [] }, targets, checkDemonstrations(p, targets, out));
  const global = merged.set.demonstrations.find((d) => d.intent === "");
  return { stale: !!global?.stale, rebuilt: demonstrateTargets(p, merged.set).some((t) => t.intent === "") };
}

// I26: a demonstration's file is accepted only under .lastro/demonstrations/<proposal>/.
const PATHS = {
  "own-folder": ".lastro/demonstrations/p-001/i-01.png",
  "own-folder-backslashes": ".lastro\\demonstrations\\p-001\\i-01.png",
  "other-proposal": ".lastro/demonstrations/p-002/i-01.png",
  "climbs-out": ".lastro/demonstrations/p-001/../../docs/i-01.png",
  "repository-file": "docs/i-01.png",
  "absolute": "/tmp/i-01.png",
};
export function demonstrationFile({ path }) {
  const p = proposal(1);
  const targets = [{ intent: "p-001.I1", feature: "charge-shipping" }];
  try {
    checkDemonstrations(p, targets, { demonstrations: [demo("p-001.I1", "built", { after: [PATHS[path]] })], tools: [] });
    return { accepted: true };
  } catch {
    return { accepted: false };
  }
}

// I26: a whole `lastro demonstrate` round, from the handoff to the stored answer, writes nothing outside .lastro/.
function files(dir) {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
}
export async function demonstrationStore({ round }) {
  const dir = mkdtempSync(join(tmpdir(), "lastro-demo-"));
  const ws = ["--dir", join(dir, ".lastro"), "--llm", "handoff"];
  writeFileSync(join(dir, "prose.md"), prose());
  await main(["init", ...ws]);
  let r = await main(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  writeFileSync(r.body.answer, readFileSync(join(SHIPPING, "answers", "propose.json")));
  await main(["propose", join(dir, "prose.md"), "--as", "ana", ...ws]);
  // What init and propose wrote outside .lastro/ (docs/: the feature map, the proposal's text) is not the round's.
  const outsideLastro = () => files(dir).filter((f) => !relative(dir, f).startsWith(".lastro") && relative(dir, f) !== "prose.md");
  const before = new Map(outsideLastro().map((f) => [f, readFileSync(f, "utf8")]));
  r = await main(["demonstrate", "shipping-fee", ...(round === "setup" ? ["--setup"] : []), ...ws]);
  const ask = JSON.parse(JSON.parse(readFileSync(r.body.request, "utf8")).user);
  const out = {
    demonstrations: ask.targets.map((t, k) => ({ ...demo(t.intent, k === 0 && round === "failed" ? "failed" : "built"), feature: t.feature, after: k === 0 && round === "failed" ? [] : [`${ask.folder}/${k}.png`], steps: [{ step: "s", ok: !(k === 0 && round === "failed"), missing: "" }] })),
    tools: [{ id: "browser", name: "A browser driver", status: round === "failed" ? "missing" : "ready", note: "" }],
  };
  writeFileSync(r.body.answer, JSON.stringify(out));
  await main(["demonstrate", "shipping-fee", ...(round === "setup" ? ["--setup"] : []), ...ws]);
  const outside = outsideLastro().filter((f) => before.get(f) !== readFileSync(f, "utf8")).length + [...before.keys()].filter((f) => !existsSync(f)).length;
  return { outside, set: existsSync(join(dir, ".lastro", "proposals", "shipping-fee.demonstrations.json")) || readdirSync(join(dir, ".lastro", "proposals")).some((f) => f.endsWith(".demonstrations.json")), setup: existsSync(join(dir, ".lastro", "demonstrations", "setup.json")) };
}

// I16: Request changes opens a thread on the intent; every intent approved, the proposal is approved only once the
// thread is resolved, and the intent stays.
export function requestChanges({ requested, resolved }) {
  const p0 = proposalFromExtraction({ slug: "p-001", prose: prose(), submittedBy: "ana", features: [], policy: DEFAULT_POLICY }, answer());
  let r = reviewProposal(p0, "bruno").approveAll();
  for (const d of p0.decisions) r = r.answer(d.id, d.recommended);
  if (requested) r = r.comment("p-001.I1", "Say whether the threshold is before or after discounts.");
  let p = r.done();
  if (requested && resolved) p = reviewProposal(p, "bruno").resolve(p.threads[0].id).done();
  let approved = false;
  if (!pendingProposal(p).length) approved = !!approveProposal(p, []).hash;
  const it = p.intents.find((i) => i.id === "p-001.I1");
  return { approved, kept: !!it && it.status !== "rejected" };
}

// I42: extraction records an intent's sentence of its feature before and after, verbatim, or refuses the answer.
const USE_CASE = {
  id: "F1",
  slug: "charge-shipping",
  name: "Charge shipping",
  description: "Orders of 100 or more ship free. Every other order pays 15.",
  history: [],
  proofs: [],
};
const AFTER = "Orders of 150 or more ship free. Every other order pays 15.";
export function intentSentence({ before, after }) {
  const out = answer();
  out.intents = [{ ...out.intents[0], change: "modify", feature: "charge-shipping", replaces: [] }];
  out.features = [{ slug: "charge-shipping", change: "modify", name: "Charge shipping", after: AFTER }];
  out.decisions = [];
  if (before !== "absent") out.intents[0].sentenceBefore = { quoted: "Orders of 100 or more ship free.", other: "Members pay double.", empty: "" }[before];
  if (after !== "absent") out.intents[0].sentenceAfter = { quoted: "Orders of 150 or more ship free.", other: "Gold ships free.", empty: "" }[after];
  try {
    const p = proposalFromExtraction({ slug: "p-002", prose: prose(), submittedBy: "ana", features: [USE_CASE], policy: DEFAULT_POLICY }, out);
    const s = p.intents[0].sentence;
    const hash = approveProposal(reviewProposal(p, "ana").approveAll().done(), [USE_CASE]).hash;
    const without = { ...p, intents: p.intents.map(({ sentence, ...i }) => i) };
    const other = approveProposal(reviewProposal(without, "ana").approveAll().done(), [USE_CASE]).hash;
    return { accepted: true, recorded: !!s && s.before === (out.intents[0].sentenceBefore ?? "") && s.after === (out.intents[0].sentenceAfter ?? ""), hashed: !s || hash !== other };
  } catch {
    return { accepted: false, recorded: false, hashed: false };
  }
}

// Facts that keep the three SDKs in step on P-024, and the rule each SDK gives the agent about screenshots.
const SCREENSHOT_RULE = "an intent that changes how a screen looks always has one";
/** The engine gives the rule, and the SDK keeps no copy of it. */
const rule = (sdk) => asked("demonstrate").includes(SCREENSHOT_RULE) && !holdsText(sdk, SCREENSHOT_RULE);
const FACTS = {
  "screenshot-rule-ts": () => rule("typescript"),
  "screenshot-rule-go": () => rule("go"),
  "screenshot-rule-dotnet": () => rule("dotnet"),
  "sentences-go": () => /func TestIntentSentencesMatchTS\(/.test(read("sdks", "go", "sentence_crosscheck_test.go")),
  "sentences-dotnet": () => /public void BothSdksHashSentencesAndAskTheSameDemonstrateQuestion\(\)/.test(read("sdks", "dotnet", "tests", "Lastro.Tests", "InteropTests.cs")),
  "demonstrate-go": () => /func TestDemonstrateMatchesTheTSCLI\(/.test(read("sdks", "go", "cmd", "lastro-go", "demonstrate_test.go")),
  "demonstrate-dotnet": () => /public async Task BothClisDemonstrateTheSameWay\(\)/.test(read("sdks", "dotnet", "tests", "Lastro.Tests", "InteropTests.cs")),
};
export function sdkFacts({ fact }) {
  return { holds: FACTS[fact]() };
}
