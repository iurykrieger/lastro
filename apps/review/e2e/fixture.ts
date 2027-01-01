/**
 * A small workspace (`.lastro.yaml`, `docs/` and `.lastro/`) for the UI tests: a shipping app with three features, one applied proposal
 * that gave free-shipping its regression proof, and one open proposal (raise-free-shipping-threshold) under a two-reviewer policy where
 * the submitter (ana) does not count. Every test starts from a fresh copy.
 */
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";
import { L, approveProposal, instructions, baselineOf, withStatus, type Expr, type Model, type ProofEntry, type ProofOutcome, type Proposal, type Feature } from "../../../sdks/typescript/src/index.ts";
import type { ProofRunRecord } from "../src/lib/api-types.ts";
import { initialYaml, openWorkspace } from "../../../sdks/typescript/src/workspace.ts";
import { sha256Hex } from "../../../sdks/typescript/src/sha256.ts";
import { deriveProofsUserPrompt, proposeUserPrompt } from "../../../sdks/typescript/src/llm/proposal.ts";

const writeJson = (file: string, value: unknown) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};

export const WORK_DIR = join(dirname(fileURLToPath(import.meta.url)), ".work", ".lastro");

/** Each reviewer the tests use has a server of their own (LASTRO_REVIEWER), all on the same workspace (P-014). */
export const REVIEWER_PORTS: Record<string, number> = { dana: 4176, ana: 4181, bruno: 4182, carla: 4183, carol: 4184, claude: 4185 };

/** Servers whose reviewer comes from the machine (reviewer.spec.ts): a GitHub CLI account, git's name, or nothing. */
export const MACHINE_PORTS = { github: 4177, git: 4178, none: 4179 } as const;
export type MachineCase = keyof typeof MACHINE_PORTS;
const MACHINES = join(dirname(fileURLToPath(import.meta.url)), ".work", "machines");

/**
 * A machine's folders for one case: a fake `gh` first on PATH (signed in as iurykrieger, or not signed in), and a git
 * global config (with a user.name, or empty). The fake gh prints a token only if one is asked for, which must never happen.
 */
export function writeMachine(c: MachineCase): { bin: string; gitconfig: string } {
  const dir = join(MACHINES, c);
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  const status = c === "github" ? { hosts: { "github.com": [{ login: "iurykrieger", active: true, state: "success", host: "github.com" }] } } : { hosts: {} };
  writeFileSync(
    join(bin, "gh.js"),
    `const a = process.argv.slice(2);
if (a.includes("--show-token") || (a[0] === "auth" && a[1] === "token")) { console.log("ghp_NEVER_SHOWN"); process.exit(0); }
if (a[0] === "auth" && a[1] === "status" && a.includes("--json")) { console.log(${JSON.stringify(JSON.stringify(status))}); process.exit(${c === "github" ? 0 : 1}); }
process.exit(1);
`,
  );
  writeFileSync(join(bin, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, "gh.js")}" "$@"\n`, { mode: 0o755 });
  writeFileSync(join(bin, "gh.cmd"), `@"${process.execPath}" "${join(bin, "gh.js")}" %*\r\n`);
  const gitconfig = join(dir, "gitconfig");
  writeFileSync(gitconfig, c === "git" ? "[user]\n\tname = Iury K\n\temail = iury@example.com\n" : "");
  return { bin, gitconfig };
}

const PROSE = `# Raise the free shipping threshold

Free shipping now starts at 150 instead of 100, because margins on small orders went negative.
Express shipping is never free, whatever the total.

The checkout shows an estimate of the shipping fee before the customer pays.

## Open question

We have not decided whether the estimate rounds to whole units.`;

const quote = (q: string) => {
  const start = PROSE.indexOf(q);
  if (start < 0) throw new Error(`quote not in prose: ${q}`);
  return { quote: q, start, end: start + q.length };
};

export function features(): Feature[] {
  return [
    {
      id: "F1",
      slug: "free-shipping",
      name: "Free shipping over a threshold",
      description: "Orders whose total is over 100 ship for free; any other order pays the flat fee of 9.90.",
      proofs: [
        {
          id: "PRF11",
          slug: "free-over-100",
          name: "Free over 100",
          description: "For every total over 100 the shipping fee is 0.",
          intent: "free-shipping.I1",
          feature: "free-shipping",
          model: "shipping",
          subject: "shipping",
          check: { kind: "clause", requires: L.gt(L.in("total"), 100), ensures: L.eq(L.out("fee"), 0), assumptions: [] },
          status: "passed",
          verdict: "proved",
        },
      ],
      history: ["free-shipping"],
    },
    {
      id: "F2",
      slug: "checkout-total",
      name: "Checkout total",
      description: "The checkout total is the sum of the items plus the shipping fee.",
      proofs: [],
      history: [],
    },
  ];
}

