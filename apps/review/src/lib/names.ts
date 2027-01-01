// What a page's address names. A slug, an id (P12) and the old prefixed forms (P-<slug>, F-<slug>, I-01) open the same
// page; the app's own links use slugs.
import { itemOf, type Feature, type ProofEntry, type Proposal, type ProposalIntent } from "@lastro/sdk";

export function named<T extends { id?: string; slug: string }>(items: T[], kind: "proposal" | "feature" | "proof", text: string | undefined): T | undefined {
  if (!text) return undefined;
  const slug = itemOf(items.map(({ id, slug }) => ({ ...(id ? { id } : {}), slug })), kind, text)?.slug;
  return items.find((x) => x.slug === slug);
}

const INTENT = /^(?:.+\.)?I-?0*(\d+)$/i;

/** The intent an address names: `I1`, `<proposal>.I1`, or the old `I-01`. */
export function intentIn(p: Proposal, text: string | undefined): ProposalIntent | undefined {
  const n = INTENT.exec(text ?? "")?.[1];
  return n ? p.intents.find((i) => i.id.endsWith(`.I${n}`)) : undefined;
}

export interface Opened {
  proposal?: Proposal;
  feature?: Feature;
  /** The feature a proposal changes, by slug. */
  change?: string;
  intent?: ProposalIntent;
  /** A decision's id: `D1`. */
  decision?: string;
  proof?: ProofEntry;
}

/** What an address opens. Before the tabs of today, a proposal's feature and intent came in its query. */
export function opened(path: string[], query: URLSearchParams, proposals: Proposal[], features: Feature[]): Opened {
  if (path[0] === "features") return { feature: named(features, "feature", path[1]) };
  const p = path[0] === "proposals" ? named(proposals, "proposal", path[1]) : undefined;
  if (!p) return {};
  if (path[2] === "proofs") {
    const intent = intentIn(p, path[3]);
    return { proposal: p, intent, proof: named(p.proofs.filter((x) => x.intent === intent?.id), "proof", path[4]) };
  }
  if (path[2] === "decisions") {
    const n = /^(?:.+\.)?D-?0*(\d+)$/i.exec(path[3] ?? "")?.[1];
    return { proposal: p, ...(n ? { decision: `D${n}` } : {}) };
  }
  // An intent alone (features/I1) also works, as old links and the palette give.
  const alone = INTENT.test(path[3] ?? "");
  const change = alone ? undefined : (path[3] ?? query.get("feature") ?? undefined);
  const slugs = p.features.map((c) => ({ id: features.find((f) => f.slug === c.feature)?.id, slug: c.feature }));
  return { proposal: p, change: named(slugs, "feature", change)?.slug ?? change, intent: intentIn(p, alone ? path[3] : (path[4] ?? query.get("intent") ?? undefined)) };
}
