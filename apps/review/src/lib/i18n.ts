/**
 * The review app's texts in the project's language (P-013, F-079).
 *
 * The workspace snapshot carries the project's language (`.lastro.yaml` `language`, en-US when unset) and the
 * language Lastro's texts are shown in (`texts`: the project's language when Lastro ships it, en-US otherwise). Every
 * label goes through `t(english, vars)`: the English text is the key, `{name}` holes are filled from `vars`, and a text
 * with no translation stays in English. Ids, statuses' values, slugs and everything the reviewers or the AI wrote are
 * shown as they are.
 */
import { PT_BR } from "./messages.pt-BR";

const TABLES: Record<string, Record<string, string>> = { "pt-BR": PT_BR };

let current = "en-US";

/** The language the app's texts are drawn in now. */
export const textLanguage = () => current;

/** Switch the app's texts (the workspace provider calls it whenever the snapshot's language changes). */
export function setTextLanguage(tag: string): void {
  current = TABLES[tag] ? tag : "en-US";
  if (typeof document !== "undefined") document.documentElement.lang = current;
}

/** A label in the current language. */
export function t(en: string, vars?: Record<string, string | number>): string {
  const s = TABLES[current]?.[en] ?? en;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** A count with its noun: plural(n, "intent", "intents") → "3 intents" (or its translation). */
export function plural(n: number, one: string, many: string): string {
  return t(n === 1 ? one : many, { n });
}

/** A day, short: "Jan 5", with the year when it is not this one. */
export function day(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(current, { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}

/** The kit's bilingual words (`words(en, pt)` in @lastro/ui's demonstration views), in the current language. */
export const words = (en: string, pt: string): string => (current === "pt-BR" ? pt : en);
