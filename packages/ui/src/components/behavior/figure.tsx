// Lastro Behavior picture: one figure (any picture kind) with its title, its origin and the rule it shows.
import { Sparkles } from "lucide-react";
import type { Figure, Picture } from "../../lib/behavior";
import { Badge } from "../ui/badge";
import { DecisionTable, ValueTable } from "./decision-table";
import { HeatMap } from "./heat-map";
import { NodeGraph } from "./node-graph";
import { SeriesChart } from "./series-chart";
import { Wireframe } from "./wireframe";

export function PictureView({ picture }: { picture: Picture }) {
  switch (picture.kind) {
    case "decision":
      return (
        <div className="grid gap-3">
          {picture.heat && <HeatMap heat={picture.heat} outcomes={picture.outcomes} />}
          <DecisionTable inputs={picture.inputs} output={picture.output} rows={picture.rows} outcomes={picture.outcomes} />
          <p className="text-xs text-muted-foreground" data-testid="space">
            Covers all {picture.space.toLocaleString("en-US")} input combinations, the whole space the proof checks.
          </p>
        </div>
      );
    case "heatmap":
      return <HeatMap heat={picture.heat} outcomes={picture.outcomes} />;
    case "table":
      return <ValueTable fields={picture.fields} rows={picture.rows} />;
    case "line":
    case "bar":
      return <SeriesChart kind={picture.kind} fields={picture.fields} rows={picture.rows} />;
    case "statechart":
    case "flow":
    case "graph":
      return <NodeGraph kind={picture.kind} nodes={picture.nodes} edges={picture.edges} />;
    case "layout":
      return <Wireframe blocks={picture.blocks} />;
  }
}

/** No picture stands alone: the rule it shows is printed beside it. */
export function FigureView({ figure }: { figure: Figure }) {
  return (
    <section
      className="grid min-w-0 gap-2 rounded-lg border bg-card p-3"
      data-testid="figure"
      data-origin={figure.origin}
      data-kind={figure.picture.kind}
      aria-label={figure.title}
    >
      <header className="flex flex-wrap items-center gap-2">
        <h5 className="text-sm font-medium">{figure.title}</h5>
        {figure.origin === "ai" && (
          <Badge
            variant="outline"
            className="gap-1"
            data-testid="proposed-by-ai"
            title="A view extracted with the intent. Approving the intent approves it; it decides no verdict."
          >
            <Sparkles className="size-3" aria-hidden /> Proposed by the AI
          </Badge>
        )}
      </header>
      <PictureView picture={figure.picture} />
      {figure.rule?.length ? (
        <pre className="overflow-x-auto rounded-md bg-muted/60 p-2 font-mono text-[11px] leading-relaxed" data-testid="rule">
          {figure.rule.join("\n\n")}
        </pre>
      ) : null}
    </section>
  );
}
