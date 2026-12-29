// The review in the chat (P-review-from-the-chat): whether the proposal's document is still to publish or update,
// and whether an answer the agent records was really written in this conversation.
//
// `.lastro/plugin/state.json` keeps, for this machine only, `documents` ({ <proposal>: the version of it last handed
// over to be published }), `posted` ({ <intent or decision>: { text, demos, at,
// session } }: the version last posted, and when) and `messages` ({ session, list: [{ at, text }] }: what the session
// received). A phrase found there is one the agent did not invent. It does not prove who wrote it: messages from other
// agents can arrive the same way.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readState, runCli, writeState } from "./lib.mjs";

/** The tools that run a shell command, in Claude Code and in Codex. */
export const SHELL_TOOLS = ["Bash", "PowerShell", "Monitor", "exec_command", "shell"];

const hash = (x) => createHash("sha256").update(x).digest("hex");
const shortId = (id) => id.slice(id.lastIndexOf(".") + 1);

/** What the reviewer reads of an item: a new hash is a new version. */
const textKey = (x) => hash(JSON.stringify([x.name, x.description, x.question, x.options, x.change, x.feature, x.replaces, x.sentence, x.also]));

/** Every demonstration of the proposal's intents that is not skipped, or [] with none yet. */
function demonstrations(ws, p) {
  try {
    return (JSON.parse(readFileSync(ws.file(join("proposals", `${p.id}.demonstrations.json`)), "utf8")).demonstrations ?? []).filter((d) => d.intent && d.status !== "skipped");
  } catch {
    return [];
  }
}

/** Demonstrations with the content of their files. */
function contentKey(ws, list) {
  const root = dirname(ws.dir);
  const file = (f) => (existsSync(join(root, f)) ? hash(readFileSync(join(root, f))) : null);
  return hash(JSON.stringify(list.map((d) => [d.intent, d.kind, d.title, d.rows, [...(d.before ?? []), "|", ...(d.after ?? [])].map((f) => [f, f === "|" ? null : file(f)])])));
}

/** The built demonstrations of an intent, or null while there is none or one failed. */
function demosKey(ws, p, id) {
  const mine = demonstrations(ws, p).filter((d) => d.intent === id);
  return mine.length && mine.every((d) => d.status === "built") ? contentKey(ws, mine) : null;
}

/** Everything the proposal's document shows: a new hash is a new version of it. */
function documentKey(ws, p) {
  return hash(
    JSON.stringify([
      p.name, p.description, p.status, !!p.lastRun,
      (p.decisions ?? []).map((d) => [textKey(d), d.chosen ?? null]),
      p.intents.map((i) => [textKey(i), i.status]),
      (p.proofs ?? []).map((x) => [x.id, x.name, x.intent, x.status, x.verdict === "not-run"]),
      (p.unexpected ?? []).map((u) => [u.id, u.acceptedBy]),
      contentKey(ws, demonstrations(ws, p).filter((d) => d.status === "built")),
    ]),
  );
}

const waits = (p, i) => i.status !== "rejected" && !((i.status === "approved" || i.status === "amended") && (i.approvals ?? []).filter((a) => p.policy?.submitterCanApprove !== false || a !== p.submittedBy).length >= Math.max(1, Number(p.policy?.approvals ?? 1)));

/** The version of the proposal's document still to publish, or null: none yet and its demonstrations are not built, or nothing changed. */
export function documentDue(ws, p) {
  const key = documentKey(ws, p);
  if (readState(ws).documents?.[p.id] === key) return null;
  if (p.document) return key;
  const demos = demonstrations(ws, p);
  return demos.length && demos.every((d) => d.status === "built") && p.status !== "applied" && p.status !== "closed" ? key : null;
}

/**
 * The current version of everything that waits was just handed over: in the document, or as the text review. A version
 * already posted in this session keeps its time: updating the document for another intent does not outdate an answer.
 */
