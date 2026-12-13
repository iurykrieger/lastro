// Data demonstrations in CSV as a table, the rows and cells that changed marked (P-compose-demonstrations-by-kind).
import { cn } from "../../lib/utils";
import { csvDiff, parseCsv } from "../../lib/compose";

type Words = (en: string, pt: string) => string;

const ROW = {
  added: "bg-emerald-500/10",
  removed: "bg-red-500/10 text-red-800 line-through decoration-red-500/60 dark:text-red-300",
  changed: "bg-amber-500/5",
  same: "",
} as const;

/** Both CSV files as one table (`diff`), or one file as it is (`only`). */
export function CsvTable({ before, after, only, words = (en) => en }: { before?: string; after?: string; only?: string; words?: Words }) {
  const plain = only !== undefined;
  const { header, rows } = plain
    ? (() => {
        const all = parseCsv(only);
        return { header: all[0] ?? [], rows: all.slice(1).map((cells) => ({ cells, mark: "same" as const, changedCells: [] as number[], was: undefined })) };
      })()
    : csvDiff(before, after);
  if (!header.length) return <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{words("Nothing on this side.", "Nada deste lado.")}</p>;
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-left text-sm" data-testid="csv-table">
        <thead className="bg-muted/40 text-xs text-muted-foreground">
          <tr>
            {header.map((h, i) => (
              <th key={i} className="px-3 py-1.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n} className={cn("border-t", ROW[r.mark])} data-mark={r.mark}>
              {header.map((_, i) => {
                const marked = r.changedCells.includes(i);
                return (
                  <td key={i} className="px-3 py-1 font-mono text-xs" data-changed={marked || undefined}>
                    {marked && r.was ? (
                      <>
                        <del className="rounded-sm bg-red-500/10 text-red-800 dark:text-red-300">{r.was[i]}</del>{" "}
                        <ins className="rounded-sm bg-emerald-500/15 font-medium text-emerald-800 no-underline dark:text-emerald-300">{r.cells[i]}</ins>
                      </>
                    ) : (
                      r.cells[i]
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
