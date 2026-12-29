import { useEffect, useMemo } from "react";
import { Activity, FileCheck2, FileDiff, FlaskConical, GitBranch, History, MessagesSquare } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@lastro/ui/components/ui/tabs";
import { Empty, ProposalStatusBadge } from "@/components/bits";
import { IdPill, Slug } from "@/components/Menu";
import { opened, type Opened } from "@/lib/names";
import { ChangesTab } from "@/components/ChangesTab";
import { Markdown } from "@/components/Markdown";
import { ProofsTab } from "@/components/ProofsTab";
import { Timeline } from "@/components/Timeline";
import { Conversation } from "@/components/Conversation";
import { Summary } from "@/components/Summary";
import { Revisions } from "@/components/Revisions";
import { tabOf, type Tab } from "@/lib/tabs";
import { proofIndex, waitsFor } from "@/lib/review";
import { href, type Route } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import type { ProofRunRecord } from "@/lib/api-types";

import { TranslateBar, proposalTexts } from "@/components/Translate";
import { TranslationScope, useTx } from "@/lib/translation";
import { plural, t } from "@/lib/i18n";

export function ProposalPage({ route }: { route: Route }) {
  const { data, reviewer } = useWorkspace();
  const id = route.path[1]!;
  const at = useMemo(() => opened(route.path, route.query, data?.proposals ?? [], data?.features ?? []), [route, data]);
  const p = at.proposal;
  const tab: Tab = tabOf(route.path[2]);
  const runs = data?.runs?.[p?.slug ?? ""] ?? [];
  const proofs = useMemo(() => proofIndex(data?.features ?? [], data?.proposals), [data]);
  useEffect(() => {
    if (p) document.title = `${p.name} · Lastro Review`;
  }, [p]);
  if (!p)
    return (
      <Empty>
        {t("No proposal {id}.", { id })} <a className="underline" href={href("proposals")}>{t("See every proposal")}</a>.
      </Empty>
    );
  return (
    <TranslationScope id={`proposal:${p.slug}`} proposal={p.slug} items={proposalTexts(p, data?.features)}>
      {p.status === "draft" ? <DraftView p={p} /> : <ProposalView p={p} at={at} tab={tab} runs={runs} proofs={proofs} reviewer={reviewer} />}
    </TranslationScope>
  );
}

/** What names the proposal: its slug, its id, and its branch when that has another name. */
function Names({ p }: { p: Proposal }) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="page-names">
      <Slug slug={p.slug} large /> <IdPill id={p.id} />
      {p.branch && p.branch !== p.slug && (
        <span className="inline-flex min-w-0 items-center gap-1 type-meta" data-testid="proposal-branch">
          <GitBranch className="size-3.5 shrink-0" aria-hidden /> {t("on branch")} <code className="break-all font-mono">{p.branch}</code>
        </span>
      )}
    </div>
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
          <span className="type-id">{p.slug}</span>
        </div>
        <h1 className="type-title flex flex-wrap items-center gap-3">
          {p.name} <ProposalStatusBadge status={p.status} />
        </h1>
        <Names p={p} />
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

function ProposalView({ p, at, tab, runs, proofs, reviewer }: { p: Proposal; at: Opened; tab: Tab; runs: ProofRunRecord[]; proofs: ReturnType<typeof proofIndex>; reviewer: string }) {
  const tx = useTx();
  const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
  const openDecisions = p.decisions.filter((d) => d.chosen === undefined).length;
  const features = plural(p.features.length, "{n} feature", "{n} features");
  const intents = plural(p.intents.length, "{n} intent", "{n} intents");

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
            <span className="type-id">{p.slug}</span>
          </div>
          <h1 className="type-title flex flex-wrap items-center gap-3">
            {tx(p.name)} <ProposalStatusBadge status={p.status} />
            {!!p.revisions?.length && (
              <span className="type-meta" data-testid="proposal-revision">
                {t("Revision {n}", { n: p.revisions.at(-1)!.n })}
              </span>
            )}
          </h1>
          <Names p={p} />
          <p className="measure type-body text-muted-foreground">{tx(p.description)}</p>
          <TranslateBar />
          <p className="type-meta" data-testid="proposal-summary">
            <strong className="text-foreground">{p.submittedBy}</strong> {t("wants to change {features} with {intents}", { features, intents })}
            {mine > 0 && <span className="ml-2 rounded-full bg-evidence-soft px-2 py-0.5 font-medium text-evidence">{t("{n} waiting for you", { n: mine })}</span>}
          </p>
        </header>
      </div>
      <Tabs value={tab} onValueChange={(v) => (location.hash = href(`proposals/${p.slug}/${v}`))} className="min-w-0">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="summary">
            <FileCheck2 className="size-4" aria-hidden /> {t("Summary")}
          </TabsTrigger>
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
          {!!p.revisions?.length && (
            <TabsTrigger value="revisions">
              <History className="size-4" aria-hidden /> {t("Revisions")} <span className="text-xs text-muted-foreground">{p.revisions.length}</span>
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="summary">
          <Summary p={p} />
        </TabsContent>
        <TabsContent value="conversation">
          <Conversation p={p} />
        </TabsContent>
        <TabsContent value="features">
          <ChangesTab p={p} uc={at.change} intent={at.intent?.id} proofs={proofs} />
        </TabsContent>
        <TabsContent value="proofs">
          <ProofsTab p={p} intent={at.intent?.id} proof={at.proof?.slug} runs={runs} />
        </TabsContent>
        <TabsContent value="runs">
          <Timeline key={p.slug} p={p} runs={runs} proofs={proofs} />
        </TabsContent>
        <TabsContent value="revisions">
          <Revisions p={p} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
