/**
 * The review app's translations (P-022): which pages are shown translated, the translated texts, and the read in
 * translation each review action carries. State lives in this browser only.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sameLanguage, translateTexts } from "./translate";

/** A text to translate and the language it was written in. */
export interface SourceText {
  text: string;
  from: string;
}

const ON_KEY = "lastro-review:translated";

interface TranslationState {
  /** The project's language: what texts are translated into. */
  to: string;
  /** Scopes (a proposal, a use case, a list) shown translated. */
  on: ReadonlySet<string>;
  /** Original text -> translation, for the project's language. */
  texts: ReadonlyMap<string, string>;
  busy: ReadonlySet<string>;
  error?: string;
  translate: (scope: string, items: SourceText[]) => Promise<void>;
  showOriginal: (scope: string) => void;
}

const Ctx = createContext<TranslationState | null>(null);

function readOn(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(ON_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function writeOn(on: Set<string>) {
  try {
    localStorage.setItem(ON_KEY, JSON.stringify([...on]));
  } catch {
    // storage refused: the choice holds for this visit
  }
}

// The proposal pages shown translated, with the language pair, for the review actions sent from them.
const reads = new Map<string, { from: string; to: string }>();

/** The read in translation a review action on `proposal` carries, if its page is shown translated. */
export function translatedRead(proposal: string): { from: string; to: string } | undefined {
  return reads.get(proposal);
}

export function TranslationProvider({ to, children }: { to: string; children: ReactNode }) {
  const [on, setOn] = useState<Set<string>>(readOn);
  const [texts, setTexts] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string>();
  const target = useRef(to);

  // Another project language: earlier translations are for another target.
  useEffect(() => {
    if (target.current !== to) {
      target.current = to;
      setTexts(new Map());
    }
  }, [to]);

  const translate = useCallback(
    async (scope: string, items: SourceText[]) => {
      setBusy((b) => new Set(b).add(scope));
      setError(undefined);
      try {
        const got = await translateTexts(items, to);
        setTexts((m) => new Map([...m, ...got]));
        setOn((s) => {
          const n = new Set(s).add(scope);
          writeOn(n);
          return n;
        });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy((b) => {
          const n = new Set(b);
          n.delete(scope);
          return n;
        });
      }
    },
    [to],
  );

  const showOriginal = useCallback((scope: string) => {
    setOn((s) => {
      const n = new Set(s);
      n.delete(scope);
      writeOn(n);
      return n;
    });
  }, []);

  const value = useMemo<TranslationState>(() => ({ to, on, texts, busy, error, translate, showOriginal }), [to, on, texts, busy, error, translate, showOriginal]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function useTranslationState(): TranslationState | null {
  return useContext(Ctx);
}

interface Scope {
  id: string;
  items: SourceText[];
  /** Set on a proposal page: review actions sent from it note the read in translation. */
  proposal?: string;
}

const ScopeCtx = createContext<Scope | null>(null);

/** A page (or list) that can be shown translated as a whole. */
export function TranslationScope({ id, items, proposal, children }: Scope & { children: ReactNode }) {
  const st = useTranslationState();
  const scope = useMemo(() => ({ id, items, proposal }), [id, items, proposal]);
  const on = !!st?.on.has(id);
  const missing = on && st ? items.some((x) => !sameLanguage(x.from, st.to) && x.text.trim() && !st.texts.has(x.text)) : false;

  // A page translated once opens translated: fill in what the cache (or the engine) has.
  useEffect(() => {
    if (missing && st && !st.busy.has(id)) void st.translate(id, items);
  }, [missing, st, id, items]);

  // Review actions sent while the page is shown translated carry the language pair.
  const from = items.find((x) => st && !sameLanguage(x.from, st.to))?.from;
  useEffect(() => {
    if (!proposal) return;
    if (on && from && st) reads.set(proposal, { from, to: st.to });
    else reads.delete(proposal);
    return () => {
      reads.delete(proposal);
    };
  }, [proposal, on, from, st]);

  return <ScopeCtx.Provider value={scope}>{children}</ScopeCtx.Provider>;
}

/** The scope's translation controls: whether there is something to translate, and the state of the page. */
export function useTranslationControls() {
  const st = useTranslationState();
  const scope = useContext(ScopeCtx);
  if (!st || !scope) return undefined;
  const foreign = scope.items.filter((x) => x.text.trim() && !sameLanguage(x.from, st.to));
  const languages = [...new Set(foreign.map((x) => x.from))];
  return {
    to: st.to,
    from: languages,
    needed: foreign.length > 0,
    on: st.on.has(scope.id),
    busy: st.busy.has(scope.id),
    error: st.error,
    translate: () => st.translate(scope.id, scope.items),
    showOriginal: () => st.showOriginal(scope.id),
  };
}

/** `tx(text)`: the text as the page shows it, translated when the page is shown translated. */
export function useTx(): (text: string | undefined) => string {
  const st = useTranslationState();
  const scope = useContext(ScopeCtx);
  const on = !!(st && scope && st.on.has(scope.id));
  return useCallback((text: string | undefined) => (text === undefined ? "" : on ? (st!.texts.get(text) ?? text) : text), [on, st]);
}
