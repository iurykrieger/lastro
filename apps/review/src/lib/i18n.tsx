import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * The app's own words in English or Portuguese (P-024). Only this reviewer's view changes (D2): the choice is kept in
 * this browser, and the text of intents, features, decisions and proofs is shown as it was written.
 */
export type Lang = "en" | "pt";

const KEY = "lastro:lang";

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** The English words, or their Portuguese translation when the reviewer chose Português. */
  t: (en: string, pt: string) => string;
}

const Ctx = createContext<I18n>({ lang: "en", setLang: () => {}, t: (en) => en });

function saved(): Lang {
  try {
    return localStorage.getItem(KEY) === "pt" ? "pt" : "en";
  } catch {
    return "en";
  }
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(saved);
  const setLang = useCallback((l: Lang) => {
    set(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* private mode: the choice lasts until the reload */
    }
    document.documentElement.lang = l === "pt" ? "pt-BR" : "en";
  }, []);
  const value = useMemo<I18n>(() => ({ lang, setLang, t: (en, pt) => (lang === "pt" ? pt : en) }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
export const useT = () => useContext(Ctx).t;

/** "1 intent" / "3 intents", in the reviewer's language. */
export function plural(t: I18n["t"], n: number, en: [string, string], pt: [string, string]): string {
  return `${n} ${t(n === 1 ? en[0] : en[1], n === 1 ? pt[0] : pt[1])}`;
}
