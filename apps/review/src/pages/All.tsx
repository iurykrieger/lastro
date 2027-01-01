import { useEffect, useMemo, useState } from "react";
import { Search, TriangleAlert } from "lucide-react";
import { Badge } from "@lastro/ui/components/ui/badge";
import { ChangeBadge, Empty, ProposalStatusBadge } from "@/components/bits";
import { Markdown } from "@/components/Markdown";
import { IdPill, Slug } from "@/components/Menu";
import { WorktreePill } from "@/components/WorktreePill";
import { SHOWN, featureGroups, found, inState, readAll, writeAll, type AllFind, type FeatureGroup, type Item, type Row, type Shown } from "@/lib/all";
import { day, t, words } from "@/lib/i18n";
import { named } from "@/lib/names";
import { counts, reviewOpen, waitsFor } from "@/lib/review";
import { goTo, href, listHref, type Route } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";
import type { Proposal } from "@lastro/sdk";

// The persistent server's own pages: every proposal of the repository, whatever worktree it is in (P62).

/** What of an open proposal waits for the reviewer: intents to approve, and decisions to answer while it is in review. */
function waits(row: Row, reviewer: string): number {
  const p = row as unknown as Proposal;
  if (row.state !== "open" || !reviewer) return 0;
  return p.intents.filter((i) => waitsFor(p, i, reviewer)).length + (reviewOpen(p) ? p.decisions.filter((d) => d.chosen === undefined).length : 0);
}

/** A proposal opens in the worktree with its newest copy, or main's document when no worktree keeps it. */
const open = (row: Row, rest = "") => `${row.at ?? ""}${href(`proposals/${row.slug}${rest}`)}`;

const State = ({ row }: { row: Row }) =>
  row.state === "done" ? (
    <Badge variant="beyond" data-testid="proposal-status">
      {words("Done", "Feita")}
    </Badge>
  ) : (
    <ProposalStatusBadge status={row.status} />
  );

const LABEL: Record<Shown, string> = { open: "In progress", done: "Done ones", all: "All" };

function Errors() {
  const { hub } = useWorkspace();
  return (hub?.errors ?? []).map((e) => (
    <p key={e.name + e.error} role="status" className="flex items-start gap-2 rounded-lg border border-fail/50 bg-fail-soft px-3 py-2 text-sm text-fail" data-testid="worktree-error">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{t("Worktree {name} could not be read: {error}", { name: e.name, error: e.error })}</span>
    </p>
  ));
}

