// Lastro Behavior picture: a statechart, flow or graph, drawn with React Flow through the AI Elements Canvas pattern.
import { MarkerType, type Edge, type Node } from "@xyflow/react";
import type { GraphEdge, GraphNode, Mark } from "../../lib/behavior";
import { Canvas } from "../ai-elements/canvas";

const MARK_COLOR: Record<Mark, string> = {
  add: "hsl(var(--proved))",
  change: "hsl(var(--evidence))",
  remove: "hsl(var(--fail))",
  same: "hsl(var(--muted-foreground))",
};
const MARK_WORD: Record<Mark, string> = {
  add: "added",
  change: "changed",
  remove: "removed",
  same: "",
};

/** Layers by breadth-first distance from the first node (the initial state); nodes it cannot reach go last. */
export function layers(nodes: GraphNode[], edges: GraphEdge[]): Map<string, { layer: number; row: number }> {
  const depth = new Map<string, number>();
  const queue: string[] = [];
  if (nodes[0]) {
    depth.set(nodes[0].id, 0);
    queue.push(nodes[0].id);
  }
  while (queue.length) {
    const at = queue.shift()!;
    for (const e of edges) if (e.from === at && !depth.has(e.to)) (depth.set(e.to, depth.get(at)! + 1), queue.push(e.to));
  }
  const last = Math.max(0, ...depth.values()) + 1;
  const rows = new Map<number, number>();
  const out = new Map<string, { layer: number; row: number }>();
  for (const n of nodes) {
    const layer = depth.get(n.id) ?? last;
    const row = rows.get(layer) ?? 0;
    rows.set(layer, row + 1);
    out.set(n.id, { layer, row });
  }
  return out;
}

const rowsOf = (at: Map<string, { row: number }>) => Math.max(1, ...[...at.values()].map((p) => p.row + 1));

export function NodeGraph({ kind, nodes, edges }: { kind: "statechart" | "flow" | "graph"; nodes: GraphNode[]; edges: GraphEdge[] }) {
  const at = layers(nodes, edges);
  const flowNodes: Node[] = nodes.map((n, k) => {
    const { layer, row } = at.get(n.id)!;
    const initial = kind === "statechart" && k === 0;
    const mark = n.mark && n.mark !== "same" ? n.mark : undefined;
    return {
      id: n.id,
      position: { x: layer * 260, y: row * 100 },
      width: 150,
      height: 56,
      data: {
        label: (
          <span className="grid gap-0.5" data-testid="graph-node" data-node={n.id} data-mark={n.mark ?? "same"}>
            <span className="font-medium">{n.label || n.id}</span>
            {(initial || mark) && (
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {[initial && "initial", mark && MARK_WORD[mark]].filter(Boolean).join(" · ")}
              </span>
            )}
          </span>
        ),
      },
      sourcePosition: "right" as Node["sourcePosition"],
      targetPosition: "left" as Node["targetPosition"],
      style: {
        background: "hsl(var(--card))",
        color: "hsl(var(--card-foreground))",
        border: `${initial ? 3 : 1.5}px solid ${mark ? MARK_COLOR[mark] : "hsl(var(--border))"}`,
        borderRadius: kind === "statechart" ? 999 : 8,
        fontSize: 12,
        width: 150,
      },
    };
  });
  const flowEdges: Edge[] = edges.map((e, k) => {
    const color = e.mark && e.mark !== "same" ? MARK_COLOR[e.mark] : "hsl(var(--muted-foreground))";
    return {
      id: `e${k}`,
      source: e.from,
      target: e.to,
      label: [e.label, e.mark && e.mark !== "same" ? `(${MARK_WORD[e.mark]})` : ""].filter(Boolean).join(" ") || undefined,
      markerEnd: kind === "graph" ? undefined : { type: MarkerType.ArrowClosed, color },
      style: {
        stroke: color,
        strokeWidth: 2,
        strokeDasharray: e.mark === "remove" ? "5 5" : undefined,
      },
      labelStyle: { fontSize: 11, fill: "hsl(var(--foreground))" },
      labelBgStyle: { fill: "hsl(var(--card))" },
    };
  });
  return (
    <figure
      className="behavior-graph w-full overflow-hidden rounded-md border"
      style={{ height: Math.max(160, Math.min(288, rowsOf(at) * 100 + 72)) }}
      data-testid={kind}
      aria-label={`${kind}: ${nodes.map((n) => n.label || n.id).join(", ")}`}
    >
      <Canvas
        nodes={flowNodes}
        edges={flowEdges}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        selectionOnDrag={false}
        proOptions={{ hideAttribution: true }}
        fitViewOptions={{ padding: "24px", maxZoom: 1 }}
        onInit={(flow) => void requestAnimationFrame(() => void flow.fitView({ padding: "24px", maxZoom: 1 }))}
      />
      <figcaption className="sr-only">{edges.map((e) => `${e.from} to ${e.to}${e.label ? ` on ${e.label}` : ""}`).join("; ")}</figcaption>
    </figure>
  );
}
