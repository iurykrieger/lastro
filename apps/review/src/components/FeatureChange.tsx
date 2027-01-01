import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Pencil, Sparkles } from "lucide-react";
import type { Proposal, FeatureChange } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { Textarea } from "@lastro/ui/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@lastro/ui/components/ui/toggle-group";
import { ApproveAll } from "@/components/ApproveAll";
import { Threads } from "@/components/Threads";
import { wordDiff } from "@/lib/diff";
import { reviewOpen } from "@/lib/review";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { plural, t } from "@/lib/i18n";
import { useTx } from "@/lib/translation";

type View = "diff" | "before" | "after";

/** A feature's before and after, word by word: what a changed file is in a pull request. */
export function DescriptionDiff({ before, after, view = "diff" }: { before?: string; after?: string; view?: View }) {
  const parts = useMemo(() => wordDiff(before ?? "", after ?? ""), [before, after]);
  if (view === "before") return <p className="measure type-body">{before ?? <em className="text-muted-foreground">{t("New feature: no description before.")}</em>}</p>;
  if (view === "after") return <p className="measure type-body">{after ?? <em className="text-muted-foreground">{t("Removed: no description after.")}</em>}</p>;
  return (
    <p className="measure type-body" data-testid="diff">
      {parts.map((d, k) =>
        d.kind === "same" ? (
          <span key={k}>{d.text}</span>
        ) : d.kind === "added" ? (
          <ins key={k} className="rounded-sm bg-proved-soft text-proved no-underline">
            {d.text}
          </ins>
        ) : (
          <del key={k} className="rounded-sm bg-fail-soft text-fail">
            {d.text}
          </del>
        ),
      )}
    </p>
  );
}

/** A piece of text before and after, on a removed and an added line, with the words that changed marked in each. */
export function WordLines({ before, after }: { before: string; after: string }) {
  const parts = useMemo(() => wordDiff(before, after), [before, after]);
  const line = (kind: "removed" | "added") => (
    <p className={cn("flex gap-3 px-3 py-1.5", kind === "added" ? "bg-proved-soft/60" : "bg-fail-soft/60")} data-kind={kind}>
      <span aria-hidden className={cn("w-3 shrink-0 font-mono", kind === "added" ? "text-proved" : "text-fail")}>
        {kind === "added" ? "+" : "−"}
      </span>
      <span className="min-w-0 flex-1 break-words">
        <span className="sr-only">{kind === "added" ? t("After") : t("Before")}: </span>
        {parts
          .filter((d) => d.kind === "same" || d.kind === kind)
          .map((d, k) =>
            // With one side only every word is new or gone: the line says it already.
            d.kind === "same" || !before || !after ? (
              <span key={k}>{d.text}</span>
            ) : kind === "added" ? (
              <ins key={k} className="rounded-sm bg-proved/20 font-medium no-underline">
                {d.text}
              </ins>
            ) : (
              <del key={k} className="rounded-sm bg-fail/20 no-underline">
                {d.text}
              </del>
            ),
          )}
      </span>
    </p>
  );
  return (
    <div className="measure type-body overflow-hidden rounded-md border" data-testid="word-lines">
      {before && line("removed")}
      {after && line("added")}
    </div>
  );
}

/**
 * What a reviewer can do with a feature's text (P-024 keeps it from the old list): read it as a diff, before or after,
 * rewrite the after, ask the LLM to recombine it, and comment on it. `diff` is the line diff the feature view draws.
 */
export function FeatureTools({ p, c, diff }: { p: Proposal; c: FeatureChange; diff: ReactNode }) {
  const { act, busy, reviewer, data } = useWorkspace();
  const tx = useTx();
  const [view, setView] = useState<View>("diff");
  const [editing, setEditing] = useState(false);
  const [after, setAfter] = useState(c.after ?? "");
  const [asking, setAsking] = useState(false);
  const [instructions, setInstructions] = useState("");
  const open = reviewOpen(p);
  const live = c.intents.some((id) => p.intents.find((i) => i.id === id)?.status !== "rejected");

  return (
    <div className="grid gap-3" data-feature={c.feature}>
      {c.stale && live && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-evidence/50 bg-evidence-soft/50 px-3 py-2 text-sm" data-testid="stale">
          <AlertTriangle className="size-4 text-evidence" aria-hidden />
          <span className="flex-1">
            {t("An intent here was amended or rejected, so the feature's text after the change is out of date. Rewrite it, or ask the LLM to recombine it from the remaining intents.")}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {c.change === "modify" && (
          <ToggleGroup type="single" size="sm" variant="outline" value={view} onValueChange={(v) => v && setView(v as View)} aria-label={t("Description view")}>
            <ToggleGroupItem value="diff">Diff</ToggleGroupItem>
            <ToggleGroupItem value="before">{t("Before")}</ToggleGroupItem>
            <ToggleGroupItem value="after">{t("After")}</ToggleGroupItem>
          </ToggleGroup>
        )}
        {open && !editing && (
          <div className="ml-auto flex flex-wrap gap-2">
            {c.change !== "remove" && (
              <>
                <Button size="sm" variant="outline" onClick={() => (setAfter(c.after ?? ""), setEditing(true), setAsking(false))} disabled={!reviewer || busy}>
                  <Pencil aria-hidden /> {t("Edit after")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => (setAsking((a) => !a), setEditing(false))} disabled={!reviewer || busy} aria-expanded={asking}>
                  <Sparkles aria-hidden /> {t("Recombine with the LLM")}
                </Button>
              </>
            )}
            <ApproveAll p={p} feature={c.feature} />
          </div>
        )}
      </div>
      {editing ? (
        <form
          className="grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act(p.slug, { type: "rewrite", feature: c.feature, after })) setEditing(false);
          }}
        >
          <label className="text-xs font-medium" htmlFor={`${c.feature}-after`}>
            {t("{uc} after this proposal (its intents need review again)", { uc: c.feature })}
          </label>
          <Textarea id={`${c.feature}-after`} value={after} onChange={(e) => setAfter(e.target.value)} rows={8} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy || !after.trim() || after.trim() === c.after}>
              {t("Save after")}
            </Button>
          </div>
        </form>
      ) : (
        <div className={cn(c.stale && live && "opacity-80")}>
          {view === "diff" ? diff : <DescriptionDiff before={c.before === undefined ? undefined : tx(c.before)} after={c.after === undefined ? undefined : tx(c.after)} view={view} />}
        </div>
      )}
      {asking && (
        <form
          className="grid gap-2 rounded-md border p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act(p.slug, { type: "recombine", feature: c.feature, instructions: instructions || undefined })) {
              setAsking(false);
              setInstructions("");
            }
          }}
        >
          <label className="text-xs font-medium" htmlFor={`${c.feature}-instructions`}>
            {t("Instructions for the LLM (optional)")}
          </label>
          <Textarea id={`${c.feature}-instructions`} value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} placeholder="e.g. keep the CLI flags out of it" />
          <p className="text-xs text-muted-foreground">
            {data?.llm === "anthropic"
              ? "Claude rewrites the description from the intents that are not rejected (part of the extract step)."
              : "No ANTHROPIC_API_KEY on the server: Lastro writes a handoff request in .lastro/llm/ for an agent to answer, then you recombine again."}
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {t("Recombine")}
            </Button>
          </div>
        </form>
      )}
      <Threads p={p} on={c.feature} startLabel={`${t("Comment on")} ${c.feature}`} />
    </div>
  );
}
