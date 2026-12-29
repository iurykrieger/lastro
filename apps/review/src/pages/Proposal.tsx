import { useEffect, useMemo, type ReactNode } from "react";
import { Activity, CircleHelp, FileCheck2, FileDiff, FlaskConical, History, MessagesSquare, type LucideIcon } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@lastro/ui/components/ui/tabs";
import { Empty, ProposalStatusBadge } from "@/components/bits";
import { ChangesTab } from "@/components/ChangesTab";
import { DecisionsTab } from "@/components/DecisionsTab";
import { Markdown } from "@/components/Markdown";
import { Pending } from "@/components/Pending";
import { ProofsTab } from "@/components/ProofsTab";
import { Timeline } from "@/components/Timeline";
import { Conversation } from "@/components/Conversation";
import { Summary } from "@/components/Summary";
import { ProposalStrip } from "@/components/ProposalAside";
import { Revisions } from "@/components/Revisions";
import { tabBadge } from "@/lib/pending";
import { tabOf, tabsOf, type Tab } from "@/lib/tabs";
import { proofIndex, reviewOpen, waitsFor } from "@/lib/review";
import { href, type Route } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import type { ProofRunRecord } from "@/lib/api-types";

import { TranslateBar, proposalTexts } from "@/components/Translate";
import { TranslationScope, useTx } from "@/lib/translation";
import { plural, t } from "@/lib/i18n";

export function ProposalPage({ route }: { route: Route }) {
  const { data, reviewer } = useWorkspace();
  const id = route.path[1]!;
  const p = data?.proposals.find((x) => x.id === id || x.slug === id);
  const tab: Tab = tabOf(route.path[2]);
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
      {p.status === "draft" ? <DraftView p={p} /> : <ProposalView p={p} route={route} tab={tab} runs={runs} proofs={proofs} reviewer={reviewer} />}
    </TranslationScope>
  );
}

/** A draft: its prose, iterated without review. Nothing to approve, amend, reject or answer until it is proposed. */
function DraftView({ p }: { p: Proposal }) {
  return (
    <div className="grid gap-4" data-testid="draft-page">
      <header className="grid content-start gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <a href={href("proposals")} className="hover:underline">
            {t("Proposals")}
          </a>
          <span aria-hidden>/</span>
          <span className="type-id">{p.id}</span>
        </div>
        <h1 className="type-title flex flex-wrap items-center gap-3">
          {p.name} <ProposalStatusBadge status={p.status} />
        </h1>
        <p className="measure rounded-lg border border-dashed px-3 py-2 type-body text-muted-foreground" data-testid="draft-note">
          {t("Not ready for review yet: {who} is still iterating on this draft. Its intents come once it is proposed with lastro propose.", { who: p.submittedBy })}
        </p>
      </header>
      <div className="rounded-xl border bg-card p-5" data-testid="draft-prose">
        <Markdown text={p.prose} />
      </div>
    </div>
  );
}

/** A tab's count, or a yellow badge with how many of its items wait for the reader. */
function TabCount({ waiting = 0, total, title }: { waiting?: number; total: number; title?: string }) {
  const { kind, n } = tabBadge(waiting, total);
  if (kind === "total") return <span className="text-xs text-muted-foreground">{n}</span>;
  return (
    <span className="rounded-full bg-evidence-soft px-1.5 text-[11px] font-semibold text-evidence" title={title} data-testid="tab-waiting">
      {t("{n} for you", { n })}
    </span>
  );
}

