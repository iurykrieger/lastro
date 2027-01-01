import { useMemo } from "react";
import { MessageSquare } from "lucide-react";
import { pendingProposal } from "@lastro/sdk";
import { Empty, ProposalStatusBadge } from "@/components/bits";
import { IdPill, Slug } from "@/components/Menu";
import { FindBar, SortBar, useFind, type FilterView } from "@/components/FindBar";
import { PROPOSAL_FILTERS, STAGES, STAGE_HINT, STAGE_LABEL, listed, choiceCounts, choicesOf, describeFind, proposalItem, type Stage } from "@/lib/find";
import { counts, waitingFor, waitsFor } from "@/lib/review";
import { href, type Route } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { plural, t, words } from "@/lib/i18n";
import { proposalsListTexts } from "@/lib/texts";
import { TranslationScope, useTx, type SourceText } from "@/lib/translation";
import { TranslateBar } from "@/components/Translate";
import { stagesOf } from "@/lib/stages";
import { StageStepsCompact } from "@lastro/ui/components/stage-steps";
import { cn } from "@/lib/utils";

/** One row of the list: stacked below 1536 px (the sidebar leaves too little room for nine columns), the proposal's facts as columns from there (P15). */
const ROW = "px-4 2xl:grid-cols-[4.5rem_minmax(0,1fr)_7rem_8.5rem_6.5rem_5rem_5.5rem_7rem_8.5rem] 2xl:items-center 2xl:gap-x-3";

/** A number column: right-aligned with tabular figures; when stacked it carries its own label. */
function Cell({ label, children, ...rest }: { label: string; children: React.ReactNode; "data-testid"?: string }) {
  return (
    <span role="cell" className="type-body tabular-nums 2xl:text-right" data-count {...rest}>
      {children}
      <span className="2xl:hidden"> {label}</span>
    </span>
  );
}

