// A row of connected steps, each done, current or still to come: a proposal's stages (P-017). The full graph is drawn
// with React Flow through the AI Elements Canvas pattern, like the Behavior pictures; the compact one is a line of
// dots for lists.
import { MarkerType, type Edge, type Node } from "@xyflow/react";
import { cn } from "../lib/utils";
import { Canvas } from "./ai-elements/canvas";

export type StepState = "done" | "current" | "todo";

export interface StageStep {
  id: string;
  label: string;
  state: StepState;
  /** When the subject entered this step, already formatted. */
  when?: string;
  /** What the step holds, e.g. "7/9 intents settled". */
  detail?: string;
}

/** A step back: the subject returned from a later step to an earlier one. */
export interface StepBack {
  from: string;
  to: string;
  label: string;
}

const STATE_WORD: Record<StepState, string> = { done: "done", current: "current", todo: "to come" };
const NODE_W = 168;
const GAP = 44;

function nodeStyle(state: StepState, closed: boolean) {
  const current = state === "current";
  return {
    background: state === "done" ? "hsl(var(--proved-soft))" : current ? "hsl(var(--card))" : "hsl(var(--background))",
    color: state === "todo" ? "hsl(var(--muted-foreground))" : "hsl(var(--card-foreground))",
    border: current ? `3px solid hsl(var(${closed ? "--muted-foreground" : "--primary"}))` : state === "done" ? "1.5px solid hsl(var(--proved))" : "1.5px dashed hsl(var(--border))",
    borderRadius: 10,
    fontSize: 12,
    width: NODE_W,
    padding: 0,
  };
}

/** The stages as a horizontal graph: done steps filled, the current one highlighted, later ones empty. */
export function StageGraph({
  steps,
  back,
  closed = false,
  label,
  onSelect,
}: {
  steps: StageStep[];
  back?: StepBack;
  closed?: boolean;
  label: string;
  onSelect?: (id: string) => void;
}) {
  const nodes: Node[] = steps.map((s, i) => ({
    id: s.id,
    position: { x: i * (NODE_W + GAP), y: 0 },
    width: NODE_W,
    height: 76,
    data: {
      label: (
        <button
          type="button"
          className="nodrag grid w-full gap-0.5 rounded-[8px] px-2 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="stage-node"
          data-stage={s.id}
          data-state={s.state}
          aria-current={s.state === "current" ? "step" : undefined}
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.(s.id);
          }}
        >
          <span className="flex items-center gap-1.5 font-semibold">
            <span aria-hidden>{s.state === "done" ? "✓" : s.state === "current" ? "●" : "○"}</span>
            {s.label}
          </span>
          <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {s.state === "current" && closed ? "closed here" : STATE_WORD[s.state]}
            {s.when ? ` · ${s.when}` : ""}
          </span>
          {s.detail && <span className="truncate text-[11px] text-muted-foreground">{s.detail}</span>}
        </button>
      ),
    },
    sourcePosition: "right" as Node["sourcePosition"],
    targetPosition: "left" as Node["targetPosition"],
    style: nodeStyle(s.state, closed),
  }));
  const edges: Edge[] = steps.slice(1).map((s, i) => {
    const reached = s.state !== "todo";
    const color = reached ? "hsl(var(--proved))" : "hsl(var(--border))";
    return { id: `e${i}`, source: steps[i]!.id, target: s.id, markerEnd: { type: MarkerType.ArrowClosed, color }, style: { stroke: color, strokeWidth: 2, strokeDasharray: reached ? undefined : "4 4" } };
  });
  if (back)
    edges.push({
      id: "back",
      source: back.from,
      target: back.to,
      type: "smoothstep",
      label: back.label,
      markerEnd: { type: MarkerType.ArrowClosed, color: "hsl(var(--evidence))" },
      style: { stroke: "hsl(var(--evidence))", strokeWidth: 2, strokeDasharray: "6 4" },
      labelStyle: { fontSize: 11, fill: "hsl(var(--foreground))" },
      labelBgStyle: { fill: "hsl(var(--card))" },
    });
  return (
    <figure className="stage-graph w-full overflow-hidden rounded-md border" style={{ height: back ? 150 : 112 }} data-testid="stage-graph" data-closed={closed} aria-label={label}>
      <Canvas
        nodes={nodes}
        edges={edges}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        selectionOnDrag={false}
        onNodeClick={(_, n) => onSelect?.(n.id)}
        panOnScroll={false}
        zoomOnScroll={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
        fitViewOptions={{ padding: "12px", maxZoom: 1 }}
        onInit={(flow) => void requestAnimationFrame(() => void flow.fitView({ padding: "12px", maxZoom: 1 }))}
      />
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  );
}

/** The same steps as a small line of dots, for a row in a list. */
export function StageGraphCompact({ steps, closed = false, label, className }: { steps: StageStep[]; closed?: boolean; label: string; className?: string }) {
  return (
    <ol className={cn("flex items-center gap-1", className)} data-testid="stage-graph-compact" data-closed={closed} aria-label={label}>
      {steps.map((s, i) => (
        <li key={s.id} className="flex items-center gap-1" data-stage={s.id} data-state={s.state} title={`${s.label}: ${s.state === "current" && closed ? "closed here" : STATE_WORD[s.state]}`}>
          {i > 0 && <span aria-hidden className={cn("h-px w-3", s.state === "todo" ? "bg-border" : "bg-proved")} />}
          <span
            aria-hidden
            className={cn(
              "inline-block size-2.5 rounded-full border",
              s.state === "done" && "border-proved bg-proved",
              s.state === "current" && (closed ? "border-muted-foreground bg-muted-foreground ring-2 ring-muted" : "border-primary bg-primary ring-2 ring-primary/30"),
              s.state === "todo" && "border-border bg-background",
            )}
          />
          {s.state === "current" && <span className="text-xs font-medium">{s.label}</span>}
          <span className="sr-only">
            {s.label} {s.state === "current" && closed ? "closed here" : STATE_WORD[s.state]}
          </span>
        </li>
      ))}
    </ol>
  );
}
