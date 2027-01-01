/**
 * Translation in the reviewer's browser (P-022, F-087). It is a reading aid of the review app, not a step of the
 * Lastro framework: nothing here writes to `.lastro/`, and no text is sent to a server.
 *
 * The engine is the browser's built-in translator (Chrome's on-device Translator API) when it has one for the pair,
 * and otherwise an open translation model (NLLB-200, distilled) run in the page with Transformers.js, downloaded once.
 * Translations are cached in the browser's storage, keyed by a hash of the original text: a page translated once
 * opens translated the next time, and a changed original (another hash) is translated again.
 *
 * Ids, code spans, URLs and LSL never reach the engine: they are swapped for placeholders and put back after.
 */

/** Translates one text from one language into another. */
export type Translate = (text: string) => Promise<string>;

/** What the reviewer sees when no engine can translate a pair. */
export class TranslationUnavailable extends Error {}

const CACHE_PREFIX = "lastro-review:translation:";

/** The base language of a BCP 47 tag ("pt-BR" -> "pt"). */
export const baseLanguage = (tag: string) => tag.split("-")[0]!.toLowerCase();

/** Two tags name the same language when their base languages match (en-US and en-GB read alike). */
export const sameLanguage = (a: string, b: string) => baseLanguage(a) === baseLanguage(b);

// NLLB-200's codes for the languages a reviewer is likely to read; another base language has no fallback model.
const NLLB: Record<string, string> = {
  en: "eng_Latn",
  pt: "por_Latn",
  es: "spa_Latn",
  fr: "fra_Latn",
  de: "deu_Latn",
  it: "ita_Latn",
  nl: "nld_Latn",
  pl: "pol_Latn",
  ja: "jpn_Jpan",
  zh: "zho_Hans",
  ko: "kor_Hang",
};

export const FALLBACK_MODEL = "Xenova/nllb-200-distilled-600M";

interface BuiltInTranslator {
  translate(text: string): Promise<string>;
}
interface BuiltInTranslatorApi {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(o: { sourceLanguage: string; targetLanguage: string }): Promise<BuiltInTranslator>;
}

const engines = new Map<string, Promise<Translate>>();

/** The engine for a pair: the browser's own translator when it can, else the bundled model. */
export function engineFor(from: string, to: string): Promise<Translate> {
  const key = `${baseLanguage(from)}>${baseLanguage(to)}`;
  let e = engines.get(key);
  if (!e) {
    e = pickEngine(baseLanguage(from), baseLanguage(to));
    engines.set(key, e);
    e.catch(() => engines.delete(key)); // try again next time
  }
  return e;
}

/** The promise, or a rejection once `ms` pass: a built-in translator that never answers must not hold the page. */
function within<T>(ms: number, p: Promise<T>): Promise<T> {
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error(`no answer in ${ms} ms`)), ms);
    p.then(
      (v) => (clearTimeout(timer), ok(v)),
      (e) => (clearTimeout(timer), fail(e)),
    );
  });
}

