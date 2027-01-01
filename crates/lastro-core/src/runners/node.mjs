// Runs the code under proof for the engine: one JSON message per line in, one answer per line out. What the code prints
// goes to the same place, before its answer: that is how the engine knows which input it was for.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const out = process.stdout.write.bind(process.stdout);
process.stderr.write = out;
// The next input waits until this answer is out, so that nothing it prints gets ahead.
const say = (lastro, rest) => new Promise((done) => out("\n" + JSON.stringify({ lastro, ...rest }) + "\n", done));
const message = (e) => (e instanceof Error ? e.message : String(e));

let code;
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  try {
    if (m.lastro === "open") {
      code = (await import(pathToFileURL(m.module).href))[m.export];
      await say(typeof code === "function" ? "ready" : "missing");
    } else await say("answer", { output: (await code(m.input)) ?? null });
  } catch (e) {
    await say(e instanceof Error && e.name === "LastroSetupError" ? "setup" : "error", { message: message(e) });
  }
}
process.exit(0);
