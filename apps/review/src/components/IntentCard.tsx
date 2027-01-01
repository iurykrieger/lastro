// One intent of the Changes feed (mudancas-em-feed): a header that sticks to the top while its card is on screen, with
// where it is, its status, its name and the review actions; the notices under it; and three tabs: its demonstrations,
// what it changes in each feature, and the conversation with the agent about it.
import { useState, type ReactNode } from "react";
import { Check, MessageSquareWarning, MoreHorizontal, Pencil, ShieldAlert, X } from "lucide-react";
import { affectsOf, countedApprovals, INTENT_KINDS, type ChangeKind, type FeatureChange, type IntentKind, type ProofEntry, type Proposal, type ProposalIntent } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Button } from "@lastro/ui/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@lastro/ui/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@lastro/ui/components/ui/tabs";
import { Textarea } from "@lastro/ui/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@lastro/ui/components/ui/toggle-group";
import { SENTENCE_MODES, sentenceShows, type SentenceMode } from "@lastro/ui/lib/compose";
import { ChangeBadge, IntentStatusBadge, Person } from "@/components/bits";
import { DescriptionDiff, WordLines } from "@/components/FeatureChange";
import { KindChips } from "@/components/IntentKinds";
import { IdPill } from "@/components/Menu";
import { NewInRevision } from "@/components/Revisions";
import { IntentComments } from "@/components/Threads";
import { useWorkspace } from "@/lib/workspace";
import { approvalBatch, mayApprove, need, reviewOpen, shortId } from "@/lib/review";
import type { Line } from "@/lib/sentences";
import { cn } from "@/lib/utils";
import { INTENT_KIND_LABEL } from "@/lib/kinds";
import { t } from "@/lib/i18n";
import { ChatAnswers } from "@/components/ChatAnswers";
import { useTx } from "@/lib/translation";

export type IntentTab = "demonstrations" | "features" | "comments";

const SENTENCE_LABEL: Record<SentenceMode, string> = {
  diff: "Differences",
  before: "Before only",
  after: "After only",
};

/** One feature the intent affects: how, its lines this intent changes, and its page. */
export interface FeatureEffect {
  c: FeatureChange;
  change: ChangeKind;
  lines: Line[];
  path: string;
}

/** What the intent changes in one feature, in the switch's position. */
function Sentence({ change, lines, mode }: FeatureEffect & { mode: SentenceMode }) {
  if (!lines.length) return <p className="text-sm text-muted-foreground">{t("No sentence of the feature changes with this intent.")}</p>;
  const shows = sentenceShows(mode, change);
  const of = (kind: Line["kind"]) => lines.filter((l) => l.kind === kind).map((l) => l.text).join(" ");
  const before = shows.before ? of("removed") : "";
  const after = shows.after ? of("added") : "";
  return (
    <div data-testid="sentence-text" data-mode={mode}>
      {mode === "diff" ? (
        <WordLines before={before} after={after} />
      ) : (
        <p className="measure type-body">
          {(mode === "before" ? before : after) || (mode === "before" ? t("No sentence before: this intent adds it.") : t("No sentence after: this intent removes it."))}
        </p>
      )}
    </div>
  );
}