function ProposalView({ p, route, tab, runs, proofs, reviewer }: { p: Proposal; route: Route; tab: Tab; runs: ProofRunRecord[]; proofs: ReturnType<typeof proofIndex>; reviewer: string }) {
  const tx = useTx();
  const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
  const open = reviewOpen(p);
  const openDecisions = open ? p.decisions.filter((d) => d.chosen === undefined).length : 0;
  const waiting = open ? mine : 0;
  // Features: #/proposals/P/features/F/I-01 (old: ?feature=F&intent=I). Proofs: #/proposals/P/proofs/I-01/PF.
  // An intent alone (features/I-01) also works, as old links and the palette give.
  const bareIntent = route.path[3] && /^(.+\.)?I-\d+$/.test(route.path[3]) ? route.path[3] : undefined;
  const uc = bareIntent ? undefined : (route.path[3] ?? route.query.get("feature") ?? undefined);
  const intent = bareIntent ?? route.path[4] ?? route.query.get("intent") ?? undefined;
  const features = plural(p.features.length, "{n} feature", "{n} features");
  const intents = plural(p.intents.length, "{n} intent", "{n} intents");

  const tabs: Record<Tab, { icon: LucideIcon; label: string; count?: ReactNode }> = {
    summary: { icon: FileCheck2, label: t("Summary") },
    conversation: { icon: MessagesSquare, label: t("Conversation") },
    decisions: { icon: CircleHelp, label: t("Decisions"), count: <TabCount waiting={openDecisions} total={p.decisions.length} title={plural(openDecisions, "{n} decision waits for your answer", "{n} decisions wait for your answer")} /> },
    features: { icon: FileDiff, label: t("Changes"), count: <TabCount waiting={waiting} total={p.features.length} title={plural(waiting, "{n} intent waits for your review", "{n} intents wait for your review")} /> },
    proofs: { icon: FlaskConical, label: t("Proofs"), count: <TabCount total={p.proofs.length} /> },
    runs: { icon: Activity, label: t("Runs"), count: <TabCount total={runs.length} /> },
    revisions: { icon: History, label: t("Revisions"), count: <TabCount total={p.revisions?.length ?? 0} /> },
  };

  return (
    <div className="grid gap-5">
      {/* The top (I-01): the path, the name and status, the description, the summary and the tabs. The review card is
          the Conversation's sidebar now. */}
      <div className="grid gap-4" data-testid="proposal-header">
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
            {!!p.revisions?.length && (
              <span className="type-meta" data-testid="proposal-revision">
                {t("Revision {n}", { n: p.revisions.at(-1)!.n })}
              </span>
            )}
          </h1>
          <p className="measure type-body text-muted-foreground">{tx(p.description)}</p>
          <TranslateBar />
          <p className="type-meta" data-testid="proposal-summary">
            <strong className="text-foreground">{p.submittedBy}</strong> {t("wants to change {features} with {intents}", { features, intents })}
            {mine > 0 && <span className="ml-2 rounded-full bg-evidence-soft px-2 py-0.5 font-medium text-evidence">{t("{n} waiting for you", { n: mine })}</span>}
          </p>
        </header>
      </div>
      <Tabs value={tab} onValueChange={(v) => (location.hash = href(`proposals/${p.id}/${v}`))} className="min-w-0 [--proposal-strip:0px] max-xl:[--proposal-strip:2.75rem]">
        <TabsList className="h-auto flex-wrap">
          {tabsOf({ decisions: p.decisions.length, revisions: p.revisions?.length ?? 0 }).map((v) => {
            const { icon: Icon, label, count } = tabs[v];
            return (
              <TabsTrigger key={v} value={v}>
                <Icon className="size-4" aria-hidden /> {label} {count}
              </TabsTrigger>
            );
          })}
        </TabsList>
        {/* Below xl only. Its height is --proposal-strip (0 from xl up), for the sticky offsets of the tabs under it. */}
        <ProposalStrip p={p} />
        <TabsContent value="summary">
          <Summary p={p} />
        </TabsContent>
        <TabsContent value="decisions">
          <DecisionsTab p={p} at={route.path[3]} />
        </TabsContent>
        <TabsContent value="conversation">
          <Conversation p={p} />
        </TabsContent>
        <TabsContent value="features">
          <Pending p={p} />
          <ChangesTab p={p} uc={uc} intent={intent} proofs={proofs} />
        </TabsContent>
        <TabsContent value="proofs">
          <ProofsTab p={p} intent={route.path[3]} proof={route.path[4]} runs={runs} />
        </TabsContent>
        <TabsContent value="runs">
          <Timeline key={p.id} p={p} runs={runs} proofs={proofs} />
        </TabsContent>
        <TabsContent value="revisions">
          <Revisions p={p} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
