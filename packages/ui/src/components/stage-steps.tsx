// A proposal's stages (P-017) as a vertical checklist: one step per stage, joined by a line that turns green as the
// steps pass. Passed steps are green, the running one is yellow, the ones not reached yet are gray; each step can hold
// its own checks (In review holds the review's). Vertical, so more stages fit later. The compact version is a line of
// dots for a row in a list.
import { Check, CircleDashed } from "lucide-react";
import { cn } from "../lib/utils";

import { lineBelow, lookOf, type StepLook, type StepState } from "../lib/stage-look";

export type { StepLook, StepState };

/** One check inside a step, e.g. "9 of 9 intents settled". */
export interface StageCheck {
  ok: boolean;
  text: React.ReactNode;
  note?: React.ReactNode;
}

export interface StageStep {
  id: string;
  label: string;
  state: StepState;
  /** When the subject entered this step, already formatted. */
  when?: string;
  /** What the step holds, e.g. "7/9 intents settled". */
  detail?: string;
  checks?: StageCheck[];
}

/** A step back: the subject returned from a later step to an earlier one. */
export interface StepBack {
  from: string;
  to: string;
  label: string;
}

/** How step i looks, among its steps. */
export function stepLook(steps: StageStep[], i: number, closed: boolean): StepLook {
  return lookOf(steps[i]!.state, i === steps.length - 1, closed);
}

const LOOK_WORD: Record<StepLook, [en: string, pt: string]> = { passed: ["passed", "passou"], running: ["in progress", "em andamento"], waiting: ["not started", "não iniciada"], stopped: ["closed here", "encerrada aqui"] };

/** Picks a word's language; English when the app gives none. */
type Words = (en: string, pt: string) => string;
const english: Words = (en) => en;

const MARKER: Record<StepLook, string> = {
  passed: "border-proved bg-proved text-background",
  running: "border-evidence bg-evidence-soft text-evidence",
  waiting: "border-border bg-background text-muted-foreground",
  stopped: "border-muted-foreground bg-muted text-muted-foreground",
};

/** A step's round marker: green with a check once passed, yellow and pulsing while running, gray before. */
export function StageMarker({ look, testId = "stage-marker", className }: { look: StepLook; testId?: string; className?: string }) {
  return (
    <span aria-hidden data-testid={testId} data-look={look} className={cn("relative z-10 grid size-5 shrink-0 place-items-center rounded-full border-2", MARKER[look], className)}>
      {look === "passed" ? <Check className="size-3" strokeWidth={3} /> : look === "running" ? <span className="size-2 animate-pulse rounded-full bg-evidence" /> : look === "stopped" ? <span className="h-0.5 w-2 bg-muted-foreground" /> : null}
    </span>
  );
}

/** The stages as a vertical checklist joined by a line: green up to where the subject is, gray after. */
export function StageSteps({
  steps,
  back,
  closed = false,
  label,
  onSelect,
  className,
  words = english,
}: {
  steps: StageStep[];
  back?: StepBack;
  closed?: boolean;
  label: string;
  onSelect?: (id: string) => void;
  className?: string;
  words?: Words;
}) {
  return (
    <ol className={cn("grid", className)} data-testid="stage-steps" data-closed={closed} aria-label={label}>
      {steps.map((s, i) => {
        const look = stepLook(steps, i, closed);
        const next = steps[i + 1];
        // The line to the next step is green once the next step is reached.
        const line = lineBelow(next?.state) === "green" ? "bg-proved" : "bg-border";
        const sentBack = back?.to === s.id;
        return (
          <li key={s.id} className="relative flex gap-3 pb-3 last:pb-0" data-testid="stage-node" data-stage={s.id} data-state={s.state} data-look={look} aria-current={s.state === "current" ? "step" : undefined}>
            {next && <span aria-hidden data-testid="stage-line" data-reached={lineBelow(next.state) === "green"} className={cn("absolute left-[9px] top-5 bottom-0 w-0.5", line)} />}
            <StageMarker look={look} />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <button
                type="button"
                className="flex items-baseline gap-2 rounded text-left font-medium hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:no-underline"
                onClick={() => onSelect?.(s.id)}
                disabled={!onSelect}
              >
                <span className={cn(look === "waiting" && "text-muted-foreground")}>{s.label}</span>
                <span className="text-[10px] font-normal uppercase tracking-wide text-muted-foreground">
                  {words(...LOOK_WORD[look])}
                  {s.when ? ` · ${s.when}` : ""}
                </span>
              </button>
              {s.detail && <span className="text-xs text-muted-foreground">{s.detail}</span>}
              {sentBack && back && (
                <span className="text-xs text-evidence" data-testid="stage-back">
                  {back.label}
                </span>
              )}
              {s.checks && s.checks.length > 0 && (
                <ul className="mt-1 grid gap-1">
                  {s.checks.map((c, j) => (
                    <li key={j} className="flex items-start gap-2" data-ok={c.ok}>
                      {c.ok ? <Check className="mt-0.5 size-3.5 shrink-0 text-proved" aria-label="done" /> : <CircleDashed className="mt-0.5 size-3.5 shrink-0 text-evidence" aria-label="pending" />}
                      <span>
                        {c.text}
                        {c.note && <span className="block text-xs text-muted-foreground">{c.note}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const DOT: Record<StepLook, string> = {
  passed: "border-proved bg-proved",
  running: "border-evidence bg-evidence ring-2 ring-evidence/30",
  waiting: "border-border bg-background",
  stopped: "border-muted-foreground bg-muted-foreground ring-2 ring-muted",
};

/** The same steps as a small line of dots, for a row in a list. */
export function StageStepsCompact({ steps, closed = false, label, className, words = english }: { steps: StageStep[]; closed?: boolean; label: string; className?: string; words?: Words }) {
  return (
    <ol className={cn("flex items-center gap-1", className)} data-testid="stage-steps-compact" data-closed={closed} aria-label={label}>
      {steps.map((s, i) => {
        const look = stepLook(steps, i, closed);
        return (
          <li key={s.id} className="flex items-center gap-1" data-stage={s.id} data-state={s.state} data-look={look} title={`${s.label}: ${words(...LOOK_WORD[look])}`}>
            {i > 0 && <span aria-hidden className={cn("h-px w-3", s.state === "todo" ? "bg-border" : "bg-proved")} />}
            <span aria-hidden className={cn("inline-block size-2.5 rounded-full border", DOT[look])} />
            {s.state === "current" && <span className="text-xs font-medium">{s.label}</span>}
            <span className="sr-only">
              {s.label} {words(...LOOK_WORD[look])}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
