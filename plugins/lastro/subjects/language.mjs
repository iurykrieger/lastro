// The plugin's labels in the project's language (P-013 I-04) as a subject Lastro can prove: the real renderLine,
// renderBoard and renderReview from scripts/lib.mjs, on a throwaway workspace with one proposal waiting for review.
// The model is in .lastro/models/language_labels.json.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorkspace, renderBoard, renderLine, renderReview, snapshot } from "../scripts/lib.mjs";

const PROPOSAL = {
  lastro: "proposal/v1", id: "P-001", slug: "echo", name: "Echo", description: "The code echoes its input.", status: "open", submittedBy: "ana",
  prose: "Return the input unchanged.", baseline: "sha256:0",
  intents: [{ id: "P-001.I-01", slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", useCase: "UC-001", provability: "formal", source: { quote: "Return the input unchanged.", start: 0, end: 27 }, replaces: [], status: "proposed", approvals: [] }],
  useCases: [{ useCase: "UC-001", slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged.", intents: ["P-001.I-01"] }],
  decisions: [{ id: "D1", slug: "which", name: "Which", origin: "extraction", question: "Which one?", options: [{ label: "a", consequence: "a" }, { label: "b", consequence: "b" }], recommended: 0, intents: [] }],
  threads: [], notPromised: [], policy: { approvals: 1, submitterCanApprove: true }, proofs: [], supersedes: [],
};
const CLI = fileURLToPath(new URL("../../../sdks/typescript/dist/src/cli.js", import.meta.url));
const PORTUGUESE = { line: "revisão 0/1 intents aprovados", board: "esperando a revisão do usuário", review: "para revisão:" };
const ENGLISH = { line: "review 0/1 intents approved", board: "waiting for the user's review", review: "for review:" };

export function languageLabels({ language, surface }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-labels-"));
  try {
    const dir = join(root, ".lastro");
    mkdirSync(join(dir, "proposals"), { recursive: true });
    writeFileSync(join(dir, "plugin.json"), JSON.stringify({ enabled: true, cli: `node "${CLI}"` }));
    writeFileSync(join(dir, "config.json"), JSON.stringify({ models: {}, subjects: {}, review: { approvals: 1, submitterCanApprove: true }, ...(language === "none" ? {} : { language }) }));
    writeFileSync(join(dir, "proposals", "P-001-echo.json"), JSON.stringify(PROPOSAL));
    const s = snapshot(loadWorkspace(root));
    const text = surface === "line" ? renderLine(s) : surface === "board" ? renderBoard(s) : renderReview(s);
    return { portuguese: text.includes(PORTUGUESE[surface]), english: text.includes(ENGLISH[surface]), ids: text.includes("P-001") };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
