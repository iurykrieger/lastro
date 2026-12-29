// The Decisions tab: the questions the AI could not settle from the prose, which only a reviewer can answer. The
// Conversation keeps one line per decision that leads here, so there is a single place to answer.
import { CircleCheck, CircleHelp } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { ProposalAside } from "@/components/Conversation";
import { DecisionView } from "@/components/Decision";
import { reviewOpen } from "@/lib/review";
import { cn } from "@/lib/utils";
import { plural, t } from "@/lib/i18n";

export function DecisionsTab({ p, at }: { p: Proposal; at?: string }) {
  const open = p.decisions.filter((d) => d.chosen === undefined).length;
  const total = p.decisions.length;
  const waits = open > 0 && reviewOpen(p);
  const Icon = waits ? CircleHelp : CircleCheck;
  if (!total) return <p className="text-sm text-muted-foreground">{t("This proposal has no decision for you.")}</p>;
  return (
    <div className="mx-auto grid w-full max-w-[80rem] gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
      <div className="grid w-full min-w-0 gap-4" data-testid="decisions">
        <header className="flex items-start gap-3" data-testid="decisions-header">
          <Icon className={cn("mt-1 size-5 shrink-0", waits ? "text-evidence" : "text-proved")} aria-hidden />
          <div className="grid min-w-0 flex-1 gap-1">
            <h2 className="text-lg font-semibold leading-snug">{open ? plural(open, "{n} decision depends on you", "{n} decisions depend on you") : t("Every decision answered")}</h2>
            <p className="measure text-sm text-muted-foreground">
              {waits ? t("The proposal's text does not settle these points and the AI does not choose for you. The proposal is only approved once they are answered.") : t("These are the answers the proposal follows.")}
            </p>
          </div>
          <span className="mt-1 hidden shrink-0 text-sm tabular-nums sm:block text-muted-foreground" data-testid="decisions-progress">
            {t("{n} of {total} answered", { n: total - open, total })}
          </span>
        </header>
        {p.decisions.map((d) => (
          <DecisionView key={d.id} p={p} d={d} at={at === d.id} />
        ))}
      </div>
      <ProposalAside p={p} className="hidden xl:sticky xl:top-[4.5rem] xl:grid xl:max-h-[calc(100vh-5.5rem)] xl:overflow-y-auto" />
    </div>
  );
}
