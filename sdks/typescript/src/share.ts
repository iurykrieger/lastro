/**
 * A proposal as one document to publish (P-review-from-the-chat): `lastro share` writes it as Markdown, with the images
 * it uses, for whoever publishes it. The images are drawn by the review app itself, on the width of a phone, with a
 * browser already installed (see ui/capture.ts). Lastro publishes nothing and opens no network.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { ProposalError, affectsOf, proposalStage, type FeatureChange, type ProofEntry, type Proposal, type ProposalIntent } from "./proposal.js";
import type { Demonstration } from "./demonstrate.js";
import { featureDiff } from "./sentences.js";
import type { Workspace } from "./workspace.js";

export interface ShareLink {
  url: string;
  /** No outside address is configured: the link opens only on the computer that runs the review app. */
  onlyThisComputer: boolean;
}

export interface ShareDocument {
  /** The Markdown document, relative to the repository root. */
  document: string;
  /** The images and videos it uses, relative to the repository root: the drawn ones, and the original files. */
  files: string[];
  /** Why any drawn image is missing. */
  note?: string;
}

/** Draws demonstration `n` of the proposal's set (one side of it, for a recording) to `out`; false when it could not. */
export type DrawDemonstration = (n: number, out: string, side?: "before" | "after") => Promise<boolean>;

/** What draws the images of one run, and is closed after it. */
export interface Drawer {
  draw: DrawDemonstration;
  close(): Promise<void>;
}

const TEXTS = {
  "en-US": {
    before: "Before", after: "After", none: "did not exist", gone: "no longer exists", replaces: "Replaces these proofs", open: "Open in the review app", only: "opens only on this computer",
    unexpected: "Unexpected change", input: "input", status: { proposed: "waiting for review", approved: "approved", amended: "amended", rejected: "rejected", applied: "applied" },
    allOnly: "The links in this document open only on this computer.", situation: "Where it is", stages: { draft: "draft", proposed: "proposed", "in-review": "in review", implementing: "implementing", testing: "testing", done: "done" }, closed: "closed",
    approvedOf: (n: number, of: number) => `${n} of ${of} intents approved`, noProofs: "proofs not derived yet", passedOf: (n: number, of: number) => `${n} of ${of} proofs passed`,
    decisions: "Open decisions", recommended: "recommended", intents: "Intents", proofs: "Proofs", pending: "waiting for a run", notRun: "did not run on this machine", video: "video", noImages: "Images missing",
    noBrowser: "no Chrome, Edge or Chromium was found on this machine", missed: (n: number) => `the browser could not draw ${n} of them`,
  },
  "pt-BR": {
    before: "Antes", after: "Depois", none: "não existia", gone: "deixa de existir", replaces: "Substitui estas provas", open: "Abrir no app de revisão", only: "só abre neste computador",
    unexpected: "Mudança inesperada", input: "entrada", status: { proposed: "esperando revisão", approved: "aprovada", amended: "emendada", rejected: "rejeitada", applied: "aplicada" },
    allOnly: "Os links deste documento só abrem neste computador.", situation: "Situação", stages: { draft: "rascunho", proposed: "proposta", "in-review": "em revisão", implementing: "em implementação", testing: "em teste", done: "concluída" }, closed: "fechada",
    approvedOf: (n: number, of: number) => `${n} de ${of} intents aprovadas`, noProofs: "provas ainda não derivadas", passedOf: (n: number, of: number) => `${n} de ${of} provas passaram`,
    decisions: "Decisões abertas", recommended: "recomendada", intents: "Intents", proofs: "Provas", pending: "esperando uma rodada", notRun: "não rodou nesta máquina", video: "vídeo", noImages: "Faltam imagens",
    noBrowser: "nenhum Chrome, Edge ou Chromium foi encontrado nesta máquina", missed: (n: number) => `o navegador não conseguiu desenhar ${n} delas`,
  },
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

/** What the intent changes in one feature: the sentence recorded for it, else its lines of the feature's diff. */
function sentenceOf(p: Proposal, c: FeatureChange, it: ProposalIntent): { before: string; after: string } {
  const own = affectsOf(it).find((a) => a.feature === c.feature)?.sentence;
  if (own && (own.before || own.after)) return own;
  const its = p.intents.filter((i) => c.intents.includes(i.id)).map((i) => ({ id: i.id, text: `${i.description} ${i.source.quote}` }));
  const lines = featureDiff(c.change === "add" ? undefined : c.before, c.change === "remove" ? undefined : c.after, its).filter((l) => l.intent === it.id);
  const side = (kind: string) => lines.filter((l) => l.kind === kind).map((l) => l.text).join(" ");
  return { before: side("removed"), after: side("added") };
}

/** The intent's state, as the reader is told it. */
const statusOf = (p: Proposal, it: ProposalIntent) => (p.status === "applied" && it.status !== "rejected" ? "applied" : it.status);

/** What the intent changes: its description, each sentence before and after, the proofs it replaces and what is due. */
function bodyOf(p: Proposal, it: ProposalIntent, language: string): string[] {
  const t = textsOf(language);
  const lines = [it.description];
  for (const a of affectsOf(it)) {
    const c = p.features.find((x) => x.feature === a.feature);
    if (!c) continue;
    const s = sentenceOf(p, c, it);
    lines.push("", `*${c.name}*`, "", `- ${t.before}: ${s.before || t.none}`, `- ${t.after}: ${s.after || t.gone}`);
  }
  const replaced = affectsOf(it).flatMap((a) => a.replaces.map((r) => r.proof));
  if (replaced.length) lines.push("", `${t.replaces}: ${replaced.join(", ")}`);
  const due = (p.unexpected ?? []).filter((u) => u.intent === it.id && u.acceptedBy.length < Math.max(1, p.policy.approvals));
  for (const u of due)
    lines.push("", `${t.unexpected} ${u.id}`, "", `- ${t.input}: ${JSON.stringify(u.input)}`, `- ${t.before}: ${JSON.stringify(u.before ?? null)}`, `- ${t.after}: ${JSON.stringify(u.after ?? null)}`);
  return lines;
}

function textOf(p: Proposal, it: ProposalIntent, link: ShareLink, language: string): string {
  const t = textsOf(language);
  return [`**${shortId(it.id)} · ${it.name}** (${t.status[statusOf(p, it)]})`, "", ...bodyOf(p, it, language), "", `[${t.open}](${link.url})${link.onlyThisComputer ? ` (${t.only})` : ""}`].join("\n");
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
    return { id: it.id, name: it.name, status: it.status, text: textOf(p, it, link, language), link };
  });
}