export function proposals(): Proposal[] {
  const ucs = features();
  const applied: Proposal = {
    lastro: "proposal/v1",
    id: "P1",
    slug: "free-shipping",
    name: "Free shipping",
    description: "Orders over 100 ship for free.",
    status: "applied",
    submittedBy: "ana",
    prose: "Orders over 100 ship for free.",
    baseline: "sha256:0",
    intents: [],
    features: [],
    decisions: [],
    threads: [],
    notPromised: [],
    policy: { approvals: 1, submitterCanApprove: true },
    proofs: [],
    supersedes: [],
  };
  const open: Proposal = {
    lastro: "proposal/v1",
    id: "P2",
    slug: "raise-free-shipping-threshold",
    name: "Raise the free shipping threshold",
    description: "Free shipping starts at 150, express is never free, and the checkout shows a shipping estimate.",
    problem: { text: "The free shipping threshold of 100 loses money, and customers only learn the fee when they pay." },
    status: "open",
    submittedBy: "ana",
    prose: PROSE,
    baseline: baselineOf(ucs),
    intents: [
      {
        id: "raise-free-shipping-threshold.I1",
        slug: "threshold-150",
        name: "Threshold at 150",
        description: "Orders whose total is over 150 ship for free; orders up to 150 pay the flat fee.",
        change: "modify",
        feature: "free-shipping",
        provability: "formal",
        source: quote("Free shipping now starts at 150 instead of 100"),
        replaces: [{ proof: "free-over-100", reason: "orders between 100 and 150 now pay the fee" }],
        status: "proposed",
        approvals: [],
        // P-025: its kinds require a screenshot and examples, and both are built.
        kinds: ["ui", "logic"],
      },
      {
        id: "raise-free-shipping-threshold.I2",
        slug: "express-never-free",
        name: "Express is never free",
        description: "Express shipping always pays its fee, whatever the order total.",
        change: "modify",
        feature: "free-shipping",
        provability: "formal",
        source: quote("Express shipping is never free, whatever the total."),
        replaces: [],
        status: "proposed",
        approvals: [],
        // P-025: its kinds require a recording (it failed) and examples (none was generated).
        kinds: ["flow", "logic"],
        // Bruno approved an earlier extraction's wording; the prose changed and the intent came back.
        previous: { description: "Express shipping always pays its fee.", feature: "free-shipping", approvals: ["bruno"] },
        // Views extracted with the intent (P-009): drawn beside it and labeled as proposed by the AI.
        views: [
          {
            kind: "statechart",
            title: "Shipping choice at checkout",
            nodes: [
              { id: "standard", label: "Standard" },
              { id: "express", label: "Express" },
              { id: "paid", label: "Fee charged" },
            ],
            edges: [
              { from: "standard", to: "express", label: "choose express" },
              { from: "express", to: "paid", label: "pay 9.90" },
              { from: "standard", to: "paid", label: "pay" },
            ],
          },
          {
            kind: "layout",
            title: "Checkout after the change",
            blocks: [
              { id: "page", block: "page", label: "Checkout", mark: "same", parent: "" },
              { id: "summary", block: "card", label: "Order summary", mark: "same", parent: "page" },
              { id: "express-fee", block: "text", label: "Express: 9.90, never free", mark: "add", parent: "summary" },
              { id: "free-banner", block: "text", label: "Free shipping over 100", mark: "change", parent: "summary" },
            ],
          },
        ],
      },
      {
        id: "raise-free-shipping-threshold.I3",
        slug: "shipping-estimate",
        name: "Shipping estimate at checkout",
        description: "Before payment, the checkout shows the shipping fee the order will pay.",
        change: "add",
        feature: "shipping-estimate",
        provability: "empirical",
        source: quote("The checkout shows an estimate of the shipping fee before the customer pays."),
        replaces: [],
        status: "proposed",
        approvals: [],
      },
    ],
    features: [
      {
        feature: "free-shipping",
        slug: "free-shipping",
        change: "modify",
        name: "Free shipping over a threshold",
        before: ucs[0]!.description,
        after: "Standard orders whose total is over 150 ship for free; any other standard order pays the flat fee of 9.90. Express shipping always pays its fee.",
        intents: ["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I2"],
      },
      {
        feature: "shipping-estimate",
        slug: "shipping-estimate",
        change: "add",
        name: "Shipping estimate at checkout",
        after: "Before payment, the checkout shows the shipping fee the order will pay, computed by the same rule as the charge.",
        intents: ["raise-free-shipping-threshold.I3"],
      },
    ],
    decisions: [
      {
        id: "D1",
        slug: "estimate-rounding",
        name: "Estimate rounding",
        origin: "extraction",
        question: "Does the shipping estimate round to whole units?",
        options: [
          { label: "Show cents", consequence: "The estimate equals the fee that will be charged." },
          { label: "Round up", consequence: "The estimate may be higher than the charge by less than one unit." },
        ],
        recommended: 0,
        intents: ["raise-free-shipping-threshold.I3"],
      },
    ],
    threads: [{ id: "T1", on: "prose", by: "bruno", comments: [{ by: "bruno", text: "Is 150 before or after discounts?" }], resolved: false }],
    notPromised: ["Changing the flat fee of 9.90."],
    policy: { approvals: 2, submitterCanApprove: false },
    proofs: [],
    supersedes: [],
  };
  open.snapshots = [{ intent: "raise-free-shipping-threshold.I1", feature: "free-shipping", kind: "contract", side: "before", path: "docs/raise-free-shipping-threshold/free-shipping/I1/before/model-shipping.json", sha256: "0".repeat(64) }];
  return [applied, open, proving(), evidenced(), expressFee(), sentBack(), closedWhileTesting()];
}

/** discount-codes-again: Discount codes again, proved once; then an amended intent sent it back to review (P-017's step back). */
export function sentBack(): Proposal {
  const p = structuredClone(proving());
  Object.assign(p, { id: "P6", slug: "discount-codes-again", name: "Discount codes, second take" });
  for (const it of p.intents) it.id = it.id.replace("discount-codes", "discount-codes-again");
  p.features[0]!.intents = p.intents.map((i) => i.id);
  p.intents[1]!.status = "amended";
  p.intents[1]!.description = "An expired code changes nothing and says when it expired.";
  p.intents[1]!.originalDescription = "An expired code changes nothing and is reported as expired.";
  p.features[0]!.stale = true;
  p.proofs = [];
  delete p.lastRun;
  return withStatus(p);
}

/** discount-codes-closed: Discount codes closed while its proofs were failing. */
export function closedWhileTesting(): Proposal {
  const base = proving();
  const draft = structuredClone(base);
  Object.assign(draft, { id: "P7", slug: "discount-codes-closed", name: "Discount codes, abandoned", proofs: [] });
  delete draft.hash;
  delete draft.lastRun;
  const p = approveProposal(draft, features());
  p.proofs = structuredClone(base.proofs);
  p.lastRun = structuredClone(base.lastRun);
  p.status = "closed";
  return p;
}

/** Each proposal's stage log (`<id>.stages.jsonl`), as the SDK writes it. */
export function stageLogs(): Record<string, { stage: string; outcome?: string; closed: boolean; at: string; back?: boolean }[]> {
  const t = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 11, h, m)).toISOString();
  const upTo = (n: number) => (["proposed", "in-review", "implementing", "testing"] as const).slice(0, n).map((stage, i) => ({ stage, closed: false, at: t(10 + i) }));
  return {
    "discount-codes": upTo(4),
    "discount-codes-again": [...upTo(4), { stage: "in-review", closed: false, at: t(15, 30), back: true }],
    "discount-codes-closed": [...upTo(4), { stage: "testing", closed: true, at: t(16) }],
  };
}

/** The shipping model the Behavior panel draws: every total from 0 to 200, standard or express. */
export const SHIPPING_MODEL: Model = {
  name: "shipping",
  inputs: { total: { type: "int", min: 0, max: 200 }, express: { type: "bool" } },
  outputs: { fee: { type: "enum", values: [0, 9.9] } },
};

const EXPRESS_PROSE = "Free shipping starts above 150. Express always pays 9.90.";

