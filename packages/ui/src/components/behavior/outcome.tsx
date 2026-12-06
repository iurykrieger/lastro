// Lastro Behavior picture: the outcome legend and swatches shared by the heat map and the decision table.
import { ANY, CONFLICT, seriesColor } from "../../lib/behavior";
import { cn } from "../../lib/utils";

/** The fill of an outcome: its categorical slot, a hatch for "any output", the fail color for a conflict. */
export function outcomeStyle(outcome: string, outcomes: string[]): React.CSSProperties {
  if (outcome === ANY)
    return {
      background: "repeating-linear-gradient(45deg, hsl(var(--muted)), hsl(var(--muted)) 4px, hsl(var(--border)) 4px, hsl(var(--border)) 6px)",
    };
  if (outcome === CONFLICT)
    return {
      background: "hsl(var(--fail-soft))",
      outline: "1px solid hsl(var(--fail))",
      outlineOffset: "-1px",
    };
  if (!outcome) return { background: "transparent" };
  return { background: seriesColor(outcomes.indexOf(outcome)) };
}

export function Swatch({ outcome, outcomes, className }: { outcome: string; outcomes: string[]; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-3 shrink-0 rounded-[3px]", className)} style={outcomeStyle(outcome, outcomes)} />;
}

/** Always present: identity is never carried by color alone. */
export function OutcomeLegend({ outcomes, extra = [] }: { outcomes: string[]; extra?: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend" data-testid="legend">
      {[...outcomes, ...extra].map((o) => (
        <li key={o} className="flex items-center gap-1.5">
          <Swatch outcome={o} outcomes={outcomes} />
          <span className="text-foreground">{o}</span>
        </li>
      ))}
    </ul>
  );
}
