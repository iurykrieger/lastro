/**
 * The project's configuration: `.lastro.yaml` at the repository root, next to `.lastro/`, versioned in git
 * (P-essential-config-in-lastro-yaml). It holds only what a person decides; every key is optional and an empty
 * file means the defaults. Subjects live one per file in `docs/subjects/S-<name>.json`, models in `docs/models/`.
 *
 * Lastro reads plain YAML: block mappings and sequences, scalars, comments and empty or one-line `[a, b]` lists.
 * Anchors, aliases, tags, block scalars and multi-document files stop the command like invalid YAML does.
 * Writing a key (`lastro init`, `lastro config`, the review app's language selector) edits only its line, so
 * comments and the rest of the file stay as they are. The Go and .NET SDKs port this file line for line.
 */
import { isLanguageTag, normalizeLanguage } from "./language.js";

export const CONFIG_FILE = ".lastro.yaml";

export const ENFORCEMENT_LEVELS = ["required", "warn", "none"] as const;
export type EnforcementLevel = (typeof ENFORCEMENT_LEVELS)[number];

export interface PluginOptions {
  enabled?: boolean;
  cli?: string;
  dir?: string;
  build?: string;
  prove?: string;
  allow?: string[];
  maxIterations?: number;
  ui?: boolean;
  browser?: string;
}

/** `.lastro.yaml` as read, validated, before defaults. */
export interface ProjectConfig {
  language?: string;
  review?: { approvals?: number; submitterCanApprove?: boolean };
  proofs?: { enforcement?: EnforcementLevel; jobs?: number };
  docs?: string;
  demonstrations?: { guides?: string };
  drivers?: Record<string, unknown>;
  smt?: { command?: string; timeoutMs?: number };
  plugin?: PluginOptions;
}

/** A `.lastro.yaml` that is not YAML or has a value Lastro does not accept: the command stops with exit 2. */
export class ConfigError extends Error {}

type Yaml = string | number | boolean | null | Yaml[] | { [k: string]: Yaml };

// ---------------------------------------------------------------------------
// Reading YAML
// ---------------------------------------------------------------------------

interface Line {
  n: number;
  indent: number;
  text: string;
}

/** The text before a comment: `#` at the start or after a space, outside quotes. */
function stripComment(s: string): string {
  let q = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === "\\" && q === '"') i++;
      else if (c === q) q = "";
    } else if (c === '"' || c === "'") q = c;
    else if (c === "#" && (i === 0 || s[i - 1] === " " || s[i - 1] === "\t")) return s.slice(0, i);
  }
  return s;
}

const bad = (n: number, why: string) => new ConfigError(`${CONFIG_FILE} is not valid YAML (line ${n}): ${why}`);

function scalar(raw: string, n: number): Yaml {
  const s = raw.trim();
  if (s === "" || s === "~" || s === "null") return null;
  if (s.startsWith('"')) {
    if (!s.endsWith('"') || s.length < 2) throw bad(n, "unterminated string");
    try {
      return JSON.parse(s) as string;
    } catch {
      throw bad(n, "bad escape in a double-quoted string");
    }
  }
  if (s.startsWith("'")) {
    if (!s.endsWith("'") || s.length < 2) throw bad(n, "unterminated string");
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith("[")) {
    if (!s.endsWith("]")) throw bad(n, "unterminated list");
    const inner = s.slice(1, -1).trim();
    return inner ? splitFlow(inner, n).map((x) => scalar(x, n)) : [];
  }
  if (s === "{}") return {};
  if (/^[&*!|>{]/.test(s) || s === "---" || s === "...") throw bad(n, `Lastro reads plain YAML, without anchors, aliases, tags, block scalars or flow mappings`);
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?\d+\.\d+$/.test(s)) return Number(s);
  return s;
}

