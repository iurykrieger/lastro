// What the review still lacks before the implementation, on top of the Changes tab: green what is done, yellow what is
// missing, each missing one leading to where it is settled.
import { CircleCheck, CircleDashed } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { reviewChecks } from "@/lib/checks";
import { stripShown } from "@/lib/pending";
import { href } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { t } from "@/lib/i18n";

export function Pending({ p }: { p: Proposal }) {
  const { reviewer } = useWorkspace();
  if (!stripShown(p.status)) return null;
  const checks = reviewChecks(p, reviewer);
  const done = checks.every((c) => c.ok);
  return (
    <section className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm" aria-labelledby="pending-title" data-testid="pending" data-done={done}>
      <h2 id="pending-title" className="font-semibold max-sm:w-full">
        {done ? t("Everything reviewed: ready for the implementation") : t("Before the implementation")}
      </h2>
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {checks.map((c) => (
          <li key={c.id} className="flex items-center gap-1.5" data-testid="pending-item" data-check={c.id} data-ok={c.ok}>
            {c.ok ? <CircleCheck className="size-4 shrink-0 text-proved" aria-hidden /> : <CircleDashed className="size-4 shrink-0 text-evidence" aria-hidden />}
            {c.to === undefined ? (
              <span className="text-muted-foreground">{c.text}</span>
            ) : (
              <a className="font-medium underline decoration-evidence/50 underline-offset-4 hover:decoration-current" href={href(c.to)}>
                {c.text}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
