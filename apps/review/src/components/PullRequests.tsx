import { GitPullRequest } from "lucide-react";
import { isSealed, type Proposal, type PullRequestState } from "@lastro/sdk";
import { Dot, IdPill, type Tone } from "@/components/Menu";
import { featurePath } from "@/components/ChangesTab";
import { shortId } from "@/lib/review";
import { href } from "@/lib/router";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** One pull request of the stack that implements a proposal (`lastro link` records url and state). Branch names are never shown. */
export interface PullRequestLink {
  url: string;
  state?: PullRequestState;
  number?: number;
  title?: string;
  checks?: "passing" | "failing" | "pending";
  intents?: string[];
}

const CHECKS: Record<NonNullable<PullRequestLink["checks"]>, { tone: Tone; en: string }> = {
  passing: { tone: "green", en: "Checks passing" },
  failing: { tone: "red", en: "Checks failing" },
  pending: { tone: "amber", en: "Checks running" },
};

/** The linked pull requests in stack order, each with its number (from its address when not recorded). */
export const pullRequestsOf = (p: Proposal): (PullRequestLink & { number: number })[] =>
  ((p.pullRequests ?? []) as PullRequestLink[]).map((x, k) => ({ ...x, number: x.number ?? Number(x.url.match(/\/pull\/(\d+)/)?.[1] ?? k + 1) }));

const STATE: Record<PullRequestState, { tone: Tone; en: string }> = {
  open: { tone: "amber", en: "Open" },
  merged: { tone: "green", en: "Merged" },
  closed: { tone: "red", en: "Closed" },
};

const NODE: Record<NonNullable<PullRequestLink["checks"]> | "none", string> = {
  passing: "border-proved bg-proved-soft text-proved",
  failing: "border-destructive bg-destructive/10 text-destructive",
  pending: "border-evidence bg-evidence-soft text-evidence",
  none: "border-border bg-background text-muted-foreground",
};

/**
 * The stack of pull requests that implement the proposal (a GitHub PR stack): first a line of linked nodes in stack
 * order, base first, each a link to its pull request; then each pull request with its title, address and intents.
 */
export function PullRequests({ p }: { p: Proposal }) {
  const prs = pullRequestsOf(p);
  return (
    <section className="grid gap-2" aria-labelledby="pr-stack" data-testid="pr-stack">
      <h2 id="pr-stack" className="type-label flex items-center gap-1.5 uppercase tracking-wide">
        <GitPullRequest className="size-3.5" aria-hidden /> {t("Implementation")}
      </h2>
      <p className="text-sm text-muted-foreground" data-testid="pr-seal" data-sealed={isSealed(p) ? "true" : "false"}>
        {isSealed(p) ? t("Sealed: its pull requests are merged, so a further change is a new proposal.") : t("Mutable: until its pull requests merge, a further change amends this proposal.")}
      </p>
      {!prs.length ? (
        <p className="text-sm text-muted-foreground" data-testid="pr-stack-empty">
          {t("No pull request implements this proposal yet.")}
        </p>
      ) : (
        <>
          <ol className="flex items-center overflow-x-auto pb-1" aria-label={t("Pull requests in stack order")} data-testid="pr-line">
            {prs.map((pr, k) => {
              const c = pr.checks ? CHECKS[pr.checks] : undefined;
              return (
                <li key={pr.number} className="flex shrink-0 items-center" data-testid="pr-node" data-number={pr.number} data-checks={pr.checks ?? "none"}>
                  {k > 0 && <span aria-hidden className="h-0.5 w-5 bg-border" data-testid="pr-node-line" />}
                  <a
                    href={pr.url}
                    target="_blank"
                    rel="noreferrer"
                    title={`${pr.title ?? pr.url}${c ? ` · ${t(c.en)}` : ""}${pr.state ? ` · ${t(STATE[pr.state].en)}` : ""}`}
                    className={cn("rounded-full border-2 px-2 py-0.5 font-mono text-xs font-semibold hover:underline", NODE[pr.checks ?? "none"])}
                  >
                    #{pr.number}
                  </a>
                </li>
              );
            })}
          </ol>
          <ol className="grid gap-2">
            {prs.map((pr, k) => {
              const c = pr.checks ? CHECKS[pr.checks] : undefined;
              return (
                <li key={pr.number} className="grid min-w-0 gap-0.5 text-sm" data-testid="pr" data-checks={pr.checks ?? "none"}>
                  <a href={pr.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 font-medium hover:underline">
                    <span className="text-xs tabular-nums text-muted-foreground">{k + 1}.</span>
                    {c && <Dot tone={c.tone} label={t(c.en)} />}
                    <span className="font-mono text-xs text-muted-foreground">#{pr.number}</span>
                    <span className="min-w-0 flex-1 truncate">{pr.title ?? pr.url.replace(/^https?:\/\//, "")}</span>
                    {pr.state && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground" data-testid="pr-state" data-state={pr.state}>
                        <Dot tone={STATE[pr.state].tone} label={t(STATE[pr.state].en)} /> {t(STATE[pr.state].en)}
                      </span>
                    )}
                  </a>
                  <a href={pr.url} target="_blank" rel="noreferrer" className="truncate pl-5 font-mono text-xs text-muted-foreground hover:underline" data-testid="pr-url">
                    {pr.url.replace(/^https?:\/\//, "")}
                  </a>
                  {pr.intents?.length ? (
                    <span className="flex flex-wrap gap-1 pl-5">
                      {pr.intents.map((id) => {
                        const it = p.intents.find((i) => i.id === id || shortId(i.id) === id);
                        return it ? (
                          <a key={id} href={href(featurePath(p, it.feature, it.id))} title={it.name}>
                            <IdPill id={shortId(it.id)} />
                          </a>
                        ) : null;
                      })}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
