/**
 * The project's language (P-013, F-079).
 *
 * `.lastro.yaml` holds a BCP 47 tag under `language`; without it the language is en-US. Lastro's own texts
 * (the review app, the plugin's review, the board, the CLI's human-readable messages) ship in en-US and pt-BR; any
 * other tag falls back to en-US for those texts, with a warning, while the AI steps still write in the tag asked for.
 *
 * The language never reaches ids, slugs, statuses, verdicts, JSON keys, commands, flags, LSL or hashes: it only
 * picks the words people read and the language the prompts ask the model to write in.
 */
import type { AskJson } from "./llm/llm.js";

export const DEFAULT_LANGUAGE = "en-US";

/** The languages Lastro's own texts are written in. */
export const SHIPPED_LANGUAGES = ["en-US", "pt-BR"] as const;
export type ShippedLanguage = (typeof SHIPPED_LANGUAGES)[number];

/** Each shipped language's name, in that language (what a language selector shows). */
export const LANGUAGE_NAMES: Record<ShippedLanguage, string> = { "en-US": "English (US)", "pt-BR": "Português (Brasil)" };

/** A BCP 47 tag as Lastro accepts it: a 2-3 letter language, then subtags of 2-8 letters or digits. */
export function isLanguageTag(tag: string): boolean {
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(tag);
}

/** The usual casing: language lower case, script title case, region upper case (pt-br -> pt-BR). */
export function normalizeLanguage(tag: string): string {
  const [lang, ...rest] = tag.split("-");
  return [lang!.toLowerCase(), ...rest.map((s) => (/^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : /^[A-Za-z]{4}$/.test(s) ? s[0]!.toUpperCase() + s.slice(1).toLowerCase() : s.toLowerCase()))].join("-");
}

export interface LanguageChoice {
  /** The project's language, as configured (en-US when unset). */
  language: string;
  /** The language Lastro's own texts are shown in: the configured one when shipped, en-US otherwise. */
  texts: ShippedLanguage;
  /** The language the AI steps write in: always the configured one. */
  ai: string;
  /** Set when the configured language is not shipped and Lastro's texts fell back to en-US. */
  warning?: string;
}

/** What a configured tag gives: Lastro's texts, the AI steps' language, and the fallback warning. */
export function resolveLanguage(tag?: string | null): LanguageChoice {
  const language = tag ? normalizeLanguage(tag) : DEFAULT_LANGUAGE;
  const shipped = (SHIPPED_LANGUAGES as readonly string[]).includes(language);
  return {
    language,
    texts: shipped ? (language as ShippedLanguage) : DEFAULT_LANGUAGE,
    ai: language,
    ...(shipped ? {} : { warning: `Lastro does not ship ${language}: its own texts are in ${DEFAULT_LANGUAGE}, and the AI steps still write in ${language}.` }),
  };
}

/** What a proposal, feature or proof was written in: its `language`, or en-US when it has none (P-022). */
export function languageOf(x: { language?: string } | undefined | null): string {
  return x?.language ? normalizeLanguage(x.language) : DEFAULT_LANGUAGE;
}

/**
 * Records the language a text was written in (P-022): the tag, or no field for en-US, so that everything written
 * before (and every en-US workspace) stays byte for byte the same. Never part of a hash.
 */
export function withLanguage<T extends { language?: string }>(x: T, tag?: string | null): T {
  const language = tag ? normalizeLanguage(tag) : DEFAULT_LANGUAGE;
  if (language === DEFAULT_LANGUAGE) delete x.language;
  else x.language = language;
  return x;
}

/** A reviewer who read a proposal in translation, from the language it was written in into another (P-022). */
export interface TranslatedRead {
  by: string;
  from: string;
  to: string;
}

/**
 * Notes that `read.by` reviewed `p` in translation. The review itself is recorded as always, for the original text;
 * this note sits outside the reviewed core, so it never changes the proposal's hash. Each reviewer and pair once.
 */
