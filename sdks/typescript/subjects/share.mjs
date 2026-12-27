// The review in the chat (P-review-from-the-chat) as subjects Lastro can prove: the real cards, links and summaries
// (dist/src/share.js) and the real CLIs, on throwaway workspaces. The browser is a stand-in: what it draws is tested
// in apps/review/e2e/share.spec.ts. The models are in docs/models/.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../dist/src/cli.js";
import { proposalFromExtraction, reviewProposal } from "../dist/src/index.js";
import { drawnCards, shareBase } from "../dist/src/share.js";
import { serveHub } from "../dist/src/ui/hub.js";
import { createReviewApi, serveReview, uiFile } from "../dist/src/ui/server.js";
import { openWorkspace } from "../dist/src/workspace.js";
import { otherCli } from "./toolchain.mjs";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));
const P = "P-shipping";
const ids = [1, 2, 3].map((n) => `${P}.I-0${n}`);

// Each intent has a sentence of its own in each feature; the first one's ends in "sentence."
const affects = (feature, n) => ({ feature, change: "add", replaces: [], sentenceBefore: "", sentenceAfter: `The ${feature} sentence${n ? ` ${n + 1}` : ""}.` });
const extraction = (features) => ({
  name: "Shipping",
  slug: "shipping",
  description: "Shipping.",
  intents: ["free-over-100", "members-free", "express-paid"].map((slug, n) => ({
    slug, name: `Shipping rule ${"abc"[n]}`, description: `What ${slug} does.`, provability: "formal", beyondProofReason: "none", quote: "Shipping.",
    affects: ["charge", "show"].slice(0, features).map((f) => affects(f, n)),
  })),
  features: ["charge", "show"].slice(0, features).map((slug) => ({ slug, change: "add", name: `Feature ${slug}`, after: [0, 1, 2].map((n) => affects(slug, n).sentenceAfter).join(" ") })),
  decisions: [{ slug: "which-day", name: "Which day it starts", question: "Which day?", options: [{ label: "Monday", consequence: "" }, { label: "Friday", consequence: "" }], recommended: 0, intents: ["free-over-100"] }],
  notPromised: [],
});

/** A throwaway workspace with one proposal of three intents and one open decision. */
async function withProposal(f, features = 1) {
  const root = mkdtempSync(join(tmpdir(), "lastro-share-subject-"));
  const saved = { ...process.env };
  try {
    const dir = join(root, ".lastro");
    await main(["init", "--dir", dir]);
    const ws = openWorkspace(dir);
    const p = proposalFromExtraction({ id: P, prose: "Shipping.", submittedBy: "ana", features: ws.features(), policy: { approvals: 1, submitterCanApprove: true } }, extraction(features));
    ws.writeProposal(p);
    return await f({ root, dir, ws, p });
  } finally {
    for (const k of ["LASTRO_REVIEW_APP", "LASTRO_HUB_PORT", "LASTRO_REVIEW_URL", "LASTRO_CHROME"]) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}

const LOCAL = shareBase("http://127.0.0.1:5175/", "");

// I-01: one card per intent that waits, with its text, its link and the images of its demonstration.
export async function shareCards({ kind, browser, waits }) {
  return withProposal(async ({ dir, ws, p }) => {
    if (!waits) ws.writeProposal((p = reviewProposal(p, "ana").approve("I-01").done()));
    const at = `.lastro/demonstrations/${P}`;
    mkdirSync(join(dir, "demonstrations", P), { recursive: true });
    const files = (side) => (kind === "screenshot" ? [`${at}/${side}.png`] : kind === "recording" ? [`${at}/${side}.webm`] : [`${at}/${side}.txt`]);
    const demo = { intent: ids[0], kind, title: "How it looks", status: "built", before: files("before"), after: files("after"), rows: [], steps: [], reason: "" };
    // A failed one of the same intent gives nothing.
    ws.writeDemonstrationSet(p, { proposal: P, demonstrations: [demo, { ...demo, status: "failed", before: [], after: [], reason: "no" }] });
    const open = async () => ({ draw: async (_n, out) => (writeFileSync(out, "png"), true), close: async () => {} });
    const { cards, note } = await drawnCards(ws, p, LOCAL, browser ? open : undefined);
    const card = cards.find((c) => c.id === ids[0]);
    const out = card?.files ?? [];
    return {
      carded: !!card,
      text: !!card && card.text.includes("Shipping rule a") && card.text.includes("The charge sentence."),
      link: !!card && card.text.includes(card.link.url),
      drawn: out.filter((f) => f.startsWith(".lastro/share/")).length,
      originals: out.filter((f) => f.startsWith(".lastro/demonstrations/")).length,
      saysWhy: note === "no images: no Chrome, Edge or Chromium was found on this machine",
    };
  });
}

const freePort = () =>
  new Promise((ok) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

// I-02: the link the real command gives, from the persistent server or the one `lastro ui` records, and the address
// this machine configures.
export async function shareLinks({ server, address, item }) {
  return withProposal(async ({ root, dir }) => {
    const app = join(root, "app");
    mkdirSync(app);
    writeFileSync(join(app, "index.html"), "<!doctype html><title>Lastro review</title>");
    process.env.LASTRO_REVIEW_APP = app;
    const port = await freePort();
    process.env.LASTRO_HUB_PORT = String(port);
    if (address === "none") delete process.env.LASTRO_REVIEW_URL;
    else process.env.LASTRO_REVIEW_URL = address === "origin" ? "https://pc.example.test" : "https://pc.example.test/lastro/";
    if (server === "hub") for (const a of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "start"]]) execFileSync("git", ["-C", root, ...a], { stdio: "ignore" });
    const s = server === "hub" ? await serveHub({ root, port, app }) : await serveReview({ dir, app, idleMs: 0 });
    try {
      if (server === "ui") {
        mkdirSync(join(dir, "plugin"), { recursive: true });
        writeFileSync(uiFile(dir), JSON.stringify({ url: "", port: s.port, pid: process.pid, dir, startedAt: "" }));
      }
      const r = await main(["share", P, "--intents", "I-02", "--dir", dir]);
      const link = item === "proposal" ? r.body.link : r.body.intents[0].link;
      const text = r.body.intents[0].text;
      const u = new URL(link.url);
      const local = `http://127.0.0.1:${s.port}`;
      const path = u.pathname.replace(/^\/lastro(?=\/)/, "");
      // The rest of the link, on this computer's own address, is served by that server.
      const served = (await fetch(local + path)).ok && (server === "hub" ? path.startsWith("/w/") : path === "/");
      return {
        opensItem: served && u.hash === `#/proposals/${P}${item === "intent" ? "/features/F-charge/I-02" : ""}`,
        outside: u.origin === "https://pc.example.test" && u.pathname.startsWith("/lastro/") === (address === "path"),
        warns: link.onlyThisComputer && text.includes("only on this computer"),
        loopback: s.server.address().address === "127.0.0.1",
      };
    } finally {
      await s.close();
    }
  });
}

