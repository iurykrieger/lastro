/**
 * The Conversation tab's rules (P-conversation-like-a-pull-request): what each person did in the review, and what a
 * new extraction changed against the one before. Pure functions, so Lastro proves them (apps/review/subjects/conversation.mjs).
 */
import type { Proposal } from "@lastro/sdk";

/** What one person did in the review: the intents they approved, amended, rejected or asked changes on (ids). */
export interface PersonActions {
  name: string;
  approved: string[];
  amended: string[];
  rejected: string[];
  requested: string[];
}

/** The reviewer a review note names: Lastro writes `<note> (<reviewer>)`. */
const noteBy = (note?: string) => note?.match(/\(([^()]+)\)\s*$/)?.[1];

/**
 * The review actions grouped by person, in the order people first appear. An amended intent counts as amended for
 * its first approver (the amendment is their approval) and as approved for anyone who approved it after; a
 * rejection counts for the reviewer its note names; an open thread on an intent counts as asking for changes, unless it is a question.
 */
export function reviewActions(p: Proposal): PersonActions[] {
  const people = new Map<string, PersonActions>();
  const of = (name: string) => {
    let a = people.get(name);
    if (!a) people.set(name, (a = { name, approved: [], amended: [], rejected: [], requested: [] }));
    return a;
  };
  for (const it of p.intents) {
    if (it.status === "amended") {
      it.approvals.forEach((name, k) => (k === 0 ? of(name).amended : of(name).approved).push(it.id));
    } else if (it.status === "approved") {
      for (const name of it.approvals) of(name).approved.push(it.id);
    } else if (it.status === "rejected") {
      const by = noteBy(it.reviewNote);
      if (by) of(by).rejected.push(it.id);
    }
  }
  const intents = new Set(p.intents.map((i) => i.id));
  for (const th of p.threads) if (!th.resolved && th.type !== "question" && intents.has(th.on) && !of(th.by).requested.includes(th.on)) of(th.by).requested.push(th.on);
  return [...people.values()].filter((a) => a.approved.length + a.amended.length + a.rejected.length + a.requested.length > 0);
}

/** One intent of an extraction answer, as the timeline compares them. */
export interface ExtractedIntent {
  slug: string;
  description: string;
}

/** What a new extraction changed against the previous one: intents new to it, changed in wording, and the same. */
export function extractionDelta(previous: ExtractedIntent[], next: ExtractedIntent[]): { added: number; changed: number; same: number } {
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const before = new Map(previous.map((i) => [i.slug, norm(i.description)]));
  let added = 0;
  let changed = 0;
  let same = 0;
  for (const i of next) {
    const was = before.get(i.slug);
    if (was === undefined) added++;
    else if (was === norm(i.description)) same++;
    else changed++;
  }
  return { added, changed, same };
}

/**
 * The prose shown before Read more: up to the end of its first section (the text before the second `## ` heading),
 * and whether anything is left to show.
 */
export function firstSection(prose: string): { head: string; more: boolean } {
  const headings = [...prose.matchAll(/^## /gm)].map((m) => m.index!);
  const cut = headings.length > 1 ? headings[1]! : headings.length === 1 && headings[0]! > 0 ? headings[0]! : -1;
  if (cut <= 0) return { head: prose, more: false };
  return { head: prose.slice(0, cut).trimEnd(), more: true };
}
