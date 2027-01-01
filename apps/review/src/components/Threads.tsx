import { useEffect, useRef, useState } from "react";
import { CheckCircle2, MessageSquare, MessageSquarePlus } from "lucide-react";
import { isAgentName, lineDiff, sentences, type Proposal, type Thread } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { Textarea } from "@lastro/ui/components/ui/textarea";
import { plural, t as tr } from "@/lib/i18n";
import { Person } from "@/components/bits";
import { WordLines } from "@/components/FeatureChange";
import { inline } from "@/components/Markdown";
import { useWorkspace } from "@/lib/workspace";
import { reviewOpen, shortId } from "@/lib/review";
import { href } from "@/lib/router";
import { featurePath } from "@/components/ChangesTab";
import { cn } from "@/lib/utils";

function Composer({ placeholder, submit, onCancel, label }: { placeholder: string; submit: (text: string) => Promise<boolean>; onCancel?: () => void; label: string }) {
  const [text, setText] = useState("");
  const { busy } = useWorkspace();
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (text.trim() && (await submit(text))) setText("");
      }}
    >
      <Textarea aria-label={label} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} rows={2} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {tr("Cancel")}
          </Button>
        )}
        <Button type="submit" size="sm" disabled={busy || !text.trim()}>
          {label}
        </Button>
      </div>
    </form>
  );
}

/** Only the sentences that changed between two texts. */
function changedPart(x: { before: string; after: string }) {
  const lines = lineDiff(sentences(x.before), sentences(x.after));
  const of = (kind: "removed" | "added") => lines.filter((l) => l.kind === kind).map((l) => l.text).join(" ");
  return { before: of("removed"), after: of("added") };
}

/** A thread's comments, then the reply box and Resolve while the review is open. */
function ThreadBody({ p, t }: { p: Proposal; t: Thread }) {
  const { act, reviewer } = useWorkspace();
  const canResolve = reviewOpen(p) && (reviewer === t.by || reviewer === p.submittedBy);
  return (
    <div className="grid gap-3">
      {t.comments.map((c, k) => (
        <div key={k} className="flex gap-2.5" data-testid="comment">
          <Person name={c.by} />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold">{c.by}</div>
            <p className="whitespace-pre-wrap break-words text-sm">{inline(c.text)}</p>
            {c.change?.map((x, n) => (
              <div key={n} className="mt-2" data-testid="comment-change">
                <WordLines {...changedPart(x)} />
              </div>
            ))}
          </div>
        </div>
      ))}
      {reviewOpen(p) && (
        <div className="grid gap-2">
          {!t.resolved && <Composer label={tr("Reply")} placeholder={tr("Reply…")} submit={async (text) => !!(await act(p.slug, { type: "reply", thread: t.id, text }))} />}
          {!t.resolved && canResolve && (
            <div>
              <Button size="sm" variant="outline" onClick={() => act(p.slug, { type: "resolve", thread: t.id })}>
                <CheckCircle2 aria-hidden /> {tr("Resolve thread")}
              </Button>
            </div>
          )}
          {!t.resolved && !canResolve && <p className="text-xs text-muted-foreground">{t.by === p.submittedBy ? tr("Only {a} can resolve this thread.", { a: t.by }) : tr("Only {a} or {b} can resolve this thread.", { a: t.by, b: p.submittedBy })}</p>}
        </div>
      )}
    </div>
  );
}

const typeLabel = (t: Thread) => (t.type === "question" ? tr("Question") : tr("Change request"));

/** Where an open thread stands: the agent answered it, was told of it, or nobody waits for it yet. */
function ThreadState({ p, t }: { p: Proposal; t: Thread }) {
  const wake = useWorkspace().data?.wake?.[p.slug];
  const answered = isAgentName(t.comments.at(-1)?.by ?? "");
  const state = answered ? "answered" : wake?.state === "told" ? "told" : "sent";
  const text = { answered: tr("The agent answered"), told: tr("Agent told"), sent: tr("Waiting for the agent") }[state];
  return (
    <span className={cn("ml-auto", answered && "font-medium text-evidence")} data-testid="thread-state" data-state={state}>
      {text}
    </span>
  );
}

/** A thread that opens and closes. `typed` names what it asks for and where it stands (an intent's Comments tab). */
export function ThreadView({ p, t, showTarget, typed }: { p: Proposal; t: Thread; showTarget?: boolean; typed?: boolean }) {
  const [open, setOpen] = useState(!t.resolved);
  return (
    <div className={cn("rounded-lg border bg-card", t.resolved && "bg-muted/40")} data-testid="thread" data-thread={t.id} data-type={t.type ?? "change"}>
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-muted-foreground" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <MessageSquare className="size-3.5" aria-hidden />
        {typed ? (
          <span className={cn("rounded-md px-2 py-0.5 font-semibold", t.type === "question" ? "bg-trusted-soft text-trusted" : "bg-fail-soft text-fail")} data-testid="thread-type">
            {typeLabel(t)}
          </span>
        ) : (
          <span className="font-mono">{t.id}</span>
        )}
        {showTarget && <span>{tr("on")} {t.on === "prose" ? tr("the prose") : <span className="font-mono">{t.on}</span>}</span>}
        <span>
          · {plural(t.comments.length, "{n} comment", "{n} comments")}
        </span>
        {typed && !t.resolved && <ThreadState p={p} t={t} />}
        {t.resolved && (
          <span className="ml-auto inline-flex items-center gap-1 text-proved">
            <CheckCircle2 className="size-3.5" aria-hidden /> {t.resolvedBy ? tr("Resolved by {name}", { name: t.resolvedBy }) : tr("Resolved")}
          </span>
        )}
      </button>
      {open && (
        <div className="border-t px-3 py-3">
          <ThreadBody p={p} t={t} />
        </div>
      )}
    </div>
  );
}