function feeProof(intent: string, name: string, description: string, requires: Expr, ensures: Expr, because?: string[]): ProofEntry {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return { slug, name, description, intent, feature: "free-shipping", model: "shipping", subject: "shipping", check: { kind: "clause", requires, ensures, assumptions: [] }, ...(because ? { because } : {}), status: "pending" };
}

/** express-fee: approved, with clause proofs over the shipping model that replace free-over-100 (Behavior: heat map, before and after). */
// express-fee records each intent's sentence (D5): the added line belongs to I2 although its words are closer to I1's.
const EXPRESS_AFTER = "Standard orders above 150 ship free; every other order, and every express order, pays 9.90.";

export function expressFee(): Proposal {
  const ucs = features();
  const draft: Proposal = {
    lastro: "proposal/v1",
    id: "P5",
    slug: "express-fee",
    name: "Express fee",
    description: "Free shipping starts above 150 and express always pays.",
    status: "open",
    submittedBy: "bruno",
    prose: EXPRESS_PROSE,
    baseline: baselineOf(ucs),
    intents: [
      { id: "express-fee.I1", slug: "free-above-150", name: "Free above 150", description: "Standard orders above 150 ship free; orders up to 150 pay 9.90.", change: "modify", feature: "free-shipping", provability: "formal", source: at(EXPRESS_PROSE, "Free shipping starts above 150."), replaces: [{ proof: "free-over-100", reason: "orders from 101 to 150 now pay" }], status: "approved", approvals: ["ana"], sentence: { before: ucs[0]!.description, after: "" } },
      { id: "express-fee.I2", slug: "express-pays", name: "Express pays", description: "Express orders always pay 9.90.", change: "modify", feature: "free-shipping", provability: "formal", source: at(EXPRESS_PROSE, "Express always pays 9.90."), replaces: [], status: "approved", approvals: ["ana"], sentence: { before: "", after: EXPRESS_AFTER } },
    ],
    features: [{ feature: "free-shipping", slug: "free-shipping", change: "modify", name: "Free shipping over a threshold", before: ucs[0]!.description, after: EXPRESS_AFTER, intents: ["express-fee.I1", "express-fee.I2"] }],
    decisions: [],
    threads: [],
    notPromised: [],
    policy: { approvals: 1, submitterCanApprove: true },
    proofs: [],
    supersedes: [],
  };
  const p = approveProposal(draft, ucs);
  p.proofs = [
    feeProof("express-fee.I1", "Free above 150", "A standard order above 150 pays no fee.", L.and(L.gt(L.in("total"), 150), L.not(L.in("express"))), L.eq(L.out("fee"), 0), [
      "above 150",
      "Standard orders",
      "ship free",
    ]),
    feeProof("express-fee.I1", "Pays up to 150", "An order of 150 or less pays 9.90.", L.le(L.in("total"), 150), L.eq(L.out("fee"), 9.9), ["orders up to 150", "pay 9.90"]),
    feeProof("express-fee.I2", "Express pays", "An express order pays 9.90.", L.in("express"), L.eq(L.out("fee"), 9.9)),
  ];
  p.supersedes = ["free-over-100"];
  return withStatus(p);
}

const DISCOUNT_PROSE = "A discount code takes 10% off the items. Expired codes are refused.";
const at = (prose: string, q: string) => ({ quote: q, start: prose.indexOf(q), end: prose.indexOf(q) + q.length });

function pf(intent: string, name: string, description: string, check: ProofEntry["check"]): ProofEntry {
  return { slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, description, intent, feature: "discount-codes", model: "checkout", subject: "checkout", check, status: "pending" };
}

/** discount-codes: approved, with derived proofs and five `lastro prove` runs while the code was written. */
export function proving(): Proposal {
  const ucs = features();
  const draft: Proposal = {
    lastro: "proposal/v1",
    id: "P3",
    slug: "discount-codes",
    name: "Discount codes",
    description: "A discount code takes 10% off the items; expired codes are refused.",
    status: "open",
    submittedBy: "bruno",
    prose: DISCOUNT_PROSE,
    baseline: baselineOf(ucs),
    intents: [
      { id: "discount-codes.I1", slug: "ten-percent-off", name: "Ten percent off", description: "A valid code takes 10% off the items, never the shipping fee.", change: "add", feature: "discount-codes", provability: "formal", source: at(DISCOUNT_PROSE, "A discount code takes 10% off the items."), replaces: [], status: "approved", approvals: ["ana"] },
      { id: "discount-codes.I2", slug: "expired-refused", name: "Expired codes are refused", description: "An expired code changes nothing and is reported as expired.", change: "add", feature: "discount-codes", provability: "formal", source: at(DISCOUNT_PROSE, "Expired codes are refused."), replaces: [], status: "approved", approvals: ["ana"] },
    ],
    features: [{ feature: "discount-codes", slug: "discount-codes", change: "add", name: "Discount codes", after: "A valid discount code takes 10% off the items, never the shipping fee; an expired code changes nothing and is reported as expired.", intents: ["discount-codes.I1", "discount-codes.I2"] }],
    decisions: [],
    threads: [],
    notPromised: [],
    policy: { approvals: 1, submitterCanApprove: true },
    proofs: [],
    supersedes: [],
  };
  const p = approveProposal(draft, ucs);
  p.proofs = [
    pf("discount-codes.I1", "Ten percent off the items", "With a valid code, the discount is 10% of the items' total.", { kind: "clause", requires: L.eq(L.in("code"), "valid"), ensures: L.eq(L.out("discount"), L.v("tenPercent")), assumptions: [] }),
    pf("discount-codes.I1", "Shipping is not discounted", "With any code, the shipping fee is the same as without one.", { kind: "clause", ensures: L.eq(L.out("fee"), L.v("feeWithoutCode")), assumptions: [] }),
    pf("discount-codes.I2", "Expired codes change nothing", "With an expired code, the discount is 0 and the reason is expired.", { kind: "clause", requires: L.eq(L.in("code"), "expired"), ensures: L.and(L.eq(L.out("discount"), 0), L.eq(L.out("reason"), "expired")), assumptions: [] }),
  ];
  const { run: _run, at: _at, commit: _commit, dirty: _dirty, ...third } = provingRuns()[2]!;
  p.lastRun = third;
  // P-024: the stack of pull requests that implement it, bottom first.
  Object.assign(p, {
    pullRequests: [
      { number: 41, title: "Discount codes: take 10% off the items", url: "https://github.com/acme/shop/pull/41", checks: "passing", intents: ["discount-codes.I1"] },
      { number: 42, title: "Discount codes: refuse expired codes", url: "https://github.com/acme/shop/pull/42", checks: "failing", intents: ["discount-codes.I2"] },
    ],
  });
  return withStatus(p);
}

