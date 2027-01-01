import { useEffect, useMemo, useRef, type RefObject } from "react";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { currentRoute, goTo, type Route } from "@/lib/router";
import { t } from "@/lib/i18n";
import { COLUMNS, DEFAULT_SORT, chooseColumn, isEmptyFind, readFind, writeFind, type Column, type FilterSpec, type FindState, type ListName } from "@/lib/find";

export interface Choice {
  value: string;
  label: string;
  count: number;
  /** What the choice means, shown on hover. */
  hint?: string;
}

export interface FilterView {
  key: string;
  label: string;
  kind: FilterSpec<unknown>["kind"];
  /** For a flag, one choice: "on". */
  choices: Choice[];
}

/**
 * The search and the filters of a list page, kept in the page's address (P16): typing replaces the address, so the
 * history is not flooded, and choosing a filter pushes a new one, so the back button undoes it.
 */
export function useFind<T>(route: Route, specs: FilterSpec<T>[], list: ListName) {
  const path = route.path.join("/");
  const state = useMemo(() => readFind(route.query, specs as FilterSpec<unknown>[], list), [route.query, specs, list]);
  const go = (next: FindState, how: "push" | "replace") => goTo(path, writeFind(next, specs as FilterSpec<unknown>[]), how);
  // Each change starts from the address as it is now, not as it was at the last render: a push lands a moment later.
  const now = () => readFind(currentRoute().query, specs as FilterSpec<unknown>[], list);
  return {
    state,
    setText: (q: string) => go({ ...now(), q }, "replace"),
    toggle: (key: string, value: string) => {
      const s = now();
      const cur = s.filters[key] ?? [];
      go({ ...s, filters: { ...s.filters, [key]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] } }, "push");
    },
    set: (key: string, value: string | undefined) => {
      const s = now();
      go({ ...s, filters: { ...s.filters, [key]: value ? [value] : [] } }, "push");
    },
    sort: state.sort ?? DEFAULT_SORT[list],
    sortBy: (column: Column) => {
      const s = now();
      go({ ...s, sort: chooseColumn(s.sort ?? DEFAULT_SORT[list], column) }, "push");
    },
    clear: () => go({ ...now(), q: "", filters: {} }, "push"),
  };
}

/** Pressing / anywhere outside a text field puts the cursor in the page's search field. */
function useSlashFocus(input: RefObject<HTMLInputElement>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [input]);
}

const chip = (on: boolean) =>
  cn(
    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
    on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
  );

const Count = ({ n, on }: { n: number; on: boolean }) => <span className={cn("tabular-nums", on ? "opacity-80" : "text-muted-foreground")}>{n}</span>;

const COLUMN_LABEL: Record<Column, string> = { id: "Id", slug: "Slug", name: "Name", status: "Status", stage: "Stage", proofs: "Proof status" };

/** The columns a list sorts by, as chips: choosing the one in use again inverts the order. */
export function SortBar({ list, find }: { list: ListName; find: ReturnType<typeof useFind> }) {
  return (
    <div role="group" aria-label={t("Sort by")} className="flex flex-wrap items-center gap-1.5" data-testid="sort">
      <span className="mr-0.5 text-xs font-medium text-muted-foreground">{t("Sort by")}</span>
      {COLUMNS[list].map((c) => {
        const on = find.sort.column === c;
        const Arrow = find.sort.dir === "asc" ? ArrowUp : ArrowDown;
        return (
          <button key={c} type="button" aria-pressed={on} onClick={() => find.sortBy(c)} className={chip(on)} data-sort={c} data-dir={on ? find.sort.dir : undefined}>
            {t(COLUMN_LABEL[c])}
            {on && <Arrow className="size-3" role="img" aria-label={t(find.sort.dir === "asc" ? "ascending" : "descending")} />}
          </button>
        );
      })}
    </div>
  );
}

export function FindBar({
  what,
  placeholder,
  find,
  filters,
  shown,
  total,
}: {
  /** "proposals" or "features": names the search field and the result line. */
  what: string;
  placeholder: string;
  find: ReturnType<typeof useFind>;
  filters: FilterView[];
  shown: number;
  total: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  useSlashFocus(input);
  const { state } = find;
  return (
    <section className="grid gap-3 rounded-xl border bg-card/50 p-3" aria-label={`Search and filter ${what}`}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">Search {what}</span>
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <input
            ref={input}
            type="search"
            aria-label={`Search ${what}`}
            value={state.q}
            onChange={(e) => find.setText(e.target.value)}
            placeholder={placeholder}
            className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-10 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
          <kbd className="pointer-events-none absolute right-2.5 top-2 rounded border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground" aria-hidden>
            /
          </kbd>
        </label>
        <span className="text-xs text-muted-foreground" data-testid="find-count" aria-live="polite">
          {shown === total ? `${total} ${what}` : `${shown} of ${total} ${what}`}
        </span>
        {!isEmptyFind(state) && (
          <button type="button" onClick={find.clear} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="size-3.5" aria-hidden /> Clear search and filters
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {filters.map((f) => {
          const chosen = state.filters[f.key] ?? [];
          if (f.kind === "flag") {
            const c = f.choices[0]!;
            const on = chosen.includes("on");
            return (
              <button key={f.key} type="button" aria-pressed={on} onClick={() => find.toggle(f.key, "on")} className={chip(on)} data-filter={f.key}>
                {f.label} <Count n={c.count} on={on} />
              </button>
            );
          }
          if (f.kind === "one")
            return (
              <label key={f.key} className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                {f.label}
                <select
                  aria-label={f.label}
                  value={chosen[0] ?? ""}
                  onChange={(e) => find.set(f.key, e.target.value || undefined)}
                  className="h-7 max-w-[16rem] rounded-md border border-input bg-card px-2 text-xs text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  data-filter={f.key}
                >
                  <option value="">Any</option>
                  {f.choices.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label} ({c.count})
                    </option>
                  ))}
                </select>
              </label>
            );
          return (
            <div key={f.key} role="group" aria-label={f.label} className="flex flex-wrap items-center gap-1.5" data-filter={f.key}>
              <span className="mr-0.5 text-xs font-medium text-muted-foreground">{f.label}</span>
              {f.choices.map((c) => {
                const on = chosen.includes(c.value);
                return (
                  <button key={c.value} type="button" aria-pressed={on} title={c.hint} onClick={() => find.toggle(f.key, c.value)} className={chip(on)}>
                    {c.label} <Count n={c.count} on={on} />
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
