// The chat review of an intent that affects several features (P-one-intent-per-decision, I-07): the real renderReview
// from scripts/lib.mjs. The model is in docs/models/M-od_chat.json.
import { renderReview } from "../scripts/lib.mjs";

const TEXT = "Shipping costs 15.";

export function chat({ features }) {
  const effects = Array.from({ length: features }, (_, k) => ({ change: "modify", feature: `F-f${k + 1}`, replaces: [], sentence: { before: `Old ${k + 1}.`, after: `New ${k + 1}.` } }));
  const [first, ...also] = effects;
  const intent = { id: "P-x.I-01", description: TEXT, status: "proposed", approvals: [], source: { quote: "q" }, ...first, ...(also.length ? { also } : {}) };
  const md = renderReview({
    proposal: { id: "P-x", name: "X", status: "open", policy: { approvals: 1 }, decisions: [], threads: [], intents: [intent], features: effects.map((a) => ({ feature: a.feature, slug: a.feature.slice(2), change: "modify", name: a.feature, intents: [intent.id] })) },
    features: [],
  });
  const lines = md.split("\n");
  return {
    listed: lines.filter((l) => l.includes(TEXT)).length,
    features: effects.filter((a) => lines.filter((l) => l.startsWith(`  - ${a.feature} `)).length === 1).length,
    sentences: effects.filter((a) => lines.some((l) => l.startsWith(`  - ${a.feature} `) && l.includes(a.sentence.before) && l.endsWith(a.sentence.after))).length,
  };
}
