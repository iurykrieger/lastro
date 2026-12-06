import { useEffect, useMemo, useState } from "react";
import { Activity, FileDiff, FlaskConical, MessagesSquare, Shapes } from "lucide-react";
import type { ProofEntry, Proposal, ProposalIntent } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@lastro/ui/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@lastro/ui/components/ui/toggle-group";
import { ResizableColumns, useColumnCount } from "@lastro/ui/components/ui/resizable-columns";
import { BehaviorPanel } from "@/components/BehaviorPanel";
import { ChangeBadge, Empty, IntentStatusBadge, ProposalStatusBadge } from "@/components/bits";
import { DecisionView } from "@/components/Decision";
import { IntentCard } from "@/components/IntentCard";
import { IntentSheet } from "@/components/IntentSheet";
import { Markdown } from "@/components/Markdown";
import { ReviewBox } from "@/components/ReviewBox";
import { ThreadView, Threads } from "@/components/Threads";
import { Timeline } from "@/components/Timeline";
import { Transcript } from "@/components/Transcript";
import { DescriptionDiff, UseCaseChangeView } from "@/components/UseCaseChange";
import { proofIndex, settled, shortId, waitsFor } from "@/lib/review";
import { href, type Route } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

type Tab = "conversation" | "changes" | "behavior" | "proofs" | "timeline";
const TABS: Tab[] = ["changes", "behavior", "proofs", "timeline"];
type Filter = "all" | "mine" | "open";

