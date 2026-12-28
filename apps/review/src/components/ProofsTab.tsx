import { useState } from "react";
import { Quote } from "lucide-react";
import type { ProofEntry, ProofOutcome, Proposal, ProposalIntent } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Evidence } from "@/components/Evidence";
import { Dot, IdPill, MenuAndContent, type Tone } from "@/components/Menu";
import { NotRunRegressions } from "@/components/NotRun";
import { Highlighted, ProofRule } from "@/components/ProofRule";
import type { ProofRunRecord } from "@/lib/api-types";
import { KIND_LABEL, kindOf, lastOutcomes, payloadsOf, resultOf, type Result } from "@/lib/proofs";
import { shortId } from "@/lib/review";
import { href } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { useTx } from "@/lib/translation";

const RESULT: Record<Result, { tone: Tone; en: string; pt: string; variant: "proved" | "fail" | "outline" }> = {
  passing: { tone: "green", en: "Passing", pt: "Passando", variant: "proved" },
  failing: { tone: "red", en: "Failing", pt: "Falhando", variant: "fail" },
  "not-run": { tone: "gray", en: "Not run yet", pt: "Ainda não rodou", variant: "outline" },
};

/**
 * A proof's part of an address: `PF-01` for the ids of old proposals (`P-001.PF-01`), and the whole id for today's
 * (`P-<proof>.F-<feature>`), whose last part names the feature and not the proof.
 */
const proofKey = (id: string) => /\.(PF-\d+)$/.exec(id)?.[1] ?? id;

export const proofPath = (p: Proposal, intent?: string, proof?: string) =>
  `proposals/${p.id}/proofs${intent ? `/${shortId(intent)}` : ""}${proof ? `/${proofKey(proof)}` : ""}`;

const json = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));

function ResultBadge({ r }: { r: Result }) {
  return (
    <Badge variant={RESULT[r].variant} data-testid="proof-result" data-result={r}>
      {t(RESULT[r].en)}
    </Badge>
  );
}

function KindTag({ pf, o }: { pf: ProofEntry; o?: ProofOutcome }) {
  const k = kindOf(pf, o);
  return (
    <Badge variant={k === "formal" ? "proved" : "outline"} data-testid="proof-kind" data-kind={k}>
      {t(KIND_LABEL[k])}
    </Badge>
  );
}

