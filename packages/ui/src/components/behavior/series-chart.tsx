// Lastro Behavior picture: a line or bar chart over the values a view names, drawn with Recharts through the shadcn Chart component.
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { seriesColor } from "../../lib/behavior";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "../ui/chart";

/** fields[0] is the x axis, the other fields are series on one shared y axis (never two scales). */
export function SeriesChart({ kind, fields, rows }: { kind: "line" | "bar"; fields: string[]; rows: string[][] }) {
  const [x, ...series] = fields;
  const key = (n: number) => `s${n}`;
  const config: ChartConfig = Object.fromEntries(series.map((s, n) => [key(n), { label: s, color: seriesColor(n) }]));
  const data = rows.map((r) => ({
    x: r[0],
    ...Object.fromEntries(series.map((_, n) => [key(n), Number.isFinite(Number(r[n + 1])) && r[n + 1] !== "" ? Number(r[n + 1]) : null])),
  }));
  const legend = series.length > 1 ? <ChartLegend content={<ChartLegendContent />} /> : null;
  return (
    <figure data-testid={`${kind}-chart`} className="grid gap-1">
      <ChartContainer config={config} className="aspect-auto h-56 w-full">
        {kind === "line" ? (
          <LineChart data={data} margin={{ left: 4, right: 12, top: 8 }} accessibilityLayer>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="x" tickLine={false} axisLine={false} label={{ value: x, position: "insideBottom", offset: -2 }} height={36} />
            <YAxis tickLine={false} axisLine={false} width={40} />
            <ChartTooltip content={<ChartTooltipContent />} />
            {legend}
            {series.map((_, n) => (
              <Line key={n} dataKey={key(n)} type="linear" stroke={`var(--color-${key(n)})`} strokeWidth={2} dot={{ r: 4 }} connectNulls={false} />
            ))}
          </LineChart>
        ) : (
          <BarChart data={data} margin={{ left: 4, right: 12, top: 8 }} accessibilityLayer barGap={2}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="x" tickLine={false} axisLine={false} label={{ value: x, position: "insideBottom", offset: -2 }} height={36} />
            <YAxis tickLine={false} axisLine={false} width={40} />
            <ChartTooltip content={<ChartTooltipContent />} />
            {legend}
            {series.map((_, n) => (
              <Bar key={n} dataKey={key(n)} fill={`var(--color-${key(n)})`} radius={[4, 4, 0, 0]} />
            ))}
          </BarChart>
        )}
      </ChartContainer>
      <figcaption className="sr-only">
        {series.join(", ")} by {x}
      </figcaption>
    </figure>
  );
}