// I-04: the summary of the intents cited, in any state, each once.
export async function shareSummary({ status, features, unexpected }) {
  return withProposal(async ({ dir, ws, p }) => {
    let q = structuredClone(p);
    const it = q.intents[0];
    it.status = status === "applied" ? "approved" : status;
    if (status === "applied") q.status = "applied";
    if (unexpected) q.unexpected = [{ id: "U1", feature: it.feature, intent: it.id, input: { total: 100 }, before: { fee: 7 }, after: { fee: 9 }, acceptedBy: [] }];
    ws.writeProposal(q);
    process.env.LASTRO_REVIEW_APP = dir;
    writeFileSync(join(dir, "index.html"), "<!doctype html>");
    const s = await serveReview({ dir, app: dir, idleMs: 0 });
    try {
      mkdirSync(join(dir, "plugin"), { recursive: true });
      writeFileSync(uiFile(dir), JSON.stringify({ url: "", port: s.port, pid: process.pid, dir, startedAt: "" }));
      process.env.LASTRO_HUB_PORT = String(await freePort());
      const r = await main(["share", P, "--intents", `I-01,${it.id}`, "--dir", dir]);
      const [c] = r.body.intents;
      return {
        named: c.text.includes(it.name) && c.text.includes(it.description),
        sentences: ["charge", "show"].filter((f) => c.text.includes(`The ${f} sentence.`)).length,
        link: c.text.includes(c.link.url),
        once: r.body.intents.length === 1,
        unexpectedShown: c.text.includes("U1") && c.text.includes('{"fee":7}') && c.text.includes('{"fee":9}'),
      };
    } finally {
      await s.close();
    }
  }, features);
}

// I-01, I-04: every CLI knows `share` and lists it in its usage.
export async function shareCommand({ cli }) {
  return withProposal(async ({ dir }) => {
    const run = async (...args) => {
      if (cli === "typescript") return JSON.stringify((await main([...args, "--dir", dir])).body);
      const [exe, pre] = otherCli(cli);
      try {
        return execFileSync(exe, [...pre, ...args, "--dir", dir], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, LASTRO_UI_IDLE_MS: "2000" } });
      } catch (e) {
        return `${e.stdout ?? ""}${e.stderr ?? ""}`;
      }
    };
    // An unknown proposal: the command is known, and nothing starts.
    const out = await run("share", "P-none").catch((e) => String(e.message));
    return { known: /P-none/.test(out) && !/unknown command|comando desconhecido/i.test(out), documented: /share <P>/.test(await run("share", "--help")) };
  });
}

const PHRASES = {
  cites: { approve: "aprovo a I-01", "approve-all": "aprovo a I-01, a I-02 e a I-03", reject: "rejeita a I-01, não quero", answer: "na D1, segunda" },
  "cites-another": { approve: "aprovo a I-02", "approve-all": "aprovo a I-02", reject: "rejeita a I-02", answer: "na D2, segunda" },
  everything: "intents aprovados",
  praise: "ok, ficou ótimo",
};

// I-05: the reviewer's phrase makes a review only when it cites its target or approves everything.
export async function chatAnswer({ action, phrase }) {
  return withProposal(async ({ dir, ws, p }) => {
    const said = typeof PHRASES[phrase] === "string" ? PHRASES[phrase] : PHRASES[phrase][action];
    const args = { approve: ["I-01"], "approve-all": [], reject: ["I-01", "not wanted"], answer: [p.decisions[0].id, "1"] }[action];
    const before = JSON.stringify(ws.proposal(P));
    let ok = true;
    try {
      ok = (await main(["review", P, action, ...args, "--as", "ana", "--said", said, "--dir", dir])).code === 0;
    } catch {
      ok = false;
    }
    const now = ws.proposal(P);
    if (!ok && JSON.stringify(now) !== before) throw new Error("a refused phrase changed the proposal");
    const kept = (q) => (q?.chatAnswers ?? []).some((a) => a.phrase === said && a.by === "ana" && a.action === action);
    return { recorded: ok, quoteKept: kept(now), served: kept((await createReviewApi(dir, { reviewer: { reviewer: "ana", avatar: "", source: "env" } }).snapshot()).proposals.find((x) => x.id === P)) };
  });
}
