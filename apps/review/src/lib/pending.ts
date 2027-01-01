/** What a proposal still waits for, as plain rules. No imports, so Lastro's proofs load it as it is. */

/** A tab's count: how many of its items wait for the reader, else how many it holds. */
export const tabBadge = (waiting: number, total: number): { kind: "waiting" | "total"; n: number } => (waiting > 0 ? { kind: "waiting", n: waiting } : { kind: "total", n: total });

/** The strip on top of Changes shows from the review to the approval; once the proofs are derived, the implementation has started. */
export const stripShown = (status: string) => ["open", "changes-requested", "approved"].includes(status);

export type PendingItem = { id: "intents" | "decisions" | "threads" | "stale"; n: number; to?: string };

/** What the implementation waits for, each item that is missing with the address that settles it. */
export function pendingItems(page: string, waits: { intents: string[]; decisions: string[]; threads: string[]; stale: string[] }): PendingItem[] {
  const item = (id: PendingItem["id"], address: (first: string) => string): PendingItem => ({ id, n: waits[id].length, ...(waits[id].length ? { to: `${page}/${address(waits[id][0]!)}` } : {}) });
  return [item("intents", (i) => `features/${i}`), item("decisions", (d) => `decisions/${d}`), item("threads", () => "conversation"), item("stale", (f) => `features/${f}`)];
}
