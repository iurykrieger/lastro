/**
 * A review given in the chat (P-review-from-the-chat): the reviewer's exact phrase, kept beside the action it recorded.
 * A phrase counts only when it cites what the action is about, or when it says it approves everything. Nothing here
 * proves who wrote the phrase. Kept outside the reviewed core, so it never changes the proposal's hash.
 *
 * The Go and .NET SDKs read a phrase with the same words and the same rules.
 */
import { ProposalError, type Proposal } from "./proposal.js";

export interface ChatAnswer {
  by: string;
  /** The review action, as `lastro review` names it: approve, approve-all, amend, reject, answer... */
  action: string;
  /** What it was about: intent ids, or a decision's, a thread's or an unexpected change's. */
  on: string[];
  /** The reviewer's words, exactly as given. */
  phrase: string;
  at: string;
}

/** The words of a text in lower case: runs of letters and digits. */
export const wordsOf = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The words that may stand before a number to cite an intent, a decision, a thread or an unexpected change. */
const LABELS: Record<string, string[]> = { I: ["i", "intent", "intents"], D: ["d", "decision", "decisão", "decisao"], T: ["t", "thread"], U: ["u"] };
const ALL = ["tudo", "todas", "todos", "all", "everything"];
/** A phrase with one of these is not a plain "approve everything": the reviewer names what they approve. */
const LIMITS = ["não", "nao", "not", "don", "dont", "nem", "sem", "menos", "exceto", "salvo", "mas", "except", "but", "unless", "without"];

/** The words of a phrase, where "aprova a 2" cites I-02. ponytail: only the number right after the verb; "e a 3" needs its id. */
const phraseWords = (s: string) => wordsOf(s.replace(/\b((?:aprov|approv|rejeit|reject)[a-z]* +a +)([0-9]+)\b/gi, "$1I-$2"));

/** Whether the words cite the id's letter and number: "I-03", "i3", "intent 3". */
function citesNumber(words: string[], letter: string, n: number): boolean {
  return words.some((w, k) => (LABELS[letter]!.includes(w) && /^\d+$/.test(words[k + 1] ?? "") && Number(words[k + 1]) === n) || (w[0] === letter.toLowerCase() && /^\d+$/.test(w.slice(1)) && Number(w.slice(1)) === n));
}

/** Whether the words cite any id at all. */
const citesAny = (words: string[]) => words.some((w, k) => /^[idtu]\d+$/.test(w) || (Object.values(LABELS).some((l) => l.includes(w)) && /^\d+$/.test(words[k + 1] ?? "")));

/** Whether the phrase says, with no reservation and naming no id, that it approves everything. */
export function approvesEverything(phrase: string): boolean {
  const w = phraseWords(phrase);
  if (citesAny(w) || w.some((x) => LIMITS.includes(x))) return false;
  const approve = (x?: string) => !!x && (x.startsWith("aprov") || x.startsWith("approv"));
  if (!w.some(approve)) return false;
  // "all intents approved", "aprovo tudo", or the plural alone: "intents aprovados".
  return w.some((x) => ALL.includes(x)) || w.some((x, k) => x === "intents" && (approve(w[k + 1]) || approve(w[k - 1]) || approve(w[k - 2])));
}

/** Whether the phrase cites this item of the proposal, by its id or by its whole name (two words or more). */
export function citesItem(p: Proposal, phrase: string, ref: string): boolean {
  const w = phraseWords(phrase);
  const it = p.intents.find((i) => i.id === ref || i.id === `${p.id}.${ref}` || i.slug === ref);
  const d = p.decisions.find((x) => x.id === ref || x.slug === ref);
  const c = p.features.find((x) => x.feature === ref || x.slug === ref);
  const id = (it?.id ?? d?.id ?? ref).match(/(?:^|\.)([IDTU])-?(\d+)$/);
  if (id && citesNumber(w, id[1]!, Number(id[2]))) return true;
  const name = wordsOf(it?.name ?? d?.name ?? c?.name ?? "");
  return name.length > 1 && w.some((_, k) => name.every((x, j) => w[k + j] === x));
}

/**
 * The proposal `p`, just reviewed with `action`, with the phrase that asked for it. `targets` are the action's
 * arguments naming what it reviews (approve: every intent; the others: the first one). A phrase that does not cite
 * them is refused.
 */
export function recordChatAnswer(p: Proposal, a: { by: string; action: string; targets: string[]; phrase: string; at: string }): Proposal {
  const all = approvesEverything(a.phrase);
  const full = (ref: string) => (p.intents.find((i) => i.id === ref || i.id === `${p.id}.${ref}` || i.slug === ref) ?? p.decisions.find((x) => x.id === ref || x.slug === ref))?.id ?? ref;
  const on = a.action === "approve-all" ? p.intents.filter((i) => i.status !== "rejected").map((i) => i.id) : a.targets.map(full);
  const uncited = a.action === "approve-all" ? (all ? [] : ["every intent"]) : a.action === "approve" && all ? [] : on.filter((x) => !citesItem(p, a.phrase, x));
  if (!on.length || uncited.length)
    throw new ProposalError([`the phrase does not cite ${uncited.join(", ") || "anything"}: an answer in the chat counts only when it cites the intent or the decision, or says that it approves everything`]);
  return { ...p, chatAnswers: [...(p.chatAnswers ?? []), { by: a.by, action: a.action, on, phrase: a.phrase, at: a.at }] };
}

/** The answers a re-extraction keeps: each on the items that kept their review, under their new ids (`moved`). */
export function carryChatAnswers(answers: ChatAnswer[] | undefined, moved: Map<string, string>): ChatAnswer[] {
  return (answers ?? []).flatMap((a) => {
    const on = a.on.flatMap((x) => (/^T\d+$/.test(x) ? [x] : moved.has(x) ? [moved.get(x)!] : []));
    return on.length ? [{ ...a, on }] : [];
  });
}
