// One demonstration drawn for the chat (review-from-the-chat): `lastro share` opens this page on the width of a
// phone and takes a picture of the card. No menu, tab or button: what can be pressed stays in the review app.
//   #/share/<P>/<n>            demonstration n of the proposal's set, before and after
//   #/share/<P>/<n>/<side>     one frame of one side of a recording
import { useLayoutEffect, useRef, useState } from "react";
import type { Demonstration, Proposal } from "@lastro/sdk";
import { VIEWS } from "@lastro/ui/lib/compose";
import { Composition, KIND_LABEL, useDemonstrations, useSide } from "@/components/Demonstrations";
import { t, words } from "@/lib/i18n";
import { shortId } from "@/lib/review";
import type { Route } from "@/lib/router";
import { cutAt } from "@/lib/share";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";

const nothing = <main data-share-ready="false" />;

export function SharePage({ route }: { route: Route }) {
  const { data } = useWorkspace();
  const [, pid, n, side] = route.path;
  const p = data?.proposals.find((x) => x.slug === pid);
  if (!data) return null;
  if (!p) return nothing;
  return <Card p={p} n={Number(n)} side={side === "before" || side === "after" ? side : undefined} />;
}

function Card({ p, n, side }: { p: Proposal; n: number; side?: "before" | "after" }) {
  const d = useDemonstrations(p).set?.demonstrations[n];
  return d?.status === "built" ? <Drawing p={p} d={d} side={side} /> : nothing;
}

function Drawing({ p, d, side }: { p: Proposal; d: Demonstration; side?: "before" | "after" }) {
  const it = p.intents.find((i) => i.id === d.intent);
  const content = useRef<HTMLDivElement>(null);
  const [before, loadingBefore] = useSide(d, "before");
  const [after, loadingAfter] = useSide(d, "after");
  const [height, setHeight] = useState<number>();
  const [failed, setFailed] = useState(false);
  const frame = side && (side === "before" ? before : after);
  const [seeked, setSeeked] = useState(!side);
  const loading = loadingBefore || loadingAfter || !seeked;

  // Measure once everything is drawn: the texts, the frame, and every diagram.
  useLayoutEffect(() => {
    if (loading) return;
    const look = () => {
      const el = content.current;
      if (el && !el.querySelector('[data-testid="diagram"][data-state="loading"]')) setHeight(el.scrollHeight);
      else timer = window.setTimeout(look, 50);
    };
    let timer = window.setTimeout(look, 50);
    return () => clearTimeout(timer);
  }, [loading]);

  const cut = cutAt(height ?? 0);
  return (
    <main className="share-card grid w-full gap-3 bg-background p-4" data-testid="share-card" data-kind={d.kind} data-share-ready={failed ? "false" : height === undefined ? undefined : "true"}>
      <header className="grid gap-1">
        <p className="type-meta">
          {it && shortId(it.id)} · {t(KIND_LABEL[d.kind])}
          {side && ` · ${side === "before" ? words("Before", "Antes") : words("After", "Depois")}`}
        </p>
        <h1 className="type-name">{it?.name}</h1>
        <p className="text-sm text-muted-foreground">{d.title}</p>
      </header>
      <div className={cn("min-w-0", cut.notice && "overflow-hidden")} style={cut.notice ? { height: cut.drawn } : undefined} data-testid="share-content">
        <div ref={content} className="min-w-0">
          {side ? (
            frame && frame.type === "video" ? (
              <video
                src={frame.src}
                muted
                preload="auto"
                className="w-full rounded-md border"
                // The middle of the recording: its first frame is often blank.
                onLoadedMetadata={(e) => (e.currentTarget.currentTime = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration / 2 : 0.1)}
                onSeeked={() => setSeeked(true)}
                onError={() => setFailed(true)}
              />
            ) : frame && frame.type === "image" ? (
              <img src={frame.src} alt={frame.alt} className="w-full rounded-md border" onLoad={() => setSeeked(true)} onError={() => setFailed(true)} />
            ) : null
          ) : (
            !loading && <Composition d={d} view={VIEWS[d.kind][0]!} before={before} after={after} />
          )}
        </div>
      </div>
      {cut.notice && (
        <p className="rounded-md border border-evidence/40 bg-evidence-soft/40 p-2 text-sm font-medium" data-testid="share-cut">
          {t("Cut here: the rest is in the review app.")}
        </p>
      )}
    </main>
  );
}