/** A selected intent's overview: its words, the counts, a table of its proofs and its generated tests. */
function IntentOverview({ p, it, outcomes, runs }: { p: Proposal; it: ProposalIntent; outcomes: Map<string, ProofOutcome>; runs: ProofRunRecord[] }) {
  const tx = useTx();
  const proofs = p.proofs.filter((pf) => pf.intent === it.id);
  const results = proofs.map((pf) => resultOf(pf, outcomes.get(pf.id)));
  const n = (r: Result) => results.filter((x) => x === r).length;
  return (
    <div className="grid gap-4" data-testid="proofs-intent" data-intent={it.id}>
      <section className="relative grid gap-2 rounded-xl border bg-card p-4">
        <IdPill id={shortId(it.id)} className="absolute right-3 top-3" />
        <h2 className="type-heading pr-16">{tx(it.name)}</h2>
        <p className="measure type-body">{tx(it.description)}</p>
      </section>
      {!proofs.length ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground" data-testid="no-proofs">
          {t("Its proofs are derived once it is approved.")}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4" data-testid="proof-counts">
            {(
              [
                [t("Passing"), n("passing"), "text-proved"],
                [t("Failing"), n("failing"), "text-fail"],
                [t("Not run"), n("not-run"), "text-muted-foreground"],
                [t("Tests"), proofs.length, ""],
              ] as const
            ).map(([label, value, cls]) => (
              <div key={label} className="rounded-lg border bg-card p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className={cn("text-xl font-semibold tabular-nums", cls)}>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[480px] text-sm" data-testid="proofs-table">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("Proof")}</th>
                  <th className="px-3 py-2 font-medium">{t("Kind")}</th>
                  <th className="px-3 py-2 font-medium">{t("Result")}</th>
                  <th className="px-3 py-2 font-medium">{t("Runs")}</th>
                </tr>
              </thead>
              <tbody>
                {proofs.map((pf) => {
                  const o = outcomes.get(pf.id);
                  return (
                    <tr key={pf.id} className="border-t">
                      <td className="px-3 py-2">
                        <a className="hover:underline" href={href(proofPath(p, it.id, pf.id))}>
                          {tx(pf.name)}
                        </a>
                      </td>
                      <td className="px-3 py-2">
                        <KindTag pf={pf} o={o} />
                      </td>
                      <td className="px-3 py-2">
                        <ResultBadge r={resultOf(pf, o)} />
                      </td>
                      <td className="px-3 py-2">
                        <span className="flex flex-wrap items-center gap-1" data-testid="proof-runs">
                          {runs.map((r) => {
                            const x = r.outcomes.find((y) => y.proof === pf.id);
                            if (!x) return null;
                            const label = `#${r.run} ${x.passed ? t("passing") : t("failing")}`;
                            return (
                              <span key={r.run} className="flex items-center gap-0.5 text-xs tabular-nums text-muted-foreground" title={label} data-run={r.run} data-passed={String(x.passed)}>
                                <Dot tone={x.passed ? "green" : "red"} label={label} />#{r.run}
                              </span>
                            );
                          })}
                          {!runs.some((r) => r.outcomes.some((y) => y.proof === pf.id)) && <span className="text-xs text-muted-foreground">—</span>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <section className="grid gap-2" aria-labelledby="generated-tests">
            <h3 id="generated-tests" className="type-name">
              {t("Generated tests")}
            </h3>
            <ul className="grid gap-1 text-sm" data-testid="generated-tests">
              {proofs.map((pf) => (
                <li key={pf.id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
                  <span className="font-medium">{tx(pf.name)}</span>
                  <span className="font-mono text-xs text-muted-foreground">.lastro/proof/{proofKey(pf.id)}-{pf.slug}.json</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {t("from")} <a className="hover:underline" href={href(proofPath(p, it.id, pf.id))}>{tx(pf.name)}</a>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <Evidence p={p} it={it} />
    </div>
  );
}

function ProofDetail({ p, pf, o }: { p: Proposal; pf: ProofEntry; o?: ProofOutcome }) {
  const tx = useTx();
  const { data } = useWorkspace();
  const [quote, setQuote] = useState<string>();
  const it = p.intents.find((i) => i.id === pf.intent);
  const payloads = payloadsOf(pf, o);
  return (
    <div className="grid gap-4" data-testid="proof-detail" data-proof={pf.id}>
      <section className="relative grid gap-2 rounded-xl border bg-card p-4">
        <IdPill id={proofKey(pf.id).split(".")[0]!} className="absolute right-3 top-3" />
        <h2 className="type-heading pr-16">{tx(pf.name)}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <KindTag pf={pf} o={o} />
          <ResultBadge r={resultOf(pf, o)} />
        </div>
        <p className="measure type-body">{tx(pf.description)}</p>
        {it && (
          <div className="grid gap-1 text-sm text-muted-foreground">
            <span>
              {t("From the intent")} <a className="hover:underline" href={href(proofPath(p, it.id))}>{tx(it.name)}</a>
            </span>
            <blockquote className="measure flex gap-2 border-l-2 border-brass/60 pl-3 text-foreground" data-testid="intent-text">
              <Quote className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span>
                <Highlighted text={tx(it.description)} quote={quote} />
              </span>
            </blockquote>
          </div>
        )}
      </section>
      <section className="grid gap-2" aria-labelledby="payloads">
        <h3 id="payloads" className="type-name">
          {t("What it was checked with")}
        </h3>
        {!payloads.length ? (
          <p className="text-sm text-muted-foreground" data-testid="payloads-domain">
            {o && o.verdict !== "not-run"
              ? t("Every input of its domain, with no case that breaks the rule.")
              : t("Not run yet: the payloads appear after the first run.")}
          </p>
        ) : (
          <ol className="grid gap-2" data-testid="payloads">
            {payloads.map((x, n) => (
              <li key={n} className={cn("grid gap-2 rounded-lg border p-3", x.ok === false && "border-fail/50 bg-fail-soft/30")} data-testid="payload" data-ok={String(x.ok)}>
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Dot tone={x.ok === false ? "red" : x.ok ? "green" : "gray"} label={x.ok === false ? t("Fails") : x.ok ? t("Passes") : t("Not run")} />
                  {x.label}
                </span>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      [t("Input"), x.input],
                      [t("Expected"), x.expected],
                      [t("Observed"), x.observed ?? (x.ok === undefined ? "—" : x.ok ? x.expected : "—")],
                    ] as const
                  ).map(([label, v]) => (
                    <div key={label} className="grid content-start gap-1">
                      <span className="text-xs text-muted-foreground">{label}</span>
                      <pre className="overflow-x-auto rounded-md bg-muted/40 p-2 font-mono text-xs">{json(v)}</pre>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <details className="rounded-lg border bg-card p-3" data-testid="proof-rule-fold">
        <summary className="cursor-pointer text-sm font-medium">{t("The rule, as Lastro checks it")}</summary>
        <div className="mt-2">
          <ProofRule proof={pf} model={data?.models[pf.model]} onQuote={setQuote} />
        </div>
      </details>
    </div>
  );
}

/** The Proofs tab (P-024): intents with their proofs under them in a side menu, and the selected intent or proof. */
export function ProofsTab({ p, intent, proof, runs }: { p: Proposal; intent?: string; proof?: string; runs: ProofRunRecord[] }) {
  const tx = useTx();
  const outcomes = lastOutcomes(p, runs);
  const it = intent ? p.intents.find((i) => i.id === intent || shortId(i.id) === intent) : p.intents[0];
  const pf = proof && it ? p.proofs.find((x) => x.intent === it.id && (x.id === proof || proofKey(x.id) === proof)) : undefined;

  const menu = (
    <ul className="grid gap-1">
      {p.intents.map((i) => {
        const proofs = p.proofs.filter((x) => x.intent === i.id);
        return (
          <li key={i.id} className="grid gap-0.5" data-testid="menu-proof-intent" data-intent={i.id}>
            <a
              href={href(proofPath(p, i.id))}
              aria-current={it?.id === i.id && !pf ? "page" : undefined}
              className={cn("flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-accent", it?.id === i.id && !pf && "bg-accent")}
            >
              <span className="min-w-0 flex-1 truncate" title={i.name}>
                {tx(i.name)}
              </span>
              <IdPill id={shortId(i.id)} />
            </a>
            {proofs.length ? (
              <ul className="grid gap-0.5">
                {proofs.map((x) => {
                  const r = resultOf(x, outcomes.get(x.id));
                  return (
                    <li key={x.id} data-testid="menu-proof" data-proof={x.id}>
                      <a
                        href={href(proofPath(p, i.id, x.id))}
                        aria-current={pf?.id === x.id ? "page" : undefined}
                        className={cn("flex min-w-0 items-center gap-2 rounded-md py-1 pl-6 pr-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground", pf?.id === x.id && "bg-accent text-foreground")}
                      >
                        <Dot tone={RESULT[r].tone} label={t(RESULT[r].en)} />
                        <span className="min-w-0 flex-1 truncate">{tx(x.name)}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <span className="pl-6 text-xs text-muted-foreground">{t("Derived once it is approved")}</span>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <MenuAndContent
      storageKey="proposal-proofs"
      label={t("Intents and their proofs")}
      menu={menu}
      content={
        <div className="grid gap-4">
          <NotRunRegressions p={p} />
          {!!p.lastRun?.replacedStillPass.length && (
            <section className="grid gap-1 rounded-xl border border-brass/50 bg-card p-4 text-sm" data-testid="replaced-still-pass">
              <h3 className="font-medium">{t("Replaced proofs that still pass: the behavior may not have changed")}</h3>
              <ul className="list-disc break-all pl-5 text-muted-foreground">
                {p.lastRun.replacedStillPass.map((x) => (
                  <li key={x} className="type-id">
                    {x}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {pf ? <ProofDetail key={pf.id} p={p} pf={pf} o={outcomes.get(pf.id)} /> : it ? <IntentOverview p={p} it={it} outcomes={outcomes} runs={runs} /> : null}
        </div>
      }
    />
  );
}
