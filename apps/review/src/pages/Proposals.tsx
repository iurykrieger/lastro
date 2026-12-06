import { MessageSquare } from "lucide-react";
import { pendingProposal } from "@lastro/sdk";
import { Empty, ProposalStatusBadge } from "@/components/bits";
import { counts, waitsFor } from "@/lib/review";
import { href } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { plural, t } from "@/lib/i18n";

export function ProposalsPage() {
  const { data, reviewer } = useWorkspace();
  const proposals = [...(data?.proposals ?? [])].reverse();
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("Proposals")}</h1>
        <p className="text-sm text-muted-foreground">{t("Every change starts as prose. Lastro reads it into intents, and you review the intents instead of the code.")}</p>
      </div>
      {!proposals.length && (
        <Empty>
          {t("No proposals in {dir} yet.", { dir: data?.dir ?? ".lastro" })} {t("Run")} <code className="font-mono">lastro propose &lt;prose-file&gt;</code> {t("to start one.")}
        </Empty>
      )}
      <ul className="grid divide-y rounded-xl border bg-card">
        {proposals.map((p) => {
          const c = counts(p);
          const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
          const pending = pendingProposal(p).length;
          const threads = p.threads.filter((t) => !t.resolved).length;
          return (
            <li key={p.id} data-testid="proposal-row">
              <a href={href(`proposals/${p.id}`)} className="grid gap-1 px-4 py-3 hover:bg-accent/50">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{p.id}</span>
                  <span className="font-semibold">{p.name}</span>
                  <ProposalStatusBadge status={p.status} />
                  {mine > 0 && <span className="rounded-full bg-evidence-soft px-2 py-0.5 text-xs font-medium text-evidence">{t("{n} waiting for you", { n: mine })}</span>}
                </span>
                <span className="line-clamp-2 text-sm text-muted-foreground">{p.description}</span>
                <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>{t("submitted by {name}", { name: p.submittedBy })}</span>
                  <span>
                    {t("{settled}/{total} intents settled", { settled: c.settled, total: p.intents.length })}
                  </span>
                  <span>{plural(p.useCases.length, "{n} use case touched", "{n} use cases touched")}</span>
                  {pending > 0 && <span>{t("{n} blocking", { n: pending })}</span>}
                  {threads > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="size-3" aria-hidden /> {t("{n} open", { n: threads })}
                    </span>
                  )}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
