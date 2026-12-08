// The Translate button and the mark of a page shown in translation (P-022, UC-087). Original texts never change:
// the button only changes how this browser shows them.
import type { Proposal, UseCase } from "@lastro/sdk";
import { Languages, Loader2 } from "lucide-react";
import { Button } from "@lastro/ui/components/ui/button";
import { t } from "@/lib/i18n";
import { useTranslationControls, type SourceText } from "@/lib/translation";
import { cn } from "@/lib/utils";

const EN = "en-US";
const lang = (x: { language?: string } | undefined) => x?.language ?? EN;

/** A proposal's texts a reader may want in another language, each with the language it was written in. */
export function proposalTexts(p: Proposal, useCases: UseCase[] = []): SourceText[] {
  const from = lang(p);
  const out: SourceText[] = [
    { text: p.name, from },
    { text: p.description, from },
    { text: p.prose, from },
    ...p.notPromised.map((text) => ({ text, from })),
  ];
  for (const it of p.intents) out.push({ text: it.name, from }, { text: it.description, from });
  for (const c of p.useCases) {
    out.push({ text: c.name, from });
    if (c.after) out.push({ text: c.after, from });
    const u = useCases.find((x) => x.id === c.useCase);
    if (u) out.push({ text: u.description, from: lang(u) }, { text: u.name, from: lang(u) });
    if (c.before) out.push({ text: c.before, from: u ? lang(u) : from });
  }
  for (const d of p.decisions) {
    out.push({ text: d.question, from });
    if (d.name) out.push({ text: d.name, from });
    for (const o of d.options) out.push({ text: o.label, from }, ...(o.consequence ? [{ text: o.consequence, from }] : []));
  }
  for (const pf of p.proofs) out.push({ text: pf.name, from: lang(pf) }, { text: pf.description, from: lang(pf) });
  return out;
}

/** A use case's texts and its proofs'. */
export function useCaseTexts(u: UseCase): SourceText[] {
  return [{ text: u.name, from: lang(u) }, { text: u.description, from: lang(u) }, ...u.proofs.flatMap((pf) => [{ text: pf.name, from: lang(pf) }, { text: pf.description, from: lang(pf) }])];
}

/**
 * The page's Translate button, shown only when something on it was written in another language than the project's.
 * Shown translated, it marks the page as a translation and offers the original back.
 */
export function TranslateBar({ className, label }: { className?: string; label?: string }) {
  const c = useTranslationControls();
  if (!c || !c.needed) return null;
  const from = c.from.join(", ");
  return (
    <div className={cn("flex flex-wrap items-center gap-2 text-xs", className)} data-testid="translate-bar">
      {c.on ? (
        <>
          <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 font-medium" data-testid="translated-mark">
            <Languages className="size-3.5" aria-hidden />
            {t("Machine translation from {from} into {to}", { from, to: c.to })}
          </span>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={c.showOriginal} data-testid="show-original">
            {t("Show original")}
          </Button>
        </>
      ) : (
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => void c.translate()} disabled={c.busy} data-testid="translate">
          {c.busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Languages className="size-3.5" aria-hidden />}
          {c.busy ? t("Translating…") : (label ?? t("Translate into {to}", { to: c.to }))}
        </Button>
      )}
      {c.error && !c.busy && (
        <span className="text-fail" role="alert" data-testid="translate-error">
          {t("Could not translate: {error}", { error: c.error })}
        </span>
      )}
    </div>
  );
}
