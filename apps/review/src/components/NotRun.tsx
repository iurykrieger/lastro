import { useState } from "react";
import { PauseCircle } from "lucide-react";
import { waivableOf, type Proposal } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { Textarea } from "@lastro/ui/components/ui/textarea";
import { Person } from "@/components/bits";
import { useWorkspace } from "@/lib/workspace";
import { t } from "@/lib/i18n";

/**
 * The regressions of the last run that could not run on this machine (P-aplicar-com-regressoes-de-ambiente): each with
 * its note, and a reviewer can waive it with a reason so the proposal can be applied. A waived proof stays "not run":
 * it is never shown as passed.
 */
export function NotRunRegressions({ p }: { p: Proposal }) {
  const items = waivableOf(p);
  if (!items.length) return null;
  return (
    <section className="grid gap-2 rounded-xl border bg-card p-4 text-sm" aria-labelledby="not-run" data-testid="not-run">
      <h3 id="not-run" className="font-medium">
        {t("Not run here (not a failure of the code)")}
      </h3>
      <p className="text-xs text-muted-foreground">{t("These regressions could not run on this machine. A reviewer can waive each one, with a reason, so the proposal can be applied; a waived proof is never counted as passed.")}</p>
      <ul className="grid gap-2">
        {items.map(({ outcome, waiver }) => (
          <NotRunItem key={outcome.proof} p={p} proof={outcome.proof} feature={outcome.feature} note={outcome.note} waiver={waiver} />
        ))}
      </ul>
    </section>
  );
}

function NotRunItem({ p, proof, feature, note, waiver }: { p: Proposal; proof: string; feature: string; note?: string; waiver?: { by: string; reason: string } }) {
  const { act, busy, reviewer } = useWorkspace();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <li className="grid gap-1 rounded-lg border p-3" data-proof={proof}>
      <p className="flex flex-wrap items-center gap-2">
        <PauseCircle className="size-4 text-muted-foreground" aria-hidden />
        <span className="font-mono text-xs">{proof}</span>
        <span className="text-xs text-muted-foreground">{feature}</span>
        <span className="text-xs text-muted-foreground">{t("not run")}</span>
      </p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {waiver ? (
        <p className="flex items-center gap-2 text-xs" data-testid="waiver">
          {t("Waived by")} <Person name={waiver.by} />: {waiver.reason}
        </p>
      ) : !asking ? (
        <div>
          <Button size="sm" variant="outline" disabled={busy || !reviewer} onClick={() => setAsking(true)}>
            {t("Waive")}
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (await act(p.id, { type: "waive", proof, reason: reason.trim() })) setAsking(false);
          }}
        >
          <Textarea aria-label={t("Why can it be applied without this proof?")} placeholder={t("Why can it be applied without this proof?")} value={reason} onChange={(ev) => setReason(ev.target.value)} rows={2} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy || !reason.trim()}>
              {t("Waive")}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
