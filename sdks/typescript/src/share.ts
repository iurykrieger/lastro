/**
 * The review as cards for a chat (P-review-from-the-chat): `lastro share` gives each intent that waits for review as
 * text, files and a link, for whoever publishes them. The images are drawn by the review app itself, on the width of a
 * phone, with a browser already installed (see ui/capture.ts). Lastro publishes nothing and opens no network.
 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { affectsOf, countedApprovals, type FeatureChange, type Proposal, type ProposalIntent } from "./proposal.js";
import type { Demonstration } from "./demonstrate.js";
import { featureDiff } from "./sentences.js";
import type { Workspace } from "./workspace.js";

export interface ShareLink {
  url: string;
  /** No outside address is configured: the link opens only on the computer that runs the review app. */
  onlyThisComputer: boolean;
}

export interface ShareCard {
  id: string;
  name: string;
  /** Markdown: the name, what the intent changes and the link. */
  text: string;
  /** Files to publish, relative to the repository root: the drawn images, and the original screenshots and recordings. */
  files: string[];
  link: ShareLink;
}

/** Draws demonstration `n` of the proposal's set (one side of it, for a recording) to `out`; false when it could not. */
export type DrawDemonstration = (n: number, out: string, side?: "before" | "after") => Promise<boolean>;

/** What draws the images of one run, and is closed after it. */
export interface Drawer {
  draw: DrawDemonstration;
  close(): Promise<void>;
}

const TEXTS = {
  "en-US": { before: "Before", after: "After", none: "did not exist", gone: "no longer exists", replaces: "Replaces these proofs", open: "Open in the review app", only: "opens only on this computer", unexpected: "Unexpected change", input: "input", status: { proposed: "waiting for review", approved: "approved", amended: "amended", rejected: "rejected", applied: "applied" } },
  "pt-BR": { before: "Antes", after: "Depois", none: "não existia", gone: "deixa de existir", replaces: "Substitui estas provas", open: "Abrir no app de revisão", only: "só abre neste computador", unexpected: "Mudança inesperada", input: "entrada", status: { proposed: "esperando revisão", approved: "aprovada", amended: "emendada", rejected: "rejeitada", applied: "aplicada" } },
};
const textsOf = (language: string) => (TEXTS as Record<string, (typeof TEXTS)["en-US"]>)[language] ?? TEXTS["en-US"];

const shortId = (id: string) => id.slice(id.lastIndexOf(".") + 1);

/**
 * The address the links start from. `local` is the review app's own on this computer; `outside`, when this machine has
 * one (LASTRO_REVIEW_URL), is where that same server is reached from other devices, and replaces its origin.
 */
export function shareBase(local: string, outside: string | undefined = process.env.LASTRO_REVIEW_URL): ShareLink {
  if (!outside?.trim()) return { url: local, onlyThisComputer: true };
  let to: URL;
  try {
    to = new URL(outside.trim());
  } catch {
    throw new Error(`LASTRO_REVIEW_URL is not an address: ${outside}`);
  }
  if (!/^https?:$/.test(to.protocol)) throw new Error(`LASTRO_REVIEW_URL is not an http(s) address: ${outside}`);
  return { url: to.origin + to.pathname.replace(/\/+$/, "") + new URL(local).pathname, onlyThisComputer: false };
}

/** The link that opens a proposal, or one of its intents, in the review app. */
export function shareLink(base: ShareLink, p: Proposal, it?: ProposalIntent): ShareLink {
  const e = encodeURIComponent;
  return { ...base, url: `${base.url}#/proposals/${e(p.id)}${it ? `/features/${e(it.feature)}/${e(shortId(it.id))}` : ""}` };
}

/** The intents that still wait for the reviewers. A draft waits for nobody. */
export function waitingIntents(p: Proposal): ProposalIntent[] {
  if (p.status === "draft" || p.status === "applied" || p.status === "closed") return [];
  return p.intents.filter((i) => i.status !== "rejected" && countedApprovals(p, i).length < Math.max(1, p.policy.approvals));
}

/** What the intent changes in one feature: the sentence recorded for it, else its lines of the feature's diff. */
function sentenceOf(p: Proposal, c: FeatureChange, it: ProposalIntent): { before: string; after: string } {
  const own = affectsOf(it).find((a) => a.feature === c.feature)?.sentence;
  if (own && (own.before || own.after)) return own;
  const its = p.intents.filter((i) => c.intents.includes(i.id)).map((i) => ({ id: i.id, text: `${i.description} ${i.source.quote}` }));
  const lines = featureDiff(c.change === "add" ? undefined : c.before, c.change === "remove" ? undefined : c.after, its).filter((l) => l.intent === it.id);
  const side = (kind: string) => lines.filter((l) => l.kind === kind).map((l) => l.text).join(" ");
  return { before: side("removed"), after: side("added") };
}

