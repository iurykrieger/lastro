// The Rust prover (WASM) for the subjects that cross-check with it, and the subject that proves how it loads (#90).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as Lastro from "../dist/src/index.js";

export const WASM = fileURLToPath(new URL("../wasm/lastro_core.wasm", import.meta.url));

/** The Rust prover, or an error that says it is not built and how to build it (never a bare ENOENT). */
export async function loadRustProverWasm(path = WASM) {
  if (!existsSync(path)) throw new Error(Lastro.RUST_PROVER_MISSING);
  return Lastro.loadRustProver(readFileSync(path));
}

// I-04: without the file the loader fails with the warning's sentence, and a proof whose subject needs it is not run.
export async function wasmLoader({ file }) {
  const path = file === "present" ? WASM : fileURLToPath(new URL("../wasm/missing.wasm", import.meta.url));
  let loads = false;
  let message = "";
  try {
    loads = typeof (await loadRustProverWasm(path)).prove === "function";
  } catch (e) {
    message = e.message;
  }
  const model = { name: "toy", inputs: { x: { type: "int", min: 0, max: 2 } }, outputs: { y: { type: "int", min: 0, max: 2 } } };
  const proof = { id: "P-y.F-toy", slug: "y", name: "y", description: "y is x.", intent: "P-000.I-01", feature: "F-toy", model: "toy", subject: "toy", check: { kind: "clause", ensures: { op: "eq", args: [{ var: "out.y" }, { var: "in.x" }] }, assumptions: [] }, status: "pending" };
  const subject = async ({ x }) => (await loadRustProverWasm(path), { y: x });
  const { outcomes } = await Lastro.runProofs([{ proof, role: "proposal" }], { models: { toy: model }, subjects: { toy: subject } });
  return {
    loads,
    namesFix: message === Lastro.RUST_PROVER_MISSING && (outcomes[0].note ?? "").includes("npm run wasm"),
    enoent: /ENOENT/.test(message) || /ENOENT/.test(outcomes[0].note ?? ""),
    notRun: outcomes[0].verdict === "not-run",
  };
}
