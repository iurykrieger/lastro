import { GitPullRequest } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { Dot, IdPill, type Tone } from "@/components/Menu";
import { featurePath } from "@/components/ChangesTab";
import { useT } from "@/lib/i18n";
import { shortId } from "@/lib/review";
import { href } from "@/lib/router";

/** One pull request of the stack that implements a proposal. Branch names are never shown. */
export interface PullRequestLink {
  number: number;
  title: string;
  url: string;
  checks?: "passing" | "failing" | "pending";
  intents?: string[];
}

const CHECKS: Record<NonNullable<PullRequestLink["checks"]>, { tone: Tone; en: string; pt: string }> = {
  passing: { tone: "green", en: "Checks passing", pt: "Checks passando" },
  failing: { tone: "red", en: "Checks failing", pt: "Checks falhando" },
  pending: { tone: "amber", en: "Checks running", pt: "Checks rodando" },
};

// ponytail: reads an optional `pullRequests` field until the SDK records the stack (`lastro link`, P-023).
export const pullRequestsOf = (p: Proposal) => ((p as Proposal & { pullRequests?: PullRequestLink[] }).pullRequests ?? []);

/** The stack of pull requests that implement the proposal, bottom first, each with its checks and its intents. */
export function PullRequests({ p }: { p: Proposal }) {
  const t = useT();
  const prs = pullRequestsOf(p);
  return (
    <section className="grid gap-2 rounded-xl border bg-card p-4" aria-labelledby="pr-stack" data-testid="pr-stack">
      <h2 id="pr-stack" className="type-name flex items-center gap-2">
        <GitPullRequest className="size-4" aria-hidden /> {t("Implementation", "Implementação")}
      </h2>
      {!prs.length ? (
        <p className="text-sm text-muted-foreground" data-testid="pr-stack-empty">
          {t("No pull request implements this proposal yet.", "Nenhum pull request implementa esta proposta ainda.")}
        </p>
      ) : (
        <ol className="grid gap-2">
          {prs.map((pr) => {
            const c = pr.checks ? CHECKS[pr.checks] : undefined;
            return (
              <li key={pr.number} className="grid gap-1 rounded-lg border p-2 text-sm" data-testid="pr" data-checks={pr.checks ?? "none"}>
                <a href={pr.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 font-medium hover:underline">
                  {c && <Dot tone={c.tone} label={t(c.en, c.pt)} />}
                  <span className="font-mono text-xs text-muted-foreground">#{pr.number}</span>
                  <span className="min-w-0 flex-1 truncate">{pr.title}</span>
                  <span aria-hidden>↗</span>
                </a>
                <a href={pr.url} target="_blank" rel="noreferrer" className="truncate font-mono text-xs text-muted-foreground hover:underline" data-testid="pr-url">
                  {pr.url.replace(/^https?:\/\//, "")}
                </a>
                {pr.intents?.length ? (
                  <span className="flex flex-wrap gap-1">
                    {pr.intents.map((id) => {
                      const it = p.intents.find((i) => i.id === id || shortId(i.id) === id);
                      return it ? (
                        <a key={id} href={href(featurePath(p, it.useCase, it.id))} title={it.name}>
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
      )}
    </section>
  );
}
