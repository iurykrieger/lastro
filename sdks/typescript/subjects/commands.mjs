// What a subject runs on the command line becomes part of its test: importing this file makes node:child_process print
// each command, the text it showed and its exit code, which the engine keeps with the input (gravar-os-testes-de-cada-
// execucao). The engine's own process (`lastro engine`) is no command of the CLI, so it is left out.
import cp from "node:child_process";
import { syncBuiltinESMExports } from "node:module";

const MARK = Symbol.for("lastro.commands");
const say = (exe, args, text, end) => args[0] !== "engine" && process.stdout.write(`$ ${[exe, ...args].join(" ")}\n${text && !text.endsWith("\n") ? text + "\n" : text}${end}\n`);
const argsOf = (rest) => (Array.isArray(rest[0]) ? rest[0] : []);
const ended = (code, signal) => (signal ? `signal ${signal}` : `exit ${code}`);

/** Keeps what a child shows as it arrives, without taking it from who reads it. */
function watch(exe, args, child) {
  const shown = [];
  for (const s of [child.stdout, child.stderr]) {
    if (!s) continue;
    const push = s.push;
    s.push = function (chunk, encoding) {
      if (chunk) shown.push(Buffer.from(chunk, encoding));
      return push.call(this, chunk, encoding);
    };
  }
  child.once("error", (e) => say(exe, args, e.message, "not started"));
  child.once("close", (code, signal) => say(exe, args, Buffer.concat(shown).toString("utf8"), ended(code, signal)));
  return child;
}

// Only inside a proof, and once: outside it a test suite would print them all.
if (process.env.LASTRO_PAIR_PROCESS && !cp[MARK]) {
  cp[MARK] = true;
  const { spawn, execFile, spawnSync, execFileSync } = cp;
  cp.spawn = (exe, ...rest) => watch(exe, argsOf(rest), spawn(exe, ...rest));
  cp.execFile = Object.assign((exe, ...rest) => watch(exe, argsOf(rest), execFile(exe, ...rest)), execFile);
  cp.spawnSync = (exe, ...rest) => {
    const r = spawnSync(exe, ...rest);
    say(exe, argsOf(rest), `${r.stdout ?? ""}${r.stderr ?? ""}${r.error?.message ?? ""}`, r.error ? "not started" : ended(r.status, r.signal));
    return r;
  };
  cp.execFileSync = (exe, ...rest) => {
    try {
      const out = execFileSync(exe, ...rest);
      say(exe, argsOf(rest), `${out ?? ""}`, "exit 0");
      return out;
    } catch (e) {
      say(exe, argsOf(rest), `${e.stdout ?? ""}${e.stderr ?? ""}`, ended(e.status, e.signal));
      throw e;
    }
  };
  syncBuiltinESMExports();
}
