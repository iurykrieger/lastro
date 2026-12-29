// The pieces every SDK takes from the Rust engine, made with the TypeScript SDK from test/pieces.fixture.json. The Go and
// .NET SDKs make the same ones in their own tests (TestPieces, PiecesTests), and the three have to come out equal.
import * as Lastro from "../dist/src/index.js";
import { readProjectConfig } from "../dist/src/workspace.js";

/** Each piece's value, or `{error}`: `{pieces, notation}`. */
export function pieces(f) {
  const out = {};
  const make = (name, run) => {
    try {
      return (out[name] = run());
    } catch (e) {
      out[name] = { error: e.message };
      return undefined;
    }
  };
  const extracted = make("proposals", () => Lastro.proposalFromExtraction({ prose: f.prose, submittedBy: "ana", features: [], policy: f.policy }, f.extraction));
  const approved = make("review", () => Lastro.reviewProposal(extracted, "bruno").approveAll().done());
  make("derivation", () => Lastro.proofsFromDerivation(Lastro.approveProposal(approved, []), [], { models: { echo: f.model }, subjects: ["echo"] }, f.derivation));
  make("hashes", () => Lastro.hashOf(f.extraction));
  make("receipts", () => Lastro.renderReceipt(f.report));
  make("config", () => readProjectConfig(f.yaml));
  make("notation", () => Lastro.renderProof(f.proof, f.model).text);
  make("instructions", () => Lastro.instructions("derive"));
  const notation = {};
  for (const [name, c] of Object.entries(f.constructs)) {
    try {
      notation[name] = Lastro.renderProof({ id: `P-${name}`, model: "lsl", check: c.check, because: [] }, c.model).text;
    } catch (e) {
      notation[name] = { error: e.message };
    }
  }
  return { pieces: out, notation };
}
/** Without the times, which are when each one was made. */
export const timeless = (v) => JSON.stringify(v, (k, x) => (k === "at" ? undefined : x));