export function markPosted(ws, input, p, document) {
  const state = readState(ws);
  const at = Date.now();
  const session = input.session_id ?? "";
  const posted = { ...state.posted };
  const mark = (id, text, demos) => {
    const was = posted[id];
    if (was?.session === session && was.text === text && (!document || was.demos === demos)) return;
    posted[id] = { text, demos, at, session };
  };
  for (const i of p.intents.filter((x) => waits(p, x))) mark(i.id, textKey(i), document ? demosKey(ws, p, i.id) : null);
  for (const d of (p.decisions ?? []).filter((x) => x.chosen === undefined || x.chosen === null)) mark(`${p.id}.${d.id}`, textKey(d), null);
  writeState(ws, { ...state, posted, ...(document ? { documents: { ...state.documents, [p.id]: documentKey(ws, p) } } : {}) });
}

/** What the agent does with the proposal's document, or "" when nothing of it changed. */
export function documentLine(ws, p, reviewCommand) {
  if (!documentDue(ws, p)) return "";
  const share = `${ws.config.cli} share ${p.id}`;
  if (p.document) return `${p.id} changed since its document was published: run \`${share}\` and update the same document, at ${p.document.url}, with what it writes. Never publish a second one.`;
  return [
    `The demonstrations of ${p.id} are built: run \`${share}\`, publish the Markdown document it writes, with its images, with your app's document tool, and send its link in this conversation.`,
    `Then record its address with \`${share} --at <url>\`: it is the proposal's only document, updated there from now on. If you already published one, update it instead.`,
    `If your app has no document tool, post the review as text (\`${reviewCommand}\` prints it), with the links the document has.`,
  ].join(" ");
}

/** The intents still to review with no demonstration at all: neither built, skipped nor failed with its steps. */
function demonstrationsMissing(ws, p) {
  let list = [];
  try {
    list = JSON.parse(readFileSync(ws.file(join("proposals", `${p.id}.demonstrations.json`)), "utf8")).demonstrations ?? [];
  } catch {
    /* none yet */
  }
  return p.status === "draft" ? [] : p.intents.filter((i) => waits(p, i) && !list.some((d) => d.intent === i.id)).map((i) => shortId(i.id));
}

/** What the agent does before it asks for the review, or "" when every intent to review has its demonstrations. */
export function demonstrationsLine(ws, p) {
  const ids = demonstrationsMissing(ws, p);
  if (!ids.length) return "";
  return `Before asking the user to review, build the demonstrations of ${ids.join(", ")}: run \`${ws.config.cli} demonstrate ${p.id}\` and answer its request, the before from today's behavior and the after as planned.`;
}

/** The rule for every message that cites an intent. */
export const citeRule = (ws, id = "<P>") =>
  `Whenever you cite an intent to the user, say its name, what it changes (before and after) and its link: an id alone, such as I-15, is never enough. \`${ws.config.cli} share ${id} --intents I-15,I-16\` gives that summary ready, in any state; an intent cited several times in a message is summarized once.`;

/** How an answer given in the conversation is recorded. */
export const answerRule = (ws, id) =>
  `The user may also answer here in the conversation. An answer counts only when it cites the intent or the decision, or says it approves everything; praise or a loose "ok" approves nothing, so when in doubt ask. Record it with their exact words: \`${ws.config.cli} review ${id} --as <reviewer> approve I-01 --said "<their exact phrase>"\`.`;

/** Keeps a message this session received; the harness's own blocks are not the user's words. */
export function recordMessage(ws, input) {
  const text = String(input.prompt ?? "").replace(/<(task-notification|system-reminder|system-note)\b[\s\S]*?<\/\1>/g, "\n").trim();
  if (!text) return;
  const state = readState(ws);
  const session = input.session_id ?? "";
  const list = state.messages?.session === session ? state.messages.list : [];
  writeState(ws, { ...state, messages: { session, list: [...list, { at: Date.now(), text: text.slice(0, 20_000) }].slice(-50) } });
}