function Conversation({ p }: { p: Proposal }) {
  const decisions = p.decisions;
  const elsewhere = p.threads.filter((t) => t.on !== "prose");
  return (
    <div className="grid gap-6">
      {decisions.length > 0 && (
        <section className="grid gap-3" aria-labelledby="decisions">
          <h2 id="decisions" className="type-heading">
            Decisions
          </h2>
          {decisions.map((d) => (
            <DecisionView key={d.id} p={p} d={d} />
          ))}
        </section>
      )}
      <section className="grid gap-3" aria-labelledby="prose">
        <h2 id="prose" className="type-heading">
          Prose
        </h2>
        <div className="max-h-[70vh] overflow-y-auto rounded-xl border bg-card p-5" data-testid="prose">
          <div className="measure">
            <Markdown text={p.prose} />
          </div>
        </div>
        <Threads p={p} on="prose" startLabel="Comment on the prose" />
      </section>
      {elsewhere.length > 0 && (
        <section className="grid gap-3" aria-labelledby="threads">
          <h2 id="threads" className="type-heading">
            Threads on intents and use cases
          </h2>
          {elsewhere.map((t) => (
            <ThreadView key={t.id} p={p} t={t} showTarget />
          ))}
        </section>
      )}
      <section className="grid gap-3" aria-labelledby="ai-transcript">
        <h2 id="ai-transcript" className="type-heading">
          AI transcript
        </h2>
        <Transcript p={p} />
      </section>
      {p.notPromised.length > 0 && (
        <section className="grid gap-2" aria-labelledby="not-promised">
          <h2 id="not-promised" className="type-heading">
            Not promised
          </h2>
          <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
            {p.notPromised.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The proofs derived for an intent, and the existing proofs it replaces. */
function IntentProofs({ p, it, proofs }: { p: Proposal; it: ProposalIntent; proofs: Map<string, ProofEntry> }) {
  const mine = p.proofs.filter((pf) => pf.intent === it.id);
  return (
    <section className="grid gap-2" aria-labelledby={`${it.id}-proofs`} data-testid="intent-proofs">
      <h3 id={`${it.id}-proofs`} className="type-name">
        Proofs{" "}
        <span className="text-xs tabular-nums text-muted-foreground" data-count>
          {mine.length}
        </span>
      </h3>
      {!mine.length && (
        <p className="measure type-meta">
          No proofs yet: they are derived from this intent once the proposal is approved (<code>lastro derive</code>).
        </p>
      )}
      <ul className="grid gap-2">
        {mine.map((pf) => (
          <li key={pf.id} className="rounded-lg border bg-card p-3" data-testid="proof">
            <div className="flex flex-wrap items-center gap-2">
              <span className="type-id text-muted-foreground">{pf.id}</span>
              <span className="type-name">{pf.name}</span>
              <Badge variant={pf.status === "passed" ? "proved" : pf.status === "failed" ? "fail" : "outline"}>{pf.verdict ?? pf.status}</Badge>
            </div>
            <p className="measure mt-1 type-body">{pf.description}</p>
          </li>
        ))}
      </ul>
      {it.replaces.length > 0 && (
        <p className="type-meta">
          Replaces{" "}
          {it.replaces.map((r) => (
            <span key={r.proof} className="type-id" title={proofs.get(r.proof)?.name}>
              {r.proof}{" "}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/** The selected intent in its own column: its use case before and after, and the intent with its review buttons. */
function IntentDetail({ p, it, proofs, behavior }: { p: Proposal; it: ProposalIntent; proofs: Map<string, ProofEntry>; behavior: boolean }) {
  const change = p.useCases.find((c) => c.useCase === it.useCase);
  return (
    <div className="grid gap-4" data-testid="intent-detail" data-intent-detail={it.id}>
      <header className="grid gap-1">
        <p className="type-meta">
          Selected intent · {it.change === "add" ? "adds" : it.change === "remove" ? "removes" : "changes"} use case <span className="type-id">{it.useCase}</span>
        </p>
      </header>
      {change && (
        <section className="grid gap-1 rounded-lg border bg-card p-3" aria-label="Use case before and after">
          <h3 className="type-label uppercase tracking-wide">Use case before and after</h3>
          <DescriptionDiff before={change.before} after={change.after} />
        </section>
      )}
      <IntentCard p={p} it={it} proofs={proofs} pictures={false} />
      {behavior && (
        <>
          <BehaviorPanel p={p} it={it} />
          <IntentProofs p={p} it={it} proofs={proofs} />
        </>
      )}
    </div>
  );
}

/** A column beside the list: it stays in view while the list scrolls, and scrolls on its own. */
const SIDE_COLUMN = "sticky top-[4.5rem] max-h-[calc(100vh-5.5rem)] overflow-y-auto overscroll-contain pb-4";

function Changes({ p, focus, open }: { p: Proposal; focus?: string; open?: string }) {
  const { data, reviewer } = useWorkspace();
  const [filter, setFilter] = useState<Filter>("all");
  const columns = useColumnCount();
  const proofs = useMemo(() => proofIndex(data?.useCases ?? [], data?.proposals), [data]);
  const known = new Set((data?.useCases ?? []).map((u) => u.id));
  const keep = (id: string) => {
    const it = p.intents.find((i) => i.id === id)!;
    return filter === "all" || (filter === "mine" ? waitsFor(p, it, reviewer) : !settled(p, it));
  };
  const changes = p.useCases.filter((c) => filter === "all" || c.intents.some(keep));
  // From 1024 px an intent is always open beside the list: the one asked for, else the first that is not settled.
  const selected = columns > 1 ? (p.intents.find((i) => i.id === open) ?? p.intents.find((i) => !settled(p, i)) ?? p.intents[0]) : undefined;

  useEffect(() => {
    if (focus) document.getElementById(focus)?.scrollIntoView({ block: "start" });
  }, [focus]);

  const list = (
    <div className="grid min-w-0 content-start gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup type="single" size="sm" variant="outline" value={filter} onValueChange={(v) => v && setFilter(v as Filter)} aria-label="Show intents">
          <ToggleGroupItem value="all">All intents</ToggleGroupItem>
          <ToggleGroupItem value="open">Not settled</ToggleGroupItem>
          <ToggleGroupItem value="mine">Waiting for me</ToggleGroupItem>
        </ToggleGroup>
      </div>
      {!changes.length && <Empty>Nothing here: every intent in this view is settled.</Empty>}
      {changes.map((c) => (
        <UseCaseChangeView key={c.useCase} p={p} c={c} proofs={proofs} exists={known.has(c.useCase)} filter={filter === "all" ? undefined : keep} selected={selected?.id} inline={columns < 3} />
      ))}
    </div>
  );

  if (columns === 1 || !selected)
    return (
      <div className="grid gap-4" data-testid="columns" data-columns={1}>
        <nav aria-label="Use cases touched">
          <ul className="grid gap-0.5 text-sm">
            {p.useCases.map((c) => {
              const its = c.intents.map((id) => p.intents.find((i) => i.id === id)!).filter(Boolean);
              const left = its.filter((i) => !settled(p, i)).length;
              return (
                <li key={c.useCase}>
                  <a href={href(`proposals/${p.id}/changes?uc=${c.useCase}`)} className={cn("flex items-center gap-2 rounded-md px-2 py-1 hover:bg-accent", focus === c.useCase && "bg-accent")}>
                    <ChangeBadge change={c.change} compact />
                    <span className="min-w-0 flex-1 truncate" title={c.name}>
                      {c.name}
                    </span>
                    {left > 0 ? <span className="text-xs tabular-nums text-evidence">{left}</span> : <span className="text-xs text-proved">✓</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        {list}
        <IntentSheet p={p} id={open} proofs={proofs} />
      </div>
    );

  return (
    <ResizableColumns
      storageKey="proposal"
      columns={[
        { id: "list", label: "the intent list", weight: columns === 3 ? 1.15 : 1.1, children: list },
        {
          id: "intent",
          label: "the selected intent",
          weight: 1,
          children: (
            <div className={SIDE_COLUMN}>
              <IntentDetail p={p} it={selected} proofs={proofs} behavior={columns === 2} />
            </div>
          ),
        },
        ...(columns === 3
          ? [
              {
                id: "behavior",
                label: "the Behavior panel and proofs",
                weight: 1,
                children: (
                  <div className={cn(SIDE_COLUMN, "grid content-start gap-4")} data-testid="behavior-column">
                    <h2 className="type-heading">Behavior of {shortId(selected.id)}</h2>
                    <BehaviorPanel p={p} it={selected} />
                    <IntentProofs p={p} it={selected} proofs={proofs} />
                  </div>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

/** Every intent's Behavior panel, in the proposal's order, each next to the intent it pictures. */
function BehaviorTab({ p }: { p: Proposal }) {
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        What each intent decides, drawn from the proposal, the models and the proofs; views the AI extracted with an intent are added and labeled. Every picture shows the rule beside it, and none
        decides a verdict.
      </p>
      {p.intents
        .filter((i) => i.status !== "rejected")
        .map((it) => (
          <article key={it.id} className="grid gap-3 rounded-lg border bg-card/50 p-4" data-testid="behavior-intent" data-intent={it.id} aria-labelledby={`${it.id}-behavior`}>
            <header className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{it.id}</span>
              <h3 id={`${it.id}-behavior`} className="font-semibold">
                <a className="hover:underline" href={href(`proposals/${p.id}/changes?uc=${it.useCase}`)}>
                  {it.name}
                </a>
              </h3>
              <ChangeBadge change={it.change} />
              <span className="ml-auto">
                <IntentStatusBadge status={it.status} />
              </span>
            </header>
            <p className="text-sm text-muted-foreground">{it.description}</p>
            <BehaviorPanel p={p} it={it} />
          </article>
        ))}
    </div>
  );
}

function Proofs({ p }: { p: Proposal }) {
  return (
    <div className="grid gap-4">
      {p.supersedes.length > 0 && (
        <div className="rounded-xl border border-fail/40 bg-fail-soft/40 p-4 text-sm">
          <p className="font-medium text-fail">Supersedes {p.supersedes.length} existing proof(s)</p>
          <p className="mt-1 font-mono text-xs">{p.supersedes.join(", ")}</p>
        </div>
      )}
      {!p.proofs.length ? (
        <Empty>No proofs yet. Proofs are derived from the approved and amended intents once the proposal is approved (`lastro derive`).</Empty>
      ) : (
        <ul className="grid gap-3">
          {p.proofs.map((pf) => (
            <li key={pf.id} className="rounded-lg border bg-card p-4" data-testid="proof">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{pf.id}</span>
                <span className="font-semibold">{pf.name}</span>
                <Badge variant={pf.status === "passed" ? "proved" : pf.status === "failed" ? "fail" : "outline"}>{pf.verdict ?? pf.status}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">
                  {pf.intent} →{" "}
                  <a className="hover:underline" href={href(`usecases/${pf.useCase}`)}>
                    {pf.useCase}
                  </a>
                </span>
              </div>
              <p className="mt-1 text-sm">{pf.description}</p>
              {pf.replaces?.length ? <p className="mt-1 text-xs text-muted-foreground">Takes the place of {pf.replaces.join(", ")}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {p.lastRun && (
        <div className="rounded-xl border bg-card p-4 text-sm">
          <p className="font-medium">Last run: {p.lastRun.ok ? "every proof passed" : `${p.lastRun.outcomes.filter((o) => !o.passed).length} failed`}</p>
          {p.lastRun.regressions.length > 0 && <p className="mt-1 text-fail">Regressions: {p.lastRun.regressions.join(", ")}</p>}
          {p.lastRun.unproved.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Unproved use cases: {p.lastRun.unproved.join(", ")}</p>}
        </div>
      )}
    </div>
  );
}

export function ProposalPage({ route }: { route: Route }) {
  const { data, reviewer } = useWorkspace();
  const id = route.path[1]!;
  const p = data?.proposals.find((x) => x.id === id || x.slug === id);
  const tab: Tab = TABS.find((t) => t === route.path[2]) ?? "conversation";
  const runs = data?.runs?.[p?.id ?? ""] ?? [];
  const proofs = useMemo(() => proofIndex(data?.useCases ?? [], data?.proposals), [data]);
  useEffect(() => {
    if (p) document.title = `${p.id} ${p.name} · Lastro Review`;
  }, [p]);
  if (!p)
    return (
      <Empty>
        No proposal {id}.{" "}
        <a className="underline" href={href("proposals")}>
          See every proposal
        </a>
        .
      </Empty>
    );
  const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
  const openDecisions = p.decisions.filter((d) => d.chosen === undefined).length;

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-start">
        <header className="grid content-start gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <a href={href("proposals")} className="hover:underline">
              Proposals
            </a>
            <span aria-hidden>/</span>
            <span className="type-id">{p.id}</span>
          </div>
          <h1 className="type-title flex flex-wrap items-center gap-3">
            {p.name} <ProposalStatusBadge status={p.status} />
          </h1>
          <p className="measure type-body text-muted-foreground">{p.description}</p>
          <p className="type-meta">
            Submitted by <strong className="text-foreground">{p.submittedBy}</strong> · intents by the LLM · <span className="tabular-nums">{p.intents.length}</span> intents over{" "}
            <span className="tabular-nums">{p.useCases.length}</span> use cases
            {mine > 0 && <span className="ml-2 rounded-full bg-evidence-soft px-2 py-0.5 font-medium text-evidence">{mine} waiting for you</span>}
          </p>
        </header>
        <ReviewBox p={p} />
      </div>
      <Tabs value={tab} onValueChange={(v) => (location.hash = href(`proposals/${p.id}${v === "conversation" ? "" : `/${v}`}`))} className="min-w-0">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="conversation">
            <MessagesSquare className="size-4" aria-hidden /> Conversation
            {openDecisions > 0 && <span className="rounded-full bg-evidence-soft px-1.5 text-[11px] text-evidence">{openDecisions}</span>}
          </TabsTrigger>
          <TabsTrigger value="changes">
            <FileDiff className="size-4" aria-hidden /> Use cases changed <span className="text-xs text-muted-foreground">{p.useCases.length}</span>
          </TabsTrigger>
          <TabsTrigger value="behavior">
            <Shapes className="size-4" aria-hidden /> Behavior
          </TabsTrigger>
          <TabsTrigger value="proofs">
            <FlaskConical className="size-4" aria-hidden /> Proofs <span className="text-xs text-muted-foreground">{p.proofs.length}</span>
          </TabsTrigger>
          <TabsTrigger value="timeline">
            <Activity className="size-4" aria-hidden /> Time-lapse <span className="text-xs text-muted-foreground">{runs.length}</span>
          </TabsTrigger>
        </TabsList>
        <TabsContent value="conversation">
          <Conversation p={p} />
        </TabsContent>
        <TabsContent value="changes">
          <Changes p={p} focus={route.query.get("uc") ?? undefined} open={route.query.get("intent") ?? undefined} />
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
      </Tabs>
    </div>
  );
}