/** Split `a, "b, c", d` on top-level commas. */
function splitFlow(s: string, n: number): string[] {
  const out: string[] = [];
  let q = "";
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === "\\" && q === '"') i++;
      else if (c === q) q = "";
    } else if (c === '"' || c === "'") q = c;
    else if (c === "[" || c === "{") throw bad(n, "nested lists are not supported");
    else if (c === ",") {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** `key: rest` → [key, rest]; undefined when the line is not a mapping entry. */
function entry(text: string, n: number): [string, string] | undefined {
  let key: string;
  let rest: string;
  if (text.startsWith('"') || text.startsWith("'")) {
    const end = text.indexOf(text[0]!, 1);
    if (end < 0) throw bad(n, "unterminated key");
    key = text.slice(1, end);
    rest = text.slice(end + 1);
    if (!rest.startsWith(":")) return undefined;
    rest = rest.slice(1);
  } else {
    const m = /^([^:#]+?):(?:\s|$)/.exec(text + " ");
    if (!m) return undefined;
    key = m[1]!.trim();
    rest = text.slice(m[0].length - 1);
  }
  if (rest && !/^\s/.test(rest)) return undefined;
  return [key, rest.trim()];
}

/** Parse the subset of YAML Lastro reads. An empty file (or only comments) is an empty mapping. */
export function parseYaml(text: string): Yaml {
  const lines: Line[] = [];
  text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const n = i + 1;
      const body = stripComment(raw).replace(/\s+$/, "");
      if (!body.trim()) return;
      const lead = /^[ \t]*/.exec(body)![0];
      if (lead.includes("\t")) throw bad(n, "tabs are not allowed in indentation");
      if (body.trim() === "---" && !lines.length) return;
      lines.push({ n, indent: lead.length, text: body.slice(lead.length) });
    });
  if (!lines.length) return {};
  let i = 0;
  const block = (indent: number): Yaml => {
    const first = lines[i]!;
    if (first.text === "-" || first.text.startsWith("- ")) {
      const list: Yaml[] = [];
      while (i < lines.length && lines[i]!.indent === indent && (lines[i]!.text === "-" || lines[i]!.text.startsWith("- "))) {
        const l = lines[i]!;
        const item = l.text.slice(1).trim();
        i++;
        if (!item) {
          if (i < lines.length && lines[i]!.indent > indent) list.push(block(lines[i]!.indent));
          else list.push(null);
        } else if (entry(item, l.n)) {
          // `- key: value` starts a mapping whose other keys line up after the dash.
          lines.splice(--i, 1, { n: l.n, indent: indent + 2, text: item });
          list.push(block(indent + 2));
        } else list.push(scalar(item, l.n));
      }
      if (i < lines.length && lines[i]!.indent > indent) throw bad(lines[i]!.n, "bad indentation");
      return list;
    }
    const map: { [k: string]: Yaml } = {};
    while (i < lines.length && lines[i]!.indent === indent) {
      const l = lines[i]!;
      const e = entry(l.text, l.n);
      if (!e) throw bad(l.n, l.text.startsWith("- ") ? "a list item where a key was expected" : "expected `key: value`");
      const [key, rest] = e;
      if (Object.prototype.hasOwnProperty.call(map, key)) throw bad(l.n, `duplicate key ${key}`);
      i++;
      if (rest) map[key] = scalar(rest, l.n);
      else if (i < lines.length && lines[i]!.indent > indent) map[key] = block(lines[i]!.indent);
      else if (i < lines.length && lines[i]!.indent === indent && (lines[i]!.text === "-" || lines[i]!.text.startsWith("- "))) map[key] = block(indent);
      else map[key] = null;
    }
    if (i < lines.length && lines[i]!.indent > indent) throw bad(lines[i]!.n, "bad indentation");
    return map;
  };
  const root = block(lines[0]!.indent);
  if (i < lines.length) throw bad(lines[i]!.n, "bad indentation");
  return root;
}

// ---------------------------------------------------------------------------
// Validating
// ---------------------------------------------------------------------------

const isMap = (v: Yaml | undefined): v is { [k: string]: Yaml } => !!v && typeof v === "object" && !Array.isArray(v);
const kind = (v: Yaml): string => (v === null ? "nothing" : Array.isArray(v) ? "a list" : typeof v === "object" ? "a mapping" : typeof v === "string" ? `"${v}"` : String(v));
const invalid = (key: string, accepts: string, v: Yaml) => new ConfigError(`${CONFIG_FILE}: ${key} accepts ${accepts}, not ${kind(v)}`);

/** What a number of jobs accepts, in `proofs.jobs` and `--jobs`. */
export const JOBS_ACCEPTS = "a whole number of 1 or more";

const KEYS = ["language", "review", "proofs", "docs", "demonstrations", "drivers", "smt", "plugin"];
const PLUGIN_KEYS = ["enabled", "cli", "dir", "build", "prove", "allow", "maxIterations", "ui", "browser"];

/**
 * Validate a parsed `.lastro.yaml`. Unknown keys are ignored with a warning naming them; a value a known key
 * does not accept is an error naming the key and what it accepts, never replaced by the default.
 */
export function readProjectConfig(text: string): { config: ProjectConfig; warnings: string[] } {
  const doc = parseYaml(text);
  if (doc === null) return { config: {}, warnings: [] };
  if (!isMap(doc)) throw new ConfigError(`${CONFIG_FILE}: the file must be a mapping of keys, not ${kind(doc)}`);
  const warnings: string[] = [];
  const unknown = (key: string) => warnings.push(`unknown key ${key} in ${CONFIG_FILE}: ignored`);
  const str = (key: string, v: Yaml): string => {
    if (typeof v !== "string" || !v) throw invalid(key, "a text", v);
    return v;
  };
  const bool = (key: string, v: Yaml): boolean => {
    if (typeof v !== "boolean") throw invalid(key, "true or false", v);
    return v;
  };
  const int = (key: string, v: Yaml): number => {
    if (typeof v !== "number" || !Number.isInteger(v)) throw invalid(key, "a whole number", v);
    return v;
  };
  const section = (key: string, v: Yaml, keys: string[]): { [k: string]: Yaml } => {
    if (v === null) return {};
    if (!isMap(v)) throw invalid(key, `a mapping of ${keys.join(", ")}`, v);
    for (const k of Object.keys(v)) if (!keys.includes(k)) unknown(`${key}.${k}`);
    return v;
  };
  const c: ProjectConfig = {};
  for (const [key, v] of Object.entries(doc)) {
    if (!KEYS.includes(key)) {
      unknown(key);
      continue;
    }
    if (v === null) continue;
    switch (key) {
      case "language": {
        if (typeof v !== "string" || !isLanguageTag(v)) throw invalid("language", "a BCP 47 tag, such as en-US or pt-BR", v);
        c.language = normalizeLanguage(v);
        break;
      }
      case "review": {
        const r = section("review", v, ["approvals", "submitterCanApprove"]);
        c.review = {};
        if (r.approvals != null) c.review.approvals = int("review.approvals", r.approvals);
        if (r.submitterCanApprove != null) c.review.submitterCanApprove = bool("review.submitterCanApprove", r.submitterCanApprove);
        break;
      }
      case "proofs": {
        const p = section("proofs", v, ["enforcement", "jobs"]);
        c.proofs = {};
        if (p.enforcement != null) {
          if (!(ENFORCEMENT_LEVELS as readonly Yaml[]).includes(p.enforcement)) throw invalid("proofs.enforcement", ENFORCEMENT_LEVELS.join(", "), p.enforcement);
          c.proofs.enforcement = p.enforcement as EnforcementLevel;
        }
        if (p.jobs != null) {
          if (typeof p.jobs !== "number" || !Number.isSafeInteger(p.jobs) || p.jobs < 1) throw invalid("proofs.jobs", JOBS_ACCEPTS, p.jobs);
          c.proofs.jobs = p.jobs;
        }
        break;
      }
      case "docs":
        c.docs = str("docs", v);
        break;
      case "demonstrations": {
        const d = section("demonstrations", v, ["guides"]);
        if (d.guides != null) c.demonstrations = { guides: str("demonstrations.guides", d.guides) };
        break;
      }
      case "drivers": {
        if (!isMap(v)) throw invalid("drivers", "a mapping of surface kinds", v);
        c.drivers = v as Record<string, unknown>;
        break;
      }
      case "smt": {
        const s = section("smt", v, ["command", "timeoutMs"]);
        c.smt = {};
        if (s.command != null) c.smt.command = str("smt.command", s.command);
        if (s.timeoutMs != null) c.smt.timeoutMs = int("smt.timeoutMs", s.timeoutMs);
        break;
      }
      case "plugin": {
        const p = section("plugin", v, PLUGIN_KEYS);
        const o: PluginOptions = {};
        for (const k of ["cli", "dir", "build", "prove", "browser"] as const) if (p[k] != null) o[k] = str(`plugin.${k}`, p[k]!);
        for (const k of ["enabled", "ui"] as const) if (p[k] != null) o[k] = bool(`plugin.${k}`, p[k]!);
        if (p.maxIterations != null) o.maxIterations = int("plugin.maxIterations", p.maxIterations);
        if (p.allow != null) {
          if (!Array.isArray(p.allow) || p.allow.some((x) => typeof x !== "string")) throw invalid("plugin.allow", "a list of paths", p.allow);
          o.allow = p.allow as string[];
        }
        c.plugin = o;
        break;
      }
    }
  }
  return { config: c, warnings };
}

// ---------------------------------------------------------------------------
// Writing one key
// ---------------------------------------------------------------------------

/** A scalar as YAML writes it: plain when it reads back the same, else double-quoted. */
export function yamlScalar(v: string | number | boolean): string {
  if (typeof v !== "string") return String(v);
  const plain = v !== "" && !/^[\s"'\[\]{}&*!|>%@`#,?:-]/.test(v) && !/[:#]\s|\s$|:$/.test(v) && scalar(v, 0) === v;
  return plain ? v : JSON.stringify(v);
}

/**
 * Set one key (`["language"]` or `["review", "approvals"]`) and keep everything else: other lines, comments,
 * blank lines and the comment after the value. A missing key is added at the end of its section (or the file).
 */
export function setYamlKey(text: string, path: [string] | [string, string], value: string | number | boolean): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text === "" ? [] : text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const v = yamlScalar(value);
  const keyAt = (i: number) => {
    const body = stripComment(lines[i]!);
    if (!body.trim()) return undefined;
    const indent = /^ */.exec(body)![0].length;
    const e = entry(body.trim(), i + 1);
    return e ? { indent, key: e[0], rest: e[1] } : { indent, key: undefined, rest: "" };
  };
  const set = (i: number, indent: number, key: string) => {
    const comment = lines[i]!.slice(stripComment(lines[i]!).replace(/\s+$/, "").length);
    lines[i] = `${" ".repeat(indent)}${key}: ${v}${comment}`;
  };
  const done = () => lines.join(eol) + eol;
  const [top, sub] = path;
  for (let i = 0; i < lines.length; i++) {
    const k = keyAt(i);
    if (!k || k.indent !== 0 || k.key !== top) continue;
    if (!sub) {
      set(i, 0, top);
      return done();
    }
    // Inside the section: its children are the lines indented under it.
    let last = i;
    let childIndent = 2;
    for (let j = i + 1; j < lines.length; j++) {
      const c = keyAt(j);
      if (!c) continue;
      if (c.indent === 0) break;
      last = j;
      childIndent = c.indent;
      if (c.key === sub) {
        set(j, c.indent, sub);
        return done();
      }
    }
    if (k.rest) lines[i] = `${top}:`; // `review: {}` or a scalar becomes a section
    lines.splice(last + 1, 0, `${" ".repeat(childIndent)}${sub}: ${v}`);
    return done();
  }
  lines.push(...(sub ? [`${top}:`, `  ${sub}: ${v}`] : [`${top}: ${v}`]));
  return done();
}

/** The `.lastro.yaml` that `lastro init` writes in a new project. */
export function initialYaml(o: { language: string; approvals: number; submitterCanApprove: boolean }): string {
  return [
    "# Lastro's configuration for this project: only what people decide. Every key is optional.",
    "# https://github.com/iurykrieger/lastro: language, review, proofs, docs, demonstrations, drivers, smt, plugin",
    `language: ${yamlScalar(o.language)}`,
    "",
    "review:",
    `  approvals: ${o.approvals}`,
    `  submitterCanApprove: ${o.submitterCanApprove}`,
    "",
    "proofs:",
    "  enforcement: required # required | warn | none",
    "",
  ].join("\n");
}
