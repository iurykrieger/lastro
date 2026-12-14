import { useEffect, useMemo, useState } from "react";
import { Activity, FileCheck2, FileDiff, FlaskConical, MessagesSquare, Shapes } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@lastro/ui/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@lastro/ui/components/ui/toggle-group";
import { BehaviorPanel } from "@/components/BehaviorPanel";
import { ChangeBadge, Empty, IntentStatusBadge, ProposalStatusBadge } from "@/components/bits";
import { DecisionView } from "@/components/Decision";
import { IntentSheet } from "@/components/IntentSheet";
import { Markdown } from "@/components/Markdown";
import { ReviewBox } from "@/components/ReviewBox";
import { ThreadView, Threads } from "@/components/Threads";
import { Timeline } from "@/components/Timeline";
import { Transcript } from "@/components/Transcript";
import { FeatureChangeView } from "@/components/FeatureChange";
import { NotRunRegressions } from "@/components/NotRun";
import { proofIndex, settled, waitsFor } from "@/lib/review";
import { href, type Route } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import type { ProofRunRecord } from "@/lib/api-types";
import { stagesOf, stageTarget } from "@/lib/stages";
import { cn } from "@/lib/utils";
import { TranslateBar, proposalTexts } from "@/components/Translate";
import { TranslationScope, useTx } from "@/lib/translation";
import { plural, t } from "@/lib/i18n";

type Tab = "conversation" | "changes" | "behavior" | "proofs" | "timeline" | "receipt";
const TABS: Tab[] = ["changes", "behavior", "proofs", "timeline", "receipt"];
type Filter = "all" | "mine" | "open";

