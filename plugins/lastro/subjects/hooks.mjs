// The plugin's hooks (F-040, F-041, F-042, F-044) as subjects Lastro can prove: the real handle() and renderBoard()
// from scripts/, on a throwaway repository whose `lastro` CLI is a stub that answers status and prove as the model's
// inputs say. The models are in .lastro/models/.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handle } from "../scripts/lastro-plugin.mjs";
import { readState, renderBoard, renderReview } from "../scripts/lib.mjs";

const STUB = `const a = process.argv.slice(2);
const ok = process.env.LASTRO_STUB_OK === "1";
if (a[0] === "status" && a[1] && !a[1].startsWith("--")) console.log(JSON.stringify({ status: "status", pending: [] }));
else if (a[0] === "status") console.log(JSON.stringify({ status: "status", proposals: [{ id: "P-001", status: "open" }] }));
else if (a[0] === "prove") { console.log(JSON.stringify({ event: "start" })); console.log(JSON.stringify({ event: "result", ok, feedback: ok ? "" : "P-001.PF-01 fails" })); process.exitCode = ok ? 0 : 1; }
else console.log("{}");
`;

function withRepo(plugin, f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-hooks-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "proposals"), { recursive: true });
    writeFileSync(join(root, "stub.mjs"), STUB);
    writeFileSync(join(dir, "plugin.json"), JSON.stringify({ enabled: true, cli: `"${process.execPath}" "${join(root, "stub.mjs")}"`, ...plugin }));
    writeFileSync(join(dir, "config.json"), JSON.stringify({ models: {}, subjects: {}, review: { approvals: 1, submitterCanApprove: true } }));
    return f(root, dir);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// F-040: a review recorded through the CLI is the user's: Claude Code asks, and nobody may sign as an agent.
export function reviewGuard({ harness, as, action }) {
  return withRepo({}, (root) => {
    const command = `lastro review P-001 --as ${as} ${action} ${action === "approve-all" ? "" : "I-01"}`.trim();
    const out = handle("PreToolUse", { cwd: root, tool_name: harness === "claude" ? "Bash" : "shell", tool_input: { command } }, { LASTRO_HARNESS: harness });
    return { decision: out.hookSpecificOutput?.permissionDecision ?? "none" };
  });
}

// F-041: the Stop hook proves a derived proposal and sends failures back, up to maxIterations times.
export function stopHook({ derived, lastRun, dirty, proves, buildFails, attempts }) {
  const plugin = { prove: "code.mjs", ...(buildFails ? { build: `"${process.execPath}" -e "process.exit(1)"` } : {}) };
  return withRepo(plugin, (root, dir) => {
    const hash = "sha256:approved";
    const proposal = {
      id: "P-001", slug: "change", name: "Change", status: "open", hash, policy: { approvals: 1, submitterCanApprove: true }, submittedBy: "ana",
      intents: [], decisions: [], features: [], notPromised: [],
      proofs: derived ? [{ id: "P-001.PF-01", description: "y is x", intent: "P-001.I-01" }] : [],
      ...(lastRun === "none" ? {} : { lastRun: { ok: lastRun === "passed", outcomes: [], regressions: [], replacedStillPass: [], unproved: [] } }),
    };
    writeFileSync(join(dir, "proposals", "P-001.json"), JSON.stringify(proposal));
    mkdirSync(join(dir, "plugin"), { recursive: true });
    writeFileSync(join(dir, "plugin", "state.json"), JSON.stringify({ attempts, dirty, proposalHash: hash }));
    process.env.LASTRO_STUB_OK = proves ? "1" : "0";
    const out = handle("Stop", { cwd: root }, {});
    const progress = join(dir, "plugin", "progress.jsonl");
    const events = existsSync(progress) ? readFileSync(progress, "utf8").trim().split("\n").map((l) => JSON.parse(l).event) : [];
    const n = /attempt (\d+) of (\d+)/.exec(out.reason ?? "");
    return {
      block: out.decision === "block",
      attempt: n ? Number(n[1]) : 0,
      max: n ? Number(n[2]) : 0,
      proved: events.includes("result"),
      buildFirst: events.length === 0 || events[0] === "build",
      failuresSent: out.decision === "block" && /fails|failed/.test(out.reason ?? ""),
    };
  });
}

// P-prove-without-prove-arguments: with "prove" absent, empty or set, the Stop hook calls `lastro prove`, with extra
// arguments only when it is set; with nothing to prove, the CLI's own error goes back to the agent. The stub CLI
// records its arguments and, like the real one, refuses with exit 2 when neither arguments nor subjects say what to prove.
const ARGS_STUB = `const fs = require("node:fs");
const a = process.argv.slice(2);
if (a[0] === "prove") {
  fs.writeFileSync(process.env.LASTRO_STUB_ARGS, JSON.stringify(a));
  const extra = a.slice(2, a.indexOf("--stream"));
  if (!extra.length && process.env.LASTRO_STUB_SUBJECTS !== "1") {
    console.log(JSON.stringify({ event: "result", error: "the code under proof is missing: set the subjects in config.json" }));
    process.exitCode = 2;
  } else console.log(JSON.stringify({ event: "result", ok: true, feedback: "" }));
} else if (a[0] === "status") console.log(JSON.stringify({ status: "status", pending: [], proposals: [{ id: "P-001", status: "open" }] }));
else console.log("{}");
`;

