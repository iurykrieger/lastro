import { useMemo } from "react";
import { MessageSquare } from "lucide-react";
import { pendingProposal } from "@lastro/sdk";
import { Empty, ProposalStatusBadge } from "@/components/bits";
import { FindBar, useFind, type FilterView } from "@/components/FindBar";
import { PROPOSAL_FILTERS, STAGES, STAGE_HINT, STAGE_LABEL, applyFind, choiceCounts, choicesOf, describeFind, proposalItem, type Stage } from "@/lib/find";
import { counts, waitingFor, waitsFor } from "@/lib/review";
import { href, type Route } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { plural, t } from "@/lib/i18n";
import { TranslationScope, useTx, type SourceText } from "@/lib/translation";
import { TranslateBar } from "@/components/Translate";
import { stagesOf } from "@/lib/stages";
import { StageStepsCompact } from "@lastro/ui/components/stage-steps";

export function ProposalsPage({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const items = useMemo(
    (): SourceText[] => (data?.proposals ?? []).flatMap((p) => [p.name, p.description].map((text) => ({ text, from: p.language ?? "en-US" }))),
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
  const all = useMemo(() => [...(data?.proposals ?? [])].reverse(), [data]);
  const items = useMemo(() => all.map((p) => proposalItem(p, waitingFor(p, reviewer))), [all, reviewer]);
  const find = useFind(route, PROPOSAL_FILTERS);
  const { state } = find;
  const featureName = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of all) for (const c of p.useCases) m.set(c.useCase, c.name);
    for (const u of data?.useCases ?? []) m.set(u.id, u.name);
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
      view("feature", choicesOf(items, PROPOSAL_FILTERS[3]!), (v) => `${v} ${featureName.get(v) ?? ""}`.trim()),
    ];
  }, [items, state, reviewer, featureName]);
  const keep = new Set(applyFind(items, PROPOSAL_FILTERS, state).map((i) => i.id));
  const proposals = all.filter((p) => keep.has(p.id));
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("Proposals")}</h1>
        <p className="text-sm text-muted-foreground">{t("Every change starts as prose. Lastro reads it into intents, and you review the intents instead of the code.")}</p>
        <TranslateBar className="mt-2" />
      </div>
      {!all.length && (
        <Empty>
          {t("No proposals in {dir} yet.", { dir: data?.dir ?? ".lastro" })} {t("Run")} <code className="font-mono">lastro propose &lt;prose-file&gt;</code> {t("to start one.")}
        </Empty>
      )}
      {all.length > 0 && <FindBar what="proposals" placeholder="Search ids, names, prose and intents" find={find} filters={filters} shown={proposals.length} total={all.length} />}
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
      <ul className={proposals.length ? "grid divide-y rounded-xl border bg-card" : "hidden"}>
        {proposals.map((p) => {
          const c = counts(p);
          const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
          const pending = pendingProposal(p).length;
          const threads = p.threads.filter((t) => !t.resolved).length;
          const stages = stagesOf(p, data?.stages?.[p.id] ?? [], data?.runs?.[p.id] ?? []);
          return (
            <li key={p.id} data-testid="proposal-row">
              <a href={href(`proposals/${p.id}`)} className="grid gap-1 px-4 py-3 hover:bg-accent/50">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{p.id}</span>
                  <span className="font-semibold">{tx(p.name)}</span>
                  <ProposalStatusBadge status={p.status} />
                  {mine > 0 && <span className="rounded-full bg-evidence-soft px-2 py-0.5 text-xs font-medium text-evidence">{t("{n} waiting for you", { n: mine })}</span>}
                </span>
                <StageStepsCompact steps={stages.steps} closed={stages.stage.closed} label={stages.label} />
                <span className="line-clamp-2 text-sm text-muted-foreground">{tx(p.description)}</span>
                <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>{t("submitted by {name}", { name: p.submittedBy })}</span>
                  <span>
                    {t("{settled}/{total} intents settled", { settled: c.settled, total: p.intents.length })}
                  </span>
                  <span>{plural(p.useCases.length, "{n} use case touched", "{n} use cases touched")}</span>
                  {pending > 0 && <span>{t("{n} blocking", { n: pending })}</span>}
                  {threads > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="size-3" aria-hidden /> {t("{n} open", { n: threads })}
                    </span>
                  )}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
