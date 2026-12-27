/**
 * A proposal's versioned text, docs/proposals/P-<slug>.md: the prose as written, then a generated part with its
 * intents and, once applied, the ids of the features it changed and the proofs it produced. The proposal never copies
 * a feature: the features and their proofs live only in their folders.
 */
import { affectsOf, appliedWithLines, type Proposal } from "./proposal.js";

/** The line that starts the generated part. Everything above it is the prose. */
export const GENERATED_MARK = "<!-- lastro: generated below from the proposal; edit the prose above -->";

/** The prose of a proposal's Markdown: the text above the generated part. */
export function proseOf(md: string): string {
  const at = md.indexOf(GENERATED_MARK);
  return (at < 0 ? md : md.slice(0, at)).trim();
}

/** The short id of an intent inside its proposal (`P-x.I-01` -> `I-01`). */
const shortId = (id: string) => id.slice(id.lastIndexOf(".") + 1);

/** The Markdown kept for a proposal: its prose, its intents and, once applied, what it changed (by id). */
export function proposalMarkdown(p: Proposal): string {
  const lines = [p.prose.trim(), "", GENERATED_MARK, "", "## Intents", ""];
  for (const i of p.intents) lines.push(`- **${shortId(i.id)}** ${affectsOf(i).map((a) => `${a.change} \`${a.feature}\``).join(", ")} (${i.status}): ${i.description}`);
  if (p.status === "applied") {
    lines.push("", "## Applied", "");
    for (const c of p.features) lines.push(`- ${c.change} \`${c.feature}\``);
    const proofs = p.proofs.filter((x) => x.status === "passed").map((x) => x.id);
    if (proofs.length) lines.push("", "Proofs:", "", ...proofs.map((id) => `- \`${id}\``));
    if (p.supersedes.length) lines.push("", "Replaced:", "", ...p.supersedes.map((id) => `- \`${id}\``));
    if (p.appliedWith) lines.push("", ...appliedWithLines(p.appliedWith));
  }
  return lines.join("\n") + "\n";
}
