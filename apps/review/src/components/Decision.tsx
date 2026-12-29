import { useState } from "react";
import { CircleHelp } from "lucide-react";
import type { Proposal, ProposalDecision } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Button } from "@lastro/ui/components/ui/button";
import { Label } from "@lastro/ui/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@lastro/ui/components/ui/radio-group";
import { useWorkspace } from "@/lib/workspace";
import { Person } from "@/components/bits";
import { ChatAnswers } from "@/components/ChatAnswers";
import { reviewOpen, shortId } from "@/lib/review";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { useTx } from "@/lib/translation";

/** A question the extraction (or derivation) could not settle from the prose. The team answers it. */
export function DecisionView({ p, d }: { p: Proposal; d: ProposalDecision }) {
  const tx = useTx();
  const { act, busy, reviewer } = useWorkspace();
  const [editing, setEditing] = useState(d.chosen === undefined);
  const [choice, setChoice] = useState<string>(String(d.chosen ?? d.recommended ?? 0));
  const answered = d.chosen !== undefined;
  const chosen = answered ? d.options[d.chosen!] : undefined;
  const name = `decision-${d.id}`;
  return (
    <article className={cn("rounded-xl border p-4", answered ? "bg-card" : "border-evidence/50 bg-evidence-soft/40")} data-testid="decision" data-decision={d.id}>
      {/* The decision's name on top (I-06), then what it comes from and what it affects. */}
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold" data-testid="decision-name">
        <CircleHelp className="size-4 text-evidence" aria-hidden />
        {t("Decision {id}", { id: d.id })}
        {d.name && <span className="font-normal text-muted-foreground">· {tx(d.name)}</span>}
        {answered ? <Badge variant="proved" className="ml-auto">{t("Answered")}</Badge> : <Badge variant="evidence" className="ml-auto">{t("Needs an answer")}</Badge>}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("from {origin}", { origin: t(d.origin) })}
        {d.intents.length > 0 && <> · {t("affects {ids}", { ids: d.intents.map(shortId).join(", ") })}</>}
      </p>
      <p className="mt-2 font-medium">{tx(d.question)}</p>
      <ChatAnswers p={p} on={d.id} />
      {answered && !editing ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <span data-testid="decision-chosen">
            → <strong>{tx(chosen?.label)}</strong>
            {chosen?.consequence ? <span className="text-muted-foreground">: {tx(chosen.consequence)}</span> : null}
          </span>
          {d.answeredBy && (
            <span className="flex items-center gap-1.5 text-muted-foreground" data-testid="decision-by">
              <Person name={d.answeredBy} className="size-5" /> {t("{name} chose this option", { name: d.answeredBy })}
            </span>
          )}
          {reviewOpen(p) && (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={!reviewer}>
              {t("Change answer")}
            </Button>
          )}
        </div>
      ) : (
        <form
          className="mt-3 grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act(p.slug, { type: "answer", decision: d.id, option: Number(choice) })) setEditing(false);
          }}
        >
          <RadioGroup value={choice} onValueChange={setChoice} aria-label={d.question}>
            {d.options.map((o, k) => (
              <div key={k} className="flex items-start gap-2.5">
                <RadioGroupItem value={String(k)} id={`${name}-${k}`} className="mt-0.5" />
                <Label htmlFor={`${name}-${k}`} className="grid gap-0.5 font-normal leading-snug">
                  <span className="font-medium">
                    {tx(o.label)} {k === d.recommended && <Badge variant="outline" className="ml-1 align-middle">{t("Recommended")}</Badge>}
                  </span>
                  {o.consequence && <span className="text-muted-foreground">{tx(o.consequence)}</span>}
                </Label>
              </div>
            ))}
          </RadioGroup>
          {reviewOpen(p) && (
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy || !reviewer}>
                {t("Answer")}
              </Button>
              {answered && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  {t("Cancel")}
                </Button>
              )}
            </div>
          )}
        </form>
      )}
    </article>
  );
}
