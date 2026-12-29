/**
 * A review given in the chat (P-review-from-the-chat): the reviewer's exact phrase, kept beside the action it recorded.
 * A phrase counts only when it cites what the action is about, or when it says it approves everything. Nothing here
 * proves who wrote the phrase. Kept outside the reviewed core, so it never changes the proposal's hash.
 *
 * The Go and .NET SDKs read a phrase with the same words and the same rules.
 */
import { call } from "./engine.js";
import { type Proposal } from "./proposal.js";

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

/** Whether the phrase says, with no reservation and naming no id, that it approves everything. */
export function approvesEverything(phrase: string): boolean {
  return call("approvesEverything", phrase);
}

/** Whether the phrase cites this item of the proposal, by its id or by its whole name (two words or more). */
export function citesItem(p: Proposal, phrase: string, ref: string): boolean {
  return call("citesItem", p, phrase, ref);
}

/**
 * The proposal `p`, just reviewed with `action`, with the phrase that asked for it. `targets` are the action's
 * arguments naming what it reviews (approve: every intent; the others: the first one). A phrase that does not cite
 * them is refused.
 */
export function recordChatAnswer(p: Proposal, a: { by: string; action: string; targets: string[]; phrase: string; at: string }): Proposal {
  return call("recordChatAnswer", p, a);
}

/** The answers a re-extraction keeps: each on the items that kept their review, under their new ids (`moved`). */
export function carryChatAnswers(answers: ChatAnswer[] | undefined, moved: Map<string, string>): ChatAnswer[] {
  return (answers ?? []).flatMap((a) => {
    const on = a.on.flatMap((x) => (/^T\d+$/.test(x) ? [x] : moved.has(x) ? [moved.get(x)!] : []));
    return on.length ? [{ ...a, on }] : [];
  });
}
