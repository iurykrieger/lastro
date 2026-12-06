import { useEffect, useMemo, useState } from "react";
import { FileText, FlaskConical, ListChecks, Search, SquareStack } from "lucide-react";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@lastro/ui/components/ui/command";
import { href } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { plural, t } from "@/lib/i18n";

interface Entry {
  id: string;
  name: string;
  to: string;
}

/** Ctrl+K or Cmd+K: find any proposal, intent, use case or proof by id or name, and go to it. */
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
    const useCases = data?.useCases ?? [];
    return [
      { heading: t("Proposals"), icon: FileText, entries: proposals.map((p): Entry => ({ id: p.id, name: p.name, to: `proposals/${p.id}` })) },
      { heading: t("Intents"), icon: ListChecks, entries: proposals.flatMap((p) => p.intents.map((i): Entry => ({ id: i.id, name: i.name, to: `proposals/${p.id}/changes?intent=${i.id}` }))) },
      { heading: t("Use cases"), icon: SquareStack, entries: useCases.map((u): Entry => ({ id: u.id, name: u.name, to: `usecases/${u.id}` })) },
      {
        heading: t("Proofs"),
        icon: FlaskConical,
        entries: [
          ...useCases.flatMap((u) => u.proofs.map((pf): Entry => ({ id: pf.id, name: pf.name, to: `usecases/${u.id}` }))),
          ...proposals.flatMap((p) => p.proofs.map((pf): Entry => ({ id: pf.id, name: pf.name, to: `proposals/${p.id}/proofs` }))),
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
        aria-label={t("Search proposals, intents, use cases and proofs")}
      >
        <Search className="size-4" aria-hidden /> {t("Search")}
        <kbd className="rounded border bg-muted px-1.5 font-mono text-[10px]">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} showCloseButton={false} title={t("Go to")} description={t("Find a proposal, intent, use case or proof by id or name")}>
        <CommandInput placeholder={t("Type an id or a name…")} />
        <CommandList>
          <CommandEmpty>{t("Nothing matches.")}</CommandEmpty>
          {groups.map(
            (g) =>
              g.entries.length > 0 && (
                <CommandGroup key={g.heading} heading={g.heading}>
                  {g.entries.map((e) => (
                    <CommandItem key={`${g.heading}-${e.id}`} value={`${e.id} ${e.name}`} onSelect={() => go(e.to)} data-testid="palette-item">
                      <g.icon className="size-4" aria-hidden />
                      <span className="font-mono text-xs text-muted-foreground">{e.id}</span>
                      <span className="truncate">{e.name}</span>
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
