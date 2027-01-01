import type { MouseEventHandler, ReactNode } from "react";
import { SlugChip } from "@lastro/ui/components/ui/slug-chip";
import { t } from "@/lib/i18n";
import { ResizableColumns, useColumnCount } from "@lastro/ui/components/ui/resizable-columns";
import { cn } from "@/lib/utils";

/** An item's id as a small mono pill, never in a sentence (P24). A feature or a proof has none until it is applied: it is new. */
export function IdPill({ id, className }: { id?: string; className?: string }) {
  return (
    <span className={cn("type-id w-fit shrink-0 rounded-full border px-2 py-px text-muted-foreground", className)} data-testid="id-pill" data-new={id ? undefined : true}>
      {id ?? t("new")}
    </span>
  );
}

/** The slug that names an item, highlighted, with its copy button. */
export const Slug = (props: { slug: string; large?: boolean; className?: string }) => <SlugChip {...props} copyLabel={t("Copy the slug")} copiedLabel={t("Copied")} />;

export type Tone = "red" | "green" | "amber" | "gray";

const TONE: Record<Tone, string> = {
  red: "bg-fail",
  green: "bg-proved",
  amber: "bg-evidence",
  gray: "bg-muted-foreground/50",
};

/** A status dot, with its meaning for screen readers and on hover. */
export function Dot({ tone, label }: { tone: Tone; label: string }) {
  return (
    <span className={cn("inline-block size-2.5 shrink-0 rounded-full", TONE[tone])} role="img" aria-label={label} title={label} data-testid="dot" data-tone={tone} />
  );
}

/** One row of a side menu: a link, highlighted when it is the selected item. */
export function MenuLink({ href, selected, nested, className, children, testId, onClick }: { href: string; selected: boolean; nested?: boolean; className?: string; children: ReactNode; testId?: string; onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={selected ? "page" : undefined}
      data-testid={testId}
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent",
        nested && "pl-6 text-muted-foreground hover:text-foreground",
        selected && "bg-accent font-medium text-foreground",
        className,
      )}
    >
      {children}
    </a>
  );
}

/**
 * A side menu beside the selected item's details: side by side from 1024 px (the reader drags the border between
 * them, and the width is remembered on this machine, D3), the menu above the content below that.
 */
export function MenuAndContent({ storageKey, label, menu, content }: { storageKey: string; label: string; menu: ReactNode; content: ReactNode }) {
  const columns = useColumnCount();
  const nav = (
    <nav aria-label={label} className="grid grid-cols-[minmax(0,1fr)] content-start gap-3" data-testid="side-menu">
      {menu}
    </nav>
  );
  if (columns === 1)
    return (
      <div className="grid min-w-0 gap-4" data-testid="menu-layout" data-columns={1}>
        {nav}
        <div className="min-w-0" data-testid="menu-content">
          {content}
        </div>
      </div>
    );
  return (
    <div data-testid="menu-layout" data-columns={2}>
      <ResizableColumns
        storageKey={storageKey}
        columns={[
          { id: "menu", label: "the side menu", weight: 1, children: <div data-menu-scroll className="sticky top-[calc(var(--app-header,3.5rem)+var(--proposal-strip,0px)+0.75rem)] max-h-[calc(100vh-var(--app-header,3.5rem)-var(--proposal-strip,0px)-2rem)] overflow-y-auto pb-4">{nav}</div> },
          {
            id: "content",
            label: "the selected item",
            weight: 3,
            children: (
              <div className="min-w-0" data-testid="menu-content">
                {content}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