function textOf(p: Proposal, it: ProposalIntent, link: ShareLink, language: string, summary: boolean): string {
  const t = textsOf(language);
  const lines = [`**${shortId(it.id)} · ${it.name}**${summary ? ` (${t.status[p.status === "applied" && it.status !== "rejected" ? "applied" : it.status]})` : ""}`, "", it.description];
  for (const a of affectsOf(it)) {
    const c = p.features.find((x) => x.feature === a.feature);
    if (!c) continue;
    const s = sentenceOf(p, c, it);
    lines.push("", `*${c.name}*`, `- ${t.before}: ${s.before || t.none}`, `- ${t.after}: ${s.after || t.gone}`);
  }
  const replaced = affectsOf(it).flatMap((a) => a.replaces.map((r) => r.proof));
  if (replaced.length) lines.push("", `${t.replaces}: ${replaced.join(", ")}`);
  if (summary) {
    const due = (p.unexpected ?? []).filter((u) => u.intent === it.id && u.acceptedBy.length < Math.max(1, p.policy.approvals));
    for (const u of due)
      lines.push("", `${t.unexpected} ${u.id}`, `- ${t.input}: ${JSON.stringify(u.input)}`, `- ${t.before}: ${JSON.stringify(u.before ?? null)}`, `- ${t.after}: ${JSON.stringify(u.after ?? null)}`);
  }
  lines.push("", `[${t.open}](${link.url})${link.onlyThisComputer ? ` (${t.only})` : ""}`);
  return lines.join("\n");
}

/** The summary of the intents named (short ids, ids or slugs), in any state, each one once. */
export function shareSummaries(p: Proposal, refs: string[], base: ShareLink, language: string) {
  const its = refs.map((r) => {
    const it = p.intents.find((i) => i.id === r || shortId(i.id) === r || i.slug === r);
    if (!it) throw new Error(`Unknown intent ${r}`);
    return it;
  });
  return [...new Set(its)].map((it) => {
    const link = shareLink(base, p, it);
    return { id: it.id, name: it.name, status: it.status, text: textOf(p, it, link, language, true), link };
  });
}

/** The files of one built demonstration: what was drawn first, then its originals. */
async function filesOf(root: string, dir: string, d: Demonstration, n: number, draw?: DrawDemonstration): Promise<string[]> {
  const originals = d.kind === "screenshot" || d.kind === "recording" ? [...d.before, ...d.after] : [];
  if (!draw || d.kind === "screenshot") return originals;
  const drawn: string[] = [];
  const name = `${shortId(d.intent)}-${n + 1}-${d.kind}`;
  // A recording gives one frame of each side it has; any other kind one image with both sides.
  const sides = d.kind === "recording" ? (["before", "after"] as const).filter((s) => d[s].length) : [undefined];
  for (const side of sides) {
    const out = join(dir, `${name}${side ? `-${side}` : ""}.png`);
    if (await draw(n, out, side)) drawn.push(relative(root, out).replace(/\\/g, "/"));
  }
  return [...drawn, ...originals];
}

/** One card per intent that waits for review, with every built demonstration of it. */
export async function shareCards(ws: Workspace, p: Proposal, base: ShareLink, draw?: DrawDemonstration): Promise<ShareCard[]> {
  const root = dirname(resolve(ws.dir));
  const dir = ws.file("share", p.id);
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  if (draw) mkdirSync(dir, { recursive: true });
  const demos = ws.demonstrationSet(p).demonstrations;
  const cards: ShareCard[] = [];
  for (const it of waitingIntents(p)) {
    const files: string[] = [];
    for (const [n, d] of demos.entries()) if (d.intent === it.id && d.status === "built") files.push(...(await filesOf(root, dir, d, n, draw)));
    const link = shareLink(base, p, it);
    cards.push({ id: it.id, name: it.name, text: textOf(p, it, link, ws.language().texts, false), files, link });
  }
  return cards;
}

/** The cards with their drawn images, and why any image is missing. Without `open` no browser was found. */
export async function drawnCards(ws: Workspace, p: Proposal, base: ShareLink, open?: () => Promise<Drawer>): Promise<{ cards: ShareCard[]; note?: string }> {
  if (!open) return { cards: await shareCards(ws, p, base), note: "no images: no Chrome, Edge or Chromium was found on this machine" };
  let missed = 0;
  let drawer: Drawer | undefined;
  try {
    const { draw } = (drawer = await open());
    const cards = await shareCards(ws, p, base, async (n, out, side) => {
      const ok = await draw(n, out, side);
      if (!ok) missed++;
      return ok;
    });
    return { cards, ...(missed ? { note: `${missed} image(s) missing: the browser could not draw them` } : {}) };
  } catch (e) {
    return { cards: await shareCards(ws, p, base), note: `no images: ${(e as Error).message}` };
  } finally {
    await drawer?.close();
  }
}
