// The plugin's Markdown review (P-011.I5, I6) as a subject Lastro can prove: the real renderReview from
// scripts/lib.mjs, on a proposal whose intent came back to review after an approval.
import { renderReview } from "../scripts/lib.mjs";

export function cameBack({ textChanged, moved }) {
  const approved = "Every other order pays 15.";
  const intent = {
    id: "p-001.I1", description: textChanged ? "Every other order pays 15 at checkout." : approved, feature: "f-002", status: "proposed", approvals: [],
    source: { quote: "q" }, replaces: [], previous: { description: approved, feature: moved ? "charge-fees" : "charge-shipping", approvals: ["ana"] },
  };
  const s = {
    proposal: { slug: "p-001", name: "Shipping", status: "open", policy: { approvals: 1 }, decisions: [], threads: [], intents: [intent], features: [{ feature: "f-002", slug: "charge-shipping", change: "add", name: "Charge shipping", intents: [intent.id] }] },
    features: [],
  };
  const md = renderReview(s);
  return {
    showsDiff: md.includes("came back because its text changed since ana approved it") && md.includes("~~15.~~") && md.includes("**15 at checkout.**"),
    saysMoved: md.includes("came back only because it moved from feature `charge-fees` to `charge-shipping`"),
  };
}