export function AllProposalsPage({ route }: { route: Route }) {
  const { hub, reviewer } = useWorkspace();
  const items = useMemo((): Item[] => (hub?.proposals ?? []).map((row) => ({ row, waits: waits(row, reviewer) })), [hub, reviewer]);
  const find = readAll(route.query);
  // A search replaces the address, and a filter pushes one, so the back button undoes it.
  const go = (next: Partial<AllFind>, how: "push" | "replace" = "push") => goTo("proposals", writeAll({ ...find, ...next }), how);
  const shown = found(items, find);
  const chip = "inline-flex min-h-7 items-center gap-2 rounded px-2.5 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="type-title">{t("Proposals")}</h1>
        <p className="measure type-body text-muted-foreground">{t("Every proposal of the repository, from every worktree.")}</p>
      </div>
      <Errors />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">{t("Search by name, number or worktree")}</span>
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={find.q}
            onChange={(e) => go({ q: e.target.value }, "replace")}
            placeholder={t("Search by name, number or worktree")}
            className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </label>
        <div role="group" aria-label={t("Show")} className="flex gap-0.5 rounded-md border bg-card p-[3px]" data-testid="state-filter">
          {SHOWN.map((s) => (
            <button key={s} type="button" aria-pressed={find.state === s} onClick={() => go({ state: s })} data-state-filter={s} className={cn(chip, find.state === s ? "bg-accent font-medium" : "hover:bg-accent/50")}>
              {t(LABEL[s])} <span className="tabular-nums text-muted-foreground">{items.filter((i) => inState(i.row, s)).length}</span>
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={find.mine} onClick={() => go({ mine: !find.mine })} data-testid="mine-filter" className={cn(chip, "min-h-9 rounded-md border bg-card", find.mine ? "bg-accent font-medium" : "hover:bg-accent/50")}>
          {t("Waiting for you")} <span className="tabular-nums text-muted-foreground">{items.filter((i) => i.waits > 0).length}</span>
        </button>
      </div>
      {!shown.length && <Empty>{find.q || find.mine || find.state !== "open" ? t("No proposal with this search and these filters.") : t("No open proposals.")}</Empty>}
      {shown.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card" aria-label={t("Proposals")} data-testid="all-proposals">
          {shown.map(({ row, waits }) => (
            <li key={row.slug} className="relative flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 hover:bg-accent/50" data-testid="all-row" data-slug={row.slug} data-state={row.state}>
              <div className="grid min-w-0 flex-1 basis-64 gap-1">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <a href={open(row)} className="type-name after:absolute after:inset-0" data-testid="row-link">
                    {row.name}
                  </a>
                  {row.id && <IdPill id={row.id} />}
                  <WorktreePill slug={row.slug} worktrees={row.worktrees} />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-meta tabular-nums">
                  <span>{t("{done} of {total} intents settled", { done: counts(row as unknown as Proposal).settled, total: row.intents.length })}</span>
                  {row.changedAt && <time dateTime={row.changedAt}>{t("Changed on {day}", { day: day(row.changedAt) })}</time>}
                  {waits > 0 && <span className="rounded-full bg-evidence-soft px-2 py-0.5 font-medium text-evidence">{t("{n} waiting for you", { n: waits })}</span>}
                </div>
              </div>
              <State row={row} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const GROUP: Record<FeatureGroup, string> = { several: "Changing in more than one proposal", one: "Changing in one proposal", none: "No open proposal changes them" };

export function AllFeaturesPage() {
  const { hub } = useWorkspace();
  const groups = useMemo(() => featureGroups(hub?.features ?? [], hub?.proposals ?? []), [hub]);
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="type-title">{t("Features")}</h1>
        <p className="measure type-body text-muted-foreground">{t("The features on the main branch, and the open proposals that change each one.")}</p>
      </div>
      <Errors />
      {(Object.keys(GROUP) as FeatureGroup[])
        .filter((g) => groups[g].length)
        .map((g) => (
          <section key={g} className="grid gap-2" aria-labelledby={`group-${g}`} data-testid="feature-group" data-group={g}>
            <h2 id={`group-${g}`} className="type-heading">
              {t(GROUP[g])} <span className="type-meta tabular-nums">{groups[g].length}</span>
            </h2>
            <ul className="divide-y rounded-xl border bg-card">
              {groups[g].map((f) => (
                <li key={f.slug} className="grid gap-2 px-4 py-3" data-testid="all-feature" data-slug={f.slug}>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {f.onMain && hub?.home ? (
                      <a href={`${hub.home}${href(`features/${f.slug}`)}`} className="type-name hover:underline">
                        {f.name}
                      </a>
                    ) : (
                      <span className="type-name">{f.name}</span>
                    )}
                    {(f.id || f.changes.some((c) => c.change === "add")) && <IdPill id={f.id} />}
                  </div>
                  {f.changes.length > 0 && (
                    <ul className="grid gap-1">
                      {f.changes.map(({ row, change }) => (
                        <li key={row.slug} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                          <ChangeBadge change={change} />
                          <a href={open(row, `/features/${f.slug}`)} className="hover:underline">
                            {row.name}
                          </a>
                          {row.id && <IdPill id={row.id} />}
                          <ProposalStatusBadge status={row.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

/** A proposal or a feature at the persistent server's own address: it opens in its worktree, or shows main's document. */
export function ElsewherePage({ route }: { route: Route }) {
  const { hub } = useWorkspace();
  const [list, text] = route.path as [string, string];
  const row = list === "proposals" ? named(hub?.proposals ?? [], "proposal", text) : undefined;
  const at = list === "proposals" ? row?.at : hub?.home;
  const there = at && `${at}${href(route.path.map(encodeURIComponent).join("/"))}${route.query.size ? `?${route.query}` : ""}`;
  useEffect(() => {
    if (there) location.replace(there);
  }, [there]);
  if (there) return <p className="text-sm text-muted-foreground">{t("Opening…")}</p>;
  if (row) return <MainDocument row={row} />;
  return (
    <Empty>
      {t("No proposal {id}.", { id: text })}{" "}
      <a className="underline" href={listHref("proposals")}>
        {t("See every proposal")}
      </a>
      .
    </Empty>
  );
}

function MainDocument({ row }: { row: Row }) {
  const [said, setSaid] = useState<{ text?: string; error?: string }>({});
  useEffect(() => {
    document.title = `${row.name} · Lastro Review`;
    let on = true;
    fetch(`api/document?proposal=${encodeURIComponent(row.slug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => on && setSaid(d), (e: Error) => on && setSaid({ error: e.message }));
    return () => void (on = false);
  }, [row.slug, row.name, row.changedAt]);
  return (
    <div className="grid gap-4" data-testid="main-document">
      <header className="grid content-start gap-2">
        <a href={listHref("proposals")} className="w-fit text-sm text-muted-foreground hover:underline">
          {t("Proposals")}
        </a>
        <h1 className="type-title flex flex-wrap items-center gap-3">
          {row.name} <State row={row} />
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Slug slug={row.slug} large /> {row.id && <IdPill id={row.id} />}
        </div>
        <p className="measure type-body text-muted-foreground">{t("No worktree keeps this proposal: this is its document on the main branch.")}</p>
      </header>
      {said.text === undefined ? (
        <p className="text-sm text-muted-foreground">{said.error ?? t("Loading the document…")}</p>
      ) : (
        <div className="rounded-xl border bg-card p-5">
          <Markdown text={said.text.replace(/<!--[\s\S]*?-->\s*/g, "")} />
        </div>
      )}
    </div>
  );
}
