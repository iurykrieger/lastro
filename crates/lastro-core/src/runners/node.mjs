// Runs the code under proof for the engine: one JSON message per line in, one answer per line out.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const out = process.stdout.write.bind(process.stdout);
// What the code prints goes to stderr: stdout belongs to the answers.
process.stdout.write = process.stderr.write.bind(process.stderr);
const say = (lastro, rest) => out("\n" + JSON.stringify({ lastro, ...rest }) + "\n");
const message = (e) => (e instanceof Error ? e.message : String(e));

let code;
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  try {
    if (m.lastro === "open") {
      code = (await import(pathToFileURL(m.module).href))[m.export];
      say(typeof code === "function" ? "ready" : "missing");
    } else say("answer", { output: (await code(m.input)) ?? null });
  } catch (e) {
    say(e instanceof Error && e.name === "LastroSetupError" ? "setup" : "error", { message: message(e) });
  }
}
process.exit(0);