export function recordTranslatedRead<T extends { readInTranslation?: TranslatedRead[] }>(p: T, read: TranslatedRead): T {
  const r = { by: read.by, from: normalizeLanguage(read.from), to: normalizeLanguage(read.to) };
  const all = p.readInTranslation ?? [];
  if (all.some((x) => x.by === r.by && x.from === r.from && x.to === r.to)) return p;
  return { ...p, readInTranslation: [...all, r] };
}

/**
 * Appended to every AI step's system prompt when the language is not en-US (the prompts are written in English, so
 * en-US needs no rule and keeps the prompts byte-identical). `{language}` is replaced with the tag.
 */
export const LANGUAGE_RULE =
  "Language: write every human-readable text of your answer (names, descriptions, questions, options, consequences, notes, reasons and the features' \"after\") in {language}. Keep ids, slugs, JSON keys, enum values, quotes copied from the prose and LSL expressions exactly as they are.";

/** The system prompt an AI step sends for a language. */
export function languageSystem(system: string, language?: string | null): string {
  const tag = language ? normalizeLanguage(language) : DEFAULT_LANGUAGE;
  return tag === DEFAULT_LANGUAGE ? system : `${system}\n\n${LANGUAGE_RULE.replace("{language}", tag)}`;
}

/** An AskJson that asks every AI step to write in `language`. */
export function languageAsk(ask: AskJson, language?: string | null): AskJson {
  return (req) => ask({ ...req, system: languageSystem(req.system, language) });
}

/**
 * The CLI's human-readable messages in the shipped languages other than en-US. Each key is the English message
 * with `{name}` holes; the value is the same message in that language with the same holes. A message with no
 * entry stays in English. The Go and .NET CLIs carry the same table (generated from this one).
 */
