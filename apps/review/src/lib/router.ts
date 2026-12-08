import { useEffect, useState } from "react";

/**
 * Hash routing, so links can be shared between reviewers of the same server:
 *   #/proposals                     every proposal
 *   #/proposals/P-001               a proposal's conversation
 *   #/proposals/P-001/features      the features it changes; /features/UC-005 one feature, /features/UC-005/I-01 one intent
 *   #/proposals/P-001/proofs        its intents and proofs; /proofs/I-01 one intent, /proofs/I-01/PF-01 one proof
 *   #/proposals/P-001/runs          its proof runs
 *   #/usecases                      the application's use cases
 *   #/usecases/UC-005               one use case, its proofs and history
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
