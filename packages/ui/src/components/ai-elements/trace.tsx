// shadcn/ui Trace, written from the anatomy documented at https://ui.shadcn.com/docs/components/base/trace
// (Trace, TraceLine, TraceIcon, TraceTitle, TraceDescription, TraceCollapsible, TraceCollapsibleTrigger,
// TraceCollapsibleContent). The registry source is not reachable offline; the collapsible uses <details>.
import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";

function Trace({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="trace" role="list" className={cn("flex min-w-0 flex-col gap-0.5 text-sm", className)} {...props} />;
}

function TraceLine({ className, status, ...props }: React.ComponentProps<"div"> & { status?: "running" | "error" | "pending" }) {
  return (
    <div
      data-slot="trace-line"
      data-status={status}
      role="listitem"
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-muted-foreground data-[status=error]:text-fail data-[status=pending]:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

function TraceIcon({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="trace-icon" aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center [&_svg]:size-4", className)} {...props} />;
}

function TraceTitle({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="trace-title" className={cn("min-w-0 truncate text-foreground", className)} {...props} />;
}

function TraceDescription({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="trace-description" className={cn("shrink-0 text-xs text-muted-foreground", className)} {...props} />;
}

function TraceCollapsible({ className, defaultOpen = false, ...props }: React.ComponentProps<"details"> & { defaultOpen?: boolean }) {
  return <details data-slot="trace-collapsible" open={defaultOpen || undefined} className={cn("group/trace min-w-0", className)} {...props} />;
}

function TraceCollapsibleTrigger({ className, children, ...props }: React.ComponentProps<"summary">) {
  return (
    <summary data-slot="trace-collapsible-trigger" className={cn("flex cursor-pointer list-none items-center rounded-md hover:bg-accent [&::-webkit-details-marker]:hidden", className)} {...props}>
      <ChevronRight className="ml-1 size-3.5 shrink-0 text-muted-foreground transition-transform group-open/trace:rotate-90" aria-hidden />
      <span className="min-w-0 flex-1">{children}</span>
    </summary>
  );
}

function TraceCollapsibleContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="trace-collapsible-content" className={cn("ml-6 mt-1 min-w-0", className)} {...props} />;
}

export { Trace, TraceLine, TraceIcon, TraceTitle, TraceDescription, TraceCollapsible, TraceCollapsibleTrigger, TraceCollapsibleContent };
