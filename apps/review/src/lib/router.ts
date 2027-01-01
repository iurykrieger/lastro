import { useEffect, useState } from "react";

/**
 * Hash routing, so links can be shared between reviewers of the same server:
 *   #/proposals                     every proposal
 *   #/proposals/<slug>              a proposal
 *   #/proposals/<slug>/features     the features it changes; /features/<feature> one feature, /features/<feature>/I1 one intent
 *   #/proposals/<slug>/proofs       its intents and proofs; /proofs/I1 one intent, /proofs/I1/<proof> one proof
 *   #/proposals/<slug>/runs         its proof runs
 *   #/features                      the application's features
 *   #/features/<slug>               one feature, its proofs and history
 * An id (P12, F81) and the old prefixed forms open the same pages (names.ts).
 */
export interface Route {
  path: string[];
  query: URLSearchParams;
}

export function currentRoute(): Route {
  const raw = location.hash.replace(/^#\/?/, "");
  const at = raw.indexOf("?");
  const p = at < 0 ? raw : raw.slice(0, at);
  // The query decodes itself, so a search text may hold "&", "=" or "%".
  const q = at < 0 ? "" : raw.slice(at + 1);
  return { path: decodeURIComponent(p).split("/").filter(Boolean), query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const on = () => setRoute(currentRoute());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const href = (path: string) => `#/${path.replace(/^\/+/, "")}`;

/**
 * Where the repository's persistent server is from this page: "" on its own page, which shows every worktree's proposals
 * (the server marks it), "../../" on a worktree's (`/w/<folder>/`), and undefined on the server of one workspace.
 */
export const HUB: string | undefined = document.querySelector('meta[name="lastro-hub"]') ? "" : /^\/w\/[^/]+\/$/.test(location.pathname) ? "../../" : undefined;

/** The list of proposals or of features: on the persistent server, the one of every worktree. */
export const listHref = (list: "proposals" | "features") => (HUB ?? "") + href(list);

/**
 * Go to a path with a query. A push adds a history entry (the back button undoes it); a replace does not, for text
 * typed into a search field, and still tells every useRoute about the new address.
 */
export function goTo(path: string, query: string, how: "push" | "replace" = "push") {
  const to = href(query ? `${path}?${query}` : path);
  if (location.hash === to) return;
  if (how === "push") {
    location.hash = to;
    return;
  }
  history.replaceState(history.state, "", to);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
