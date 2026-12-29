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
import { call } from "./engine.js";
import type { AskJson } from "./llm/llm.js";

export const DEFAULT_LANGUAGE = "en-US";

/** The languages Lastro's own texts are written in. */
export const SHIPPED_LANGUAGES = ["en-US", "pt-BR"] as const;
export type ShippedLanguage = (typeof SHIPPED_LANGUAGES)[number];

/** Each shipped language's name, in that language (what a language selector shows). */
export const LANGUAGE_NAMES: Record<ShippedLanguage, string> = { "en-US": "English (US)", "pt-BR": "Português (Brasil)" };

/** A BCP 47 tag as Lastro accepts it: a 2-3 letter language, then subtags of 2-8 letters or digits. */
export function isLanguageTag(tag: string): boolean {
  return call("isLanguageTag", tag);
}

/** The usual casing: language lower case, script title case, region upper case (pt-br -> pt-BR). */
export function normalizeLanguage(tag: string): string {
  return call("normalizeLanguage", tag);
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
  return call("resolveLanguage", tag);
}

/** What a proposal, feature or proof was written in: its `language`, or en-US when it has none (P-022). */
export function languageOf(x: { language?: string } | undefined | null): string {
  return call("languageOf", x);
}

/**
 * Records the language a text was written in (P-022): the tag, or no field for en-US, so that everything written
 * before (and every en-US workspace) stays byte for byte the same. Never part of a hash.
 */
export function withLanguage<T extends { language?: string }>(x: T, tag?: string | null): T {
  return call("withLanguage", x, tag);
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
  return call("recordTranslatedRead", p, read);
}

/** The system prompt an AI step sends for a language. */
export function languageSystem(system: string, language?: string | null): string {
  return call("languageSystem", system, language);
}

/** An AskJson that asks every AI step to write in `language`. */
export function languageAsk(ask: AskJson, language?: string | null): AskJson {
  return (req) => ask({ ...req, system: languageSystem(req.system, language) });
}

/** One CLI message in a shipped language; a message the table does not know stays as it is. */
export function localizeMessage(language: string, text: string): string {
  return call("localizeMessage", language, text);
}

/** The human-readable fields of a CLI answer (error, note, warnings, pending) in the project's language. */
export function localizeBody<T extends Record<string, unknown>>(language: string, body: T): T {
  return call("localizeBody", language, body);
}
