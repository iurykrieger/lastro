import { CommandPalette } from "@/components/CommandPalette";
import { useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, UserRound, X } from "lucide-react";
import { Person } from "@/components/bits";
import { href } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

/**
 * Who reviews: the avatar and the name of the reviewer the server found (the GitHub CLI's account, else git's
 * user.name), and nothing else. It is not interactive: every action is recorded as this reviewer.
 */
function Reviewer() {
  const { reviewer, data } = useWorkspace();
  const [broken, setBroken] = useState(false);
  if (!data) return null;
  if (!reviewer)
    return (
      <span role="status" data-testid="no-reviewer" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <UserRound className="size-4" aria-hidden />
        No reviewer found: run <code className="font-mono">gh auth login</code>
      </span>
    );
  return (
    <span className="flex items-center gap-2 px-1 text-sm" data-testid="reviewer-badge">
      {data.reviewerAvatar && !broken ? (
        <img src={data.reviewerAvatar} alt="" aria-hidden className="size-6 rounded-full ring-2 ring-background" onError={() => setBroken(true)} data-testid="reviewer-avatar" />
      ) : (
        <Person name={reviewer} />
      )}
      <span className="font-medium" data-testid="reviewer">
        {reviewer}
      </span>
    </span>
  );
}

function FlashBar() {
  const { flash, dismissFlash } = useWorkspace();
  if (!flash) return null;
  const Icon = flash.kind === "error" ? AlertCircle : flash.kind === "ok" ? CheckCircle2 : Info;
  return (
    <div
      role={flash.kind === "error" ? "alert" : "status"}
      data-testid="flash"
      className={cn(
        "fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl items-start gap-3 rounded-lg border p-3 text-sm shadow-lg",
        flash.kind === "error" ? "border-fail/50 bg-fail-soft text-fail" : flash.kind === "ok" ? "border-proved/50 bg-proved-soft text-proved" : "bg-card",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p>{flash.text}</p>
        {flash.detail && <pre className="mt-1 whitespace-pre-wrap break-all font-mono text-[11px] text-muted-foreground">{flash.detail}</pre>}
      </div>
      <button type="button" onClick={dismissFlash} aria-label="Dismiss" className="rounded p-0.5 hover:bg-accent">
        <X className="size-4" />
      </button>
    </div>
  );
}

export function Layout({ section, children }: { section: "proposals" | "features"; children: ReactNode }) {
  const nav = [
    { key: "proposals", label: "Proposals" },
    { key: "features", label: "Features" },
  ] as const;
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:h-14 sm:flex-nowrap sm:py-0">
          <a href={href("proposals")} className="flex items-center gap-2 font-semibold">
            <span className="flex size-6 items-center justify-center rounded bg-brass text-[11px] font-bold text-white" aria-hidden>
              L
            </span>
            <span className="hidden sm:inline">Lastro Review</span>
          </a>
          <nav aria-label="Main" className="flex gap-1">
            {nav.map((n) => (
              <a
                key={n.key}
                href={href(n.key)}
                aria-current={section === n.key ? "page" : undefined}
                className={cn("rounded-md px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground", section === n.key && "bg-accent font-medium text-foreground")}
              >
                {n.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <CommandPalette />
            <Reviewer />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      <FlashBar />
    </div>
  );
}