/**
 * The words of a command that is one plain call, read the same way by sh and PowerShell, or null: no variable, escape,
 * redirection, chaining or typographic quote (PowerShell reads those as quotes).
 */
export function plainWords(cmd) {
  const words = [];
  let rest = cmd.trim();
  while (rest) {
    const m = rest.match(/^(?:'([^'\n‘’‚‛“”„]*)'|"((?:[^"\\$`!\n‘’‚‛“”„]|\\(?=[\p{L}\p{N}_. -]))*)"|([A-Za-z0-9_./:\\=+-]+))(?=\s|$)/u);
    if (!m) return null;
    if (m[3]?.includes("\\") && process.platform !== "win32") return null; // sh drops it
    words.push(m[1] ?? m[2] ?? m[3]);
    rest = rest.slice(m[0].length);
    const gap = rest.match(/^[ \t]*/)[0];
    rest = rest.slice(gap.length);
  }
  return words;
}

/** The phrase as whole sentences of the message: a part of one could drop its "not". */
function says(message, phrase) {
  const flat = (s) => s.replace(/[ \t]+/g, " ").replace(/\r/g, "").trim();
  const [m, p] = [flat(message), flat(phrase)];
  if (!p) return false;
  const edge = /[.!?;\n<>]/;
  for (let at = m.indexOf(p); at >= 0; at = m.indexOf(p, at + 1)) {
    const before = m.slice(0, at).replace(/ $/, "");
    const after = m.slice(at + p.length).replace(/^ /, "");
    if ((!before || edge.test(before.at(-1))) && (!after || edge.test(after[0]) || edge.test(p.at(-1)))) return true;
  }
  return false;
}

/** The actions an answer in the chat can record without another prompt. */
const ANSWERS = ["approve", "approve-all", "amend", "reject", "answer", "request-changes"];

/**
 * Whether the review command records an answer this conversation received after the current version of its targets was
 * posted. Anything that cannot be checked is false: the user's permission prompt decides then.
 */
export function answeredInChat(ws, input, cmd, readProposal) {
  const words = plainWords(cmd);
  const cli = plainWords(ws.config.cli);
  if (!words || !cli || cli.some((w, k) => words[k] !== w) || words[cli.length] !== "review") return false;
  const flags = {};
  const rest = [];
  for (let k = cli.length + 1; k < words.length; k++) {
    if (!words[k].startsWith("--")) rest.push(words[k]);
    else if (["--as", "--said"].includes(words[k]) && flags[words[k]] === undefined && words[k + 1] !== undefined) flags[words[k]] = words[++k];
    else return false;
  }
  const [id, action, ...xs] = rest;
  const p = readProposal(ws, id);
  if (!p || !flags["--said"] || !ANSWERS.includes(action)) return false;
  const targets = action === "approve-all" ? p.intents.filter((i) => i.status !== "rejected").map((i) => i.id) : action === "approve" ? xs : xs.slice(0, 1);
  if (!targets.length) return false;

  const state = readState(ws);
  const session = input.session_id ?? "";
  if (!session || state.messages?.session !== session) return false;
  let since = 0;
  for (const t of targets) {
    const it = p.intents.find((i) => i.id === t || shortId(i.id) === t || i.slug === t);
    const d = it ? undefined : (p.decisions ?? []).find((x) => x.id === t || x.slug === t);
    const posted = state.posted?.[it ? it.id : `${p.id}.${d?.id}`];
    if (!posted || posted.session !== session || posted.text !== textKey(it ?? d)) return false;
    if (it && posted.demos !== null && posted.demos !== demosKey(ws, p, it.id)) return false;
    since = Math.max(since, posted.at);
  }
  if (!state.messages.list.some((m) => m.at > since && says(m.text, flags["--said"]))) return false;
  const who = runCli(ws, "whoami", { timeout: 30_000 }).body.reviewer;
  return !!who && who === flags["--as"];
}
