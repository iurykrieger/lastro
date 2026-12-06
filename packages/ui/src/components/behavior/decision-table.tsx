// Lastro Behavior picture: a decision table, one row per group of inputs with the same outcome.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { Swatch } from "./outcome";

export function DecisionTable({
  inputs,
  output,
  rows,
  outcomes,
}: {
  inputs: string[];
  output: string;
  rows: { inputs: string[]; outcome: string }[];
  outcomes: string[];
}) {
  return (
    <div className="max-h-80 overflow-auto rounded-md border" data-testid="decision-table">
      <Table>
        <TableHeader>
          <TableRow>
            {inputs.map((i) => (
              <TableHead key={i} className="font-mono text-xs">
                {i}
              </TableHead>
            ))}
            <TableHead className="font-mono text-xs">{output}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, k) => (
            <TableRow key={k} data-testid="decision-row">
              {r.inputs.map((v, j) => (
                <TableCell key={j} className="py-1.5 font-mono text-xs">
                  {v}
                </TableCell>
              ))}
              <TableCell className="py-1.5 text-xs">
                <span className="flex items-center gap-1.5">
                  <Swatch outcome={r.outcome} outcomes={outcomes} />
                  {r.outcome}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** A plain table of values (a view extracted with an intent). */
export function ValueTable({ fields, rows }: { fields: string[]; rows: string[][] }) {
  return (
    <div className="max-h-80 overflow-auto rounded-md border" data-testid="value-table">
      <Table>
        <TableHeader>
          <TableRow>
            {fields.map((f) => (
              <TableHead key={f} className="font-mono text-xs">
                {f}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, k) => (
            <TableRow key={k}>
              {r.map((v, j) => (
                <TableCell key={j} className="py-1.5 font-mono text-xs">
                  {v}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
