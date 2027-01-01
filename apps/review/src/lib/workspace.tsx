import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Proposal } from "@lastro/sdk";
import type { ReviewAction, ReviewResult, WorkspaceSnapshot } from "./api-types";
import { setTextLanguage, t } from "./i18n";
import { translatedRead } from "./translation";
import type { Everything } from "./all";
import { HUB } from "./router";

export interface Flash {
  kind: "ok" | "error" | "info";
  text: string;
  detail?: string;
}

interface WorkspaceState {
  data?: WorkspaceSnapshot;
  /** Every worktree's proposals, on the persistent server. */
  hub?: Everything;
  error?: string;
  /** Who reviews through this server: the GitHub CLI's account, else git's user.name. The page cannot change it. */
  reviewer: string;
  /** Apply a review action as the current reviewer. Resolves to the updated proposal, or undefined on failure. */
  act: (proposal: string, action: ReviewAction) => Promise<Proposal | undefined>;
  busy: boolean;
  flash?: Flash;
  dismissFlash: () => void;
  reload: () => Promise<void>;
  /** Change the project's language for every reviewer (writes `.lastro.yaml` through the API). */
  setLanguage: (tag: string) => Promise<void>;
}

/** On the persistent server's own page the workspace is the repository: what its list has, and nothing a page of one worktree needs. */
const asWorkspace = (all: Everything) =>
  ({ dir: "", models: {}, transcripts: {}, runs: {}, stages: {}, demonstrations: {}, ...all, features: all.features.map((f) => ({ ...f, description: "", proofs: [], history: [] })), proposals: all.proposals.map((p) => ({ description: "", prose: "", proofs: [], threads: [], ...p })) }) as unknown as WorkspaceSnapshot;

const Ctx = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<WorkspaceSnapshot>();
  const [hub, setHub] = useState<Everything>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash>();
  const loading = useRef<Promise<void>>();
  const again = useRef(false);

  const reload = useCallback(async () => {
    // Coalesce bursts of change events into one request at a time.
    // A change that comes during a request may be newer than what it read, so one more follows it.
    if (loading.current) {
      again.current = true;
      return loading.current;
    }
    loading.current = (async () => {
      try {
        const r = await fetch(HUB === "" ? "api/proposals" : "api/workspace", { cache: "no-store" });
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? r.statusText);
        setData(HUB === "" ? asWorkspace(body as Everything) : (body as WorkspaceSnapshot));
        if (HUB === "") setHub(body as Everything);
        // The page of a proposal says which worktrees hold it; without the answer it just does not.
        else if (HUB) void fetch(`${HUB}api/proposals`, { cache: "no-store" }).then(async (all) => all.ok && setHub((await all.json()) as Everything)).catch(() => undefined);
        setError(undefined);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        loading.current = undefined;
      }
      if (again.current) {
        again.current = false;
        await reload();
      }
    })();
    return loading.current;
  }, []);

  useEffect(() => {
    void reload();
    // Live updates: another reviewer on this server, an agent running the CLI, or a git pull.
    const es = typeof EventSource !== "undefined" ? new EventSource("api/events") : undefined;
    es?.addEventListener("change", () => void reload());
    return () => es?.close();
  }, [reload]);

  // Draw every label in the project's language before the pages render.
  setTextLanguage(data?.language?.texts ?? "en-US");

  const reviewer = data?.reviewer ?? "";

  const act = useCallback(
    async (proposal: string, action: ReviewAction) => {
      setBusy(true);
      try {
        const r = await fetch(`api/proposals/${encodeURIComponent(proposal)}/review`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          // Sent from a page shown translated: the action counts for the original, and the read is noted (P-022).
          body: JSON.stringify({ action, ...(translatedRead(proposal) ? { translated: translatedRead(proposal) } : {}) }),
        });
        const body = await r.json();
        if (r.status === 202) {
          setFlash({ kind: "info", text: body.error, detail: body.request ? `${t("Request")}: ${body.request}\n${t("Answer")}: ${body.answer}` : undefined });
          return undefined;
        }
        if (!r.ok) {
          setFlash({ kind: "error", text: body.error ?? r.statusText });
          return undefined;
        }
        const res = body as ReviewResult;
        setData((d) => (d ? { ...d, proposals: d.proposals.map((p) => (p.slug === res.proposal.slug ? res.proposal : p)) } : d));
        setFlash(res.note ? { kind: "info", text: res.note } : res.proposal.hash && res.proposal.status === "approved" ? { kind: "ok", text: t("{name} is approved: every intent is reviewed, and its proofs can be derived.", { name: res.proposal.name }) } : undefined);
        return res.proposal;
      } catch (e) {
        setFlash({ kind: "error", text: (e as Error).message });
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const setLanguage = useCallback(async (tag: string) => {
    try {
      const r = await fetch("api/language", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: tag }) });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? r.statusText);
      setData((d) => (d ? { ...d, language: body } : d));
    } catch (e) {
      setFlash({ kind: "error", text: (e as Error).message });
    }
  }, []);

  const value = useMemo<WorkspaceState>(
    () => ({ data, hub, error, reviewer, act, busy, flash, dismissFlash: () => setFlash(undefined), reload, setLanguage }),
    [data, hub, error, reviewer, act, busy, flash, reload, setLanguage],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): WorkspaceState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace outside WorkspaceProvider");
  return v;
}
