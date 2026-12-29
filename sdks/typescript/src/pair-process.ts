/** One process of a proof run (see pairs.ts): it receives pairs of model and subject over IPC and answers with their results. */
import { readFileSync } from "node:fs";
import { loadSubject, type PairJob, type PairReply } from "./pairs.js";
import { oncePerInput, rowsOf, runProofs } from "./proposal.js";
import { loadRustProver, type RustProver } from "./rust.js";
import { commandSolver } from "./solver.js";

/** Runs of the code between two notices to the parent. */
const NOTICE_EVERY = 25;

const send = (m: PairReply) => process.send!(m);
let rust: Promise<RustProver> | undefined;

async function answer({ pair, model, subject: ref, smt, wasm }: PairJob): Promise<void> {
  const code = await loadSubject(ref);
  if (!code) throw new Error(`${ref.label} has no function export "${ref.export}"`);
  if (wasm) rust ??= loadRustProver(readFileSync(wasm));
  let runs = 0;
  const subject = oncePerInput((input) => {
    if (++runs % NOTICE_EVERY === 0) send({ ran: NOTICE_EVERY });
    return code(input);
  });
  const { outcomes, enginesAgree } = await runProofs(
    pair.proofs.map((proof) => ({ proof, role: "proposal" as const })),
    { models: { [pair.model]: model }, subjects: { [pair.subject]: subject }, ...(rust ? { rust: await rust } : {}), ...(smt ? { smt: commandSolver(smt.command, smt.timeoutMs) } : {}) },
  );
  if (runs % NOTICE_EVERY) send({ ran: runs % NOTICE_EVERY });
  send({ result: { outcomes, ...(enginesAgree !== undefined ? { enginesAgree } : {}), rows: await rowsOf(subject) } });
}

process.on("message", (job: PairJob) => void answer(job).catch((e: Error) => send({ error: e.message })));
// The parent is done, or gone: leave even if the code under proof left something open.
process.on("disconnect", () => process.exit(0));
