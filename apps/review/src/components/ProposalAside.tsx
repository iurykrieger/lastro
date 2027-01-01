// What is worth keeping in sight about a proposal: its reviewers, stage, kinds, features and implementation. One panel,
// shown three ways: a sticky column beside the Summary, the Conversation and the Decisions (WithAside, from xl up), and below
// xl a one-line strip that stays under the header (ProposalStrip) and opens the same panel downwards.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, CircleDashed, GitPullRequest, Layers, Lock, Tag, X } from "lucide-react";
import { countedApprovals, isProposalApproved, pendingProposal, type IntentKind, type Proposal } from "@lastro/sdk";
import { StageMarker, stepLook } from "@lastro/ui/components/stage-steps";
import { Button } from "@lastro/ui/components/ui/button";
import { Separator } from "@lastro/ui/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@lastro/ui/components/ui/tooltip";
import { ChangeBadge, Person } from "@/components/bits";
import { featurePath } from "@/components/ChangesTab";
import { KindChips } from "@/components/IntentKinds";
import { PullRequests, pullRequestsOf } from "@/components/PullRequests";
import { ReviewBox } from "@/components/ReviewBox";
import { INTENT_KIND_LABEL } from "@/lib/kinds";
import { href } from "@/lib/router";
import { stagesOf, stageTarget } from "@/lib/stages";
import { useTx } from "@/lib/translation";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { plural, t } from "@/lib/i18n";

const kindsOf = (p: Proposal) => [...new Set(p.intents.flatMap((i) => i.kinds ?? []))] as IntentKind[];

function useStages(p: Proposal) {
  const { data } = useWorkspace();
  return stagesOf(p, data?.stages?.[p.slug] ?? [], data?.runs?.[p.slug] ?? []);
}

function KindsSection({ p }: { p: Proposal }) {
  const kinds = kindsOf(p);
  return (
    <section className="grid gap-2" data-testid="sidebar-section" data-section="kinds" aria-labelledby="sidebar-kinds">
      <h2 id="sidebar-kinds" className="type-label uppercase tracking-wide">
        {t("Kinds")}
      </h2>
      {kinds.length ? <KindChips kinds={kinds} /> : <p className="text-sm text-muted-foreground">{t("No intent has a kind.")}</p>}
    </section>
  );
}

