import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as cli } from "../src/cli.js";
import { PREVIOUS_PROBLEM_RULE, PROPOSE_SCHEMA, PROPOSE_SYSTEM, proposeUserPrompt, REVIEWED_INTENTS_RULE } from "../src/llm/proposal.js";
import {
  approveProposal, carryProposalReview, correctProblem, proposalFromExtraction, reviewProposal,
  type Feature, type Proposal, type ProofOutcome, type ProposeOut,
} from "../src/proposal.js";
import { renderProposalSummary, summarizeProposal } from "../src/summary.js";

const OLD_PROOF = "P-old.F-checkout";
const features = [{ id: "F-checkout", slug: "checkout", name: "Checkout", description: "What checkout does.", history: [], proofs: [{ id: OLD_PROOF, name: "O pedido antigo continua" }] }] as unknown as Feature[];

const out = (problem?: string): ProposeOut => ({
  name: "Resumo curto",
  slug: "short",
  description: "A change.",
  ...(problem === undefined ? {} : { problem }),
  intents: ["um", "dois", "tres"].map((slug) => ({ slug, name: `Intent ${slug}`, description: "It changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] })),
  features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }],
  decisions: [],
  notPromised: [],
});
const propose = (problem?: string) => proposalFromExtraction({ id: "P-short", prose: "Change the checkout.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: true } }, out(problem));

type Case = { intent: number; name?: string } & Partial<Omit<ProofOutcome, "intent">>;
/** A proposal with the outcomes of a run, one proof per case. */
function ran(cases: Case[], opts: { problem?: string; regressions?: Partial<ProofOutcome>[]; enginesAgree?: boolean; rejected?: number } = {}): Proposal {
  const p = propose(opts.problem ?? "O recibo era longo.");
  const own = cases.map((c, k) => ({ id: `P-${k + 1}.F-checkout`, name: c.name ?? `Prova ${k + 1}`, intent: p.intents[c.intent]!.id, feature: "F-checkout" }));
  p.proofs = own as never;
  const outcome = (proof: string, role: "proposal" | "regression", c: Omit<Case, "intent">) => {
    const verdict = c.verdict ?? "proved";
    return { proof, role, feature: "F-checkout", verdict, passed: verdict === "proved" || verdict === "evidenced", ...(c.counterexample ? { counterexample: c.counterexample } : {}), ...(c.note ? { note: c.note } : {}) };
  };
  p.lastRun = {
    ok: false,
    outcomes: [...cases.map((c, k) => outcome(own[k]!.id, "proposal", c)), ...(opts.regressions ?? []).map((c) => outcome(OLD_PROOF, "regression", c))],
    regressions: [],
    replacedStillPass: [],
    ...(opts.enginesAgree === undefined ? {} : { enginesAgree: opts.enginesAgree }),
  } as never;
  p.intents = p.intents.filter((i, k) => cases.some((c) => c.intent === k) || k === opts.rejected || i.provability === "beyond-proof");
  if (opts.rejected !== undefined) p.intents.find((i) => i.id.endsWith(`0${opts.rejected! + 1}`))!.status = "rejected";
  return p;
}

const broken = { input: { subtotal: 100, note: "<b>" }, output: { fee: 15 } } as unknown as ProofOutcome["counterexample"];

/** Every case the three SDKs render; test/summary.fixture.json holds what TypeScript writes. */
function cases(): { name: string; proposal: Proposal; language: string | null }[] {
  const many = ran([{ intent: 0 }, { intent: 0 }, { intent: 0 }, { intent: 0 }, { intent: 0, verdict: "evidenced" }, { intent: 1 }]);
  const waived = ran([{ intent: 0 }], { regressions: [{ verdict: "not-run", note: "setup: go is not on PATH" }] });
  waived.waivers = [{ proof: OLD_PROOF, by: "bruno", reason: "roda no CI", at: "2026-12-28T00:00:00.000Z" }];
  const beyond = ran([{ intent: 0 }]);
  const all = propose("x").intents;
  beyond.intents.push({ ...all[1]!, provability: "beyond-proof", beyondProofReason: "human-judgment" });
  beyond.signoffs = [{ intent: all[1]!.id, by: "ana", verdict: "signed-off" }, { intent: all[1]!.id, by: "bia", verdict: "changes-requested" }] as never;
  const allBeyond = propose("O recibo era longo.");
  allBeyond.intents = allBeyond.intents.slice(0, 2).map((i) => ({ ...i, provability: "beyond-proof", beyondProofReason: "human-judgment" }));
  allBeyond.lastRun = { ok: true, outcomes: [], regressions: [], replacedStillPass: [], unproved: [] } as never;
  const ticks = { input: { name: "a`b *x* | <!-- y\nz" }, output: { code: "``" } } as unknown as ProofOutcome["counterexample"];
  const before = propose("O recibo era longo.");
  before.intents[1]!.status = "rejected";
  const old = ran([{ intent: 0 }]);
  delete old.problem;
  return [
    { name: "proved", proposal: ran([{ intent: 0 }, { intent: 1 }]), language: "pt-BR" },
    { name: "sampled", proposal: ran([{ intent: 0 }, { intent: 0, verdict: "evidenced" }]), language: "en-US" },
    { name: "failed with a counterexample", proposal: ran([{ intent: 0, verdict: "violated", counterexample: broken }, { intent: 1 }]), language: "pt-BR" },
    { name: "failed with a note", proposal: ran([{ intent: 0, verdict: "vacuous", note: `no input\nmeets the condition ${"é😀".repeat(100)}` }]), language: "en-US" },
    { name: "not run", proposal: ran([{ intent: 0, verdict: "not-run", note: "setup: go is not on PATH" }]), language: "pt-BR" },
    { name: "a broken regression", proposal: ran([{ intent: 0 }], { regressions: [{ verdict: "violated", counterexample: broken }] }), language: "en-US" },
    { name: "a regression not run", proposal: ran([{ intent: 0 }], { regressions: [{ verdict: "not-run", note: "setup: go is not on PATH" }] }), language: "pt-BR" },
    { name: "a waived regression", proposal: waived, language: "pt-BR" },
    { name: "beyond proof, signed off", proposal: beyond, language: "pt-BR" },
    { name: "beyond proof in English", proposal: beyond, language: "en-US" },
    { name: "nothing proved, every intent beyond proof", proposal: allBeyond, language: "pt-BR" },
    { name: "backticks in a counterexample", proposal: ran([{ intent: 0, verdict: "violated", counterexample: ticks }]), language: "en-US" },
    { name: "more than three proofs", proposal: many, language: "pt-BR" },
    { name: "a rejected intent", proposal: ran([{ intent: 0 }], { rejected: 1 }), language: "pt-BR" },
    { name: "before the first run", proposal: before, language: "pt-BR" },
    { name: "without a problem, unshipped language", proposal: old, language: "fr-FR" },
    { name: "engines disagree", proposal: ran([{ intent: 0 }], { enginesAgree: false }), language: "pt-BR" },
    { name: "Markdown in the texts", proposal: ran([{ intent: 0, name: "Um *nome* com `a*b <x>` e <tag> ` solta" }], { problem: "Linha um\r\n\n# linha *dois* <br>" }), language: "pt-BR" },
  ];
}

test("the summary's Markdown is the fixture every SDK writes", () => {
  const url = new URL("../../test/summary.fixture.json", import.meta.url);
  const fixture = { features, cases: cases().map((c) => ({ ...c, markdown: renderProposalSummary(c.proposal, features, c.language) })) };
  if (process.env.LASTRO_WRITE_FIXTURES) writeFileSync(url, JSON.stringify(fixture, null, 2) + "\n");
  assert.deepEqual(JSON.parse(readFileSync(url, "utf8")), JSON.parse(JSON.stringify(fixture)));
});

test("the proved summary: problem, intents with their proofs, and nothing else", () => {
  assert.equal(
    renderProposalSummary(cases()[0]!.proposal, features, "pt-BR"),
    "# Resumo curto\n✅ Provado\n\n## Problema\nO recibo era longo.\n\n## O que mudou\n**Intent um**\n- ✅ Prova 1\n\n**Intent dois**\n- ✅ Prova 2\n",
  );
});

test("the status is proved only when everything is", () => {
  const status = Object.fromEntries(cases().map((c) => [c.name, summarizeProposal(c.proposal, features).status]));
  assert.deepEqual(status, {
    proved: "proved", sampled: "partial", "failed with a counterexample": "failed", "failed with a note": "failed", "not run": "unproved",
    "a broken regression": "failed", "a regression not run": "partial", "a waived regression": "partial", "beyond proof, signed off": "partial",
    "beyond proof in English": "partial", "nothing proved, every intent beyond proof": "unproved", "backticks in a counterexample": "failed", "more than three proofs": "partial", "a rejected intent": "proved", "before the first run": "unproved",
    "without a problem, unshipped language": "proved", "engines disagree": "failed", "Markdown in the texts": "proved",
  });
});

test("a counterexample with backticks stays inside its code span, on one line", () => {
  const md = renderProposalSummary(cases().find((c) => c.name === "backticks in a counterexample")!.proposal, features);
  assert.ok(md.includes('- ❌ Prova 1: `` {"name":"a`b *x* | <!-- y\\nz"} `` → ``` {"code":"``"} ```\n'), md);
});

test("three proofs and every one that is not proved show; the rest are counted", () => {
  const [one] = summarizeProposal(cases().find((c) => c.name === "more than three proofs")!.proposal, features).intents;
  assert.deepEqual([one!.shown.map((x) => x.name), one!.more, one!.proofs.length], [["Prova 1", "Prova 2", "Prova 3", "Prova 5"], 1, 5]);
});

test("the extraction must write the problem, and an answer without one still reads", () => {
  assert.ok((PROPOSE_SCHEMA as { required: string[] }).required.includes("problem"));
  assert.match(PROPOSE_SYSTEM, /- problem: one or two sentences/);
  assert.deepEqual(propose("  It was long. ").problem, { text: "It was long." });
  assert.equal("problem" in propose(), false);
  assert.equal("problem" in propose(" "), false);
});

test("correcting the problem keeps the hash, the status and every approval", () => {
  const p = approveProposal(reviewProposal(propose("It was long."), "ana").approveAll().done(), features);
  const next = correctProblem(p, "bruno", " Nobody read it. ");
  assert.deepEqual(next.problem, { text: "Nobody read it.", original: "It was long.", by: "bruno" });
  assert.deepEqual({ ...next, problem: 0 }, { ...p, problem: 0 });
  assert.equal(correctProblem(next, "ana", "Third.").problem!.original, "It was long.");
  assert.deepEqual(correctProblem({ ...p, status: "applied" }, "ana", "Third.").status, "applied");
  assert.throws(() => correctProblem(p, "ana", " "), /needs a text/);
  assert.throws(() => correctProblem({ ...p, status: "draft" }, "ana", "x"), /draft/);
});

test("the original is what the extraction wrote, never a person's sentence", () => {
  const first = correctProblem(propose(), "ana", "Nobody read it.");
  assert.deepEqual(correctProblem(first, "bia", "It was long.").problem, { text: "It was long.", by: "bia" });
});

test("a new extraction is asked to repeat the reading that a person corrected", () => {
  const before = propose("It was long.");
  assert.equal(proposeUserPrompt("x", [], before), proposeUserPrompt("x", []));
  const prompt = proposeUserPrompt("x", [], correctProblem(before, "ana", "Nobody read it."));
  assert.ok(prompt.startsWith(PREVIOUS_PROBLEM_RULE) && prompt.includes("<previous-problem>\nIt was long.\n</previous-problem>"));
  assert.doesNotMatch(prompt, /Nobody read it/);
  const reviewed = proposeUserPrompt("x", [], correctProblem(reviewProposal(before, "ana").approve("I-01").done(), "ana", "Nobody read it."));
  assert.ok(reviewed.startsWith(REVIEWED_INTENTS_RULE) && reviewed.includes(PREVIOUS_PROBLEM_RULE));
});

test("a corrected problem survives a new reading of the same problem, and yields to another one", () => {
  const corrected = correctProblem(propose("It was long."), "ana", "Nobody read it.");
  const carry = (problem?: string) => carryProposalReview(corrected, propose(problem)).problem;
  assert.equal(carry("it  WAS long.")!.text, "Nobody read it.");
  assert.equal(carry()!.text, "Nobody read it.");
  assert.deepEqual(carry("Something else."), { text: "Something else." });
  assert.deepEqual(carryProposalReview(propose("It was long."), propose("It  was long.")).problem, { text: "It was long." });
});

test("the CLI corrects the problem and rewrites the summary only when there is one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lastro-summary-"));
  const ws = ["--dir", join(dir, ".lastro")];
  await cli(["init", ...ws]);
  const prose = join(dir, "p.md");
  writeFileSync(prose, "Change the checkout.");
  const o = out("It was long.");
  o.intents = [{ ...o.intents[0]!, change: "add" }];
  o.features[0]!.change = "add";
  let r = await cli(["propose", prose, "--as", "ana", ...ws]);
  writeFileSync(r.body.answer as string, JSON.stringify(o));
  r = await cli(["propose", prose, "--as", "ana", ...ws]);
  assert.equal(r.body.status, "proposed", JSON.stringify(r.body));
  const id = "P-short";
  const file = join(dir, ".lastro", "proposals", `${id}.json`);
  const read = () => JSON.parse(readFileSync(file, "utf8")) as Proposal;
  r = await cli(["review", id, "--as", "ana", "problem", "Nobody", "read", "it.", ...ws]);
  assert.equal(r.code, 0, JSON.stringify(r.body));
  assert.deepEqual(read().problem, { text: "Nobody read it.", original: "It was long.", by: "ana" });
  const md = file.replace(/json$/, "summary.md");
  assert.equal(existsSync(md), false);
  writeFileSync(md, "old");
  await cli(["review", id, "--as", "ana", "problem", "Again.", ...ws]);
  assert.match(readFileSync(md, "utf8"), /## Problem\nAgain\./);
  // Every other review action keeps the written summary up to date too.
  writeFileSync(md, "old");
  await cli(["review", id, "--as", "ana", "comment", "I-01", "Why?", ...ws]);
  assert.match(readFileSync(md, "utf8"), /## Problem\nAgain\./);
  r = await cli(["review", id, "--as", "ana", "problem", " ", ...ws]);
  assert.notEqual(r.code, 0);
});
