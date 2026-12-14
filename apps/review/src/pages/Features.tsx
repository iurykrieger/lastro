import { useEffect, useMemo } from "react";
import type { Proposal, Feature } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { ChangeBadge, Empty, ProposalStatusBadge } from "@/components/bits";
import { FindBar, useFind, type FilterView } from "@/components/FindBar";
import { FEATURE_FILTERS, PROOF_CHOICES, PROOF_LABEL, applyFind, choiceCounts, choicesOf, describeFind, featureItem } from "@/lib/find";
import { DescriptionDiff } from "@/components/FeatureChange";
import { href, type Route } from "@/lib/router";
import { reviewOpen } from "@/lib/review";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

/** One row of the list: stacked below 768 px, the feature's facts as columns from there (P-015). */
const ROW = "px-4 md:grid-cols-[4.5rem_minmax(0,1fr)_6.5rem_minmax(8rem,12rem)_7rem] md:items-center md:gap-x-4";
import { plural, t } from "@/lib/i18n";
import { featuresListTexts } from "@/lib/texts";
import { TranslationScope, useTx, type SourceText } from "@/lib/translation";
import { TranslateBar, featureTexts } from "@/components/Translate";

/** Proposals that are not applied or closed and touch this feature. */
function pendingFor(id: string, proposals: Proposal[]) {
  return proposals.filter((p) => p.status !== "applied" && p.status !== "closed").flatMap((p) => p.features.filter((c) => c.feature === id).map((c) => ({ p, c })));
}

