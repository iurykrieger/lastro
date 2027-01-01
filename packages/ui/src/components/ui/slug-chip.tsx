// Lastro's own: the slug that names a proposal, a feature or a proof, in mono, with a button that copies it.
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../../lib/utils";

export function SlugChip({ slug, copyLabel = "Copy the slug", copiedLabel = "Copied", large, className }: { slug: string; copyLabel?: string; copiedLabel?: string; large?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const label = copied ? copiedLabel : copyLabel;
  return (
    <span className={cn("inline-flex w-fit max-w-full items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 font-mono font-semibold text-foreground", large ? "text-sm" : "text-xs", className)} data-testid="slug-chip">
      <span className="min-w-0 break-all" data-testid="slug">
        {slug}
      </span>
      <button
        type="button"
        aria-label={label}
        title={label}
        data-copied={copied || undefined}
        className="relative z-10 shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={() => void navigator.clipboard?.writeText(slug).then(() => (setCopied(true), setTimeout(() => setCopied(false), 2000)), () => undefined)}
      >
        {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      </button>
    </span>
  );
}
