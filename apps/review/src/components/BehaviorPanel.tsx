import { useMemo } from "react";
import { Hourglass } from "lucide-react";
import type { Proposal, ProposalIntent } from "@lastro/sdk";
import { FigureView } from "@lastro/ui/components/behavior/figure";
import type { Figure } from "@lastro/ui/lib/behavior";
import { behaviorOf, type Behavior } from "@/lib/behavior";
import { shortId } from "@/lib/review";
import { useWorkspace } from "@/lib/workspace";
import { plural, t } from "@/lib/i18n";
import { useTx } from "@/lib/translation";

/** Pairs a feature's "before" and "after" figures so they sit side by side. */
function arrange(figures: Figure[]): (Figure | [Figure, Figure])[] {
  const out: (Figure | [Figure, Figure])[] = [];
  for (const f of figures) {
    if (f.id.endsWith(":after")) continue;
    const after = f.id.endsWith(":before") ? figures.find((g) => g.id === f.id.replace(/:before$/, ":after")) : undefined;
    out.push(after ? [f, after] : f);
  }
  return out;
}

/**
 * An intent's decided behavior as pictures: computed from the proposal, the models and the proofs, then the
 * views extracted with the intent (labeled as proposed by the AI). Each picture carries the rule it shows.
 */
export function BehaviorPanel({ p, it, feature = it.feature, behavior: given }: { p: Proposal; it: ProposalIntent; feature?: string; behavior?: Behavior }) {
  const { data } = useWorkspace();
  const tx = useTx();
  const computed = useMemo(() => given ?? behaviorOf(p, it, data?.features ?? [], data?.models ?? {}), [given, p, it, data]);
  const behavior = computed;
  const change = p.features.find((c) => c.feature === feature);
  return (
    <section className="grid min-w-0 content-start gap-3" data-testid="behavior" aria-label={t("Behavior of {id}", { id: shortId(it.id) })}>
      {behavior.pending && (
        <div className="grid gap-2 rounded-lg border border-dashed p-3 text-sm" data-testid="behavior-pending">
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <Hourglass className="size-4 shrink-0" aria-hidden />
            <span>
              {t("The picture of the decided behavior appears once the proofs are derived")} (<code>lastro derive</code>).
            </span>
          </p>
          {change && (
            <dl className="grid gap-1 text-xs">
              {change.before && (
                <>
                  <dt className="font-medium">{t("Before")}</dt>
                  <dd className="text-muted-foreground">{tx(change.before)}</dd>
                </>
              )}
              {change.after && (
                <>
                  <dt className="font-medium">{t("After")}</dt>
                  <dd className="text-muted-foreground">{tx(change.after)}</dd>
                </>
              )}
            </dl>
          )}
        </div>
      )}
      {arrange(behavior.figures).map((f) =>
        Array.isArray(f) ? (
          <div key={f[0].id} className="grid gap-3 2xl:grid-cols-2" data-testid="before-after">
            <FigureView figure={f[0]} />
            <FigureView figure={f[1]} />
          </div>
        ) : (
          <FigureView key={f.id} figure={f} />
        ),
      )}
      {behavior.notes.map((n) => (
        <p key={n} className="text-xs text-muted-foreground" data-testid="behavior-note">
          {n}
        </p>
      ))}
    </section>
  );
}

/** The intent's pictures, computed once for the card (which shows the panel only when there is a picture). */
export function useBehavior(p: Proposal, it: ProposalIntent): Behavior {
  const { data } = useWorkspace();
  return useMemo(() => behaviorOf(p, it, data?.features ?? [], data?.models ?? {}), [p, it, data]);
}