export const CLI_MESSAGES: Record<Exclude<ShippedLanguage, "en-US">, Record<string, string>> = {
  "pt-BR": {
    "no workspace at {dir}: run `lastro init --model model.json`": "nenhum workspace em {dir}: rode `lastro init --model model.json`",
    "no workspace at {dir}: run `lastro init` first": "nenhum workspace em {dir}: rode `lastro init` primeiro",
    "no open proposal: run `lastro propose <prose-file>`": "nenhuma proposta aberta: rode `lastro propose <arquivo-de-prosa>`",
    "no proposal {ref}": "a proposta {ref} não existe",
    "unknown command {cmd}": "comando desconhecido: {cmd}",
    "no command": "nenhum comando",
    "unknown --llm {mode}": "--llm desconhecido: {mode}",
    "--llm anthropic needs @anthropic-ai/sdk installed: {reason}": "--llm anthropic precisa do @anthropic-ai/sdk instalado: {reason}",
    'no section "{title}"': 'não há a seção "{title}"',
    "--subject needs --model <model.json>": "--subject precisa de --model <model.json>",
    "propose needs a prose file": "propose precisa de um arquivo de prosa",
    "review needs --as <name>": "review precisa de --as <nome>",
    "review needs a proposal and an action": "review precisa de uma proposta e de uma ação",
    "unknown review action {action}": "ação de revisão desconhecida: {action}",
    "the features changed since {id} was extracted: run `lastro propose <prose-file> --proposal {id}` again": "as features mudaram desde que {id} foi extraída: rode `lastro propose <arquivo-de-prosa> --proposal {id}` de novo",
    "{id} was written from prose; re-extract it with `lastro propose`": "{id} foi escrita a partir de prosa; extraia de novo com `lastro propose`",
    "Derivation raised decisions. Answer them with `lastro review {id} --as <name> answer <D> <option>`, review the intents they reopened, and run `lastro derive {id}` again.": "A derivação levantou decisões. Responda com `lastro review {id} --as <nome> answer <D> <opção>`, revise os intents que elas reabriram e rode `lastro derive {id}` de novo.",
    "The repository was cut to fit (see truncated). Bootstrap it one area at a time with --scope.": "O repositório foi cortado para caber (veja truncated). Faça o bootstrap uma área por vez com --scope.",
    "no subject: pass the module under proof, or declare subjects in docs/subjects (lastro init --subject)": "nenhum subject: passe o módulo sob prova ou declare subjects em docs/subjects (lastro init --subject)",
    "the review UI cannot start: {reason}": "a UI de revisão não pode iniciar: {reason}",
    "no images: no Chrome, Edge or Chromium was found on this machine": "sem imagens: nenhum Chrome, Edge ou Chromium foi encontrado nesta máquina",
    "{n} image(s) missing: the browser could not draw them": "faltam {n} imagem(ns): o navegador não conseguiu desenhar",
    "the phrase does not cite {what}: an answer in the chat counts only when it cites the intent or the decision, or says that it approves everything": "a frase não cita {what}: uma resposta no chat só vale quando cita a intent ou a decisão, ou diz que aprova tudo",
    "no images: {reason}": "sem imagens: {reason}",
    "{id} not reviewed": "{id} não revisado",
    "{id} needs {n} more approval(s)": "{id} precisa de mais {n} aprovação(ões)",
    "{id} needs {n} more approval(s) from someone other than the submitter": "{id} precisa de mais {n} aprovação(ões) de alguém que não seja o autor",
    "{uc} after is stale: rewrite it or recombine it": "o after de {uc} está desatualizado: reescreva ou recombine",
    "{id} unanswered: {question}": "{id} sem resposta: {question}",
    "{id} open thread on {on}": "{id} thread aberta em {on}",
    "language needs a BCP 47 tag, such as en-US or pt-BR": "language precisa de uma tag BCP 47, como en-US ou pt-BR",
    "{tag} is not a BCP 47 tag, such as en-US or pt-BR": "{tag} não é uma tag BCP 47, como en-US ou pt-BR",
    "unknown config key {key}: use `lastro config language <tag>`": "chave de configuração desconhecida: {key}; use `lastro config language <tag>`",
    "Lastro does not ship {tag}: its own texts are in en-US, and the AI steps still write in {tag}.": "O Lastro não traz {tag}: os textos dele ficam em en-US, e as etapas de IA ainda escrevem em {tag}.",
  },
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One CLI message in a shipped language; a message the table does not know stays as it is. */
export function localizeMessage(language: string, text: string): string {
  const table = (CLI_MESSAGES as Record<string, Record<string, string>>)[language];
  if (!table) return text;
  const direct = table[text];
  if (direct !== undefined) return direct;
  for (const [en, out] of Object.entries(table)) {
    if (!en.includes("{")) continue;
    const names: string[] = [];
    const pattern = en.split(/(\{[a-z]+\})/).map((part) => {
      const m = part.match(/^\{([a-z]+)\}$/);
      if (!m) return escape(part);
      names.push(m[1]!);
      return "([\\s\\S]+?)";
    });
    const hit = text.match(new RegExp(`^${pattern.join("")}$`));
    if (!hit) continue;
    return names.reduce((acc, n, i) => acc.split(`{${n}}`).join(hit[i + 1]!), out);
  }
  return text;
}

/** The human-readable fields of a CLI answer (error, note, warnings, pending) in the project's language. */
export function localizeBody<T extends Record<string, unknown>>(language: string, body: T): T {
  if (language === DEFAULT_LANGUAGE || !(language in CLI_MESSAGES)) return body;
  const out: Record<string, unknown> = { ...body };
  for (const k of ["error", "note"]) if (typeof out[k] === "string") out[k] = localizeMessage(language, out[k] as string);
  for (const k of ["warnings", "pending"]) if (Array.isArray(out[k])) out[k] = (out[k] as unknown[]).map((x) => (typeof x === "string" ? localizeMessage(language, x) : x));
  return out as T;
}
