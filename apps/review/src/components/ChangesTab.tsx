import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { CircleX, Hourglass, MessageSquare } from "lucide-react";
import { affectOf, affectsOf, type ProofEntry, type Proposal, type ProposalIntent, type FeatureChange } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { useColumnCount } from "@lastro/ui/components/ui/resizable-columns";
import { ApproveAll } from "@/components/ApproveAll";
import { BehaviorPanel } from "@/components/BehaviorPanel";
import { IntentCard, type IntentTab } from "@/components/IntentCard";
import { DemonstrationTabs, needingSetup, useDemonstrations } from "@/components/Demonstrations";
import { Dot, IdPill, MenuAndContent, MenuLink } from "@/components/Menu";
import { FeatureTools } from "@/components/FeatureChange";
import { WakeLine } from "@/components/WakeLine";
import { plural, t } from "@/lib/i18n";
import { actedOn, agentAnswered, approvalBatch, shortId, toneOf } from "@/lib/review";
import { useFeed, type Spot } from "@/lib/feed";
import { href, type Route } from "@/lib/router";
import { featureDiff, type Line } from "@/lib/sentences";
import { lacksRequired, missingTabs } from "@/lib/kinds";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { useTx } from "@/lib/translation";

const TONE_LABEL: Record<"red" | "green" | "amber" | "gray", string> = {
  red: "Changes requested or rejected",
  green: "Approved",
  amber: "Waits for you",
  gray: "Waits for another reviewer",
};

export const featurePath = (p: Proposal, uc?: string, intent?: string) =>
  `proposals/${p.id}/features${uc ? `/${uc}` : ""}${intent ? `/${shortId(intent)}` : ""}`;

/** The intents of a feature, in the proposal's order. */
const intentsOf = (p: Proposal, c: FeatureChange) => c.intents.map((id) => p.intents.find((i) => i.id === id)).filter((i): i is ProposalIntent => !!i);

