// Examples demonstrations open straight on the table of Input, Before and After (P-compose-demonstrations-by-kind):
// Changed rows shows only the rows that change, with a toggle for the rows around them; All rows shows the whole
// table with the rows that change marked.
import { useState } from "react";
import { cn } from "../../lib/utils";
import { exampleRows, type ExampleRow } from "../../lib/compose";

type Words = (en: string, pt: string) => string;
export type ExamplesView = "rows" | "all";

export function ExamplesTable({ view, rows, words = (en) => en }: { view: ExamplesView; rows: ExampleRow[]; words?: Words }) {
  const [edges, setEdges] = useState(false);
  const shown = exampleRows(rows, view, edges);
  return (
    <div className="grid min-w-0 gap-2" data-testid="compare" data-mode={view}>
      {view === "rows" && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={edges} onChange={(e) => setEdges(e.target.checked)} data-testid="rows-edges" />
          {words("Show the rows around each change", "Mostrar as linhas em volta de cada mudança")}
        </label>
      )}
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-left text-sm" data-testid="compare-rows">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-1.5 font-medium">{words("Input", "Entrada")}</th>
              <th className="px-3 py-1.5 font-medium">{words("Before", "Antes")}</th>
              <th className="px-3 py-1.5 font-medium">{words("After", "Depois")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.input} className={cn("border-t", view === "all" && r.marked && "bg-amber-500/10")} data-changed={r.changed} data-marked={r.marked}>
                <td className="px-3 py-1 font-mono text-xs">{r.input}</td>
                <td className={cn("px-3 py-1", r.changed && "text-red-700 line-through dark:text-red-400")}>{r.before}</td>
                <td className={cn("px-3 py-1", r.changed && "font-medium text-emerald-700 dark:text-emerald-400")}>{r.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