function Conversation({ p }: { p: Proposal }) {
  const tx = useTx();
  const decisions = p.decisions;
  const elsewhere = p.threads.filter((t) => t.on !== "prose");
  return (
    <div className="grid gap-6">
      {decisions.length > 0 && (
        <section className="grid gap-3" aria-labelledby="decisions">
          <h2 id="decisions" className="text-lg font-semibold">
            {t("Decisions")}
          </h2>
          {decisions.map((d) => (
            <DecisionView key={d.id} p={p} d={d} />
          ))}
        </section>
      )}
      <section className="grid gap-3" aria-labelledby="prose">
        <h2 id="prose" className="text-lg font-semibold">
          {t("Prose")}
        </h2>
        <div className="max-h-[70vh] overflow-y-auto rounded-xl border bg-card p-5" data-testid="prose">
          <Markdown text={tx(p.prose)} />
        </div>
        <Threads p={p} on="prose" startLabel={t("Comment on the prose")} />
      </section>
      {elsewhere.length > 0 && (
        <section className="grid gap-3" aria-labelledby="threads">
          <h2 id="threads" className="text-lg font-semibold">
            {t("Threads on intents and features")}
          </h2>
          {elsewhere.map((t) => (
            <ThreadView key={t.id} p={p} t={t} showTarget />
          ))}
        </section>
      )}
      <section className="grid gap-3" aria-labelledby="ai-transcript">
        <h2 id="ai-transcript" className="text-lg font-semibold">
          {t("AI transcript")}
        </h2>
        <Transcript p={p} />
      </section>
      {p.notPromised.length > 0 && (
        <section className="grid gap-2" aria-labelledby="not-promised">
          <h2 id="not-promised" className="text-lg font-semibold">
            {t("Not promised")}
          </h2>
          <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
            {p.notPromised.map((n) => (
              <li key={n}>{tx(n)}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Changes({ p, focus, open }: { p: Proposal; focus?: string; open?: string }) {
  const { data, reviewer } = useWorkspace();
  const [filter, setFilter] = useState<Filter>("all");
  const proofs = useMemo(() => proofIndex(data?.features ?? [], data?.proposals), [data]);
  const known = new Set((data?.features ?? []).map((u) => u.id));
  const keep = (id: string) => {
    const it = p.intents.find((i) => i.id === id)!;
    return filter === "all" || (filter === "mine" ? waitsFor(p, it, reviewer) : !settled(p, it));
  };
  const changes = p.features.filter((c) => filter === "all" || c.intents.some(keep));

  useEffect(() => {
    if (focus) document.getElementById(focus)?.scrollIntoView({ block: "start" });
  }, [focus]);

  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label={t("Features touched")} className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
        <ul className="grid gap-0.5 text-sm">
          {p.features.map((c) => {
            const its = c.intents.map((id) => p.intents.find((i) => i.id === id)!).filter(Boolean);
            const open = its.filter((i) => !settled(p, i)).length;
            return (
              <li key={c.feature}>
                <a href={href(`proposals/${p.id}/changes?feature=${c.feature}`)} className={cn("flex items-center gap-2 rounded-md px-2 py-1 hover:bg-accent", focus === c.feature && "bg-accent")}>
                  <ChangeBadge change={c.change} compact />
                  <span className="min-w-0 flex-1 truncate" title={c.name}>
                    {c.name}
                  </span>
                  {open > 0 ? <span className="text-xs text-evidence">{open}</span> : <span className="text-xs text-proved">✓</span>}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup type="single" size="sm" variant="outline" value={filter} onValueChange={(v) => v && setFilter(v as Filter)} aria-label={t("Show intents")}>
            <ToggleGroupItem value="all">{t("All intents")}</ToggleGroupItem>
            <ToggleGroupItem value="open">{t("Not settled")}</ToggleGroupItem>
            <ToggleGroupItem value="mine">{t("Waiting for me")}</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {!changes.length && <Empty>{t("Nothing here: every intent in this view is settled.")}</Empty>}
        {changes.map((c) => (
          <FeatureChangeView key={c.feature} p={p} c={c} proofs={proofs} exists={known.has(c.feature)} filter={filter === "all" ? undefined : keep} />
        ))}
      </div>
      <IntentSheet p={p} id={open} proofs={proofs} />
    </div>
  );
}

/** Every intent's Behavior panel, in the proposal's order, each next to the intent it pictures. */
function BehaviorTab({ p }: { p: Proposal }) {
  const tx = useTx();
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {t("What each intent decides, drawn from the proposal, the models and the proofs; views the AI extracted with an intent are added and labeled. Every picture shows the rule beside it, and none decides a verdict.")}
      </p>
      {p.intents
        .filter((i) => i.status !== "rejected")
        .map((it) => (
          <article key={it.id} className="grid gap-3 rounded-lg border bg-card/50 p-4" data-testid="behavior-intent" data-intent={it.id} aria-labelledby={`${it.id}-behavior`}>
            <header className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{it.id}</span>
              <h3 id={`${it.id}-behavior`} className="font-semibold">
                <a className="hover:underline" href={href(`proposals/${p.id}/changes?feature=${it.feature}`)}>
                  {tx(it.name)}
                </a>
              </h3>
              <ChangeBadge change={it.change} />
              <span className="ml-auto">
                <IntentStatusBadge status={it.status} />
              </span>
            </header>
            <p className="text-sm text-muted-foreground">{tx(it.description)}</p>
            <BehaviorPanel p={p} it={it} />
          </article>
        ))}
    </div>
  );
}

function Proofs({ p }: { p: Proposal }) {
  const tx = useTx();
  return (
    <div className="grid gap-4">
      {p.supersedes.length > 0 && (
        <div className="rounded-xl border border-fail/40 bg-fail-soft/40 p-4 text-sm">
          <p className="font-medium text-fail">{t("Supersedes {n} existing proof(s)", { n: p.supersedes.length })}</p>
          <p className="mt-1 font-mono text-xs">{p.supersedes.join(", ")}</p>
        </div>
      )}
      {!p.proofs.length ? (
        <Empty>{t("No proofs yet. Proofs are derived from the approved and amended intents once the proposal is approved (`lastro derive`).")}</Empty>
      ) : (
        <ul className="grid gap-3">
          {p.proofs.map((pf) => (
            <li key={pf.id} className="rounded-lg border bg-card p-4" data-testid="proof">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{pf.id}</span>
                <span className="font-semibold">{tx(pf.name)}</span>
                <Badge variant={pf.status === "passed" ? "proved" : pf.status === "failed" ? "fail" : "outline"}>{pf.verdict ?? pf.status}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">
                  {pf.intent} → <a className="hover:underline" href={href(`features/${pf.feature}`)}>{pf.feature}</a>
                </span>
              </div>
              <p className="mt-1 text-sm">{tx(pf.description)}</p>
              {pf.replaces?.length ? <p className="mt-1 text-xs text-muted-foreground">{t("Takes the place of {ids}", { ids: pf.replaces.join(", ") })}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {p.lastRun && (
        <div className="rounded-xl border bg-card p-4 text-sm">
          <p className="font-medium">{t("Last run:")} {p.lastRun.ok ? t("every proof passed") : t("{n} failed", { n: p.lastRun.outcomes.filter((o) => !o.passed && o.verdict !== "not-run").length })}</p>
          {p.lastRun.regressions.some((id) => p.lastRun!.outcomes.find((o) => o.proof === id)?.verdict !== "not-run") && (
            <p className="mt-1 text-fail">
              {t("Regressions:")} {p.lastRun.regressions.filter((id) => p.lastRun!.outcomes.find((o) => o.proof === id)?.verdict !== "not-run").join(", ")}
            </p>
          )}
          {p.lastRun.unproved.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{t("Unproved features:")} {p.lastRun.unproved.join(", ")}</p>}
        </div>
      )}
      <NotRunRegressions p={p} />
    </div>
  );
}

export function ProposalPage({ route }: { route: Route }) {
  const { data, reviewer } = useWorkspace();
  const id = route.path[1]!;
  const p = data?.proposals.find((x) => x.id === id || x.slug === id);
  const tab: Tab = TABS.find((t) => t === route.path[2]) ?? "conversation";
  const runs = data?.runs?.[p?.id ?? ""] ?? [];
  const proofs = useMemo(() => proofIndex(data?.features ?? [], data?.proposals), [data]);
  useEffect(() => {
    if (p) document.title = `${p.id} ${p.name} · Lastro Review`;
  }, [p]);
  if (!p)
    return (
      <Empty>
        {t("No proposal {id}.", { id })} <a className="underline" href={href("proposals")}>{t("See every proposal")}</a>.
      </Empty>
    );
  return (
    <TranslationScope id={`proposal:${p.id}`} proposal={p.id} items={proposalTexts(p, data?.features)}>
      <ProposalView p={p} route={route} tab={tab} runs={runs} proofs={proofs} reviewer={reviewer} />
    </TranslationScope>
  );
}

function ProposalView({ p, route, tab, runs, proofs, reviewer }: { p: Proposal; route: Route; tab: Tab; runs: ProofRunRecord[]; proofs: ReturnType<typeof proofIndex>; reviewer: string }) {
  const { data } = useWorkspace();
  const tx = useTx();
  const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
  const receipt = data?.receipts?.[p.id];
  const stages = stagesOf(p, data?.stages?.[p.id] ?? [], runs);
  const openDecisions = p.decisions.filter((d) => d.chosen === undefined).length;

  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <a href={href("proposals")} className="hover:underline">
            {t("Proposals")}
          </a>
          <span aria-hidden>/</span>
          <span className="font-mono">{p.id}</span>
        </div>
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
          {tx(p.name)} <ProposalStatusBadge status={p.status} />
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{tx(p.description)}</p>
        <TranslateBar />
        <p className="text-xs text-muted-foreground">
          {t("Submitted by")} <strong className="text-foreground">{p.submittedBy}</strong> · {t("intents by the LLM")} · {t("{intents} intents over {features} features", { intents: p.intents.length, features: p.features.length })}
          {mine > 0 && <span className="ml-2 rounded-full bg-evidence-soft px-2 py-0.5 font-medium text-evidence">{t("{n} waiting for you", { n: mine })}</span>}
        </p>
      </header>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <Tabs value={tab} onValueChange={(v) => (location.hash = href(`proposals/${p.id}${v === "conversation" ? "" : `/${v}`}`))} className="min-w-0">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="conversation">
              <MessagesSquare className="size-4" aria-hidden /> {t("Conversation")}
              {openDecisions > 0 && <span className="rounded-full bg-evidence-soft px-1.5 text-[11px] text-evidence">{openDecisions}</span>}
            </TabsTrigger>
            <TabsTrigger value="changes">
              <FileDiff className="size-4" aria-hidden /> {t("Features changed")} <span className="text-xs text-muted-foreground">{p.features.length}</span>
            </TabsTrigger>
            <TabsTrigger value="behavior">
              <Shapes className="size-4" aria-hidden /> {t("Behavior")}
            </TabsTrigger>
            <TabsTrigger value="proofs">
              <FlaskConical className="size-4" aria-hidden /> {t("Proofs")} <span className="text-xs text-muted-foreground">{p.proofs.length}</span>
            </TabsTrigger>
            <TabsTrigger value="timeline">
              <Activity className="size-4" aria-hidden /> {t("Time-lapse")} <span className="text-xs text-muted-foreground">{runs.length}</span>
            </TabsTrigger>
            {receipt && (
              <TabsTrigger value="receipt">
                <FileCheck2 className="size-4" aria-hidden /> Receipt
              </TabsTrigger>
            )}
          </TabsList>
          <TabsContent value="conversation">
            <Conversation p={p} />
          </TabsContent>
          <TabsContent value="changes">
            <Changes p={p} focus={route.query.get("feature") ?? undefined} open={route.query.get("intent") ?? undefined} />
          </TabsContent>
          <TabsContent value="behavior">
            <BehaviorTab p={p} />
          </TabsContent>
          <TabsContent value="proofs">
            <Proofs p={p} />
          </TabsContent>
          <TabsContent value="timeline">
            <Timeline key={p.id} p={p} runs={runs} proofs={proofs} />
          </TabsContent>
          <TabsContent value="receipt">
            {receipt ? (
              <div className="rounded-xl border bg-card p-5" data-testid="receipt">
                <Markdown text={receipt} />
              </div>
            ) : (
              <Empty>No receipt yet. `lastro prove` writes one after each run.</Empty>
            )}
          </TabsContent>
        </Tabs>
        <div className="xl:sticky xl:top-20 xl:self-start">
          <ReviewBox p={p} stages={stages} onSelect={(s) => (location.hash = href(stageTarget(p, s, !!receipt)))} />
        </div>
      </div>
    </div>
  );
}
