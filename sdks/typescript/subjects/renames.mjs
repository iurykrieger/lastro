// Feature renames (P-show-feature-renames-in-review) as subjects Lastro can prove: the real SDK (dist/, build it first
// with `npm run build -w lastro`) and the files that carry the same rule to Go, .NET, the CLI and the review app.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Lastro from "../dist/src/index.js";
import { PROPOSE_SYSTEM } from "../dist/src/llm/proposal.js";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const read = (p) => (existsSync(join(REPO, p)) ? readFileSync(join(REPO, p), "utf8") : "");
const RULE = "for a modify, the feature's current name";
const PROSE = "Change the checkout.";
const CURRENT = "Check out";
const NAMES = { same: CURRENT, padded: ` ${CURRENT} `, case: "check out", different: "Pay for the cart" };
const current = { id: "F-checkout", slug: "checkout", name: CURRENT, description: "What checkout does.", proofs: [], history: [] };

function extract(change, name) {
  const feature = change === "add" ? "new-checkout" : "checkout";
  const out = {
    name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
    intents: [{ slug: "the-change", name: "The change", description: "It changes.", change, feature, provability: "formal", beyondProofReason: "none", quote: PROSE, replaces: [] }],
    features: [{ slug: feature, change, name, after: change === "remove" ? "" : "What it does now." }],
  };
  return Lastro.proposalFromExtraction({ id: "P-001", prose: PROSE, submittedBy: "ana", features: [current], policy: { approvals: 1, submitterCanApprove: true } }, out);
}

// I-02: a modify whose answer names the feature differently keeps the previous name in renamedFrom.
export function renameTracking({ change, answerName }) {
  const c = extract(change, NAMES[answerName]).features[0];
  return { renamedFrom: "renamedFrom" in c, tookAnswerName: c.name === NAMES[answerName].trim() };
}

// I-04: rewriting or recombining an after with a new name keeps the feature's original name in renamedFrom.
export function rewriteRename({ via, newName }) {
  let r = Lastro.reviewProposal(extract("modify", CURRENT), "ana");
  if (newName === "back") r = r.rewriteAfter("F-checkout", "Renamed first.", NAMES.different);
  const name = { none: undefined, same: CURRENT, different: NAMES.different, back: CURRENT }[newName];
  const c = r.rewriteAfter("F-checkout", via === "recombine" ? "Recombined after." : "Rewritten after.", name).done().features[0];
  return { renamedFrom: "renamedFrom" in c, nameChanged: c.name !== CURRENT };
}

const GATE = "Gate an agent's code edits on reviewed intents";
// The feature's name once applied; before that, the name this proposal (kept only on this machine) gives it.
const gateRestored = () => {
  const f = read("docs/features/gate-agent-edits-on-review/F-gate-agent-edits-on-review.json");
  if (f && JSON.parse(f).name === GATE) return true;
  const p = read(".lastro/proposals/P-show-feature-renames-in-review.json");
  const c = p && JSON.parse(p).features.find((x) => x.feature === "F-gate-agent-edits-on-review");
  return c?.name === GATE;
};

// I-01, I-03, I-05, I-06: the rule reaches the prompt, Go, .NET, the CLI and the review app, and the gate's name is back.
export function renameChecks({ check }) {
  const holds = {
    "prompt-keeps-name": () => PROPOSE_SYSTEM.includes(RULE),
    "go-prompt-generated": () => read("sdks/go/prompts.go").includes(RULE),
    "dotnet-prompt-generated": () => read("sdks/dotnet/src/Lastro/ProposalPrompts.g.cs").includes(RULE),
    "go-tracks-rename": () => /RenamedFrom\s+string\s+`json:"renamedFrom,omitempty"`/.test(read("sdks/go/proposal.go")) && read("sdks/go/proposal_test.go").includes("RenamedFrom"),
    "dotnet-tracks-rename": () => read("sdks/dotnet/src/Lastro/Proposals.cs").includes("RenamedFrom") && read("sdks/dotnet/tests/Lastro.Tests/CoreTests.cs").includes("RenamedFrom"),
    "old-hash-unchanged": () => !("renamedFrom" in extract("modify", CURRENT).features[0]),
    "cli-shows-rename": () => read("sdks/typescript/src/cli.ts").includes("renamedFrom: c.renamedFrom"),
    "ui-shows-rename": () => read("apps/review/src/components/FeatureChange.tsx").includes("renamedFrom"),
    "ui-e2e-test": () => read("apps/review/e2e/review.spec.ts").includes("renamedFrom"),
    "gate-name-restored": gateRestored,
  }[check]();
  return { holds };
}