export function ProposalsPage({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const items = useMemo(
    (): SourceText[] => proposalsListTexts(data?.proposals ?? []),
    [data],
  );
  return (
    <TranslationScope id="proposals" items={items}>
      <ProposalsView route={route} />
    </TranslationScope>
  );
}

function ProposalsView({ route }: { route: Route }) {
  const { data, reviewer } = useWorkspace();
  const tx = useTx();
  const all = useMemo(() => data?.proposals ?? [], [data]);
  const items = useMemo(() => all.map((p) => proposalItem(p, waitingFor(p, reviewer))), [all, reviewer]);
  const find = useFind(route, PROPOSAL_FILTERS, "proposals");
  const { state } = find;
  const featureName = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of all) for (const c of p.features) m.set(c.feature, c.name);
    for (const u of data?.features ?? []) m.set(u.slug, u.name);
    return m;
  }, [all, data]);
  const filters = useMemo((): FilterView[] => {
    const view = (key: string, values: string[], label: (v: string) => string, hint?: (v: string) => string): FilterView => {
      const spec = PROPOSAL_FILTERS.find((s) => s.key === key)!;
      const n = choiceCounts(items, PROPOSAL_FILTERS, state, key, values);
      return { key, label: spec.label, kind: spec.kind, choices: values.map((v) => ({ value: v, label: label(v), count: n[v] ?? 0, hint: hint?.(v) })) };
    };
    return [
      view("stage", [...STAGES], (v) => STAGE_LABEL[v as Stage], (v) => STAGE_HINT[v as Stage]),
      ...(reviewer ? [view("mine", ["on"], () => "on")] : []),
      view("by", choicesOf(items, PROPOSAL_FILTERS[2]!), (v) => v),
      view("feature", choicesOf(items, PROPOSAL_FILTERS[3]!), (v) => featureName.get(v) ?? v),
    ];
  }, [items, state, reviewer, featureName]);
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  const proposals = listed(items, PROPOSAL_FILTERS, state, "proposals").map((i) => bySlug.get(i.slug)!);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="type-title">{t("Proposals")}</h1>
        <p className="measure type-body text-muted-foreground">{t("Every change starts as prose. Lastro reads it into intents, and you review the intents instead of the code.")}</p>
        <TranslateBar className="mt-2" />
      </div>
      {!all.length && (
        <Empty>
          {t("No proposals in {dir} yet.", { dir: data?.dir ?? ".lastro" })} {t("Run")} <code className="font-mono">lastro propose &lt;prose-file&gt;</code> {t("to start one.")}
        </Empty>
      )}
      {all.length > 0 && <FindBar what="proposals" placeholder="Search ids, slugs, names, prose and intents" find={find} filters={filters} shown={proposals.length} total={all.length} />}
      {all.length > 0 && <SortBar list="proposals" find={find} />}
      {all.length > 0 && !proposals.length && (
        <Empty>
          <span data-testid="find-empty">
            No proposal matches {describeFind(state, PROPOSAL_FILTERS, (k, v) => (k === "stage" ? STAGE_LABEL[v as Stage] : v))}.{" "}
            <button type="button" className="underline" onClick={find.clear}>
              Clear search and filters
            </button>
          </span>
        </Empty>
      )}
      {proposals.length > 0 && (
        <div className="rounded-xl border bg-card" role="table" aria-label={t("Proposals")} data-testid="proposals-table">
          <div role="row" className={cn(ROW, "hidden border-b py-2 type-label 2xl:grid")}>
            <span role="columnheader">{t("Id")}</span>
            <span role="columnheader">{t("Proposal")}</span>
            <span role="columnheader">{t("Status")}</span>
            <span role="columnheader">{t("Stage")}</span>
            <span role="columnheader" className="text-right">{t("Intents settled")}</span>
            <span role="columnheader" className="text-right">{t("Features")}</span>
            <span role="columnheader" className="text-right">{t("Open threads")}</span>
            <span role="columnheader">{t("Submitted by")}</span>
            <span role="columnheader">{t("Last proof run")}</span>
          </div>
          <ul className="grid divide-y" role="rowgroup">
            {proposals.map((p) => {
              const c = counts(p);
              const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
              const pending = pendingProposal(p).length;
              const threads = p.threads.filter((t) => !t.resolved).length;
              const runs = data?.runs?.[p.slug] ?? [];
              const last = runs[runs.length - 1];
              const stages = stagesOf(p, data?.stages?.[p.slug] ?? [], runs);
              return (
                <li key={p.slug} data-testid="proposal-row" data-slug={p.slug} role="row">
                  <div className={cn(ROW, "relative grid gap-1 py-3 hover:bg-accent/50 2xl:gap-y-0")}>
                    <span role="cell">
                      <IdPill id={p.id} />
                    </span>
                    <span role="cell" className="grid min-w-0 gap-0.5">
                      <span className="type-name flex flex-wrap items-center gap-2">
                        <a href={href(`proposals/${p.slug}`)} className="after:absolute after:inset-0" data-testid="row-link">
                          {tx(p.name)}
                        </a>
                        {mine > 0 && <span className="rounded-full bg-evidence-soft px-2 py-0.5 text-xs font-medium tabular-nums text-evidence">{t("{n} waiting for you", { n: mine })}</span>}
                      </span>
                      <Slug slug={p.slug} />
                      <span className="line-clamp-2 type-meta 2xl:line-clamp-1">{tx(p.description)}</span>
                    </span>
                    <span role="cell">
                      <ProposalStatusBadge status={p.status} />
                    </span>
                    <span role="cell" className="type-meta" data-testid="cell-stage">
                      {p.status === "draft" ? (
                        <span data-testid="draft-label">{t("Draft, iterating")}</span>
                      ) : (
                        <StageStepsCompact words={words} steps={stages.steps} closed={stages.stage.closed} label={stages.label} className="flex-wrap gap-y-0.5" />
                      )}
                    </span>
                    <Cell label={t("intents settled")} data-testid="cell-intents">
                      {c.settled}/{p.intents.length}
                      {pending > 0 && <span className="ml-1 text-evidence">({t("{n} blocking", { n: pending })})</span>}
                    </Cell>
                    <Cell label={t("features touched")}>{p.features.length}</Cell>
                    <Cell label={t("open threads")}>
                      <span className="inline-flex items-center gap-1">
                        {threads > 0 && <MessageSquare className="size-3" aria-hidden />} {threads}
                      </span>
                    </Cell>
                    <span role="cell" className="type-meta">
                      <span className="2xl:hidden">{t("submitted by")} </span>
                      {p.submittedBy}
                    </span>
                    <span role="cell" className="type-meta tabular-nums">
                      {last ? (
                        <time dateTime={last.at} title={last.at}>
                          <span className="2xl:hidden">{t("last proof run")} </span>
                          {new Date(last.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                        </time>
                      ) : (
                        <span className="hidden 2xl:inline">{t("never proved")}</span>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
