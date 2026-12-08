import { useEffect, useMemo } from "react";
import type { Proposal, UseCase } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { ChangeBadge, Empty, ProposalStatusBadge } from "@/components/bits";
import { FindBar, useFind, type FilterView } from "@/components/FindBar";
import { FEATURE_FILTERS, PROOF_CHOICES, PROOF_LABEL, applyFind, choiceCounts, choicesOf, describeFind, featureItem } from "@/lib/find";
import { DescriptionDiff } from "@/components/UseCaseChange";
import { href, type Route } from "@/lib/router";
import { reviewOpen } from "@/lib/review";
import { useWorkspace } from "@/lib/workspace";
import { plural, t } from "@/lib/i18n";
import { TranslationScope, useTx, type SourceText } from "@/lib/translation";
import { TranslateBar, useCaseTexts } from "@/components/Translate";

/** Proposals that are not applied or closed and touch this use case. */
function pendingFor(id: string, proposals: Proposal[]) {
  return proposals.filter((p) => p.status !== "applied" && p.status !== "closed").flatMap((p) => p.useCases.filter((c) => c.useCase === id).map((c) => ({ p, c })));
}

export function UseCasesPage({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const items = useMemo(
    (): SourceText[] => (data?.useCases ?? []).flatMap((u) => [u.name, u.description].map((text) => ({ text, from: u.language ?? "en-US" }))),
    [data],
  );
  return (
    <TranslationScope id="usecases" items={items}>
      <UseCasesView route={route} />
    </TranslationScope>
  );
}

function UseCasesView({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const tx = useTx();
  const all = useMemo(() => data?.useCases ?? [], [data]);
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
    document.title = `${t("Use cases")} · Lastro Review`;
  }, []);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("Use cases")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("The application as it is today: {useCases} use cases, {proofs} regression proofs, {unproved} without proofs yet.", { useCases: all.length, proofs, unproved })}
        </p>
        <TranslateBar className="mt-2" />
      </div>
      <FindBar what="use cases" placeholder="Search ids, names, behavior and proof names" find={find} filters={filters} shown={shown.length} total={all.length} />
      {!shown.length && (
        <Empty>
          <span data-testid="find-empty">
            No use case matches {describeFind(state, FEATURE_FILTERS, (k, v) => (k === "proofs" ? PROOF_LABEL[v as (typeof PROOF_CHOICES)[number]] ?? v : v))}.{" "}
            <button type="button" className="underline" onClick={find.clear}>
              {t("Clear search and filters")}
            </button>
          </span>
        </Empty>
      )}
      <ul className={shown.length ? "grid divide-y rounded-xl border bg-card" : "hidden"}>
        {shown.map((u) => {
          const pending = pendingFor(u.id, proposals);
          return (
            <li key={u.id} data-testid="usecase-row">
              <a href={href(`usecases/${u.id}`)} className="grid gap-1 px-4 py-3 hover:bg-accent/50">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{u.id}</span>
                  <span className="font-semibold">{tx(u.name)}</span>
                  <Badge variant={u.proofs.length ? "proved" : "outline"}>{u.proofs.length ? plural(u.proofs.length, "{n} proof", "{n} proofs") : t("unproved")}</Badge>
                  {pending.map(({ p, c }) => (
                    <span key={p.id} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <ChangeBadge change={c.change} /> {t("in {id}", { id: p.id })}
                    </span>
                  ))}
                </span>
                <span className="line-clamp-2 text-sm text-muted-foreground">{tx(u.description)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProofItem({ pf }: { pf: UseCase["proofs"][number] }) {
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

export function UseCasePage({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const id = route.path[1]!;
  const u = data?.useCases.find((x) => x.id === id || x.slug === id);
  useEffect(() => {
    if (u) document.title = `${u.id} ${u.name} · Lastro Review`;
  }, [u]);
  if (!u)
    return (
      <Empty>
        {t("No use case {id}.", { id })} <a className="underline" href={href("usecases")}>{t("See every use case")}</a>.
      </Empty>
    );
  return <UseCaseScope u={u} />;
}

function UseCaseScope({ u }: { u: UseCase }) {
  const { data } = useWorkspace();
  const pending = pendingFor(u.id, data?.proposals ?? []);
  const items = useMemo((): SourceText[] => {
    const out = useCaseTexts(u);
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
    <TranslationScope id={`usecase:${u.id}`} items={items}>
      <UseCaseView u={u} pending={pending} />
    </TranslationScope>
  );
}

function UseCaseView({ u, pending }: { u: UseCase; pending: ReturnType<typeof pendingFor> }) {
  const { data } = useWorkspace();
  const tx = useTx();
  return (
    <div className="grid max-w-4xl gap-6">
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <a href={href("usecases")} className="hover:underline">
            {t("Use cases")}
          </a>
          <span aria-hidden>/</span>
          <span className="font-mono">{u.id}</span>
        </div>
        <h1 className="text-2xl font-semibold">{tx(u.name)}</h1>
        <TranslateBar />
        <p className="font-mono text-xs text-muted-foreground">{u.slug}</p>
      </header>
      <section className="grid gap-2" aria-labelledby="behavior">
        <h2 id="behavior" className="text-lg font-semibold">
          {t("Behavior")}
        </h2>
        <p className="rounded-xl border bg-card p-4 text-sm leading-relaxed">{tx(u.description)}</p>
      </section>
      {pending.length > 0 && (
        <section className="grid gap-3" aria-labelledby="pending">
          <h2 id="pending" className="text-lg font-semibold">
            {t("Proposed changes")}
          </h2>
          {pending.map(({ p, c }) => (
            <div key={p.id} className="grid gap-2 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <ChangeBadge change={c.change} />
                <a className="font-medium hover:underline" href={href(`proposals/${p.id}/changes?uc=${c.useCase}`)}>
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
        <h2 id="proofs" className="text-lg font-semibold">
          {t("Regression proofs")}
        </h2>
        {u.proofs.length ? (
          <ul className="grid gap-3">
            {u.proofs.map((pf) => (
              <ProofItem key={pf.id} pf={pf} />
            ))}
          </ul>
        ) : (
          <Empty>{t("No proofs yet. A use case gains proofs when a proposal that changes it is proved and applied; until then it is reported as unproved.")}</Empty>
        )}
      </section>
      <section className="grid gap-2" aria-labelledby="history">
        <h2 id="history" className="text-lg font-semibold">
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