const o = (proof: string, intent: string, verdict: ProofOutcome["verdict"], extra: Partial<ProofOutcome> = {}): ProofOutcome => ({
  proof,
  feature: proof === "free-over-100" ? "free-shipping" : "discount-codes",
  intent,
  role: proof === "free-over-100" ? "regression" : "proposal",
  verdict,
  passed: verdict === "proved" || verdict === "evidenced",
  ...extra,
});

/** Five runs, 12 minutes apart: I1 passes from run 3, a regression in run 3, I2 from run 4. */
export function provingRuns(): ProofRunRecord[] {
  const V = "violated" as const;
  const P = "proved" as const;
  const table: [ProofOutcome["verdict"], ProofOutcome["verdict"], ProofOutcome["verdict"], ProofOutcome["verdict"]][] = [
    [V, V, V, P],
    [P, V, V, P],
    [P, P, V, V],
    [P, P, "evidenced", P],
    [P, P, P, P],
  ];
  return table.map(([a, b, c, reg], i) => {
    const outcomes = [
      o("ten-percent-off-the-items", "discount-codes.I1", a, a === V ? { counterexample: { input: { code: "valid", items: 80 }, output: { discount: 10 } } } : {}),
      o("shipping-is-not-discounted", "discount-codes.I1", b, b === V ? { counterexample: { input: { code: "valid", items: 80, shipping: 9.9 }, output: { fee: 8.91 } } } : {}),
      o("expired-codes-change-nothing", "discount-codes.I2", c, c === V ? { counterexample: { input: { code: "expired", items: 50 }, output: { discount: 5, reason: "ok" } } } : {}),
      o("free-over-100", "free-shipping.I1", reg, reg === V ? { counterexample: { input: { total: 120 }, output: { fee: 9.9 } } } : {}),
    ];
    const regressions = outcomes.filter((x) => x.role === "regression" && !x.passed).map((x) => x.proof);
    const ok = outcomes.every((x) => x.passed);
    return {
      run: i + 1,
      at: new Date(Date.UTC(2026, 10, 11, 14, i * 12)).toISOString(),
      commit: `${"abcdef0123456789".slice(i, i + 4)}${"0".repeat(36)}`,
      ...(i === 3 ? { dirty: true } : {}),
      ok,
      outcomes,
      regressions,
      replacedStillPass: [],
      unproved: [],
    };
  });
}

// ---------------------------------------------------------------------------
// order-counter: proved once, with before and after evidence waiting for the reviewers
// ---------------------------------------------------------------------------

const COUNTER_PROSE = "Two tabs can add to the order count at once without losing an update. The orders page shows the count in the header.";

/** The statechart the SDK draws for the lost update (mermaidStatechart), with the counterexample path. */
export const COUNTER_CHART = `stateDiagram-v2
  state "counter" as machine {
    %% shared
    state "n=0" as r0_0
    [*] --> r0_0
    state "n=1" as r0_1
    r0_0 --> r0_1 : write (counterexample)
    --
    %% actor 1
    state "pc=idle, t=0" as r1_2
    [*] --> r1_2
    state "pc=read, t=0" as r1_3
    state "pc=done, t=0" as r1_4
    r1_2 --> r1_3 : read (counterexample)
    r1_3 --> r1_4 : write (counterexample)
  }
  classDef forbidden fill:#fdd,stroke:#c00
  class r0_1,r1_4 forbidden
`;