async function pickEngine(from: string, to: string): Promise<Translate> {
  const api = (globalThis as { Translator?: BuiltInTranslatorApi }).Translator;
  if (api) {
    try {
      const pair = { sourceLanguage: from, targetLanguage: to };
      if ((await within(10_000, api.availability(pair))) !== "unavailable") {
        // The first use may download the language pack.
        const t = await within(120_000, api.create(pair));
        return (text) => t.translate(text);
      }
    } catch {
      // fall through to the bundled model
    }
  }
  const src = NLLB[from];
  const tgt = NLLB[to];
  if (!src || !tgt) throw new TranslationUnavailable(`no local translation model for ${from} to ${to}`);
  try {
    const { pipeline } = await import("@huggingface/transformers");
    const translator = await pipeline("translation", FALLBACK_MODEL, { dtype: "q8" });
    return async (text) => {
      const out = (await translator(text, { src_lang: src, tgt_lang: tgt } as never)) as { translation_text: string }[];
      return out[0]?.translation_text ?? text;
    };
  } catch (e) {
    throw new TranslationUnavailable(`the local translation model could not load: ${(e as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// What must not be translated
// ---------------------------------------------------------------------------

const KEEP = [
  /```[\s\S]*?```/g, // code blocks
  /`[^`\n]+`/g, // code spans (commands, paths, LSL)
  /https?:\/\/\S+/g, // links
  /\b(?:[A-Z]{1,3}\d+|[a-z0-9]+(?:-[a-z0-9]+)*)\.I\d+\b/g, // an intent of a proposal, by its id or its slug (P12.I1, review-from-the-chat.I1)
  /\b(?:PRF|[PFI])\d+\b/g, // ids of proposals, features, proofs and intents
  /\b[PFM]-[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:I-\d+|PF-\d+|F-[a-z0-9]+(?:-[a-z0-9]+)*))?(?![\w-])/g, // models, and the ids older texts cite (P-<slug>.I-01)
  /\b(?:I|PF)-\d+\b/g, // short ids in older texts
  /\b[DT]\d+\b/g, // decisions and threads
];

/** The text with every part that must stay as it is swapped for a numbered placeholder. */
export function protect(text: string): { masked: string; kept: string[] } {
  const kept: string[] = [];
  let masked = text;
  for (const re of KEEP)
    masked = masked.replace(re, (m) => {
      kept.push(m);
      return `⟦${kept.length - 1}⟧`;
    });
  return { masked, kept };
}

/** Puts the kept parts back; a placeholder the engine dropped is appended, so nothing kept is lost. */
export function restore(text: string, kept: string[]): string {
  const used = new Set<number>();
  let out = text.replace(/⟦\s*(\d+)\s*⟧/g, (m, n: string) => {
    const i = Number(n);
    if (kept[i] === undefined) return m;
    used.add(i);
    return kept[i]!;
  });
  // Restoration runs in reverse order of masking: a kept part may hold an earlier placeholder.
  for (let pass = 0; pass < KEEP.length && /⟦\d+⟧/.test(out); pass++) out = out.replace(/⟦(\d+)⟧/g, (m, n: string) => kept[Number(n)] ?? m);
  const lost = kept.filter((_, i) => !used.has(i) && !out.includes(kept[i]!));
  return lost.length ? `${out} ${lost.join(" ")}` : out;
}

// ---------------------------------------------------------------------------
// The cache, in the browser's storage only
// ---------------------------------------------------------------------------

/** SHA-256 of the original text and its language: the key a translation is kept under. */
export async function originalHash(text: string, from: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${baseLanguage(from)}\n${text}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const cacheKey = (to: string, hash: string) => `${CACHE_PREFIX}${baseLanguage(to)}:${hash}`;

function cached(to: string, hash: string): string | undefined {
  try {
    return localStorage.getItem(cacheKey(to, hash)) ?? undefined;
  } catch {
    return undefined;
  }
}

function keep(to: string, hash: string, text: string) {
  try {
    localStorage.setItem(cacheKey(to, hash), text);
  } catch {
    // A full or refused storage only means translating again next time.
  }
}

/**
 * Translates texts into `to`, each from its own language, using the cache first. Texts already in `to` are left
 * out. Resolves to a map from each original text to its translation.
 */
export async function translateTexts(items: { text: string; from: string }[], to: string, onProgress?: (done: number, total: number) => void): Promise<Map<string, string>> {
  const todo = new Map<string, string>();
  for (const { text, from } of items) if (text.trim() && !sameLanguage(from, to) && !todo.has(text)) todo.set(text, from);
  const out = new Map<string, string>();
  let done = 0;
  for (const [text, from] of todo) {
    const hash = await originalHash(text, from);
    let translated = cached(to, hash);
    if (translated === undefined) {
      const engine = await engineFor(from, to);
      const { masked, kept } = protect(text);
      // Paragraph by paragraph: engines translate sentences, and Markdown keeps its blank lines.
      const parts = await Promise.all(masked.split(/(\n\s*\n)/).map((part) => (/^\n\s*\n$/.test(part) || !part.trim() ? part : engine(part))));
      translated = restore(parts.join(""), kept);
      keep(to, hash, translated);
    }
    out.set(text, translated);
    onProgress?.(++done, todo.size);
  }
  return out;
}