function Lines({ p, c, lines, mark }: { p: Proposal; c: FeatureChange; lines: Line[]; mark?: string }) {
  if (!lines.length) return <p className="text-sm text-muted-foreground">{t("No description.")}</p>;
  return (
    <ol className="grid overflow-hidden rounded-md border font-[inherit] text-sm" data-testid="line-diff">
      {lines.map((l, n) => {
        const sign = l.kind === "added" ? "+" : l.kind === "removed" ? "−" : " ";
        const cls = cn(
          "flex w-full gap-3 px-3 py-1 text-left",
          l.kind === "added" && "bg-proved-soft/60",
          l.kind === "removed" && "bg-fail-soft/60",
          mark && l.intent !== mark && l.kind !== "same" && "opacity-50",
        );
        const body = (
          <>
            <span aria-hidden className={cn("w-3 shrink-0 font-mono", l.kind === "added" ? "text-proved" : l.kind === "removed" ? "text-fail" : "text-muted-foreground")}>
              {sign}
            </span>
            <span className="min-w-0 flex-1">
              <span className="sr-only">{l.kind === "added" ? "Added: " : l.kind === "removed" ? "Removed: " : ""}</span>
              {l.text}
            </span>
            {l.intent && <IdPill id={shortId(l.intent)} className="self-start" />}
          </>
        );
        return (
          <li key={n} data-kind={l.kind} data-intent={l.intent}>
            {l.intent ? (
              <a href={href(featurePath(p, c.feature, l.intent))} className={cn(cls, "hover:brightness-95")} data-testid="diff-line" title={t("Open the intent that changed this line")}>
                {body}
              </a>
            ) : (
              <span className={cls}>{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The feature's lines, each changed one with the intent that changes it. */
function diffOf(p: Proposal, c: FeatureChange) {
  return featureDiff(
    c.change === "add" ? undefined : c.before,
    c.change === "remove" ? undefined : c.after,
    intentsOf(p, c).map((i) => {
      const sentence = affectOf(i, c.feature)?.sentence;
      return { id: i.id, text: `${i.description} ${i.source.quote}`, ...(sentence ? { sentence } : {}) };
    }),
  );
}

/** One demonstration per feature, composed from its intents' demonstrations; it waits until every intent has its own. */
function GlobalDemonstration({ p, c }: { p: Proposal; c: FeatureChange }) {
  const { data } = useWorkspace();
  const { set } = useDemonstrations(p);
  const its = intentsOf(p, c).filter((i) => i.status !== "rejected");
  // With stored demonstrations, an intent waits until one of its own is built; before `lastro demonstrate` ran, the
  // feature waits for intents with no picture and no proof.
  const missing = set
    ? its.filter((i) => !set.demonstrations.some((d) => d.intent === i.id && d.status === "built"))
    : its.filter((i) => !(i.views?.length ?? 0) && !p.proofs.some((pf) => pf.intent === i.id));
  const globals = (set?.demonstrations ?? []).filter((d) => d.intent === "" && d.feature === c.feature);
  return (
    <section className="grid gap-2 rounded-lg border bg-card p-4" aria-labelledby={`${c.feature}-demo`} data-testid="global-demonstration">
      <h3 id={`${c.feature}-demo`} className="type-name">
        {t("Demonstration of the whole feature")}
      </h3>
      {missing.length ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="global-waits">
          <Hourglass className="size-4 shrink-0" aria-hidden />
          {t("Waits for the demonstrations of {n} of its intents.", { n: missing.length })}
        </p>
      ) : (
        globals.length ? (
          <DemonstrationTabs p={p} demos={globals} />
        ) : set ? (
          <p className="text-sm text-muted-foreground" data-testid="global-pending">
            {t("Every intent has its demonstrations: the next `lastro demonstrate` builds this one.")}
          </p>
        ) : (
          <div className="grid gap-3">{data && its.map((i) => <BehaviorPanel key={i.id} p={p} it={i} feature={c.feature} />)}</div>
        )
      )}
    </section>
  );
}

function FeatureView({ p, c }: { p: Proposal; c: FeatureChange }) {
  const tx = useTx();
  const { reviewer } = useWorkspace();
  const lines = useMemo(() => diffOf(p, c), [p, c]);
  const its = intentsOf(p, c);
  return (
    <div className="grid gap-4" data-testid="feature-view" data-feature={c.feature}>
      <section className="relative grid gap-3 rounded-xl border bg-card p-4" aria-labelledby="feature-name">
        <IdPill id={c.feature} className="absolute right-3 top-3" />
        <p className="type-meta pr-20" data-count>
          {t("Feature")} · {plural(its.length, "{n} intent", "{n} intents")}
        </p>
        <h2 id="feature-name" className="type-heading flex flex-wrap items-baseline gap-x-2 pr-20">
          {c.renamedFrom && (
            <del className="text-muted-foreground" data-testid="renamed-from">
              {tx(c.renamedFrom)}
            </del>
          )}
          <span>{tx(c.name)}</span>
          {c.renamedFrom && (
            <span className="rounded-sm bg-amber-500/15 px-1.5 text-xs font-medium text-amber-700 dark:text-amber-300" data-testid="renamed">
              {t("renamed")}
            </span>
          )}
        </h2>
        <FeatureTools p={p} c={c} diff={<Lines p={p} c={c} lines={lines} />} />
      </section>
      <GlobalDemonstration p={p} c={c} />
      <section className="grid gap-2 sm:grid-cols-2" aria-label={t("Intents of this feature")}>
        {its.map((i) => (
          <a key={i.id} href={href(featurePath(p, c.feature, i.id))} className="relative grid gap-1 rounded-lg border bg-card p-3 hover:bg-accent/50" data-testid="feature-intent">
            <IdPill id={shortId(i.id)} className="absolute right-2 top-2" />
            <span className="flex items-center gap-2 pr-14 font-medium">
              <Dot tone={toneOf(p, i, reviewer)} label={t(TONE_LABEL[toneOf(p, i, reviewer)])} />
              {tx(i.name)}
            </span>
            <span className="line-clamp-2 text-sm text-muted-foreground">{tx(i.description)}</span>
          </a>
        ))}
      </section>
    </div>
  );
}

/** One intent of the feed. */
function IntentView({ p, it, ...card }: { p: Proposal; it: ProposalIntent; proofs: Map<string, ProofEntry>; tab: IntentTab; onTab: (tab: IntentTab) => void; onTop: () => void; stick: string }) {
  const changes = useMemo(
    () =>
      affectsOf(it).flatMap((a) => {
        const c = p.features.find((x) => x.feature === a.feature);
        return c ? [{ c, change: a.change, lines: diffOf(p, c).filter((l) => l.intent === it.id), path: href(featurePath(p, c.feature)) }] : [];
      }),
    [p, it],
  );
  const demos = (useDemonstrations(p).set?.demonstrations ?? []).filter((d) => d.intent === it.id);
  const tabs = demos.length > 0 || missingTabs(it.kinds, demos).length > 0 ? <DemonstrationTabs p={p} demos={demos} intent={it} /> : undefined;
  return <IntentCard {...card} p={p} it={it} changes={changes} demonstrations={tabs} />;
}

/**
 * The Changes tab: a side menu of the proposal's intents, each with the features it affects inside, beside every intent
 * in one feed, as a pull request shows its files. The menu follows the scroll. An address with a feature and no intent
 * shows that feature alone.
 */
export function ChangesTab({ p, route, uc, intent, proofs }: { p: Proposal; route: Route; uc?: string; intent?: string; proofs: Map<string, ProofEntry> }) {
  const tx = useTx();
  const { reviewer } = useWorkspace();
  const it = intent ? p.intents.find((i) => i.id === intent || shortId(i.id) === intent) : undefined;
  const alone = it ? undefined : p.features.find((x) => x.feature === uc);
  const feed = useRef<HTMLDivElement>(null);
  const target: Spot | undefined = it && { intent: it.id, feature: affectsOf(it).find((a) => a.feature === uc)?.feature ?? it.feature };
  const [tabs, setTabs] = useState<Record<string, IntentTab>>({});
  const tabOf = (id: string) => tabs[id] ?? "demonstrations";
  const { at, jump } = useFeed(feed, route, target, (s) => featurePath(p, s.feature ?? p.intents.find((i) => i.id === s.intent)?.feature, s.intent), !alone, tabs);
  // An address that names a feature beyond the intent's first one opens it in the Features tab.
  useEffect(() => {
    if (it && target!.feature !== it.feature) setTabs((was) => ({ ...was, [it.id]: "features" }));
  }, [route]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Back to the start of a card whose start went above the screen. */
  const toTop = (i: ProposalIntent) => {
    const card = feed.current?.querySelector(`[data-feed-intent="${i.id}"]`);
    const head = card?.querySelector("[data-feed-head]");
    if (card && head && head.getBoundingClientRect().top > card.getBoundingClientRect().top + 1) jump({ intent: i.id, feature: i.feature });
  };
  const narrow = useColumnCount() === 1;
  const top = "var(--app-header, 3.5rem) + var(--proposal-strip, 0px)";
  const here = alone ? undefined : at;
  /** A click on the menu moves the feed; the address still gets its entry, so the back button works. */
  const go = (to: Spot, tab?: IntentTab) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (alone || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (location.hash !== e.currentTarget.hash) history.pushState(null, "", e.currentTarget.hash);
    if (tab) setTabs((was) => ({ ...was, [to.intent]: tab }));
    jump(to);
  };
  /** The bar of numbers scrolls sideways to the intent on screen; scrollIntoView would move the page too. */
  const inBar = (el: HTMLElement | null) => {
    const bar = el?.parentElement;
    if (el && bar) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.offsetWidth) / 2;
  };
  const list = useRef<HTMLUListElement>(null);
  // The menu scrolls by itself, so the selected rows are always in sight.
  useEffect(() => {
    const box = list.current?.closest<HTMLElement>("[data-menu-scroll]");
    const rows = list.current?.querySelectorAll<HTMLElement>("[aria-current]");
    const [first, last] = [rows?.[0], rows?.[rows.length - 1]];
    if (!box || !first || !last) return;
    const view = box.getBoundingClientRect();
    const over = last.getBoundingClientRect().bottom + 48 - view.bottom;
    const under = first.getBoundingClientRect().top - 48 - view.top;
    if (over > 0) box.scrollTop += over;
    else if (under < 0) box.scrollTop += under;
  }, [here?.intent, here?.feature]);
  const acted = p.intents.filter((i) => actedOn(p, i, reviewer)).length;
  const demoSet = useDemonstrations(p).set;
  const setupCount = needingSetup(demoSet).length;

  const menu = (
    <>
      <div className="grid gap-2 rounded-lg border bg-card p-3 text-sm" data-testid="reviewed-count">
        <p className="flex justify-between gap-2">
          <span className="sr-only">{t("You reviewed {acted} of {n} intents", { acted, n: p.intents.length })}</span>
          <span className="font-medium" aria-hidden>
            {t("Your review")}
          </span>
          <span className="text-muted-foreground" aria-hidden>
            {t("{acted} of {n}", { acted, n: p.intents.length })}
          </span>
        </p>
        <div className="mb-1 h-1 overflow-hidden rounded-full bg-muted" aria-hidden data-testid="review-progress">
          <div className="h-full bg-proved transition-[width]" style={{ width: `${(100 * acted) / Math.max(1, p.intents.length)}%` }} />
        </div>
        <WakeLine p={p} />
        <ApproveAll p={p} />
        <Button asChild size="sm" variant={approvalBatch(p, reviewer).approve.length ? "ghost" : "outline"}>
          <a href={href(`proposals/${p.id}/conversation`)}>{t("Finish your review")}</a>
        </Button>
      </div>
      {setupCount > 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2 text-xs" data-testid="demos-need-setup">
          <span className="size-2 rounded-full bg-amber-500" aria-hidden />
          {plural(setupCount, "{n} demonstration needs setup", "{n} demonstrations need setup")}
        </p>
      )}
      {!(narrow && !alone) && <section aria-labelledby="menu-intents">
        <h2 id="menu-intents" className="type-label px-2 pb-1 uppercase tracking-wide">
          {t("Intents")}
        </h2>
        <ul ref={list} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {p.intents.map((i) => {
            const tone = toneOf(p, i, reviewer);
            const lacks = lacksRequired(i.kinds, (demoSet?.demonstrations ?? []).filter((d) => d.intent === i.id));
            return (
              <li key={i.id} data-testid="menu-entry" data-intent={i.id}>
                <div data-testid="menu-intent" data-intent={i.id}>
                  <MenuLink href={href(featurePath(p, i.feature, i.id))} onClick={go({ intent: i.id, feature: i.feature })} selected={here?.intent === i.id} className="items-start">
                    <span className="flex h-5 shrink-0 items-center">
                      <Dot tone={tone} label={t(TONE_LABEL[tone])} />
                    </span>
                    <span className="line-clamp-2 min-w-0 flex-1 break-words" title={tx(i.name)} data-testid="menu-name">
                      {tx(i.name)}
                    </span>
                    {agentAnswered(p, i) > 0 && (
                      <span className="flex h-5 shrink-0 items-center gap-1 rounded-full bg-evidence-soft px-1.5 text-[11px] font-semibold text-evidence" data-testid="agent-answered" title={t("The agent answered")}>
                        <MessageSquare className="size-3" aria-hidden />
                        <span aria-hidden>{agentAnswered(p, i)}</span>
                        <span className="sr-only">{t("The agent answered")}</span>
                      </span>
                    )}
                    {lacks && (
                      <span className="flex h-5 shrink-0 items-center" data-testid="missing-required" title={t("A demonstration its kinds require is missing")}>
                        <CircleX className="size-3.5 text-red-600" aria-hidden />
                        <span className="sr-only">{t("A demonstration its kinds require is missing")}</span>
                      </span>
                    )}
                    <IdPill id={shortId(i.id)} />
                  </MenuLink>
                </div>
                <ul className="grid grid-cols-[minmax(0,1fr)]" aria-label={t("Features this intent affects")}>
                  {affectsOf(i).map((a) => {
                    const f = p.features.find((x) => x.feature === a.feature);
                    return (
                      f && (
                        <li key={f.feature} data-testid="menu-feature" data-feature={f.feature}>
                          <MenuLink
                            href={href(featurePath(p, f.feature, i.id))}
                            onClick={go({ intent: i.id, feature: f.feature }, "features")}
                            selected={alone ? f.feature === alone.feature : here?.intent === i.id && tabOf(i.id) === "features" && here.feature === f.feature}
                            nested
                            className="ml-[18px] items-start rounded-l-none border-l-2 border-transparent py-1 pl-1.5 text-xs aria-[current]:border-brass"
                          >
                            <span className="line-clamp-2 min-w-0 flex-1 break-words" title={`${tx(f.name)} (${f.feature})`} data-testid="menu-name">
                              {tx(f.name)}
                            </span>
                            {/* F-<slug> only repeats the name and would cut it short: it stays in the row's title. */}
                            {/^F-\d+$/.test(f.feature) && <IdPill id={f.feature} />}
                          </MenuLink>
                        </li>
                      )
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      </section>}
    </>
  );

  return (
    <MenuAndContent
      storageKey="proposal-changes"
      label={t("Features and intents")}
      menu={menu}
      content={
        alone ? (
          <div className="grid gap-3">
            <a href={href(featurePath(p))} className="justify-self-start text-sm text-muted-foreground hover:underline" data-testid="back-to-feed">
              ← {t("Back to the intents")}
            </a>
            <FeatureView p={p} c={alone} />
          </div>
        ) : !p.intents.length ? (
          <p className="text-sm text-muted-foreground">{t("This proposal changes no feature.")}</p>
        ) : (
          <div>
            {narrow && (
              <nav aria-label={t("Intents")} className="sticky z-30 -mx-1 flex h-12 items-center gap-1 overflow-x-auto border-b bg-background px-1" style={{ top: `calc(${top})` }} data-testid="intent-bar">
                {p.intents.map((i, k) => {
                  const tone = toneOf(p, i, reviewer);
                  return (
                    <a
                      key={i.id}
                      ref={here?.intent === i.id ? inBar : undefined}
                      href={href(featurePath(p, i.feature, i.id))}
                      onClick={go({ intent: i.id, feature: i.feature })}
                      aria-current={here?.intent === i.id ? "page" : undefined}
                      aria-label={`${k + 1}. ${tx(i.name)}`}
                      className="flex h-10 min-w-11 flex-1 items-center justify-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground aria-[current]:bg-accent aria-[current]:text-foreground"
                    >
                      <Dot tone={tone} label={t(TONE_LABEL[tone])} />
                      {k + 1}
                    </a>
                  );
                })}
              </nav>
            )}
            <div ref={feed} className={cn("grid grid-cols-[minmax(0,1fr)] gap-6", !narrow && "-mt-3")} data-testid="feed">
              {p.intents.map((i) => (
                <IntentView
                  key={i.id}
                  p={p}
                  it={i}
                  proofs={proofs}
                  tab={tabOf(i.id)}
                  onTab={(tab) => {
                    setTabs((was) => ({ ...was, [i.id]: tab }));
                    toTop(i);
                  }}
                  onTop={() => toTop(i)}
                  stick={`calc(${top}${narrow ? " + 3rem" : ""})`}
                />
              ))}
            </div>
          </div>
        )
      }
    />
  );
}