export function proveArgs({ field, subjects }) {
  const plugin = field === "absent" ? {} : { prove: field === "set" ? "code.mjs --export f" : "" };
  return withRepo(plugin, (root, dir) => {
    writeFileSync(join(root, "stub.cjs"), ARGS_STUB);
    const config = JSON.parse(readFileSync(join(dir, "plugin.json"), "utf8"));
    writeFileSync(join(dir, "plugin.json"), JSON.stringify({ ...config, cli: `"${process.execPath}" "${join(root, "stub.cjs")}"` }));
    const hash = "sha256:approved";
    const proposal = {
      id: "P-001", slug: "change", name: "Change", status: "open", hash, policy: { approvals: 1, submitterCanApprove: true }, submittedBy: "ana",
      intents: [], decisions: [], features: [], notPromised: [],
      proofs: [{ id: "P-001.PF-01", description: "y is x", intent: "P-001.I-01" }],
    };
    writeFileSync(join(dir, "proposals", "P-001.json"), JSON.stringify(proposal));
    mkdirSync(join(dir, "plugin"), { recursive: true });
    writeFileSync(join(dir, "plugin", "state.json"), JSON.stringify({ attempts: 0, dirty: true, proposalHash: hash }));
    const record = join(root, "args.json");
    const saved = { args: process.env.LASTRO_STUB_ARGS, subjects: process.env.LASTRO_STUB_SUBJECTS };
    process.env.LASTRO_STUB_ARGS = record;
    process.env.LASTRO_STUB_SUBJECTS = subjects ? "1" : "0";
    try {
      const out = handle("Stop", { cwd: root }, {});
      const argv = existsSync(record) ? JSON.parse(readFileSync(record, "utf8")) : [];
      const reason = out.reason ?? "";
      return {
        ran: argv[0] === "prove" && argv[1] === "P-001",
        extraArgs: argv.length > 0 && argv.indexOf("--stream") > 2,
        block: out.decision === "block",
        cliError: /the code under proof is missing/.test(reason),
        noProveCommand: /No prove command/.test(reason),
      };
    } finally {
      for (const [k, v] of [["LASTRO_STUB_ARGS", saved.args], ["LASTRO_STUB_SUBJECTS", saved.subjects]]) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
}

// F-041: a code edit after a proof marks it stale.
export function editMarksStale({ path }) {
  return withRepo({}, (root, dir) => {
    mkdirSync(join(dir, "plugin"), { recursive: true });
    writeFileSync(join(dir, "plugin", "state.json"), JSON.stringify({ attempts: 0, dirty: false, proposalHash: null }));
    const file = { code: join(root, "src", "fee.js"), proposal: join(root, "docs", "proposals", "P-next.md") }[path];
    handle("PostToolUse", { cwd: root, tool_name: "Edit", tool_input: { file_path: file } }, {});
    return { dirty: readState({ statePath: join(dir, "plugin", "state.json") }).dirty === true };
  });
}

// F-042: one line per proof on the board.
export function boardMark({ verdict, beyond }) {
  const passed = verdict === "proved" || verdict === "evidenced";
  const s = {
    phase: verdict === "pending" ? "implementing" : passed ? "passed" : "failed",
    ws: { config: { cli: "lastro" } },
    proposal: {
      id: "P-001", name: "Change", hash: "sha256:h", policy: { approvals: 1 }, features: [], decisions: [],
      intents: [{ id: "P-001.I-01", status: "approved", description: "y is x", provability: "formal" }, ...(beyond ? [{ id: "P-001.I-02", status: "approved", description: "fast", provability: "beyond-proof", beyondProofReason: "termination-timing" }] : [])],
      proofs: [{ id: "P-001.PF-01", description: "y is x", intent: "P-001.I-01" }],
    },
    run: verdict === "pending" ? null : { ok: passed, outcomes: [{ proof: "P-001.PF-01", role: "proposal", verdict, passed, ...(verdict === "violated" ? { counterexample: { input: { x: 3 }, output: { y: 4 } } } : {}) }], regressions: [], replacedStillPass: [] },
  };
  const board = renderBoard(s);
  const line = board.split("\n").find((l) => l.includes("PF-01")) ?? "";
  const mark = line.trim().split(" ")[0];
  return { mark: ["✓", "≈", "✗", "!", "○"].includes(mark) ? mark : "other", counterexample: board.includes('{"x":3}'), beyondListed: /I-02 beyond proof/.test(board), nextStep: /\nNext: /.test(board) };
}

// F-044: a plan becomes a proposal's prose.
export function planToProposal({ tool, existing, heading }) {
  return withRepo({}, (root) => {
    // Proposals are named by their slug in docs/proposals/ (P-026): earlier ones are there already.
    const proposals = join(root, "docs", "proposals");
    mkdirSync(proposals, { recursive: true });
    for (let k = 1; k <= existing; k++) writeFileSync(join(proposals, `P-old-${k}.md`), "Old.\n");
    const plan = heading ? "# Faster checkout\n\nMake the checkout faster." : "Make the checkout faster.\nThen ship it.";
    const out = handle("PostToolUse", { cwd: root, tool_name: tool, tool_input: { plan }, tool_response: { plan } }, {});
    const added = readdirSync(proposals).filter((f) => !/^P-old-\d+\.md$/.test(f));
    const m = /^P-(.+)\.md$/.exec(added[0] ?? "");
    const context = out.hookSpecificOutput?.additionalContext ?? "";
    return {
      saved: added.length === 1,
      // Proposals have no number any more (P-026): the id is the slug, so there is no next number to report.
      id: 0,
      slugFromHeading: !!m && m[1] === "faster-checkout",
      reminder: /propose/.test(context) && /before/i.test(context),
    };
  });
}

// P-026 I-16: leaving plan mode saves the plan as docs/proposals/P-<slug>.md, the slug taken from the plan's first
// heading; when that slug is already another proposal's (taken: how many of P-faster-checkout.md, -2, -3 exist), it
// gets the next free suffix, and the earlier proposals are never touched.
export function planSlug({ taken }) {
  return withRepo({}, (root) => {
    const proposals = join(root, "docs", "proposals");
    mkdirSync(proposals, { recursive: true });
    const names = ["faster-checkout", "faster-checkout-2", "faster-checkout-3"].slice(0, taken);
    for (const n of names) writeFileSync(join(proposals, `P-${n}.md`), `Earlier ${n}.\n`);
    const plan = "# Faster checkout\n\nMake the checkout faster.";
    handle("PostToolUse", { cwd: root, tool_name: "ExitPlanMode", tool_input: { plan }, tool_response: { plan } }, {});
    const added = readdirSync(proposals).filter((f) => !names.some((n) => f === `P-${n}.md`));
    const m = /^P-(.+)\.md$/.exec(added[0] ?? "");
    return {
      slug: added.length === 1 && m && ["faster-checkout", "faster-checkout-2", "faster-checkout-3", "faster-checkout-4"].includes(m[1]) ? m[1] : "other",
      kept: names.every((n) => readFileSync(join(proposals, `P-${n}.md`), "utf8") === `Earlier ${n}.\n`),
    };
  });
}

// P-aplicar-com-regressoes-de-ambiente I-14, I-16: the board and the Markdown review show the proofs that did not run
// apart from the violated ones, each waiver with who gave it, and never a waived proof as passed.
export function boardNotRun({ regression, waived }) {
  const notRun = regression === "notrun";
  const out = { proof: "P-old.F-checkout", feature: "F-checkout", role: "regression", verdict: notRun ? "not-run" : "violated", passed: false, ...(notRun ? { note: "subject go is not available" } : { counterexample: { input: { x: 3 }, output: { y: 4 } } }) };
  const proposal = {
    id: "P-001", name: "Change", hash: "sha256:h", policy: { approvals: 1 }, features: [], decisions: [],
    intents: [{ id: "P-001.I-01", status: "approved", description: "y is x", provability: "formal" }],
    proofs: [{ id: "P-001.PF-01", description: "y is x", intent: "P-001.I-01" }],
    ...(waived ? { waivers: [{ proof: out.proof, by: "bruno", reason: "roda no CI", at: "2026-12-14T00:00:00.000Z" }] } : {}),
  };
  const s = {
    phase: "failed",
    ws: { config: { cli: "lastro" } },
    proposal,
    run: { ok: false, outcomes: [{ proof: "P-001.PF-01", role: "proposal", verdict: "proved", passed: true }, out], regressions: [out.proof], replacedStillPass: [] },
  };
  const board = renderBoard(s);
  const lines = board.split("\n").filter((l) => l.includes("P-old.F-checkout"));
  const markdown = renderReview(s).split("\n").filter((l) => l.includes("P-old.F-checkout"));
  return {
    pause: lines.some((l) => l.trim().startsWith("⏸") && l.includes("subject go is not available")),
    waivedBy: lines.some((l) => l.trim().startsWith("⏸") && l.includes("waived by bruno")),
    violatedMark: lines.some((l) => l.trim().startsWith("✗")),
    markdownNotRun: markdown.some((l) => l.includes("⏸") && l.includes("subject go is not available")),
    shownPassed: [...lines, ...markdown].some((l) => /^[-\s]*[✓≈]/.test(l) || /\b(proved|evidenced|passed)\b/.test(l)),
  };
}
