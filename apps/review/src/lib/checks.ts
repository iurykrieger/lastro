import type { Proposal } from "@lastro/sdk";
import { pendingItems, type PendingItem } from "@/lib/pending";
import { counts, settled, shortId, waitsFor } from "@/lib/review";
import { plural, t } from "@/lib/i18n";

/** What the review needs before the implementation, in words; the intent the reviewer still owes comes first. */
export function reviewChecks(p: Proposal, reviewer: string) {
  const unsettled = p.intents.filter((i) => !settled(p, i));
  const intents = [...unsettled.filter((i) => waitsFor(p, i, reviewer)), ...unsettled.filter((i) => !waitsFor(p, i, reviewer))];
  const items = pendingItems(`proposals/${p.slug}`, {
    intents: intents.map((i) => `${i.feature}/${shortId(i.id)}`),
    decisions: p.decisions.filter((d) => d.chosen === undefined).map((d) => d.id),
    threads: p.threads.filter((x) => !x.resolved).map((x) => x.id),
    stale: p.features.filter((f) => f.stale && f.intents.some((i) => p.intents.find((x) => x.id === i)?.status !== "rejected")).map((f) => f.feature),
  });
  const words: Record<PendingItem["id"], (n: number) => string> = {
    intents: () => t("{settled} of {total} intents settled", { settled: counts(p).settled, total: p.intents.length }),
    decisions: (n) => (n ? plural(n, "{n} decision to answer", "{n} decisions to answer") : t("Every decision answered")),
    threads: (n) => (n ? plural(n, "{n} open thread", "{n} open threads") : t("No open threads")),
    stale: (n) => (n ? plural(n, "{n} feature with a stale after", "{n} features with a stale after") : t("Every after is current")),
  };
  return items.map((i) => ({ ...i, ok: !i.to, text: words[i.id](i.n) }));
}
