import { useEffect, useMemo, useState } from "react";
import { FileText, FlaskConical, ListChecks, Search, SquareStack } from "lucide-react";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@lastro/ui/components/ui/command";
import { IdPill } from "@/components/Menu";
import { shortId } from "@/lib/review";
import { href } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { plural, t } from "@/lib/i18n";

interface Entry {
  id?: string;
  /** What names it: its slug; an intent has only its id. */
  slug?: string;
  name: string;
  to: string;
}

/** Ctrl+K or Cmd+K: find any proposal, intent, feature or proof by id, slug or name, and go to it. */
export function CommandPalette() {
  const { data } = useWorkspace();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const groups = useMemo(() => {
    const proposals = data?.proposals ?? [];
    const features = data?.features ?? [];
    const kept = new Set(features.flatMap((u) => u.proofs.map((pf) => pf.slug)));
    return [
      { heading: t("Proposals"), icon: FileText, entries: proposals.map((p): Entry => ({ id: p.id, slug: p.slug, name: p.name, to: `proposals/${p.slug}` })) },
      { heading: t("Intents"), icon: ListChecks, entries: proposals.flatMap((p) => p.intents.map((i): Entry => ({ id: `${p.id ?? p.slug}.${shortId(i.id)}`, name: i.name, to: `proposals/${p.slug}/features/${shortId(i.id)}` }))) },
      { heading: t("Features"), icon: SquareStack, entries: features.map((u): Entry => ({ id: u.id, slug: u.slug, name: u.name, to: `features/${u.slug}` })) },
      {
        heading: t("Proofs"),
        icon: FlaskConical,
        entries: [
          ...features.flatMap((u) => u.proofs.map((pf): Entry => ({ id: pf.id, slug: pf.slug, name: pf.name, to: `features/${u.slug}` }))),
          ...proposals.flatMap((p) => p.proofs.filter((pf) => !kept.has(pf.slug)).map((pf): Entry => ({ id: pf.id, slug: pf.slug, name: pf.name, to: `proposals/${p.slug}/proofs${pf.intent ? `/${shortId(pf.intent)}/${pf.slug}` : ""}` }))),
        ],
      },
    ];
  }, [data]);

  const go = (to: string) => {
    setOpen(false);
    location.hash = href(to);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-accent md:flex"
        aria-label={t("Search proposals, intents, features and proofs")}
      >
        <Search className="size-4" aria-hidden /> {t("Search")}
        <kbd className="rounded border bg-muted px-1.5 font-mono text-[10px]">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} showCloseButton={false} title={t("Go to")} description={t("Find a proposal, intent, feature or proof by id, slug or name")}>
        <CommandInput placeholder={t("Type an id, a slug or a name…")} />
        <CommandList>
          <CommandEmpty>{t("Nothing matches.")}</CommandEmpty>
          {groups.map(
            (g) =>
              g.entries.length > 0 && (
                <CommandGroup key={g.heading} heading={g.heading}>
                  {g.entries.map((e) => (
                    <CommandItem key={e.to + (e.slug ?? e.id)} value={`${e.id ?? ""} ${e.slug ?? ""} ${e.name}`} onSelect={() => go(e.to)} data-testid="palette-item">
                      <g.icon className="size-4" aria-hidden />
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="truncate">{e.name}</span>
                        {e.slug && (
                          <span className="w-fit max-w-full truncate rounded bg-muted px-1.5 font-mono text-xs font-semibold" data-testid="slug">
                            {e.slug}
                          </span>
                        )}
                      </span>
                      <IdPill id={e.id} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              ),
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