function FeaturesSection({ p }: { p: Proposal }) {
  const tx = useTx();
  return (
    <section className="grid gap-2" data-testid="sidebar-section" data-section="features" aria-labelledby="sidebar-features">
      <h2 id="sidebar-features" className="type-label uppercase tracking-wide">
        {t("Features")}
      </h2>
      <ul className="grid gap-1.5 text-sm">
        {p.features.map((f) => (
          <li key={f.feature} className="flex min-w-0 items-center gap-2">
            <ChangeBadge change={f.change} compact />
            <a className="min-w-0 flex-1 truncate hover:underline" href={href(featurePath(p, f.feature))} title={tx(f.name)}>
              {tx(f.name)}
            </a>
            <span className="text-xs tabular-nums text-muted-foreground">{plural(f.intents.length, "{n} intent", "{n} intents")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The panel itself: the same sections in the same order wherever it is shown. */
function ProposalPanel({ p }: { p: Proposal }) {
  const stages = useStages(p);
  return (
    <>
      <ReviewBox p={p} stages={stages} onSelect={(s) => (location.hash = href(stageTarget(p, s)))} />
      <Separator data-testid="sidebar-divider" />
      <KindsSection p={p} />
      <Separator data-testid="sidebar-divider" />
      <FeaturesSection p={p} />
      <Separator data-testid="sidebar-divider" />
      <div data-testid="sidebar-section" data-section="implementation">
        <PullRequests p={p} />
      </div>
    </>
  );
}

/** A tab's content with the panel as a sticky column on its right, from xl up; every tab that uses it lines up. */
export function WithAside({ p, children, ...rest }: { p: Proposal; children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <div className="mx-auto grid w-full max-w-[80rem] gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start" {...rest}>
      {children}
      <aside
        className="hidden gap-4 rounded-xl border bg-card px-5 py-4 xl:sticky xl:top-[4.5rem] xl:grid xl:max-h-[calc(100vh-5.5rem)] xl:overflow-y-auto [&_[data-testid=sidebar-divider]]:-mx-5 [&_[data-testid=sidebar-divider]]:w-auto"
        aria-label={t("About this proposal")}
        data-testid="conversation-sidebar"
      >
        <ProposalPanel p={p} />
      </aside>
    </div>
  );
}

/** An icon and a count; the noun shows from sm up and is always there for screen readers. */
function Count({ icon, n, noun, id }: { icon: ReactNode; n: number; noun: string; id: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1 text-muted-foreground [&_svg]:size-4" data-testid={`strip-${id}`}>
      {icon}
      <span className="tabular-nums sm:hidden" aria-hidden>
        {n}
      </span>
      <span className="sr-only sm:not-sr-only">{noun}</span>
    </span>
  );
}

/** Below xl, the panel in one line that stays under the header; pressing it opens the whole panel downwards, over the page. */
export function ProposalStrip({ p }: { p: Proposal }) {
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState<number>();
  const strip = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const stages = useStages(p);
  const at = Math.max(0, stages.steps.findIndex((s) => s.state === "current"));
  const step = stages.steps[at]!;
  const people = [...new Set(p.intents.flatMap((i) => countedApprovals(p, i)))];
  const pending = pendingProposal(p).length;
  const approved = isProposalApproved(p);
  const kinds = kindsOf(p);
  const prs = pullRequestsOf(p).length;
  const close = () => {
    setOpen(false);
    // Without scrolling: a plain focus() moves the page under a sticky element.
    button.current?.focus({ preventScroll: true });
  };
  // While open: Escape, a press outside or a link inside closes it, and it never grows past the bottom of the screen.
  useEffect(() => {
    if (!open) return;
    const measure = () => setRoom(window.innerHeight - strip.current!.getBoundingClientRect().bottom);
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    const press = (e: PointerEvent) => !strip.current!.contains(e.target as Node) && close();
    const leave = () => setOpen(false);
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("hashchange", leave);
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("hashchange", leave);
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
    };
  }, [open]);
  return (
    <div ref={strip} className="sticky top-[var(--app-header,3.5rem)] z-30 -mx-4 mt-3 h-[var(--proposal-strip)] border-y bg-background lg:-mx-6 xl:hidden" data-testid="proposal-strip">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="proposal-panel"
        onClick={() => (open ? close() : setOpen(true))}
        className="flex size-full items-center gap-3 overflow-hidden whitespace-nowrap px-4 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:px-6"
      >
        <span className="flex min-w-0 items-center gap-1.5 font-medium" data-testid="strip-stage">
          <StageMarker look={stepLook(stages.steps, at, stages.stage.closed)} testId="strip-marker" className="size-4" />
          <span className="truncate">{step.label}</span>
          <span className="tabular-nums text-muted-foreground">
            {at + 1}/{stages.steps.length}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5" data-testid="strip-review">
          {people.length > 0 && (
            <span className="flex -space-x-1.5">
              {people.slice(0, 3).map((name) => (
                <Person key={name} name={name} className="size-5" />
              ))}
            </span>
          )}
          {people.length > 3 && <span className="text-xs text-muted-foreground">+{people.length - 3}</span>}
          {approved ? <Lock className="size-4 text-proved" aria-hidden /> : <CircleDashed className="size-4 text-evidence" aria-hidden />}
          <span className={cn(approved && "sr-only text-proved sm:not-sr-only")}>{approved ? t("Approved") : pending ? t("{n} pending", { n: pending }) : t("Ready to approve")}</span>
        </span>
        {kinds.length > 0 && (
          <>
            <span className={cn("shrink-0", kinds.length <= 2 && "md:hidden")}>
              <Count id="kinds" icon={<Tag aria-hidden />} n={kinds.length} noun={plural(kinds.length, "{n} kind", "{n} kinds")} />
            </span>
            {kinds.length <= 2 && (
              <span className="hidden shrink-0 gap-1.5 md:flex" data-testid="strip-kind-names">
                {kinds.map((k) => (
                  <span key={k} className="rounded-full border bg-muted px-2 py-0.5 text-xs font-medium">
                    {t(INTENT_KIND_LABEL[k])}
                  </span>
                ))}
              </span>
            )}
          </>
        )}
        <Count id="features" icon={<Layers aria-hidden />} n={p.features.length} noun={plural(p.features.length, "{n} feature", "{n} features")} />
        {prs > 0 && <Count id="prs" icon={<GitPullRequest aria-hidden />} n={prs} noun={plural(prs, "{n} PR", "{n} PRs")} />}
        <ChevronDown className={cn("ml-auto size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <section
          id="proposal-panel"
          aria-label={t("About this proposal")}
          data-testid="proposal-panel"
          style={{ maxHeight: room }}
          className="absolute inset-x-0 top-full overflow-y-auto overscroll-contain border-b bg-card shadow-lg"
        >
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="absolute right-2 top-2 z-10 size-8" aria-label={t("Close")} onClick={close}>
                  <X className="size-4" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("Close")}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          {/* The column's own sections, side by side: as many columns of 15rem as fit, one on a phone. */}
          <div className="columns-[15rem] gap-8 px-4 pb-1 pt-4 lg:px-6 [&_[data-testid=review-box]]:contents [&_[data-testid=sidebar-divider]]:hidden [&_[data-testid=sidebar-section]]:mb-5 [&_[data-testid=sidebar-section]]:break-inside-avoid">
            <ProposalPanel p={p} />
          </div>
        </section>
      )}
    </div>
  );
}