/** A solid PNG, w x h, of one RGB color. */
function png(w: number, h: number, rgb: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/**
 * raise-free-shipping-threshold's demonstrations, as `lastro demonstrate` keeps them (P-024): I1 has a screenshot pair and an examples table,
 * I2's could not be built (no running app), I3 has a terminal output and a flowchart, and shipping-estimate its global flowchart.
 * free-shipping's global one waits for I2.
 */
const DEMO = "demonstrations/raise-free-shipping-threshold";
const DEMO_FILES: Record<string, Buffer | string> = {
  [`${DEMO}/free-shipping/I1/before/checkout.png`]: png(160, 90, [230, 230, 230]),
  [`${DEMO}/free-shipping/I1/after/checkout.png`]: png(160, 90, [40, 120, 200]),
  [`${DEMO}/shipping-estimate/I3/after/estimate.txt`]: "$ shop estimate --total 120\nshipping: 9.90\n",
  [`${DEMO}/shipping-estimate/I3/before/flow.mmd`]: "flowchart LR\n  cart --> pay\n",
  [`${DEMO}/shipping-estimate/I3/after/flow.mmd`]: "flowchart LR\n  cart --> estimate\n  estimate --> pay\n",
  [`${DEMO}/shipping-estimate/I3/before/sequence.mmd`]: "sequenceDiagram\n  participant shop\n  shop->>shop: pay\n",
  [`${DEMO}/shipping-estimate/I3/after/sequence.mmd`]: "sequenceDiagram\n  participant shop\n  participant rates\n  shop->>rates: estimate\n  rates-->>shop: 9.90\n  shop->>shop: pay\n",
  [`${DEMO}/shipping-estimate/I3/before/statechart.mmd`]: "stateDiagram-v2\n  [*] --> cart\n  cart --> paid\n",
  [`${DEMO}/shipping-estimate/I3/after/statechart.mmd`]: "stateDiagram-v2\n  [*] --> cart\n  cart --> estimated\n  estimated --> paid\n",
  [`${DEMO}/shipping-estimate/I3/before/data.json`]: JSON.stringify({ total: 120 }, null, 2),
  [`${DEMO}/shipping-estimate/I3/after/data.json`]: JSON.stringify({ total: 120, shipping: 9.9 }, null, 2),
  [`${DEMO}/shipping-estimate/I3/before/api.txt`]: 'GET /estimate\n404 text/plain\nnot found\n',
  [`${DEMO}/shipping-estimate/I3/after/api.txt`]: 'GET /estimate\n200 application/json\n{ "shipping": 9.9 }\n',
  [`${DEMO}/shipping-estimate/global/after/walkthrough.mmd`]: "flowchart LR\n  cart --> estimate --> pay\n",
};
const at_ = (p: string) => `.lastro/${p}`;
export function demonstrations() {
  const base = { rows: [] as { input: string; before: string; after: string; changed: boolean }[], tools: ["code"], steps: [{ step: "Read the shipping rule", ok: true, missing: "" }] };
  return {
    proposal: "raise-free-shipping-threshold",
    demonstrations: [
      { ...base, intent: "raise-free-shipping-threshold.I1", feature: "free-shipping", kind: "screenshot", title: "Checkout with a total of 120", captions: { before: "An order of 120 ships for free.", after: "An order of 120 pays the fee of 9.90." }, status: "built", before: [at_(`${DEMO}/free-shipping/I1/before/checkout.png`)], after: [at_(`${DEMO}/free-shipping/I1/after/checkout.png`)], tools: ["app", "browser"] },
      {
        ...base,
        intent: "raise-free-shipping-threshold.I1",
        feature: "free-shipping",
        kind: "examples",
        title: "Fee by order total",
        status: "built",
        before: [],
        after: [],
        rows: [
          { input: "total 99", before: "9.90", after: "9.90", changed: false },
          { input: "total 120", before: "0", after: "9.90", changed: true },
          { input: "total 150", before: "0", after: "9.90", changed: true },
          { input: "total 151", before: "0", after: "0", changed: false },
          { input: "total 200", before: "0", after: "0", changed: false },
        ],
      },
      {
        ...base,
        intent: "raise-free-shipping-threshold.I2",
        feature: "free-shipping",
        kind: "recording",
        title: "Express checkout",
        status: "failed",
        before: [],
        after: [],
        tools: ["app", "video"],
        steps: [
          { step: "Read the express fee rule", ok: true, missing: "" },
          { step: "Start the shop", ok: false, missing: "a command that starts the app (none in package.json)" },
          { step: "Record the express checkout", ok: false, missing: "a video encoder (ffmpeg)" },
        ],
      },
      { ...base, intent: "raise-free-shipping-threshold.I3", feature: "shipping-estimate", kind: "terminal", title: "The estimate on the command line", status: "built", before: [], after: [at_(`${DEMO}/shipping-estimate/I3/after/estimate.txt`)] },
      { ...base, intent: "raise-free-shipping-threshold.I3", feature: "shipping-estimate", kind: "flowchart", title: "Checkout steps", status: "built", before: [at_(`${DEMO}/shipping-estimate/I3/before/flow.mmd`)], after: [at_(`${DEMO}/shipping-estimate/I3/after/flow.mmd`)] },
      ...([["sequence", "Estimate request", "mmd"], ["statechart", "Checkout states", "mmd"], ["data", "Estimate record", "json"], ["api", "GET /estimate", "txt"]] as const).map(([kind, title, ext]) => ({ ...base, intent: "raise-free-shipping-threshold.I3", feature: "shipping-estimate", kind, title, status: "built", before: [at_(`${DEMO}/shipping-estimate/I3/before/${kind}.${ext}`)], after: [at_(`${DEMO}/shipping-estimate/I3/after/${kind}.${ext}`)] })),
      { ...base, intent: "", feature: "shipping-estimate", kind: "flowchart", title: "The whole checkout", status: "built", before: [], after: [at_(`${DEMO}/shipping-estimate/global/after/walkthrough.mmd`)] },
    ],
  };
}
/**
 * discount-codes's demonstrations, one of each composition (compose-demonstrations-by-kind): I1 has a JSON and a CSV data
 * file, an API contract and a terminal with both sides; I2 a flowchart, a sequence, a state machine and a flowchart
 * Mermaid cannot draw.
 */
const DEMO3 = "demonstrations/discount-codes";
const COMPOSED: Record<string, string> = {
  [`${DEMO3}/I1/before/record.json`]: JSON.stringify({ code: "SAVE10", discount: 0, reason: "none", items: 120, shipping: 9.9, currency: "BRL" }, null, 2),
  [`${DEMO3}/I1/after/record.json`]: JSON.stringify({ code: "SAVE10", discount: 12, items: 120, shipping: 9.9, currency: "BRL", appliedTo: "items" }, null, 2),
  [`${DEMO3}/I1/before/codes.csv`]: "code,discount,state\nSAVE10,0,valid\nOLD5,5,valid\nWELCOME,0,valid\n",
  [`${DEMO3}/I1/after/codes.csv`]: "code,discount,state\nSAVE10,10,valid\nWELCOME,0,valid\nNEW15,15,valid\n",
  [`${DEMO3}/I1/before/apply.txt`]: 'GET /discount\n200 application/json\n{ "discount": 0, "total": 129.9 }\n',
  [`${DEMO3}/I1/after/apply.txt`]: 'POST /discount\n201 application/json\n{ "discount": 12, "total": 117.9 }\n',
  [`${DEMO3}/I1/before/apply-cli.txt`]: "$ shop discount SAVE10\nno discount\ntotal: 129.90\n",
  [`${DEMO3}/I1/after/apply-cli.txt`]: "$ shop discount SAVE10\ndiscount: 12.00\ntotal: 117.90\n",
  [`${DEMO3}/I2/before/flow.mmd`]: "flowchart LR\n  code[Code] --> check{Valid?}\n  check --> refuse[Refuse]\n  check --> apply[Apply]\n",
  [`${DEMO3}/I2/after/flow.mmd`]: "flowchart LR\n  code[Code] --> check{Valid?}\n  check --> apply[Apply]\n  check --> expired[Report expired]\n",
  [`${DEMO3}/I2/before/sequence.mmd`]: "sequenceDiagram\n  participant shop\n  participant codes\n  shop->>codes: check SAVE10\n  codes-->>shop: valid\n",
  [`${DEMO3}/I2/after/sequence.mmd`]: "sequenceDiagram\n  participant shop\n  participant codes\n  participant clock\n  shop->>codes: check SAVE10\n  codes->>clock: expired?\n  codes-->>shop: expired\n",
  [`${DEMO3}/I2/after/states.mmd`]: "stateDiagram-v2\n  [*] --> entered\n  entered --> applied\n  entered --> expired\n  applied --> [*]\n",
  [`${DEMO3}/I2/after/broken.mmd`]: "flowchart LR\n  a[Code --> {{\n",
};
export function composedDemonstrations() {
  const base = { rows: [], tools: ["code"], steps: [{ step: "Read the discount rule", ok: true, missing: "" }], status: "built" };
  const both = (intent: string, kind: string, title: string, file: string) => ({ ...base, intent: `discount-codes.${intent}`, feature: "discount-codes", kind, title, before: [at_(`${DEMO3}/${intent}/before/${file}`)], after: [at_(`${DEMO3}/${intent}/after/${file}`)] });
  const after = (intent: string, kind: string, title: string, file: string) => ({ ...both(intent, kind, title, file), before: [] });
  return {
    proposal: "discount-codes",
    demonstrations: [
      both("I1", "data", "The discount record", "record.json"),
      both("I1", "data", "The codes table", "codes.csv"),
      both("I1", "api", "Applying a code", "apply.txt"),
      both("I1", "terminal", "The discount command", "apply-cli.txt"),
      both("I2", "flowchart", "Checking a code", "flow.mmd"),
      both("I2", "sequence", "Asking for the code", "sequence.mmd"),
      after("I2", "statechart", "A code's states", "states.mmd"),
      after("I2", "flowchart", "A file Mermaid cannot draw", "broken.mmd"),
    ],
  };
}

const DEMO_SETUP = {
  tools: [
    { id: "app", name: "Starting the app", status: "missing", note: "No start command in package.json." },
    { id: "browser", name: "A browser driver", status: "ready", note: "Playwright with Chromium." },
    { id: "code", name: "Reading the code", status: "ready", note: "" },
    { id: "video", name: "A video encoder", status: "missing", note: "ffmpeg is not installed." },
  ],
};

const EVIDENCE_FILES: Record<string, Buffer | string> = {
  "docs/order-counter/checkout-total/I2/before/orders-header-1.png": png(40, 24, [230, 230, 230]),
  "docs/order-counter/checkout-total/I2/after/orders-header-1.png": png(40, 24, [40, 120, 200]),
  "docs/order-counter/checkout-total/I1/before/examples-counter.json": JSON.stringify({ model: "counter", rows: [] }, null, 2) + "\n",
  "docs/order-counter/checkout-total/I1/after/examples-counter.json": JSON.stringify({ model: "counter", rows: [] }, null, 2) + "\n",
  "docs/order-counter/checkout-total/I1/before/model-counter.json": JSON.stringify({ model: "counter", fields: { "in.n": "int", "out.total": "string" } }, null, 2) + "\n",
  "docs/order-counter/checkout-total/I1/after/model-counter.json": JSON.stringify({ model: "counter", fields: { "in.n": "int", "out.total": "int" } }, null, 2) + "\n",
};

export function evidenced(): Proposal {
  const ucs = features();
  const draft: Proposal = {
    lastro: "proposal/v1",
    id: "P4",
    slug: "order-counter",
    name: "Order counter",
    description: "Concurrent tabs never lose an order count update; the orders page shows the count in its header.",
    status: "open",
    submittedBy: "bruno",
    prose: COUNTER_PROSE,
    baseline: baselineOf(ucs),
    intents: [
      { id: "order-counter.I1", slug: "no-lost-update", name: "No lost update", description: "Two tabs adding to the order count at once never lose an update.", change: "modify", feature: "checkout-total", provability: "formal", source: at(COUNTER_PROSE, "Two tabs can add to the order count at once without losing an update."), replaces: [], status: "approved", approvals: ["ana"] },
      { id: "order-counter.I2", slug: "count-in-header", name: "Count in the header", description: "The orders page shows the order count in its header.", change: "modify", feature: "checkout-total", provability: "beyond-proof", beyondProofReason: "human-judgment", source: at(COUNTER_PROSE, "The orders page shows the count in the header."), replaces: [], status: "approved", approvals: ["ana"] },
    ],
    features: [
      {
        feature: "checkout-total",
        slug: "checkout-total",
        change: "modify",
        name: "Checkout total",
        after: "The checkout total is the sum of the items plus the shipping fee; concurrent tabs never lose an order count update, and the orders page shows the count in its header.",
        intents: ["order-counter.I1", "order-counter.I2"],
        surfaces: [{ kind: "screen", name: "Orders page", locator: "/orders" }],
        dependsOn: ["free-shipping"],
      },
    ],
    decisions: [],
    threads: [],
    notPromised: [],
    policy: { approvals: 1, submitterCanApprove: true },
    proofs: [],
    supersedes: [],
  };
  const p = approveProposal(draft, ucs);
  p.proofs = [
    { id: "PRF41", slug: "count-is-exact", name: "The count is exact", description: "In every interleaving of two tabs, the count equals the number of finished adds.", intent: "order-counter.I1", feature: "checkout-total", model: "counter", subject: "counter", check: { kind: "machine", clause: "invariant", ensures: L.eq(L.in("n"), 2) }, status: "pending" },
    { id: "PRF42", slug: "orders-header", name: "Orders header", description: "The orders page opens and shows the count.", intent: "order-counter.I2", feature: "checkout-total", model: "orders", subject: "orders", check: { kind: "driven", surface: { kind: "screen", locator: "/orders" }, steps: [{ input: { open: "/orders" }, expect: {} }] }, status: "pending" },
  ];
  p.statecharts = { counter: COUNTER_CHART };
  const sha = (path: string) => (path.endsWith(".png") ? "a" : "b").repeat(64);
  p.snapshots = Object.keys(EVIDENCE_FILES)
    .sort()
    .map((path) => {
      const intent = path.includes("/I1/") ? "order-counter.I1" : "order-counter.I2";
      const kind = path.endsWith(".png") ? ("screen" as const) : path.includes("/examples-") ? ("examples" as const) : ("contract" as const);
      return { intent, feature: "checkout-total", kind, side: path.includes("/after/") ? ("after" as const) : ("before" as const), path, sha256: sha(path) };
    });
  p.comparisons = [
    { intent: "order-counter.I1", feature: "checkout-total", kind: "contract", name: "model-counter.json", diff: [{ path: "out.total", change: "type", before: "string", after: "int", breaking: true }], breaking: true },
    { intent: "order-counter.I1", feature: "checkout-total", kind: "examples", name: "examples-counter.json", changedRows: [{ input: { n: 1 }, before: { total: "1" }, after: { total: 1 } }] },
    { intent: "order-counter.I2", feature: "checkout-total", kind: "screen", name: "orders-header-1.png", pixelShare: 1 },
  ];
  p.unexpected = [{ id: "U1", intent: "order-counter.I1", feature: "checkout-total", input: { n: 1 }, before: { total: "1" }, after: { total: 1 }, acceptedBy: [] }];
  p.lastRun = {
    ok: false,
    outcomes: [
      { proof: "count-is-exact", feature: "checkout-total", intent: "order-counter.I1", role: "proposal", verdict: "violated", passed: false, counterexample: { input: { actor: 2, event: "write" }, output: { n: 1 } } },
      // A regression that could not run on this machine: a reviewer can waive it (aplicar-com-regressoes-de-ambiente).
      { proof: "free-over-100", feature: "free-shipping", intent: "free-shipping.I1", role: "regression", verdict: "not-run", passed: false, note: "setup: go is not on PATH" },
    ],
    regressions: ["free-over-100"],
    notRun: ["free-over-100"],
    replacedStillPass: [],
    unproved: [],
  } as Proposal["lastRun"];
  return withStatus(p);
}

/** Write a fresh copy of the workspace. Files are replaced in place, so the server's file watcher keeps working. */
export function resetWorkspace() {
  const DOCS = join(WORK_DIR, "..", "docs");
  for (const d of [join(WORK_DIR, "proposals"), join(WORK_DIR, "llm"), join(WORK_DIR, "docs"), join(DOCS, "features"), join(DOCS, "proposals"), join(DOCS, "models"), join(DOCS, "subjects"), join(WORK_DIR, "demonstrations")]) {
    mkdirSync(d, { recursive: true });
    for (const f of readdirSync(d)) rmSync(join(d, f), { recursive: true, force: true });
  }
  rmSync(join(WORK_DIR, "plugin", "wake.json"), { force: true });
  const ws = openWorkspace(WORK_DIR);
  writeFileSync(ws.configPath, initialYaml({ language: "en-US", approvals: 1, submitterCanApprove: true }).replace(/^language: .*\n/m, ""));
  ws.writeConfig({ models: { shipping: SHIPPING_MODEL }, subjects: {} });
  // Each feature is a folder in docs/features: <slug>.json and its proofs in proofs/, its links in the map.
  for (const u of features()) ws.writeFeature(u);
  for (const p of proposals()) {
    writeJson(ws.proposalPath(p), p);
    writeFileSync(ws.proposalPath(p, ".md"), p.prose);
  }
  // Each request at its own time, a minute apart, so the Conversation dates the AI steps in the order they ran.
  handoffs().forEach((t, k) => {
    const request = join(WORK_DIR, "llm", `${t.id}.request.json`);
    writeJson(request, t.request);
    if (t.answer) writeJson(join(WORK_DIR, "llm", `${t.id}.answer.json`), t.answer);
    const at = new Date(Date.UTC(2026, 10, 11, 9, k));
    utimesSync(request, at, at);
  });
  for (const [path, content] of Object.entries(EVIDENCE_FILES)) {
    mkdirSync(dirname(join(WORK_DIR, path)), { recursive: true });
    writeFileSync(join(WORK_DIR, path), content);
  }
  for (const [path, content] of Object.entries(DEMO_FILES)) {
    mkdirSync(dirname(join(WORK_DIR, path)), { recursive: true });
    writeFileSync(join(WORK_DIR, path), content);
  }
  writeJson(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.demonstrations.json"), demonstrations());
  for (const [path, content] of Object.entries(COMPOSED)) {
    mkdirSync(dirname(join(WORK_DIR, path)), { recursive: true });
    writeFileSync(join(WORK_DIR, path), content);
  }
  writeJson(join(WORK_DIR, "proposals", "discount-codes.demonstrations.json"), composedDemonstrations());
  writeJson(join(WORK_DIR, "demonstrations", "setup.json"), DEMO_SETUP);
  writeFileSync(join(WORK_DIR, "proposals", "discount-codes.runs.jsonl"), provingRuns().map((r) => JSON.stringify(r)).join("\n") + "\n");
  for (const [name, log] of Object.entries(stageLogs())) writeFileSync(join(WORK_DIR, "proposals", `${name}.stages.jsonl`), log.map((r) => JSON.stringify(r)).join("\n") + "\n");
}

/**
 * The LLM handoff files a machine that ran raise-free-shipping-threshold and express-fee keeps in `.lastro/llm/` (never committed): raise-free-shipping-threshold's
 * extraction, answered, and express-fee's derivation, answered. discount-codes has none (it ran on another machine).
 */
export function handoffs(): { id: string; request: Record<string, unknown>; answer?: unknown }[] {
  const p2 = proposals()[1]!;
  const request = (of: "propose" | "derive", step: string, user: string) => ({ step, system: instructions(of).system, user, schema: instructions(of).schema });
  const extract = request("propose", "extract", proposeUserPrompt(p2.prose, features()));
  const p4 = expressFee();
  const derive = request("derive", "derive", deriveProofsUserPrompt(p4, features(), { shipping: SHIPPING_MODEL }, ["shipping"]));
  const id = (req: object) => `${(req as { step: string }).step}-${sha256Hex(JSON.stringify(req)).slice(0, 12)}`;
  const answer = {
    name: p2.name,
    slug: p2.slug,
    description: p2.description,
    intents: p2.intents.map((i) => ({ slug: i.slug, name: i.name, description: i.description, change: i.change, feature: p2.features.find((c) => c.feature === i.feature)!.slug, provability: i.provability, beyondProofReason: "none", quote: i.source.quote, replaces: i.replaces, views: [] })),
    features: p2.features.map((c) => ({ slug: c.slug, change: c.change, name: c.name, after: c.after ?? "" })),
    decisions: [],
    notPromised: p2.notPromised,
  };
  // raise-free-shipping-threshold extracted again after a prose edit: I1 and I2 as they were, I3 reworded, one intent new.
  const again = { ...extract, user: `${extract.user}\n` };
  const second = {
    ...answer,
    intents: [
      ...answer.intents.map((i) => (i.slug === p2.intents[2]!.slug ? { ...i, description: `${i.description} It rounds to cents.` } : i)),
      { ...answer.intents[2]!, slug: "estimate-with-taxes", name: "The estimate includes taxes", description: "The shipping estimate includes taxes." },
    ],
  };
  const proofs = { proofs: p4.proofs.map((x) => ({ intent: x.intent, slug: x.slug, name: x.name, description: x.description, model: x.model, subject: x.subject, kind: x.check.kind })), decisions: [] };
  return [
    { id: id(extract), request: { instructions: "Act as the system described in \"system\".", ...extract }, answer },
    { id: id(again), request: { instructions: "Act as the system described in \"system\".", ...again }, answer: second },
    { id: id(derive), request: { instructions: "Act as the system described in \"system\".", ...derive }, answer: proofs },
  ];
}

/** Switch the fixture project's language for every reviewer, as the header's dropdown does (P-013), and redraw. */
export async function projectLanguage(page: Page, tag: string): Promise<void> {
  const r = await page.request.put("api/language", { data: { language: tag } });
  if (!r.ok()) throw new Error(`api/language ${tag}: ${r.status()} ${await r.text()}`);
  await page.reload();
}

/** The persistent server's port in the tests (`lastro ui --hub`, persistent-review-server). */
export const HUB_PORT = 4190;
/** A git repository of its own for the persistent server: the main checkout and two worktrees, one with this workspace. */
export const HUB_REPO = join(dirname(fileURLToPath(import.meta.url)), ".hub", "main");
export const HUB_WORKTREE = join(HUB_REPO, "..", "side");
/** A worktree without `.lastro.yaml`: it only keeps proposals, one of its own and the newest copy of another. */
export const HUB_LOOSE = join(HUB_REPO, "..", "loose");

const applied = (title: string, id: string) => `# ${title}\n\nWhat it does.\n\n<!-- lastro: generated below from the proposal; edit the prose above -->\n\nId: ${id}\n\n## Intents\n\n- **I1** add \`free-shipping\` (approved): Orders ship for free.\n\n## Applied\n\n- add \`free-shipping\`\n`;

/** Builds the repository from a fresh copy of the fixture workspace (run after resetWorkspace). */
export function resetHub() {
  rmSync(join(HUB_REPO, ".."), { recursive: true, force: true });
  mkdirSync(HUB_REPO, { recursive: true });
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, "-c", "user.name=test", "-c", "user.email=test@example.com", ...args], { stdio: "ignore" });
  git(HUB_REPO, "init", "-q", "-b", "main");
  // On main: one proposal a worktree still keeps the record of, and one that only main remembers.
  mkdirSync(join(HUB_REPO, "docs", "proposals"), { recursive: true });
  writeFileSync(join(HUB_REPO, "docs", "proposals", "free-shipping.md"), applied("Free shipping", "P1"));
  writeFileSync(join(HUB_REPO, "docs", "proposals", "flat-fee.md"), applied("A flat shipping fee", "P70"));
  cpSync(join(WORK_DIR, "..", "docs", "features"), join(HUB_REPO, "docs", "features"), { recursive: true });
  // A feature that no proposal changes.
  const map = join(HUB_REPO, "docs", "features", "index.json");
  const index = JSON.parse(readFileSync(map, "utf8"));
  writeJson(map, { ...index, features: [...index.features, { id: "F90", slug: "gift-wrap", name: "Gift wrap", surfaces: [], dependsOn: [] }] });
  git(HUB_REPO, "add", "docs");
  git(HUB_REPO, "commit", "-q", "-m", "start");
  git(HUB_REPO, "worktree", "add", "-q", HUB_WORKTREE);
  git(HUB_REPO, "worktree", "add", "-q", HUB_LOOSE);
  for (const root of [HUB_REPO, HUB_WORKTREE]) {
    cpSync(WORK_DIR, join(root, ".lastro"), { recursive: true });
    cpSync(join(WORK_DIR, "..", "docs"), join(root, "docs"), { recursive: true });
    cpSync(join(WORK_DIR, "..", ".lastro.yaml"), join(root, ".lastro.yaml"));
  }
  const raise = readFileSync(join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json"), "utf8");
  const put = (root: string, slug: string, text: string, at: Date) => {
    const file = join(root, ".lastro", "proposals", `${slug}.json`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    utimesSync(file, at, at);
  };
  put(HUB_REPO, "raise-free-shipping-threshold", raise, new Date("2026-11-10T12:00:00Z"));
  put(HUB_WORKTREE, "raise-free-shipping-threshold", raise, new Date("2026-11-12T12:00:00Z"));
  put(HUB_LOOSE, "raise-free-shipping-threshold", raise, new Date("2026-11-11T12:00:00Z"));
  put(HUB_LOOSE, "tracked-parcels", JSON.stringify({ ...JSON.parse(raise.replaceAll("raise-free-shipping-threshold", "tracked-parcels")), id: "P90", name: "A tracked parcel" }), new Date("2026-11-13T12:00:00Z"));
}

/** The intent each page was last opened on. */
const opened = new WeakMap<Page, string>();

/** Opens an intent's address (#/proposals/<P>/features/<F>/<I>) in the Changes feed, and returns its card. */
export async function openCard(page: Page, hash: string) {
  const [, p, i] = /proposals\/([^/]+)\/features\/(?:[a-z-]+\/)?(?:[a-z-]+\.)?(I\d+)$/.exec(hash)!;
  opened.set(page, `${p}.${i}`);
  await page.goto(hash);
  return card(page);
}

/** The card of the intent the page was opened on: the feed holds every intent's. */
export const card = (page: Page) => page.locator(`[data-testid="intent-view"][data-intent="${opened.get(page)}"]`);

export const tab = (scope: Locator, name: "demonstrations" | "features" | "comments") => scope.locator(`[data-testid="intent-tab"][data-tab="${name}"]`);

/** What the header keeps behind its menu: Amend and Reject. */
export async function more(scope: Locator, name: "Amend" | "Reject") {
  await scope.getByTestId("intent-more").click();
  await scope.page().getByRole("menuitem", { name }).click();
}

export const NEW_RULE = "Standard orders whose total is over 150 ship for free; any other standard order pays the flat fee of 9.90.";
export const ESTIMATE = "The estimate uses the threshold of 150.";
/** raise-free-shipping-threshold with I1 as a decision on two features: it changes a sentence of free-shipping and adds one to shipping-estimate, beside I3. */
export function twoFeatures() {
  const file = join(WORK_DIR, "proposals", "raise-free-shipping-threshold.json");
  const p = JSON.parse(readFileSync(file, "utf8")) as Proposal;
  const [free, , estimate] = p.intents;
  const [f1, f3] = p.features;
  free!.sentence = { before: f1!.before!, after: NEW_RULE };
  free!.also = [{ change: "add", feature: "shipping-estimate", replaces: [], sentence: { before: "", after: ESTIMATE } }];
  estimate!.sentence = { before: "", after: f3!.after! };
  f3!.after = `${f3!.after} ${ESTIMATE}`;
  f3!.intents = ["raise-free-shipping-threshold.I1", "raise-free-shipping-threshold.I3"];
  writeFileSync(file, JSON.stringify(p, null, 2));
}
