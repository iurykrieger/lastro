/**
 * The summary of a proposal: the problem it solves, what changed (its intents, each with the proofs that hold it) and
 * whether it was proved. The review app draws `summarizeProposal`; `renderProposalSummary` is the same as Markdown, for
 * a pull request. The Go and .NET SDKs write the same text, checked by test/summary.fixture.json.
 */
import { resolveLanguage, type ShippedLanguage } from "./language.js";
import type { Feature, Proposal, ProofOutcome } from "./proposal.js";
import type { BeyondProofReason } from "./types.js";

/** proved: in every case; sampled: passed on examples or samples; beyond: cannot be proved; failed; not-run. */
export type SummaryMark = "proved" | "sampled" | "beyond" | "failed" | "not-run";
export type SummaryStatus = "proved" | "partial" | "failed" | "unproved";

export interface SummaryProof {
  id: string;
  name: string;
  mark: SummaryMark;
  /** The case that broke a failed proof. */
  counterexample?: ProofOutcome["counterexample"];
  /** Why a proof failed (when it has no counterexample), did not run, or was waived. */
  reason?: string;
  waivedBy?: string;
}

export interface SummaryIntent {
  id: string;
  name: string;
  /** The worst of its proofs' marks. Absent before the first proof run. */
  mark?: SummaryMark;
  /** Every proof of the intent; empty before the first proof run. */
  proofs: SummaryProof[];
  /** The proofs a list shows: the first three, and every one that is not proved. */
  shown: SummaryProof[];
  /** How many proofs `shown` leaves out. */
  more: number;
  /** An intent with no proof: why, and who signed it off. */
  beyond?: { reason: BeyondProofReason | "no-proof"; signedBy: string[] };
}

export interface ProposalSummary {
  name: string;
  problem?: string;
  /** Whether the proofs ran at least once. */
  ran: boolean;
  status: SummaryStatus;
  /** The intents, without the rejected ones. */
  intents: SummaryIntent[];
  /** Other changes' proofs that broke, did not run here or were waived. */
  regressions: SummaryProof[];
  /** The two provers gave different verdicts, so nothing counts as proved. */
  enginesDisagree?: boolean;
}

/** How many proofs of an intent a list shows before "and n more". */
const SHOWN = 3;
/** The longest note or counterexample value the text carries, in characters. */
const LONGEST = 160;
/** From worst to best. */
const WORST: SummaryMark[] = ["failed", "not-run", "sampled", "beyond", "proved"];

function markOf(o: ProofOutcome | undefined): SummaryMark {
  if (!o || o.verdict === "not-run") return "not-run";
  if (o.verdict === "proved") return "proved";
  return o.verdict === "evidenced" ? "sampled" : "failed";
}

function proofOf(id: string, name: string, o: ProofOutcome | undefined, p: Proposal): SummaryProof {
  const mark = markOf(o);
  const waiver = mark === "not-run" ? p.waivers?.find((w) => w.proof === id) : undefined;
  const reason = waiver ? waiver.reason : mark === "not-run" || (mark === "failed" && !o!.counterexample) ? o?.note : undefined;
  return {
    id,
    name,
    mark,
    ...(mark === "failed" && o!.counterexample ? { counterexample: o!.counterexample } : {}),
    ...(reason ? { reason } : {}),
    ...(waiver ? { waivedBy: waiver.by } : {}),
  };
}

function statusOf(marks: SummaryMark[], others: SummaryProof[], p: Proposal): SummaryStatus {
  const run = p.lastRun;
  if (!run) return "unproved";
  if (marks.includes("failed") || others.some((x) => x.mark === "failed") || run.enginesAgree === false) return "failed";
  if (marks.length && marks.every((m) => m === "proved") && !others.length) return "proved";
  return marks.includes("proved") || marks.includes("sampled") ? "partial" : "unproved";
}

/** What the summary says, as data. `features` gives other changes' proofs their names. */
export function summarizeProposal(p: Proposal, features: Feature[]): ProposalSummary {
  const run = p.lastRun;
  const outcome = new Map((run?.outcomes ?? []).map((o) => [o.proof, o]));
  const marks: SummaryMark[] = [];
  const intents = p.intents
    .filter((i) => i.status !== "rejected")
    .map((i): SummaryIntent => {
      if (!run) return { id: i.id, name: i.name, proofs: [], shown: [], more: 0 };
      const proofs = p.proofs.filter((x) => x.intent === i.id).map((x) => proofOf(x.id, x.name, outcome.get(x.id), p));
      if (!proofs.length) {
        marks.push("beyond");
        const signedBy = (p.signoffs ?? []).filter((s) => s.intent === i.id && s.verdict === "signed-off").map((s) => s.by);
        return { id: i.id, name: i.name, mark: "beyond", proofs, shown: [], more: 0, beyond: { reason: i.beyondProofReason ?? (i.provability === "beyond-proof" ? "unstated" : "no-proof"), signedBy } };
      }
      marks.push(...proofs.map((x) => x.mark));
      const shown = proofs.filter((x, k) => k < SHOWN || x.mark !== "proved");
      return { id: i.id, name: i.name, mark: WORST.find((m) => proofs.some((x) => x.mark === m))!, proofs, shown, more: proofs.length - shown.length };
    });
  const names = new Map(features.flatMap((f) => f.proofs.map((x) => [x.id, x.name] as const)));
  const others = (run?.outcomes ?? []).filter((o) => o.role === "regression" && !o.passed).map((o) => proofOf(o.proof, names.get(o.proof) ?? o.proof, o, p));
  return {
    name: p.name,
    ...(p.problem ? { problem: p.problem.text } : {}),
    ran: !!run,
    status: statusOf(marks, others, p),
    intents,
    regressions: others,
    ...(run?.enginesAgree === false ? { enginesDisagree: true } : {}),
  };
}