/** The files of one built demonstration: what was drawn, and its originals, each with its side when it shows only one. */
async function filesOf(root: string, dir: string, d: Demonstration, n: number, draw?: DrawDemonstration): Promise<{ file: string; side?: "before" | "after" }[]> {
  const both = ["before", "after"] as const;
  const originals = d.kind === "screenshot" || d.kind === "recording" ? both.flatMap((side) => d[side].map((file) => ({ file, side }))) : [];
  if (!draw || d.kind === "screenshot") return originals;
  const drawn: { file: string; side?: "before" | "after" }[] = [];
  const name = `${shortId(d.intent)}-${n + 1}-${d.kind}`;
  // A recording gives one frame of each side it has; any other kind one image with both sides.
  const sides = d.kind === "recording" ? both.filter((s) => d[s].length) : [undefined];
  for (const side of sides) {
    const out = join(dir, `${name}${side ? `-${side}` : ""}.png`);
    if (await draw(n, out, side)) drawn.push({ file: relative(root, out).replace(/\\/g, "/"), ...(side ? { side } : {}) });
  }
  return [...drawn, ...originals];
}

const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Text of the proposal as Markdown: a `<P>` in it is text, not a tag; inside a code span it already is. */
const plain = (s: string) => s.replace(/(`[^`]*`)|</g, (_, code) => code ?? "&lt;");
const label = (s: string) => plain(s).replace(/[\\[\]]/g, "\\$&");

/** A proof with its result as a mark: ✅ passed, ❌ failed, ⚠️ nothing known yet, and why. */
const resultOf = (x: ProofEntry, t: (typeof TEXTS)["en-US"]) =>
  x.status === "passed" ? `✅ ${plain(x.name)}` : x.status === "pending" ? `⚠️ ${plain(x.name)} (${t.pending})` : x.verdict === "not-run" ? `⚠️ ${plain(x.name)} (${t.notRun})` : `❌ ${plain(x.name)}`;

/** Writes the proposal's one document into `.lastro/share/<P>/`, over the previous one. */
async function writeDocument(ws: Workspace, p: Proposal, base: ShareLink, draw?: DrawDemonstration, why: () => string | undefined = () => undefined): Promise<ShareDocument> {
  const root = dirname(resolve(ws.dir));
  const dir = ws.file("share", p.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const language = ws.language().texts;
  const t = textsOf(language);
  const files: string[] = [];
  const intents: string[] = [];
  const demos = ws.demonstrationSet(p).demonstrations;
  for (const it of p.intents) {
    intents.push("", `### [${label(`${shortId(it.id)} · ${it.name}`)}](${shareLink(base, p, it).url})`, "", `**${t.status[statusOf(p, it)]}**`, "", ...bodyOf(p, it, language).map(plain));
    for (const [n, d] of demos.entries()) {
      if (d.intent !== it.id || d.status !== "built") continue;
      intents.push("", "<details>", `<summary>${html(d.title)}</summary>`);
      const shown = await filesOf(root, dir, d, n, draw);
      if (!shown.length) intents.push("", `${t.noImages}.`);
      for (const { file, side } of shown) {
        files.push(file);
        const name = side ? `${t[side]}: ${d.title}` : d.title;
        const video = d.kind === "recording" && !file.endsWith(".png");
        const to = encodeURI(relative(dir, join(root, file)).replace(/\\/g, "/"));
        intents.push("", `${video ? "" : "!"}[${label(video ? `${name} (${t.video})` : name)}](${to})`);
      }
      intents.push("", "</details>");
    }
    const proofs = p.proofs.filter((x) => x.intent === it.id);
    if (proofs.length) intents.push("", `**${t.proofs}**`, "", ...proofs.map((x) => `- ${resultOf(x, t)}`));
  }
  const stage = proposalStage(p);
  const kept = p.intents.filter((i) => i.status !== "rejected");
  const note = why();
  const open = p.decisions.filter((d) => d.chosen === undefined);
  const lines = [
    `# ${plain(p.name)}`,
    "",
    `[${t.open}](${shareLink(base, p).url})`,
    ...(base.onlyThisComputer ? ["", `> ${t.allOnly}`] : []),
    "",
    `**${t.situation}:** ${[t.stages[stage.stage], ...(stage.closed ? [t.closed] : []), t.approvedOf(kept.filter((i) => i.status !== "proposed").length, kept.length), p.proofs.length ? t.passedOf(p.proofs.filter((x) => x.status === "passed").length, p.proofs.length) : t.noProofs].join(" · ")}`,
    ...(p.description ? ["", plain(p.description)] : []),
    ...(note ? ["", `> ${t.noImages}: ${plain(note)}`] : []),
    ...(open.length ? ["", `## ${t.decisions}`] : []),
    ...open.flatMap((d) => ["", `### ${d.id} · ${plain(d.name)}`, "", plain(d.question), "", ...d.options.map((o, k) => `- ${plain(o.label)}${k === d.recommended ? ` (${t.recommended})` : ""}${o.consequence ? `: ${plain(o.consequence)}` : ""}`)]),
    "",
    `## ${t.intents}`,
    ...intents,
  ];
  const document = join(dir, "proposal.md");
  writeFileSync(document, `${lines.join("\n")}\n`);
  return { document: relative(root, document).replace(/\\/g, "/"), files, ...(note ? { note: `${t.noImages}: ${note}` } : {}) };
}

