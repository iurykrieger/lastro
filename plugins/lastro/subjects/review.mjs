// The plugin's Markdown review (P-011.I-05, I-06) as a subject Lastro can prove: the real renderReview from
// scripts/lib.mjs, on a proposal whose intent came back to review after an approval.
import { renderReview } from "../scripts/lib.mjs";

export function cameBack({ textChanged, moved }) {
  const approved = "Every other order pays 15.";
  const intent = {
    id: "P-001.I-01", description: textChanged ? "Every other order pays 15 at checkout." : approved, useCase: "UC-002", status: "proposed", approvals: [],
    source: { quote: "q" }, replaces: [], previous: { description: approved, useCase: moved ? "charge-fees" : "charge-shipping", approvals: ["ana"] },
  };
  const s = {
    proposal: { id: "P-001", name: "Shipping", status: "open", policy: { approvals: 1 }, decisions: [], threads: [], intents: [intent], useCases: [{ useCase: "UC-002", slug: "charge-shipping", change: "add", name: "Charge shipping", intents: [intent.id] }] },
    useCases: [],
  };
  const md = renderReview(s);
  return {
    showsDiff: md.includes("came back because its text changed since ana approved it") && md.includes("~~15.~~") && md.includes("**15 at checkout.**"),
    saysMoved: md.includes("came back only because it moved from use case `charge-fees` to `charge-shipping`"),
  };
}
