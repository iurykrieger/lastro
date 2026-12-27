// Approve every intent that waits for the reviewer, in the proposal or in one feature, after one confirmation
// (P-approve-everything-at-once). What it covers is `approvalBatch`; the server records it in one write, or not at all.
import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { affectsOf, type Proposal, type ProposalIntent } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@lastro/ui/components/ui/dialog";
import { cn } from "@/lib/utils";
import { plural, t } from "@/lib/i18n";
import { approvalBatch, shortId, stillMissing, type LeftOutWhy } from "@/lib/review";
import { useTx } from "@/lib/translation";
import { useWorkspace } from "@/lib/workspace";

const WHY: Record<LeftOutWhy, string> = {
  amended: "another reviewer amended it",
  thread: "it has an open thread",
  stale: "its feature's text is out of date",
};

function Notice({ title, children, warn, testId }: { title: string; children: ReactNode; warn?: boolean; testId: string }) {
  return (
    <div className={cn("grid gap-0.5 rounded-md px-3 py-2 text-sm", warn ? "bg-evidence-soft text-evidence" : "bg-muted")} data-testid={testId}>
      <p className="font-medium">{title}</p>
      {children}
    </div>
  );
}

/** The button, absent when there is nothing to approve: the proposal's is the screen's primary action, a feature's is not. */
export function ApproveAll({ p, feature }: { p: Proposal; feature?: string }) {
  const { act, busy, reviewer } = useWorkspace();
  const tx = useTx();
  const [open, setOpen] = useState(false);
  const batch = approvalBatch(p, reviewer, feature);
  const n = batch.approve.length;
  if (!n) return null;

  const label = plural(n, "Approve {n} intent", "Approve {n} intents");
  // Each intent once: under the feature asked for, or the first one it affects, naming the others.
  const groups = p.features.filter((c) => !feature || c.feature === feature).map((c) => ({ c, its: batch.approve.filter((i) => feature || i.feature === c.feature) })).filter((g) => g.its.length);
  const affected = new Set(batch.approve.flatMap((i) => affectsOf(i).map((a) => a.feature)));
  const others = (i: ProposalIntent, f: string) => affectsOf(i).filter((a) => a.feature !== f).map((a) => tx(p.features.find((c) => c.feature === a.feature)?.name ?? a.feature));
  const replaced = [...new Set(batch.approve.flatMap((i) => affectsOf(i).flatMap((a) => a.replaces.map((r) => r.proof))))];
  const missing = stillMissing(p, reviewer, batch);
  const lacks = [
    missing.approvals && plural(missing.approvals, "{n} intent needs another reviewer", "{n} intents need another reviewer"),
    missing.decisions && plural(missing.decisions, "{n} decision has no answer", "{n} decisions have no answer"),
    missing.threads && plural(missing.threads, "{n} thread is open", "{n} threads are open"),
  ].filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant={feature ? "outline" : "default"} onClick={() => setOpen(true)} disabled={busy} data-testid={feature ? "approve-feature" : "approve-proposal"}>
        <Check aria-hidden /> {label}
      </Button>
      <DialogContent
        showCloseButton={false}
        // Focus the dialog, not its first focusable child (the list), which would open with a focus ring around it.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        className="flex max-h-[85vh] flex-col gap-0 overflow-hidden bg-card p-0 sm:max-w-xl" data-testid="approve-dialog">
        <DialogHeader className="px-6 pb-4 pt-6">
          <DialogTitle>{plural(n, "Approve {n} intent?", "Approve {n} intents?")}</DialogTitle>
          <DialogDescription>
            {feature ? t("Only those of {name}.", { name: tx(groups[0]!.c.name) }) : plural(affected.size, "In {n} feature.", "In {n} features.")} {t("Your approval is recorded in all of them at once.")}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto border-y px-6 pb-3 pt-1" tabIndex={0} role="region" aria-label={t("Intents to approve")} data-testid="approve-list">
          {groups.map(({ c, its }) => (
            <section key={c.feature} data-testid="approve-group" data-feature={c.feature}>
              <h3 className="sticky top-0 flex justify-between gap-3 bg-card pb-1.5 pt-3 text-sm font-semibold">
                <span>{tx(c.name)}</span>
                <span className="font-normal text-muted-foreground">{its.length}</span>
              </h3>
              <ul className="grid gap-1.5 text-sm">
                {its.map((i) => (
                  <li key={i.id} className="flex gap-3" data-intent={i.id}>
                    <span className="type-id shrink-0 leading-5 text-muted-foreground">{shortId(i.id)}</span>
                    <span>
                      {tx(i.name)}
                      {others(i, c.feature).length > 0 && (
                        <span className="block text-xs text-muted-foreground" data-testid="approve-also">
                          {t("Also changes {names}", { names: others(i, c.feature).join(", ") })}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="grid gap-2 px-6 pb-6 pt-4">
          {batch.leftOut.length > 0 && (
            <Notice warn testId="approve-left-out" title={plural(batch.leftOut.length, "{n} intent stays out, to be seen on its own", "{n} intents stay out, to be seen one by one")}>
              <ul className="max-h-24 overflow-y-auto">
                {batch.leftOut.map(({ intent, why }) => (
                  <li key={intent.id} data-intent={intent.id}>
                    {shortId(intent.id)} {tx(intent.name)}: {t(WHY[why])}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          {replaced.length > 0 && (
            <Notice testId="approve-replaces" title={plural(replaced.length, "{n} existing proof is replaced", "{n} existing proofs are replaced")}>
              <ul className="max-h-24 overflow-y-auto font-mono text-xs">
                {replaced.map((id) => (
                  <li key={id} className="break-all">{id}</li>
                ))}
              </ul>
            </Notice>
          )}
          {lacks.length > 0 && (
            <Notice testId="approve-missing" title={t("Still missing after this")}>
              <p>{lacks.join(" · ")}</p>
            </Notice>
          )}
          <DialogFooter className="mt-2">
            <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                await act(p.id, { type: "approve", intents: batch.approve.map((i) => i.id) });
                setOpen(false);
              }}
            >
              {label}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
