import { ChevronDown, GitBranch } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@lastro/ui/components/ui/dropdown-menu";
import type { WorktreeCopy } from "@/lib/all";
import { day, t } from "@/lib/i18n";
import { HUB } from "@/lib/router";
import { cn } from "@/lib/utils";

const PILL = "type-id relative z-10 inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-full border bg-card px-2.5 font-normal text-muted-foreground";

/**
 * Where a proposal that is not on main is worked on: the worktree of its newest copy, and a menu with every one of them
 * when there is more than one. Nothing once its document is on main.
 */
export function WorktreePill({ worktrees, slug }: { worktrees: WorktreeCopy[]; slug: string }) {
  const [newest, ...others] = worktrees;
  if (!newest) return null;
  const inner = (
    <>
      <GitBranch className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{newest.name}</span>
    </>
  );
  if (!others.length)
    return (
      <span className={PILL} title={t("Worktree")} data-testid="worktree-pill">
        {inner}
      </span>
    );
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn(PILL, "hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring")} data-testid="worktree-pill" aria-label={t("Worktree {name} and {n} more", { name: newest.name, n: others.length })}>
        {inner}
        <span className="font-semibold tabular-nums text-foreground">+{others.length}</span>
        <ChevronDown className="size-3 shrink-0" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[22rem] max-w-[calc(100vw-2rem)]" data-testid="worktree-menu">
        <DropdownMenuLabel className="type-label">{t("In {n} worktrees", { n: worktrees.length })}</DropdownMenuLabel>
        {worktrees.map((w, i) => (
          <DropdownMenuItem key={w.at} asChild>
            <a href={`${HUB}${w.at}#/proposals/${slug}`} className="flex min-h-9 items-center gap-2">
              <GitBranch className="size-3 shrink-0" aria-hidden />
              <span className="type-id min-w-0 flex-1 truncate">{w.name}</span>
              {i === 0 && <span className="type-meta whitespace-nowrap font-semibold">{t("newest")}</span>}
              <time dateTime={w.changedAt} className="type-meta whitespace-nowrap tabular-nums">
                {day(w.changedAt)}
              </time>
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
