import type { Proposal } from "@lastro/sdk";
import { t } from "@/lib/i18n";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const DOT = { waiting: "bg-amber-500", told: "bg-proved", none: "bg-muted-foreground" };

/** Whether the agent hears about this review: a stopped conversation waits, the agent was told, or nobody waits. */
export function WakeLine({ p }: { p: Proposal }) {
  const wake = useWorkspace().data?.wake?.[p.slug];
  if (!wake || p.status === "draft" || p.status === "applied" || p.status === "closed") return null;
  const text =
    wake.state === "waiting"
      ? t("A conversation is waiting for your review")
      : wake.state === "told"
        ? t("Agent told at {time}", { time: new Date(wake.at!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
        : t("No conversation is waiting. Go back to the conversation when you finish.");
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground" role="status" data-testid="wake-state" data-state={wake.state}>
      <span className={cn("mt-1 size-2 shrink-0 rounded-full", DOT[wake.state])} aria-hidden />
      {text}
    </p>
  );
}