/** The proposal's document with its drawn images, or saying why any is missing. Without `open` no browser was found. */
export async function shareDocument(ws: Workspace, p: Proposal, base: ShareLink, open?: () => Promise<Drawer>): Promise<ShareDocument> {
  const t = textsOf(ws.language().texts);
  if (!open) return writeDocument(ws, p, base, undefined, () => t.noBrowser);
  let missed = 0;
  let drawer: Drawer | undefined;
  try {
    const { draw } = (drawer = await open());
    const counted: DrawDemonstration = async (n, out, side) => {
      const ok = await draw(n, out, side);
      if (!ok) missed++;
      return ok;
    };
    return await writeDocument(ws, p, base, counted, () => (missed ? t.missed(missed) : undefined));
  } catch (e) {
    return writeDocument(ws, p, base, undefined, () => (e as Error).message);
  } finally {
    await drawer?.close();
  }
}

/** The proposal with the address its document was published at: the next versions go there. */
export function recordDocument(p: Proposal, url: string): Proposal {
  let to: URL | undefined;
  try {
    to = new URL(url);
  } catch {
    // refused below
  }
  if (!to || !/^https?:$/.test(to.protocol)) throw new ProposalError([`not an http(s) address: ${url}`]);
  return { ...p, document: { url: to.href } };
}
