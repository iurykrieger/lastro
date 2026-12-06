// Lastro Behavior picture: a heat map with one cell per input combination, colored by the outcome the rule gives.
import { ANY, CONFLICT, type HeatGrid } from "../../lib/behavior";
import { OutcomeLegend, outcomeStyle } from "./outcome";

/**
 * Every cell is labeled (several outcome colors sit below 3:1 on the surface, so labels carry identity), and every
 * cell names its coordinates and outcome on hover and to screen readers.
 */
export function HeatMap({ heat, outcomes }: { heat: HeatGrid; outcomes: string[] }) {
  const extra = [ANY, CONFLICT].filter((o) => heat.cells.some((r) => r.includes(o)));
  return (
    <figure className="grid gap-2" data-testid="heatmap">
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-[2px] text-[11px]">
          <caption className="sr-only">
            {heat.y.name} by {heat.x.name}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="px-1 text-left font-medium text-muted-foreground">
                {heat.y.name} \ {heat.x.name}
              </th>
              {heat.x.ticks.map((t) => (
                <th key={t} scope="col" className="px-1 font-mono font-normal text-muted-foreground">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {heat.y.ticks.map((yt, r) => (
              <tr key={yt}>
                <th scope="row" className="whitespace-nowrap px-1 text-left font-mono font-normal text-muted-foreground">
                  {yt}
                </th>
                {heat.x.ticks.map((xt, c) => {
                  const o = heat.cells[r]?.[c] ?? "";
                  const label = `${heat.x.name} ${xt}, ${heat.y.name} ${yt}: ${o || "none"}`;
                  return (
                    <td
                      key={xt}
                      title={label}
                      aria-label={label}
                      tabIndex={0}
                      data-testid="heat-cell"
                      data-outcome={o}
                      className="h-8 min-w-14 rounded px-1.5 text-center font-medium text-[#191919] outline-none transition-shadow hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring"
                      style={outcomeStyle(o, outcomes)}
                    >
                      <span className="rounded bg-white/75 px-1">{o === ANY ? "any" : o === CONFLICT ? "!" : o}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <OutcomeLegend outcomes={outcomes} extra={extra} />
    </figure>
  );
}