/** The Features tab: every feature the intent changes, with one switch for all of them. */
function Features({ changes }: { changes: FeatureEffect[] }) {
  const tx = useTx();
  const [mode, setMode] = useState<SentenceMode>(SENTENCE_MODES[0]!);
  return (
    <div className="grid gap-4" data-testid="intent-sentence">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="type-label flex-1 uppercase tracking-wide">{t("What changes in each feature")}</h3>
        <ToggleGroup type="single" size="sm" variant="outline" value={mode} onValueChange={(v) => v && setMode(v as SentenceMode)} aria-label={t("Sentence view")} data-testid="sentence-switch">
          {SENTENCE_MODES.map((m) => (
            <ToggleGroupItem key={m} value={m} data-mode={m}>
              {t(SENTENCE_LABEL[m])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="grid gap-5" data-feed-features>
        {changes.map((x) => (
          <div key={x.c.feature} className="grid gap-2" data-testid="affected-feature" data-feature={x.c.feature} data-feed-feature={x.c.feature}>
            <h4 className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <a href={x.path} className="hover:underline" data-testid="affected-feature-link" title={x.c.feature}>
                {tx(x.c.name)}
              </a>
              <ChangeBadge change={x.change} />
            </h4>
            <Sentence {...x} mode={mode} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** One line at the end of the Demonstrations tab that opens the intent's whole wording and its kinds. */
function FullText({ it }: { it: ProposalIntent }) {
  const tx = useTx();
  return (
    <details className="rounded-md border px-3 py-2 text-sm" data-testid="full-text">
      <summary className="cursor-pointer select-none font-medium">{t("The intent's full text")}</summary>
      <div className="grid gap-3 pb-1 pt-3">
        <p className="measure type-body">{tx(it.description)}</p>
        <KindChips kinds={it.kinds} />
        {it.originalDescription && it.originalDescription !== it.description && (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium">{t("Extracted as:")}</span> {it.originalDescription}
          </p>
        )}
      </div>
    </details>
  );
}

/**
 * An intent, reviewed like a file of a pull request: approve it, request a change, or amend its wording and kinds or
 * reject it from the menu. Approving accepts the replacement of the proofs it lists.
 */
export function IntentCard({
  p,
  it,
  proofs,
  changes,
  demonstrations,
  tab,
  onTab,
  onTop,
  stick,
}: {
  p: Proposal;
  it: ProposalIntent;
  proofs: Map<string, ProofEntry>;
  /** Every feature the intent affects, the first one first. */
  changes: FeatureEffect[];
  /** The intent's demonstration tabs (none when it has no demonstration). */
  demonstrations: ReactNode;
  tab: IntentTab;
  onTab: (tab: IntentTab) => void;
  /** Brings the start of the card back in sight: what a header action opens is there. */
  onTop: () => void;
  /** Where the header sticks, as a CSS length. */
  stick: string;
}) {
  const { act, busy, reviewer } = useWorkspace();
  const tx = useTx();
  const [mode, setMode] = useState<"idle" | "amend" | "reject">("idle");
  const [asking, setAsking] = useState(0);
  const [description, setDescription] = useState(it.description);
  const [note, setNote] = useState("");
  const [kinds, setKinds] = useState<IntentKind[]>(it.kinds ?? []);
  const [dropped, setDropped] = useState<string[]>([]);
  const replaces = affectsOf(it).flatMap((a) => a.replaces);
  const kindsChanged = kinds.join() !== (it.kinds ?? []).join();
  const counted = countedApprovals(p, it);
  const open = reviewOpen(p);
  const mine = it.approvals.includes(reviewer);
  const rejected = it.status === "rejected";
  const approvable = open && !rejected && mayApprove(p, reviewer) && !mine;
  const comments = p.threads.filter((x) => x.on === it.id).length;
  const tabs: { id: IntentTab; label: string; count?: number }[] = [
    { id: "demonstrations", label: t("Demonstrations") },
    { id: "features", label: t("Features"), count: changes.length },
    { id: "comments", label: t("Comments"), count: comments },
  ];

  const close = () => {
    setMode("idle");
    setNote("");
  };
  const openForm = (which: "amend" | "reject") => {
    setDescription(it.description);
    setKinds(it.kinds ?? []);
    setDropped([]);
    setNote("");
    setMode(which);
    onTop();
  };

  return (
    <Tabs value={tab} onValueChange={(v) => onTab(v as IntentTab)} asChild>
      <article data-testid="intent-view" data-intent={it.id} data-feed-intent={it.id} aria-labelledby={`${it.id}-name`}>
        {/* The page's own color behind the rounded corners hides what scrolls under the header. */}
        <header className="sticky z-20 bg-background pt-3" style={{ top: stick }} data-testid="intent-head" data-feed-head>
          <div className="grid gap-2.5 rounded-t-xl border bg-card px-4 py-3 shadow-sm sm:px-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="grid min-w-0 flex-[1_1_17rem] gap-0.5">
                <div className="type-meta flex flex-wrap items-center gap-2">
                  <span data-testid="intent-position">{t("Intent {k} of {n}", { k: p.intents.indexOf(it) + 1, n: p.intents.length })}</span>
                  <IntentStatusBadge status={it.status} />
                  <NewInRevision p={p} id={it.id} />
                  <span className="flex items-center gap-1.5" data-testid="approvals">
                    <span className="flex -space-x-1.5">
                      {it.approvals.map((a) => (
                        <Person key={a} name={a} muted={!counted.includes(a)} />
                      ))}
                    </span>
                    <span>
                      {rejected ? t("Rejected") : t(need(p) > 1 ? "{n} of {need} approvals" : "{n} of {need} approval", { n: counted.length, need: need(p) })}
                      {it.approvals.length > counted.length && ` ${t("(the submitter's approval does not count)")}`}
                    </span>
                  </span>
                  <IdPill id={shortId(it.id)} />
                </div>
                <h2 id={`${it.id}-name`} className="type-heading">
                  {tx(it.name)}
                </h2>
              </div>
              {open && (
                <div className="flex items-center gap-2" data-testid="intent-actions">
                  {!rejected && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onTab("comments");
                        onTop();
                        setAsking((n) => n + 1);
                      }}
                      disabled={!reviewer}
                    >
                      <MessageSquareWarning aria-hidden /> {t("Request changes")}
                    </Button>
                  )}
                  {mine && !rejected ? (
                    <Badge variant="proved" className="h-8 px-3">
                      <Check className="size-3.5" aria-hidden /> {t("You approved")}
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      // One primary action per screen: the menu's "Approve n intents", when it is there.
                      variant={approvalBatch(p, reviewer).approve.length ? "outline" : "default"}
                      onClick={() => act(p.slug, { type: "approve", intent: it.id })}
                      disabled={busy || !approvable}
                      title={!reviewer ? t("Say who you are first") : !mayApprove(p, reviewer) ? t("Under this policy the submitter can amend but not approve") : undefined}
                    >
                      <Check aria-hidden /> {t("Approve")}
                    </Button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="outline" className="w-8 px-0" disabled={busy || !reviewer} aria-label={t("More actions")} data-testid="intent-more">
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => openForm("amend")}>
                        <Pencil aria-hidden /> {rejected ? t("Amend to restore") : t("Amend")}
                      </DropdownMenuItem>
                      {!rejected && (
                        <DropdownMenuItem className="text-fail focus:text-fail" onSelect={() => openForm("reject")}>
                          <X aria-hidden /> {t("Reject")}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </div>
            <TabsList className="h-auto max-w-full justify-start justify-self-start overflow-x-auto" aria-label={t("What to see of this intent")}>
              {tabs.map((x) => (
                <TabsTrigger key={x.id} value={x.id} className="px-2 sm:px-3" data-testid="intent-tab" data-tab={x.id}>
                  {x.label}
                  {!!x.count && <span className="text-xs font-normal text-muted-foreground">{x.count}</span>}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </header>

        <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4 rounded-b-xl border border-t-0 bg-card px-4 pb-5 pt-4 shadow-sm sm:px-5", rejected && "opacity-75")} data-testid="intent-body">
          <div className="grid gap-3 empty:hidden" data-testid="intent-notices">
            {it.previous && <CameBack p={p} it={it} />}
            {replaces.length > 0 && (
              <div className="grid gap-2 rounded-md border border-fail/40 bg-fail-soft/40 p-3 text-sm" data-testid="replaces">
                <p className="flex items-center gap-1.5 font-medium text-fail">
                  <ShieldAlert className="size-4" aria-hidden /> {t(replaces.length > 1 ? "Approving {id} replaces {n} existing proofs" : "Approving {id} replaces {n} existing proof", { id: shortId(it.id), n: replaces.length })}
                </p>
                {replaces.map((r) => {
                  const pf = proofs.get(r.proof);
                  return (
                    <div key={r.proof} className="grid gap-0.5">
                      <span>
                        <span className="font-mono text-xs">{r.proof}</span> {pf ? <span className="font-medium">{tx(pf.name)}</span> : <span className="text-muted-foreground">{t("(not found in the features)")}</span>}
                      </span>
                      {pf && <span className="text-xs text-muted-foreground">{t("Guarantees today:")} {tx(pf.description)}</span>}
                      <span className="text-xs">{t("Why:")} {r.reason}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <ChatAnswers p={p} on={it.id} />
            {mode === "amend" && (
              <form
                className="grid gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await act(p.slug, { type: "amend", intent: it.id, description, note: note || undefined, ...(kindsChanged ? { kinds } : {}), ...(dropped.length ? { drop: dropped } : {}) })) close();
                }}
              >
                <label className="text-xs font-medium" htmlFor={`${it.id}-amend`}>
                  {t("New wording (your amendment counts as your approval; others review it again)")}
                </label>
                <Textarea id={`${it.id}-amend`} value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
                <fieldset className="grid gap-1" data-testid="amend-kinds">
                  <legend className="text-xs font-medium">{t("Kinds (what the intent changes; they decide its required demonstrations)")}</legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {INTENT_KINDS.map((k) => (
                      <label key={k} className="flex items-center gap-1.5 text-sm">
                        <input type="checkbox" data-kind={k} checked={kinds.includes(k)} onChange={(e) => setKinds(INTENT_KINDS.filter((x) => (x === k ? e.target.checked : kinds.includes(x))))} />
                        {t(INTENT_KIND_LABEL[k])}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {changes.length > 1 && (
                  <fieldset className="grid gap-1" data-testid="amend-features">
                    <legend className="text-xs font-medium">{t("Features it affects (uncheck one to take the decision off it)")}</legend>
                    {changes.map(({ c }) => (
                      <label key={c.feature} className="flex items-center gap-1.5 text-sm">
                        <input type="checkbox" data-feature={c.feature} checked={!dropped.includes(c.feature)} onChange={(e) => setDropped(e.target.checked ? dropped.filter((f) => f !== c.feature) : [...dropped, c.feature])} />
                        {tx(c.name)}
                      </label>
                    ))}
                  </fieldset>
                )}
                <Textarea aria-label={t("Why (optional)")} placeholder={t("Why (optional)")} value={note} onChange={(e) => setNote(e.target.value)} rows={1} />
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={close}>
                    {t("Cancel")}
                  </Button>
                  <Button type="submit" size="sm" disabled={busy || !description.trim() || (description.trim() === it.description && !kindsChanged && !dropped.length) || dropped.length === changes.length || (kindsChanged && kinds.length === 0)}>
                    {t("Save amendment")}
                  </Button>
                </div>
              </form>
            )}
            {mode === "reject" && (
              <form
                className="grid gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await act(p.slug, { type: "reject", intent: it.id, note })) close();
                }}
              >
                <label className="text-xs font-medium" htmlFor={`${it.id}-reject`}>
                  {t("Why should this not be built?")}
                </label>
                <Textarea id={`${it.id}-reject`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={close}>
                    {t("Cancel")}
                  </Button>
                  <Button type="submit" size="sm" variant="destructive" disabled={busy || !note.trim()}>
                    {t("Reject intent")}
                  </Button>
                </div>
              </form>
            )}
          </div>

          <TabsContent value="demonstrations" className="mt-0 grid grid-cols-[minmax(0,1fr)] gap-4 data-[state=inactive]:hidden" data-testid="demonstrations">
            {demonstrations ?? <p className="text-sm text-muted-foreground">{t("No demonstration yet.")}</p>}
            <FullText it={it} />
          </TabsContent>
          <TabsContent value="features" className="mt-0">
            <Features changes={changes} />
          </TabsContent>
          <TabsContent value="comments" className="mt-0">
            <IntentComments p={p} on={it.id} focus={asking} />
          </TabsContent>
        </div>
      </article>
    </Tabs>
  );
}

/** An intent a re-extraction sent back to review after an approval: what was approved, and what changed since. */
function CameBack({ p, it }: { p: Proposal; it: ProposalIntent }) {
  const tx = useTx();
  const prev = it.previous!;
  const slugs = affectsOf(it).map((a) => p.features.find((c) => c.feature === a.feature)?.slug ?? a.feature);
  const then = prev.features ?? [prev.feature];
  const entered = slugs.filter((s) => !then.includes(s));
  const left = then.filter((s) => !slugs.includes(s));
  const moved = entered.length + left.length > 0;
  const single = then.length === 1 && slugs.length === 1;
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const who = prev.approvals.join(", ") || t("a reviewer");
  return (
    <div className="grid gap-1.5 rounded-md border border-evidence/40 bg-evidence-soft/40 p-3 text-sm" data-testid="previous">
      {norm(prev.description) === norm(it.description) && !moved ? (
        <p className="font-medium text-evidence">{t("Back for review because its views changed since {who} approved them. The text is the same.", { who })}</p>
      ) : norm(prev.description) === norm(it.description) && single ? (
        <p className="font-medium text-evidence">
          {t("Back for review only because it moved from feature {from} to {to}. The text is what {who} approved.", { from: prev.feature, to: slugs[0]!, who })}
        </p>
      ) : norm(prev.description) === norm(it.description) ? (
        <p className="font-medium text-evidence">{t("Back for review only because the features it affects changed. The text is what {who} approved.", { who })}</p>
      ) : (
        <>
          <p className="font-medium text-evidence">{t("Back for review: the text changed since {who} approved it.", { who })}</p>
          <DescriptionDiff before={tx(prev.description)} after={tx(it.description)} />
        </>
      )}
      {moved && !single && (
        <ul className="grid gap-0.5 text-xs" data-testid="previous-features">
          {entered.length > 0 && <li>{t("Now also affects: {names}", { names: entered.join(", ") })}</li>}
          {left.length > 0 && <li>{t("No longer affects: {names}", { names: left.join(", ") })}</li>}
        </ul>
      )}
    </div>
  );
}
