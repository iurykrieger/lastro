import { useState } from "react";
import { Braces, ScrollText } from "lucide-react";
import { renderProof, type Model, type ProofEntry } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { quoteRange } from "@/lib/quote";
import { cn } from "@/lib/utils";

/**
 * A proof as its rule, in Lastro's readable notation (the SDK's renderProof): one condition per line, each under the
 * quote of the intent it comes from. Hovering or focusing a condition reports its quote, for the intent's text to
 * highlight. A toggle shows the LSL JSON the engines prove instead.
 */
export function ProofRule({ proof, model, onQuote }: { proof: ProofEntry; model?: Model; onQuote: (quote: string | undefined) => void }) {
  const [raw, setRaw] = useState(false);
  // Focus wins over hover: a pointer left resting on a condition (or a tap's compatibility events) never hides the
  // focused one's quote.
  const [mark, setMark] = useState<{ focus?: string; hover?: string }>({});
  const report = (next: { focus?: string; hover?: string }) => {
    setMark(next);
    onQuote(next.focus ?? next.hover);
  };
  const { text, lines } = renderProof(proof, model);
  const quotes = new Map(lines.map((l) => [l.line, l.quote]));
  return (
    <div className="grid gap-1.5" data-testid="proof-rule" data-proof={proof.id}>
      <div className="flex items-center gap-2 text-xs">
        <span className="font-mono text-muted-foreground">{proof.id.split(".").pop()}</span>
        <span className="font-medium">{proof.name}</span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-7 px-2 text-xs"
          aria-pressed={raw}
          aria-label={raw ? `Show ${proof.id} as a rule` : `Show ${proof.id} as LSL JSON`}
          onClick={() => setRaw((x) => !x)}
        >
          {raw ? <ScrollText className="size-3.5" aria-hidden /> : <Braces className="size-3.5" aria-hidden />}
          {raw ? "Rule" : "LSL JSON"}
        </Button>
      </div>
      {raw ? (
        <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed" data-testid="proof-json">
          {JSON.stringify(proof.check, null, 2)}
        </pre>
      ) : (
        <pre className="overflow-x-auto rounded-md border bg-muted/40 py-2 font-mono text-xs leading-relaxed" data-testid="proof-notation">
          {text.split("\n").map((line, n) => {
            const quote = quotes.get(n + 1);
            const comment = line.trimStart().startsWith("-- ");
            return (
              <span
                key={n}
                className={cn(
                  "block px-3",
                  comment && "text-muted-foreground",
                  n === 0 && "font-semibold",
                  quote && "cursor-default outline-none hover:bg-brass/15 focus-visible:bg-brass/15 focus-visible:ring-1 focus-visible:ring-brass",
                )}
                tabIndex={quote ? 0 : undefined}
                data-quote={quote}
                title={quote ? `From: "${quote}"` : undefined}
                // Hover for a real mouse only: a tap is no hover.
                onPointerEnter={quote ? (e) => e.pointerType === "mouse" && report({ ...mark, hover: quote }) : undefined}
                onPointerLeave={quote ? (e) => e.pointerType === "mouse" && report({ ...mark, hover: undefined }) : undefined}
                onFocus={quote ? () => report({ ...mark, focus: quote }) : undefined}
                onBlur={quote ? () => report({ ...mark, focus: undefined }) : undefined}
              >
                {line || " "}
              </span>
            );
          })}
        </pre>
      )}
    </div>
  );
}

/** `text` with the first occurrence of `quote` marked (see quoteRange). */
export function Highlighted({ text, quote }: { text: string; quote?: string }) {
  const at = quoteRange(text, quote);
  if (!at) return <>{text}</>;
  return (
    <>
      {text.slice(0, at.start)}
      <mark className="rounded-sm bg-brass/30 px-0.5 text-foreground" data-testid="quote-highlight">
        {text.slice(at.start, at.end)}
      </mark>
      {text.slice(at.end)}
    </>
  );
}
