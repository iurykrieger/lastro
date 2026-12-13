import type { ProofEntry, Proposal } from "@lastro/sdk";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@lastro/ui/components/ui/sheet";
import { BehaviorPanel } from "@/components/BehaviorPanel";
import { IntentCard } from "@/components/IntentCard";
import { DescriptionDiff } from "@/components/FeatureChange";
import { href } from "@/lib/router";
import { plural, t } from "@/lib/i18n";
import { useTx } from "@/lib/translation";

/**
 * The selected intent, opened in a side panel next to the list instead of a new page: its feature before and
 * after, the intent itself (quote, replaced proofs, review buttons) and its Behavior panel. Closing it keeps
 * the list where it was.
 */
export function IntentSheet({ p, id, proofs }: { p: Proposal; id?: string; proofs: Map<string, ProofEntry> }) {
  const tx = useTx();
  const it = p.intents.find((i) => i.id === id);
  const change = it && p.features.find((c) => c.feature === it.feature);
  const close = () => (location.hash = href(`proposals/${p.id}/changes`));
  return (
    <Sheet open={!!it} onOpenChange={(o) => !o && close()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-2xl" data-testid="intent-sheet">
        {it && (
          <>
            <SheetHeader>
              <SheetTitle>
                <span className="mr-2 font-mono text-xs text-muted-foreground">{it.id}</span>
                {tx(it.name)}
              </SheetTitle>
              <SheetDescription>
                {t(it.change === "add" ? "Adds feature {name} ({id})." : it.change === "remove" ? "Removes feature {name} ({id})." : "Changes feature {name} ({id}).", { name: change?.name ?? it.feature, id: it.feature })}
              </SheetDescription>
            </SheetHeader>
            <div className="grid gap-4 px-4 pb-6">
              {change && (
                <section className="grid gap-1 rounded-lg border p-3" aria-label={t("Feature before and after")} data-testid="sheet-feature">
                  <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("Feature before and after")}</h3>
                  <DescriptionDiff before={change.before && tx(change.before)} after={change.after && tx(change.after)} />
                </section>
              )}
              <IntentCard p={p} it={it} proofs={proofs} pictures={false} />
              <BehaviorPanel p={p} it={it} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