/** Where a thread points: the intent, feature or proof it is on, or the proposal's prose. */
export function threadTarget(p: Proposal, on: string): { label: string; to: string } {
  if (on === "prose") return { label: tr("the proposal"), to: `proposals/${p.slug}/conversation` };
  const it = p.intents.find((i) => i.id === on);
  if (it) return { label: `${shortId(it.id)} ${it.name}`, to: featurePath(p, it.feature, it.id) };
  const f = p.features.find((c) => c.feature === on);
  if (f) return { label: f.name, to: featurePath(p, f.feature) };
  const pf = p.proofs.find((x) => x.slug === on);
  if (pf) return { label: pf.name, to: pf.intent ? `proposals/${p.slug}/proofs/${shortId(pf.intent)}` : `proposals/${p.slug}/proofs` };
  return { label: on, to: `proposals/${p.slug}/conversation` };
}

/** A thread as a comment card of the Conversation's timeline: who started it, on what (a link), and its comments. */
export function CommentCard({ p, t }: { p: Proposal; t: Thread }) {
  const target = threadTarget(p, t.on);
  return (
    <article className={cn("rounded-xl border bg-card", t.resolved && "bg-muted/40")} data-testid="comment-card" data-thread={t.id}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 py-2 text-sm">
        <Person name={t.by} />
        <strong data-testid="item-who">{t.by}</strong>
        <span className="text-muted-foreground">{t.type === "question" ? tr("asked about") : tr("commented on")}</span>
        <a className="min-w-0 truncate font-medium hover:underline" href={href(target.to)} data-testid="comment-target">
          {target.label}
        </a>
        {t.resolved && (
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-proved">
            <CheckCircle2 className="size-3.5" aria-hidden /> {t.resolvedBy ? tr("Resolved by {name}", { name: t.resolvedBy }) : tr("Resolved")}
          </span>
        )}
      </header>
      <div className="px-4 py-3">
        <ThreadBody p={p} t={t} />
      </div>
    </article>
  );
}

/** The box that ends the Conversation: a new comment on the proposal. */
export function CommentBox({ p }: { p: Proposal }) {
  const { act, reviewer } = useWorkspace();
  if (!reviewOpen(p)) return <p className="text-sm text-muted-foreground">{tr("The review is closed: no new comments.")}</p>;
  if (!reviewer) return <p className="text-sm text-muted-foreground">{tr("Sign in to comment.")}</p>;
  return <Composer label={tr("Comment")} placeholder={tr("Comment on the proposal…")} submit={async (text) => !!(await act(p.slug, { type: "comment", on: "prose", text }))} />;
}

/** The threads on one thing (an intent, a feature, the prose), and a button to start one. */
export function Threads({ p, on, startLabel }: { p: Proposal; on: string; startLabel?: string }) {
  const { act, reviewer } = useWorkspace();
  const [composing, setComposing] = useState(false);
  const threads = p.threads.filter((t) => t.on === on);
  return (
    <div className="grid gap-2">
      {threads.map((t) => (
        <ThreadView key={t.id} p={p} t={t} />
      ))}
      {reviewOpen(p) &&
        (composing ? (
          <Composer
            label={tr("Start thread")}
            placeholder={tr("Comment on {target}…", { target: on === "prose" ? tr("the prose") : on })}
            onCancel={() => setComposing(false)}
            submit={async (text) => {
              const ok = !!(await act(p.slug, { type: "comment", on, text }));
              if (ok) setComposing(false);
              return ok;
            }}
          />
        ) : (
          <div>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setComposing(true)} disabled={!reviewer}>
              <MessageSquarePlus aria-hidden /> {startLabel ?? tr("Comment")}
            </Button>
          </div>
        ))}
    </div>
  );
}

/** An intent's Comments tab: the conversation with the agent about this intent, each comment a question or a change request. */
export function IntentComments({ p, on, focus }: { p: Proposal; on: string; focus: number }) {
  const { act, busy, reviewer } = useWorkspace();
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focus) box.current?.focus({ preventScroll: true });
  }, [focus]);
  const send = async (kind: "question" | "change") => {
    if (await act(p.slug, { type: "comment", on, text, kind })) setText("");
  };
  return (
    <div className="grid gap-3" data-testid="intent-comments">
      <p className="text-sm text-muted-foreground" data-testid="comments-intro">
        {tr("Talk to the agent about this intent. It is told right away, answers here and touches only this intent.")}
      </p>
      {p.threads
        .filter((t) => t.on === on)
        .map((t) => (
          <ThreadView key={t.id} p={p} t={t} typed />
        ))}
      {!reviewOpen(p) ? (
        <p className="text-sm text-muted-foreground">{tr("The review is closed: no new comments.")}</p>
      ) : (
        <form className="grid gap-2" onSubmit={(e) => e.preventDefault()}>
          <Textarea ref={box} aria-label={tr("Comment on this intent")} placeholder={tr("Write your question, or what should change…")} value={text} onChange={(e) => setText(e.target.value)} rows={3} />
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-[1_1_16rem] text-xs text-muted-foreground">
              {tr("A question changes nothing. A change request makes the agent change the intent and send it back for your review.")}
            </p>
            <Button type="button" size="sm" variant="outline" disabled={busy || !reviewer || !text.trim()} onClick={() => void send("question")}>
              {tr("Ask")}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy || !reviewer || !text.trim()} onClick={() => void send("change")}>
              {tr("Request a change")}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