export function FeaturesPage({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const items = useMemo(
    (): SourceText[] => featuresListTexts(data?.features ?? []),
    [data],
  );
  return (
    <TranslationScope id="features" items={items}>
      <FeaturesView route={route} />
    </TranslationScope>
  );
}

function FeaturesView({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const tx = useTx();
  const all = useMemo(() => data?.features ?? [], [data]);
  const proposals = useMemo(() => data?.proposals ?? [], [data]);
  const items = useMemo(() => all.map((u) => featureItem(u, proposals)), [all, proposals]);
  const find = useFind(route, FEATURE_FILTERS);
  const { state } = find;
  const filters = useMemo((): FilterView[] => {
    const view = (key: string, values: string[], label: (v: string) => string): FilterView => {
      const spec = FEATURE_FILTERS.find((s) => s.key === key)!;
      const n = choiceCounts(items, FEATURE_FILTERS, state, key, values);
      return { key, label: spec.label, kind: spec.kind, choices: values.map((v) => ({ value: v, label: label(v), count: n[v] ?? 0 })) };
    };
    const names = new Map(proposals.map((p) => [p.id, p.name]));
    return [
      view("proofs", [...PROOF_CHOICES], (v) => PROOF_LABEL[v as (typeof PROOF_CHOICES)[number]]),
      view("changing", ["on"], () => "on"),
      view("proposal", choicesOf(items, FEATURE_FILTERS[2]!), (v) => `${v} ${names.get(v) ?? ""}`.trim()),
    ];
  }, [items, state, proposals]);
  const keep = new Set(applyFind(items, FEATURE_FILTERS, state).map((i) => i.id));
  const shown = all.filter((u) => keep.has(u.id));
  const proofs = all.reduce((n, u) => n + u.proofs.length, 0);
  const unproved = all.filter((u) => !u.proofs.length).length;
  useEffect(() => {
    document.title = `${t("Features")} · Lastro Review`;
  }, []);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="type-title">{t("Features")}</h1>
        <p className="measure type-body text-muted-foreground">
          {t("The application as it is today: {features} features, {proofs} regression proofs, {unproved} without proofs yet.", { features: all.length, proofs, unproved })}
        </p>
        <TranslateBar className="mt-2" />
      </div>
      <FindBar what="features" placeholder="Search ids, names, behavior and proof names" find={find} filters={filters} shown={shown.length} total={all.length} />
      {!shown.length && (
        <Empty>
          <span data-testid="find-empty">
            No feature matches {describeFind(state, FEATURE_FILTERS, (k, v) => (k === "proofs" ? PROOF_LABEL[v as (typeof PROOF_CHOICES)[number]] ?? v : v))}.{" "}
            <button type="button" className="underline" onClick={find.clear}>
              {t("Clear search and filters")}
            </button>
          </span>
        </Empty>
      )}
      {shown.length > 0 && (
        <div className="rounded-xl border bg-card" role="table" aria-label={t("Features")} data-testid="features-table">
          <div role="row" className={cn(ROW, "hidden border-b py-2 type-label md:grid")}>
            <span role="columnheader">{t("Id")}</span>
            <span role="columnheader">{t("Feature")}</span>
            <span role="columnheader" className="text-right">{t("Proofs")}</span>
            <span role="columnheader">{t("Changes in review")}</span>
            <span role="columnheader">{t("Last changed by")}</span>
          </div>
          <ul className="grid divide-y" role="rowgroup">
            {shown.map((u) => {
              const pending = pendingFor(u.id, proposals);
              const last = u.history[u.history.length - 1];
              return (
                <li key={u.id} data-testid="feature-row" role="row">
                  <a href={href(`features/${u.id}`)} className={cn(ROW, "grid gap-1 py-3 hover:bg-accent/50 md:gap-y-0")}>
                    <span role="cell" className="type-id text-muted-foreground">
                      {u.id}
                    </span>
                    <span role="cell" className="grid min-w-0 gap-0.5">
                      <span className="type-name">{tx(u.name)}</span>
                      <span className="line-clamp-2 type-meta md:line-clamp-1">{tx(u.description)}</span>
                    </span>
                    <span role="cell" className="md:text-right" data-count>
                      <Badge variant={u.proofs.length ? "proved" : "outline"} className="tabular-nums">
                        {u.proofs.length ? plural(u.proofs.length, "{n} proof", "{n} proofs") : t("unproved")}
                      </Badge>
                    </span>
                    <span role="cell" className="flex flex-wrap gap-1">
                      {pending.map(({ p, c }) => (
                        <span key={p.id} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <ChangeBadge change={c.change} /> {t("in {id}", { id: p.id })}
                        </span>
                      ))}
                    </span>
                    <span role="cell" className="type-meta">
                      {last ? (
                        <>
                          <span className="md:hidden">{t("last changed by")} </span>
                          <span className="type-id">{last}</span>
                        </>
                      ) : null}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function ProofItem({ pf }: { pf: Feature["proofs"][number] }) {
  const tx = useTx();
  return (
    <li className="rounded-lg border bg-card p-4" data-testid="proof">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">{pf.id}</span>
        <span className="font-semibold">{tx(pf.name)}</span>
        <Badge variant={pf.status === "passed" ? "proved" : pf.status === "failed" ? "fail" : "outline"}>{pf.verdict ?? pf.status}</Badge>
        <span className="ml-auto text-xs text-muted-foreground">{t("from {intent}", { intent: pf.intent ?? "" })}</span>
      </div>
      <p className="mt-1 text-sm">{tx(pf.description)}</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted-foreground">{t("Check ({kind}, model {model}, subject {subject})", { kind: pf.check.kind, model: pf.model ?? "", subject: pf.subject ?? "" })}</summary>
        <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">{JSON.stringify(pf.check, null, 2)}</pre>
      </details>
    </li>
  );
}

export function FeaturePage({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const id = route.path[1]!;
  const u = data?.features.find((x) => x.id === id || x.slug === id);
  useEffect(() => {
    if (u) document.title = `${u.id} ${u.name} · Lastro Review`;
  }, [u]);
  if (!u)
    return (
      <Empty>
        {t("No feature {id}.", { id })} <a className="underline" href={href("features")}>{t("See every feature")}</a>.
      </Empty>
    );
  return <FeatureScope u={u} />;
}

function FeatureScope({ u }: { u: Feature }) {
  const { data } = useWorkspace();
  const pending = pendingFor(u.id, data?.proposals ?? []);
  const items = useMemo((): SourceText[] => {
    const out = featureTexts(u);
    for (const { p, c } of pendingFor(u.id, data?.proposals ?? [])) {
      const from = p.language ?? "en-US";
      out.push({ text: p.name, from });
      if (c.before) out.push({ text: c.before, from: u.language ?? "en-US" });
      if (c.after) out.push({ text: c.after, from });
    }
    for (const h of u.history) {
      const p = data?.proposals.find((x) => x.id === h);
      if (p) out.push({ text: p.name, from: p.language ?? "en-US" });
    }
    return out;
  }, [u, data]);
  return (
    <TranslationScope id={`feature:${u.id}`} items={items}>
      <FeatureView u={u} pending={pending} />
    </TranslationScope>
  );
}

function FeatureView({ u, pending }: { u: Feature; pending: ReturnType<typeof pendingFor> }) {
  const { data } = useWorkspace();
  const tx = useTx();
  return (
    <div className="grid gap-6">
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <a href={href("features")} className="hover:underline">
            {t("Features")}
          </a>
          <span aria-hidden>/</span>
          <span className="font-mono">{u.id}</span>
        </div>
        <h1 className="type-title">{tx(u.name)}</h1>
        <TranslateBar />
        <p className="font-mono text-xs text-muted-foreground">{u.slug}</p>
      </header>
      <section className="grid gap-2" aria-labelledby="behavior">
        <h2 id="behavior" className="type-heading">
          {t("Behavior")}
        </h2>
        <div className="rounded-xl border bg-card p-4">
          <p className="measure type-body">{tx(u.description)}</p>
        </div>
      </section>
      {pending.length > 0 && (
        <section className="grid gap-3" aria-labelledby="pending">
          <h2 id="pending" className="type-heading">
            {t("Proposed changes")}
          </h2>
          {pending.map(({ p, c }) => (
            <div key={p.id} className="grid gap-2 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <ChangeBadge change={c.change} />
                <a className="font-medium hover:underline" href={href(`proposals/${p.id}/features/${c.feature}`)}>
                  {p.id} {tx(p.name)}
                </a>
                <ProposalStatusBadge status={p.status} />
                {reviewOpen(p) && <span className="text-xs text-muted-foreground">{t("{n} intent(s) in review", { n: c.intents.length })}</span>}
              </div>
              <DescriptionDiff before={c.change === "add" ? undefined : tx(c.before ?? u.description)} after={c.change === "remove" || c.after === undefined ? undefined : tx(c.after)} />
            </div>
          ))}
        </section>
      )}
      <section className="grid gap-3" aria-labelledby="proofs">
        <h2 id="proofs" className="type-heading">
          {t("Regression proofs")}
        </h2>
        {u.proofs.length ? (
          <ul className="grid gap-3">
            {u.proofs.map((pf) => (
              <ProofItem key={pf.id} pf={pf} />
            ))}
          </ul>
        ) : (
          <Empty>{t("No proofs yet. A feature gains proofs when a proposal that changes it is proved and applied; until then it is reported as unproved.")}</Empty>
        )}
      </section>
      <section className="grid gap-2" aria-labelledby="history">
        <h2 id="history" className="type-heading">
          {t("History")}
        </h2>
        {u.history.length ? (
          <ul className="grid gap-1 text-sm">
            {u.history.map((h) => {
              const p = data?.proposals.find((x) => x.id === h);
              return (
                <li key={h}>
                  <a className="hover:underline" href={href(`proposals/${h}`)}>
                    <span className="font-mono text-xs text-muted-foreground">{h}</span> {p ? tx(p.name) : ""}
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("No applied proposal has changed it yet.")}</p>
        )}
      </section>
    </div>
  );
}
