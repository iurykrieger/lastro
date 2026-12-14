import { useEffect, useMemo } from "react";
import { Activity, FileCheck2, FileDiff, FlaskConical, MessagesSquare } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@lastro/ui/components/ui/tabs";
import { Empty, ProposalStatusBadge } from "@/components/bits";
import { ChangesTab } from "@/components/ChangesTab";
import { DecisionView } from "@/components/Decision";
import { Markdown } from "@/components/Markdown";
import { ProofsTab } from "@/components/ProofsTab";
import { PullRequests } from "@/components/PullRequests";
import { ReviewBox } from "@/components/ReviewBox";
import { ThreadView, Threads } from "@/components/Threads";
import { Timeline } from "@/components/Timeline";
import { Transcript } from "@/components/Transcript";
import { proofIndex, waitsFor } from "@/lib/review";
import { href, type Route } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import type { ProofRunRecord } from "@/lib/api-types";
import { stagesOf, stageTarget } from "@/lib/stages";
import { TranslateBar, proposalTexts } from "@/components/Translate";
import { TranslationScope, useTx } from "@/lib/translation";
import { plural, t } from "@/lib/i18n";

type Tab = "conversation" | "features" | "proofs" | "runs" | "receipt";
/** Old addresses still open their tab: changes and behavior are now features, timeline is now runs. */
const ALIAS: Record<string, Tab> = { features: "features", changes: "features", behavior: "features", proofs: "proofs", runs: "runs", timeline: "runs", receipt: "receipt" };

function Conversation({ p }: { p: Proposal }) {
  const tx = useTx();
  const decisions = p.decisions;
  const elsewhere = p.threads.filter((x) => x.on !== "prose");
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
      <div className="grid min-w-0 gap-6">
        {decisions.length > 0 && (
          <section className="grid gap-3" aria-labelledby="decisions">
            <h2 id="decisions" className="type-heading">
              {t("Decisions")}
            </h2>
            {decisions.map((d) => (
              <DecisionView key={d.id} p={p} d={d} />
            ))}
          </section>
        )}
        <section className="grid gap-3" aria-labelledby="prose">
          <h2 id="prose" className="type-heading">
            {t("Prose")}
          </h2>
          <div className="max-h-[70vh] overflow-y-auto rounded-xl border bg-card p-5" data-testid="prose">
            <div className="measure">
              <Markdown text={tx(p.prose)} />
            </div>
          </div>
          <Threads p={p} on="prose" startLabel={t("Comment on the prose")} />
        </section>
        {elsewhere.length > 0 && (
          <section className="grid gap-3" aria-labelledby="threads">
            <h2 id="threads" className="type-heading">
              {t("Threads on intents and features")}
            </h2>
            {elsewhere.map((x) => (
              <ThreadView key={x.id} p={p} t={x} showTarget />
            ))}
          </section>
        )}
        <section className="grid gap-3" aria-labelledby="ai-transcript">
          <h2 id="ai-transcript" className="type-heading">
            {t("AI transcript")}
          </h2>
          <Transcript p={p} />
        </section>
        {p.notPromised.length > 0 && (
          <section className="grid gap-2" aria-labelledby="not-promised">
            <h2 id="not-promised" className="type-heading">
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
      <aside className="grid gap-4 lg:sticky lg:top-[4.5rem]">
        <PullRequests p={p} />
      </aside>
    </div>
  );
}

export function ProposalPage({ route }: { route: Route }) {
  const { data, reviewer } = useWorkspace();
  const id = route.path[1]!;
  const p = data?.proposals.find((x) => x.id === id || x.slug === id);
  const tab: Tab = ALIAS[route.path[2] ?? ""] ?? "conversation";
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
  // Features: #/proposals/P/features/F/I-01 (old: ?feature=F&intent=I). Proofs: #/proposals/P/proofs/I-01/PF.
  // An intent alone (features/I-01) also works, as old links and the palette give.
  const bareIntent = route.path[3] && /^(.+\.)?I-\d+$/.test(route.path[3]) ? route.path[3] : undefined;
  const uc = bareIntent ? undefined : (route.path[3] ?? route.query.get("feature") ?? undefined);
  const intent = bareIntent ?? route.path[4] ?? route.query.get("intent") ?? undefined;
  const features = plural(p.features.length, "{n} feature", "{n} features");
  const intents = plural(p.intents.length, "{n} intent", "{n} intents");

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch" data-testid="proposal-header">
        <header className="grid content-start gap-2" data-testid="proposal-heading">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <a href={href("proposals")} className="hover:underline">
              {t("Proposals")}
            </a>
            <span aria-hidden>/</span>
            <span className="type-id">{p.id}</span>
          </div>
          <h1 className="type-title flex flex-wrap items-center gap-3">
            {tx(p.name)} <ProposalStatusBadge status={p.status} />
          </h1>
          <p className="measure type-body text-muted-foreground">{tx(p.description)}</p>
          <TranslateBar />
          <p className="type-meta" data-testid="proposal-summary">
            <strong className="text-foreground">{p.submittedBy}</strong> {t("wants to change {features} with {intents}", { features, intents })}
            {mine > 0 && <span className="ml-2 rounded-full bg-evidence-soft px-2 py-0.5 font-medium text-evidence">{t("{n} waiting for you", { n: mine })}</span>}
          </p>
        </header>
        <ReviewBox p={p} stages={stages} onSelect={(s) => (location.hash = href(stageTarget(p, s, !!receipt)))} />
      </div>
      <Tabs value={tab} onValueChange={(v) => (location.hash = href(`proposals/${p.id}/${v}`))} className="min-w-0">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="conversation">
            <MessagesSquare className="size-4" aria-hidden /> {t("Conversation")}
            {openDecisions > 0 && <span className="rounded-full bg-evidence-soft px-1.5 text-[11px] text-evidence">{openDecisions}</span>}
          </TabsTrigger>
          <TabsTrigger value="features">
            <FileDiff className="size-4" aria-hidden /> {t("Changes")} <span className="text-xs text-muted-foreground">{p.features.length}</span>
          </TabsTrigger>
          <TabsTrigger value="proofs">
            <FlaskConical className="size-4" aria-hidden /> {t("Proofs")} <span className="text-xs text-muted-foreground">{p.proofs.length}</span>
          </TabsTrigger>
          <TabsTrigger value="runs">
            <Activity className="size-4" aria-hidden /> {t("Runs")} <span className="text-xs text-muted-foreground">{runs.length}</span>
          </TabsTrigger>
          {receipt && (
            <TabsTrigger value="receipt">
              <FileCheck2 className="size-4" aria-hidden /> {t("Receipt")}
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="conversation">
          <Conversation p={p} />
        </TabsContent>
        <TabsContent value="features">
          <ChangesTab p={p} uc={uc} intent={intent} proofs={proofs} />
        </TabsContent>
        <TabsContent value="proofs">
          <ProofsTab p={p} intent={route.path[3]} proof={route.path[4]} runs={runs} />
        </TabsContent>
        <TabsContent value="runs">
          <Timeline key={p.id} p={p} runs={runs} proofs={proofs} />
        </TabsContent>
        <TabsContent value="receipt">
          {receipt ? (
            <div className="rounded-xl border bg-card p-5" data-testid="receipt">
              <Markdown text={receipt} />
            </div>
          ) : (
            <Empty>{t("No receipt yet. `lastro prove` writes one after each run.")}</Empty>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
