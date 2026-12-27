// The review in the chat (P-review-from-the-chat): which cards the agent still has to post, and whether an answer the
// agent records was really written in this conversation.
//
// `.lastro/plugin/state.json` keeps, for this machine only, `posted` ({ <intent or decision>: { text, demos, at,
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

/** The built demonstrations of an intent with the content of their files, or null while there is none or one failed. */
function demosKey(ws, p, id) {
  let set;
  try {
    set = JSON.parse(readFileSync(ws.file(join("proposals", `${p.id}.demonstrations.json`)), "utf8"));
  } catch {
    return null; // none yet
  }
  const mine = (set.demonstrations ?? []).filter((d) => d.intent === id && d.status !== "skipped");
  if (!mine.length || mine.some((d) => d.status !== "built")) return null;
  const root = dirname(ws.dir);
  const file = (f) => (existsSync(join(root, f)) ? hash(readFileSync(join(root, f))) : null);
  return hash(JSON.stringify(mine.map((d) => [d.kind, d.title, d.rows, [...(d.before ?? []), "|", ...(d.after ?? [])].map((f) => [f, f === "|" ? null : file(f)])])));
}

const waits = (p, i) => i.status !== "rejected" && !((i.status === "approved" || i.status === "amended") && (i.approvals ?? []).filter((a) => p.policy?.submitterCanApprove !== false || a !== p.submittedBy).length >= Math.max(1, Number(p.policy?.approvals ?? 1)));

/** Waiting intents whose demonstrations are built and whose current version was never posted. */
export function toPost(ws, p) {
  const posted = readState(ws).posted ?? {};
  return p.intents.filter((i) => {
    const demos = waits(p, i) ? demosKey(ws, p, i.id) : null;
    return demos !== null && !(posted[i.id]?.text === textKey(i) && posted[i.id]?.demos === demos);
  });
}

/** The current version of everything that waits was just handed over to be posted: as cards, or as the text review. */
export function markPosted(ws, input, p, cards) {
  const state = readState(ws);
  const at = Date.now();
  const session = input.session_id ?? "";
  const posted = { ...state.posted };
  for (const i of p.intents.filter((x) => waits(p, x))) posted[i.id] = { text: textKey(i), demos: cards ? demosKey(ws, p, i.id) : null, at, session };
  for (const d of (p.decisions ?? []).filter((x) => x.chosen === undefined || x.chosen === null)) posted[`${p.id}.${d.id}`] = { text: textKey(d), demos: null, at, session };
  writeState(ws, { ...state, posted });
}

/** What the agent does with the cards still to post, or "" with none. */
export function postLine(ws, p, reviewCommand) {
  const ids = toPost(ws, p).map((i) => shortId(i.id));
  if (!ids.length) return "";
  return [
    `The demonstrations of ${ids.join(", ")} are built: run \`${ws.config.cli} share ${p.id}\` and post the cards of ${ids.join(", ")} in this conversation, one intent at a time, each with its images, its text and its link.`,
    `If you cannot send images here, post the review as text instead (\`${reviewCommand}\` prints it), with the links \`share\` gives.`,
  ].join(" ");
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

/** The actions an answer in the chat can record without another prompt; an amendment's text is the agent's, so it asks. */
const ANSWERS = ["approve", "approve-all", "reject", "answer", "comment", "request-changes"];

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
