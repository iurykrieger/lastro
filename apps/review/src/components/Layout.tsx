import { CommandPalette } from "@/components/CommandPalette";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Info, Languages, UserRound, X } from "lucide-react";
import { Button } from "@lastro/ui/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@lastro/ui/components/ui/dropdown-menu";
import { t } from "@/lib/i18n";
import { Person } from "@/components/bits";
import { listHref } from "@/lib/router";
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

/**
 * The project's language, as a dropdown: the trigger shows the current language and a click opens the shipped ones.
 * Choosing one writes `.lastro.yaml` through the API, so every reviewer, the CLI and the AI steps switch.
 */
function LanguagePicker({ testId = "language", className }: { testId?: string; className?: string }) {
  const { data, setLanguage } = useWorkspace();
  const lang = data?.language;
  if (!lang) return null;
  const current = lang.shipped.find((s) => s.tag === lang.language);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className={cn("gap-1.5 px-2", className)} data-testid={testId} aria-label={t("Project language: {name}. Change language", { name: current?.name ?? lang.language })}>
          <Languages className="size-4" aria-hidden />
          <span className="hidden md:inline">
            {current?.name ?? lang.language}
          </span>
          <ChevronDown className="hidden size-3.5 opacity-60 sm:block" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("Project language, for every reviewer")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={lang.language} onValueChange={(tag) => tag !== lang.language && void setLanguage(tag)}>
          {lang.shipped.map((s) => (
            <DropdownMenuRadioItem key={s.tag} value={s.tag} data-testid={`language-${s.tag}`}>
              <span className="flex-1">{s.name}</span>
              <span className="font-mono text-[11px] text-muted-foreground">{s.tag}</span>
            </DropdownMenuRadioItem>
          ))}
          {!current && (
            <DropdownMenuRadioItem value={lang.language} disabled>
              <span className="flex-1">{lang.language}</span>
              <span className="text-[11px] text-muted-foreground">{t("texts in en-US")}</span>
            </DropdownMenuRadioItem>
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
      <button type="button" onClick={dismissFlash} aria-label={t("Dismiss")} className="rounded p-0.5 hover:bg-accent">
        <X className="size-4" />
      </button>
    </div>
  );
}

export function Layout({ section, children }: { section: "proposals" | "features"; children: ReactNode }) {
  const nav = [
    { key: "proposals", label: t("Proposals") },
    { key: "features", label: t("Features") },
  ] as const;
  const link = (n: (typeof nav)[number], extra?: string) => (
    <a
      key={n.key}
      href={listHref(n.key)}
      aria-current={section === n.key ? "page" : undefined}
      className={cn("rounded-md px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground", section === n.key && "bg-accent font-medium text-foreground", extra)}
    >
      {n.label}
    </a>
  );
  // The whole window's width with a fixed side margin (P-015): the sidebar on the left from 1024 px, the main
  // navigation in the header below that.
  const header = useRef<HTMLElement>(null);
  // Its height, for what sticks under it: on a phone the header takes two rows.
  useLayoutEffect(() => {
    const el = header.current!;
    const seen = new ResizeObserver(() => document.documentElement.style.setProperty("--app-header", `${el.offsetHeight}px`));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return (
    <div className="min-h-screen">
      <header ref={header} className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2 sm:h-14 sm:flex-nowrap sm:gap-x-3 sm:py-0 lg:px-6">
          <a href={listHref("proposals")} className="flex items-center gap-2 font-semibold">
            <span className="flex size-6 items-center justify-center rounded bg-brass text-[11px] font-bold text-white" aria-hidden>
              L
            </span>
            <span className="hidden sm:inline">Lastro Review</span>
          </a>
          <nav aria-label={t("Main")} className="flex gap-1 lg:hidden">
            {nav.map((n) => link(n))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <CommandPalette />
            {/* On a phone the header has no room beside the reviewer's name: the dropdown sits just under the header instead. */}
            <LanguagePicker className="hidden sm:inline-flex" />
            <Reviewer />
          </div>
        </div>
      </header>
      {/* Above the page, not under it: a page that grows as it loads never moves it. */}
      <div className="flex justify-end px-4 pt-3 sm:hidden">
        <LanguagePicker testId="language-mobile" />
      </div>
      <div className="flex">
        <aside className="hidden w-48 shrink-0 border-r lg:block" data-testid="sidebar" aria-label={t("Sidebar")}>
          <nav aria-label={t("Sections")} className="sticky top-14 grid gap-0.5 p-3">
            {nav.map((n) => link(n, "block"))}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 lg:px-6" data-testid="main">
          {children}
        </main>
      </div>
      <FlashBar />
    </div>
  );
}