const MARK: Record<SummaryMark, string> = { proved: "✅", sampled: "🟡", beyond: "⚪", failed: "❌", "not-run": "⏳" };

interface Texts {
  problem: string;
  changed: string;
  changes: string;
  others: string;
  more: string;
  waived: string;
  signedOff: string;
  enginesDisagree: string;
  status: Record<SummaryStatus, string>;
  beyond: Record<BeyondProofReason | "no-proof", string>;
}

/** The summary's fixed texts in the shipped languages. The Go and .NET SDKs carry the same table. */
export const SUMMARY_TEXTS: Record<ShippedLanguage, Texts> = {
  "en-US": {
    problem: "Problem",
    changed: "What changed",
    changes: "What changes",
    others: "Other changes' proofs",
    more: "and {n} more",
    waived: "waived by {who}",
    signedOff: "signed off by {who}",
    enginesDisagree: "The two provers disagree",
    status: { proved: "✅ Proved", partial: "🟡 Partly proved", failed: "❌ Failed", unproved: "⏳ Not proved" },
    beyond: {
      "external-code": "cannot be proved: it depends on external code",
      "world-facts": "cannot be proved: it depends on facts outside the program",
      "termination-timing": "cannot be proved: it is about termination or timing",
      "human-judgment": "cannot be proved: it needs a person's judgment",
      unstated: "cannot be proved",
      "no-proof": "has no proof yet",
    },
  },
  "pt-BR": {
    problem: "Problema",
    changed: "O que mudou",
    changes: "O que muda",
    others: "Provas de outras mudanças",
    more: "e mais {n}",
    waived: "dispensada por {who}",
    signedOff: "aceito por {who}",
    enginesDisagree: "Os dois provadores discordam",
    status: { proved: "✅ Provado", partial: "🟡 Provado em parte", failed: "❌ Falhou", unproved: "⏳ Não provado" },
    beyond: {
      "external-code": "não dá para provar: depende de código externo",
      "world-facts": "não dá para provar: depende de fatos fora do programa",
      "termination-timing": "não dá para provar: trata de término ou de tempo",
      "human-judgment": "não dá para provar: depende do julgamento de uma pessoa",
      unstated: "não dá para provar",
      "no-proof": "ainda não tem prova",
    },
  },
};

/** One line of Markdown: spaces joined, and `*` and `<` escaped outside code spans. */
function line(s: string): string {
  const text = s.replace(/[ \t\r\n]+/g, " ").replace(/^ | $/g, "");
  let out = "";
  let code = false;
  for (let k = 0; k < text.length; k++) {
    const ch = text[k]!;
    if (ch === "`" && (code || text.indexOf("`", k + 1) >= 0)) code = !code;
    out += !code && (ch === "*" || ch === "<") ? `\\${ch}` : ch;
  }
  return out;
}

/** A long note or value is cut, so that one proof never takes over the text. */
function cut(s: string): string {
  const chars = [...s];
  return chars.length > LONGEST ? `${chars.slice(0, LONGEST).join("")}…` : s;
}

/** A code span that holds any text: its fence is longer than every run of backticks inside. */
function code(s: string): string {
  const longest = Math.max(0, ...(s.match(/`+/g) ?? []).map((x) => x.length));
  const fence = "`".repeat(longest + 1);
  return longest ? `${fence} ${s} ${fence}` : `\`${s}\``;
}

function proofLine(x: SummaryProof, t: Texts): string {
  const why = [
    ...(x.counterexample ? [`${code(cut(JSON.stringify(x.counterexample.input)))} → ${code(cut(JSON.stringify(x.counterexample.output)))}`] : []),
    ...(x.waivedBy ? [t.waived.replace("{who}", () => line(x.waivedBy!))] : []),
    ...(x.reason ? [line(cut(x.reason))] : []),
  ];
  return `- ${MARK[x.mark]} ${[line(x.name), ...why].join(": ")}`;
}

/** The summary as Markdown, in the project's language (en-US for a language Lastro does not ship). */
export function renderProposalSummary(p: Proposal, features: Feature[], language?: string | null): string {
  const s = summarizeProposal(p, features);
  const t = SUMMARY_TEXTS[resolveLanguage(language).texts];
  const L = [`# ${line(s.name)}`, t.status[s.status], ""];
  if (s.problem) L.push(`## ${t.problem}`, line(s.problem), "");
  L.push(`## ${s.ran ? t.changed : t.changes}`);
  for (const i of s.intents) {
    L.push(`**${line(i.name)}**`);
    if (i.beyond) L.push(`- ${MARK.beyond} ${[t.beyond[i.beyond.reason], ...(i.beyond.signedBy.length ? [t.signedOff.replace("{who}", () => i.beyond!.signedBy.map(line).join(", "))] : [])].join("; ")}`);
    L.push(...i.shown.map((x) => proofLine(x, t)));
    if (i.more) L.push(`- ${t.more.replace("{n}", String(i.more))}`);
    L.push("");
  }
  if (s.regressions.length) L.push(`**${t.others}**`, ...s.regressions.map((x) => proofLine(x, t)), "");
  if (s.enginesDisagree) L.push(`${MARK.failed} ${t.enginesDisagree}`, "");
  return L.join("\n");
}
