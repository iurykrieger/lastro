import { useState } from "react";
import type { Proposal } from "@lastro/sdk";
import { IdPill } from "@/components/Menu";
import { wordDiff } from "@/lib/diff";
import { shortId } from "@/lib/review";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The intents the latest revision added or changed, when there is more than one revision (in the first, all are new). */
export function newInRevision(p: Proposal): Set<string> {
  const revs = p.revisions ?? [];
  const last = revs.at(-1);
  return new Set(revs.length > 1 && last ? [...last.added, ...last.changed] : []);
}

/** "New in revision N", on an intent the latest revision added or changed. */
export function NewInRevision({ p, id }: { p: Proposal; id: string }) {
  if (!newInRevision(p).has(id)) return null;
  return (
    <span className="rounded-full bg-evidence-soft px-2 py-0.5 text-xs font-medium text-evidence" data-testid="new-in-revision">
      {t("New in revision {n}", { n: p.revisions!.at(-1)!.n })}
    </span>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function Ids({ label, ids, tone }: { label: string; ids: string[]; tone: string }) {
  if (!ids.length) return null;
  return (
    <span className="flex flex-wrap items-center gap-1" data-testid={`revision-${tone}`}>
      <span className="type-meta">{label}</span>
      {ids.map((id) => (
        <IdPill key={id} id={shortId(id)} />
      ))}
    </span>
  );
}

/**
 * Every revision of the proposal (one per extraction since it left draft), newest first, with its date, submitter and
 * the intents it added, changed and removed; and any two revisions' prose side by side, the words that changed marked.
 */
export function Revisions({ p }: { p: Proposal }) {
  const revs = p.revisions ?? [];
  const [from, setFrom] = useState(Math.max(revs.length - 2, 0));
  const [to, setTo] = useState(revs.length - 1);
  if (!revs.length) return <p className="text-sm text-muted-foreground">{t("No revision recorded yet.")}</p>;
  const a = revs[from]!;
  const b = revs[to]!;
  const diff = wordDiff(a.prose, b.prose);
  const pick = (value: number, set: (n: number) => void, testid: string, label: string) => (
    <label className="flex items-center gap-2 text-sm">
      {label}
      <select className="rounded-md border bg-background px-2 py-1" value={value} onChange={(e) => set(Number(e.target.value))} data-testid={testid}>
        {revs.map((r, k) => (
          <option key={r.n} value={k}>
            {t("Revision {n}", { n: r.n })}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="grid gap-5" data-testid="revisions">
      <ol className="grid gap-2" aria-label={t("Revisions")}>
        {[...revs].reverse().map((r) => (
          <li key={r.n} className="grid gap-1 rounded-xl border bg-card px-4 py-3" data-testid="revision" data-n={r.n}>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <strong>{t("Revision {n}", { n: r.n })}</strong>
              <time className="type-meta" dateTime={r.at}>
                {when(r.at)}
              </time>
              <span className="type-meta">{t("by {who}", { who: r.by })}</span>
            </span>
            <span className="flex flex-wrap gap-3">
              <Ids label={t("Added")} ids={r.added} tone="added" />
              <Ids label={t("Changed")} ids={r.changed} tone="changed" />
              <Ids label={t("Removed")} ids={r.removed} tone="removed" />
            </span>
          </li>
        ))}
      </ol>
      <section className="grid gap-2" aria-labelledby="compare-prose" data-testid="prose-compare">
        <h2 id="compare-prose" className="type-label uppercase tracking-wide">
          {t("Compare the prose")}
        </h2>
        <div className="flex flex-wrap gap-4">
          {pick(from, setFrom, "compare-from", t("From"))}
          {pick(to, setTo, "compare-to", t("To"))}
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {[
            { side: "before", rev: a, keep: "removed" },
            { side: "after", rev: b, keep: "added" },
          ].map(({ side, rev, keep }) => (
            <div key={side} className="rounded-xl border bg-card p-4" data-testid={`prose-${side}`}>
              <p className="type-label mb-2">{t("Revision {n}", { n: rev.n })}</p>
              <p className="whitespace-pre-wrap text-sm">
                {diff
                  .filter((d) => d.kind === "same" || d.kind === keep)
                  .map((d, k) =>
                    d.kind === "same" ? (
                      <span key={k}>{d.text}</span>
                    ) : (
                      <mark key={k} className={cn(d.kind === "added" ? "bg-proved-soft text-proved" : "bg-destructive/10 text-destructive line-through")} data-testid={`prose-${d.kind}`}>
                        {d.text}
                      </mark>
                    ),
                  )}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
