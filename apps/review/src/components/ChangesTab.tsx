import { useMemo } from "react";
import { ArrowLeft, ArrowRight, CircleX, Hourglass, Quote } from "lucide-react";
import type { ProofEntry, Proposal, ProposalIntent, UseCaseChange } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { BehaviorPanel, useBehavior } from "@/components/BehaviorPanel";
import { IntentCard } from "@/components/IntentCard";
import { KindChips } from "@/components/IntentKinds";
import { DemonstrationTabs, needingSetup, useDemonstrations } from "@/components/Demonstrations";
import { Dot, IdPill, MenuAndContent, MenuLink } from "@/components/Menu";
import { FeatureTools } from "@/components/UseCaseChange";
import { useT, plural } from "@/lib/i18n";
import { actedOn, shortId, toneOf } from "@/lib/review";
import { href } from "@/lib/router";
import { featureDiff, type Line } from "@/lib/sentences";
import { lacksRequired, missingTabs } from "@/lib/kinds";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const TONE_LABEL: Record<"red" | "green" | "amber" | "gray", [string, string]> = {
  red: ["Changes requested or rejected", "Mudanças pedidas ou rejeitada"],
  green: ["Approved", "Aprovada"],
  amber: ["Waits for you", "Espera por você"],
  gray: ["Waits for another reviewer", "Espera outro revisor"],
};

export const featurePath = (p: Proposal, uc?: string, intent?: string) =>
  `proposals/${p.id}/features${uc ? `/${uc}` : ""}${intent ? `/${shortId(intent)}` : ""}`;

/** The intents of a feature, in the proposal's order. */
const intentsOf = (p: Proposal, c: UseCaseChange) => c.intents.map((id) => p.intents.find((i) => i.id === id)).filter((i): i is ProposalIntent => !!i);

/** Every intent in the menu's order: features in order, then their intents. */
export const menuOrder = (p: Proposal) => p.useCases.flatMap((c) => intentsOf(p, c));

function Lines({ p, c, lines, mark }: { p: Proposal; c: UseCaseChange; lines: Line[]; mark?: string }) {
  const t = useT();
  if (!lines.length) return <p className="text-sm text-muted-foreground">{t("No description.", "Sem descrição.")}</p>;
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
              <a href={href(featurePath(p, c.useCase, l.intent))} className={cn(cls, "hover:brightness-95")} data-testid="diff-line" title={t("Open the intent that changed this line", "Abrir a intent que mudou esta linha")}>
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

function useDiff(p: Proposal, c: UseCaseChange) {
  return useMemo(
    () => featureDiff(c.change === "add" ? undefined : c.before, c.change === "remove" ? undefined : c.after, intentsOf(p, c).map((i) => ({ id: i.id, text: `${i.description} ${i.source.quote}`, ...(i.sentence ? { sentence: i.sentence } : {}) }))),
    [p, c],
  );
}

/** One demonstration per feature, composed from its intents' demonstrations; it waits until every intent has its own. */
function GlobalDemonstration({ p, c }: { p: Proposal; c: UseCaseChange }) {
  const t = useT();
  const { data } = useWorkspace();
  const { set } = useDemonstrations(p);
  const its = intentsOf(p, c).filter((i) => i.status !== "rejected");
  // With stored demonstrations, an intent waits until one of its own is built; before `lastro demonstrate` ran, the
  // feature waits for intents with no picture and no proof.
  const missing = set
    ? its.filter((i) => !set.demonstrations.some((d) => d.intent === i.id && d.status === "built"))
    : its.filter((i) => !(i.views?.length ?? 0) && !p.proofs.some((pf) => pf.intent === i.id));
  const globals = (set?.demonstrations ?? []).filter((d) => d.intent === "" && d.useCase === c.useCase);
  return (
    <section className="grid gap-2 rounded-lg border bg-card p-4" aria-labelledby={`${c.useCase}-demo`} data-testid="global-demonstration">
      <h3 id={`${c.useCase}-demo`} className="type-name">
        {t("Demonstration of the whole feature", "Demonstração da feature inteira")}
      </h3>
      {missing.length ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="global-waits">
          <Hourglass className="size-4 shrink-0" aria-hidden />
          {t(
            `Waits for the demonstrations of ${missing.length} of its intents.`,
            `Espera as demonstrações de ${missing.length} das suas intents.`,
          )}
        </p>
      ) : (
        globals.length ? (
          <DemonstrationTabs p={p} demos={globals} />
        ) : set ? (
          <p className="text-sm text-muted-foreground" data-testid="global-pending">
            {t("Every intent has its demonstrations: the next `lastro demonstrate` builds this one.", "Toda intent tem suas demonstrações: o próximo `lastro demonstrate` constrói esta.")}
          </p>
        ) : (
          <div className="grid gap-3">{data && its.map((i) => <BehaviorPanel key={i.id} p={p} it={i} />)}</div>
        )
      )}
    </section>
  );
}

function FeatureView({ p, c }: { p: Proposal; c: UseCaseChange }) {
  const t = useT();
  const { reviewer } = useWorkspace();
  const lines = useDiff(p, c);
  const its = intentsOf(p, c);
  return (
    <div className="grid gap-4" data-testid="feature-view" data-feature={c.useCase}>
      <section className="relative grid gap-3 rounded-xl border bg-card p-4" aria-labelledby="feature-name">
        <IdPill id={c.useCase} className="absolute right-3 top-3" />
        <p className="type-meta pr-20" data-count>
          {t("Feature", "Feature")} · {plural(t, its.length, ["intent", "intents"], ["intent", "intents"])}
        </p>
        <h2 id="feature-name" className="type-heading pr-20">
          {c.name}
        </h2>
        <FeatureTools p={p} c={c} diff={<Lines p={p} c={c} lines={lines} />} />
      </section>
      <GlobalDemonstration p={p} c={c} />
      <section className="grid gap-2 sm:grid-cols-2" aria-label={t("Intents of this feature", "Intents desta feature")}>
        {its.map((i) => (
          <a key={i.id} href={href(featurePath(p, c.useCase, i.id))} className="relative grid gap-1 rounded-lg border bg-card p-3 hover:bg-accent/50" data-testid="feature-intent">
            <IdPill id={shortId(i.id)} className="absolute right-2 top-2" />
            <span className="flex items-center gap-2 pr-14 font-medium">
              <Dot tone={toneOf(p, i, reviewer)} label={t(...TONE_LABEL[toneOf(p, i, reviewer)])} />
              {i.name}
            </span>
            <span className="line-clamp-2 text-sm text-muted-foreground">{i.description}</span>
          </a>
        ))}
      </section>
    </div>
  );
}

function IntentView({ p, c, it, proofs }: { p: Proposal; c: UseCaseChange; it: ProposalIntent; proofs: Map<string, ProofEntry> }) {
  const t = useT();
  const lines = useDiff(p, c).filter((l) => l.intent === it.id);
  const order = menuOrder(p);
  const next = order[order.findIndex((i) => i.id === it.id) + 1];
  const behavior = useBehavior(p, it);
  const demos = (useDemonstrations(p).set?.demonstrations ?? []).filter((d) => d.intent === it.id);
  return (
    <div className="grid gap-4" data-testid="intent-view" data-intent={it.id}>
      <div className="flex flex-wrap items-center gap-2">
        <a href={href(featurePath(p, c.useCase))} className="flex items-center gap-1 text-sm text-muted-foreground hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> {c.name}
        </a>
        <span className="ml-auto" />
        {next ? (
          <Button asChild size="sm" variant="outline">
            <a href={href(featurePath(p, next.useCase, next.id))} data-testid="next-intent">
              {t("Next intent", "Próxima intent")} <ArrowRight aria-hidden />
            </a>
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">{t("The last intent", "A última intent")}</span>
        )}
      </div>
      <section className="relative grid gap-2 rounded-xl border bg-card p-4" aria-labelledby="intent-sentence">
        <IdPill id={shortId(it.id)} className="absolute right-3 top-3" />
        <h2 id="intent-sentence" className="type-heading flex flex-wrap items-center gap-2 pr-16">
          {it.name}
        </h2>
        <KindChips kinds={it.kinds} />
        <h3 className="type-label uppercase tracking-wide">{t("The feature's sentence, before and after", "A frase da feature, antes e depois")}</h3>
        {lines.length ? <Lines p={p} c={c} lines={lines} /> : <p className="text-sm text-muted-foreground">{t("No sentence of the feature changes with this intent.", "Nenhuma frase da feature muda com esta intent.")}</p>}
        {it.source.quote && (
          <blockquote className="measure flex gap-2 border-l-2 border-brass/60 pl-3 text-sm text-muted-foreground" data-testid="from-prose">
            <Quote className="mt-0.5 size-3 shrink-0" aria-hidden />
            <span>
              <span className="sr-only">{t("From the prose: ", "Da prosa: ")}</span>
              {it.source.quote}
            </span>
          </blockquote>
        )}
      </section>
      <section className="grid gap-2" aria-labelledby="demonstrations" data-testid="demonstrations">
        <h3 id="demonstrations" className="type-name">
          {t("Demonstrations", "Demonstrações")}
        </h3>
        {/* What the agent built (lastro demonstrate), then the pictures computed from the proposal and its proofs. */}
        {(demos.length > 0 || missingTabs(it.kinds, demos).length > 0) && <DemonstrationTabs p={p} demos={demos} intent={it} />}
        <BehaviorPanel p={p} it={it} behavior={behavior} />
      </section>
      <IntentCard p={p} it={it} proofs={proofs} pictures={false} bare />
    </div>
  );
}

/** The Changes tab (P-024): a side menu of the features the proposal changes and their intents, and the selected one. */
export function ChangesTab({ p, uc, intent, proofs }: { p: Proposal; uc?: string; intent?: string; proofs: Map<string, ProofEntry> }) {
  const t = useT();
  const { reviewer } = useWorkspace();
  const it = intent ? p.intents.find((i) => i.id === intent || shortId(i.id) === intent) : undefined;
  const c = p.useCases.find((x) => x.useCase === (it?.useCase ?? uc)) ?? p.useCases[0];
  const acted = p.intents.filter((i) => actedOn(p, i, reviewer)).length;
  const demoSet = useDemonstrations(p).set;
  const setupCount = needingSetup(demoSet).length;

  const menu = (
    <>
      <div className="grid gap-2 rounded-lg border bg-card p-3 text-sm" data-testid="reviewed-count">
        <span>
          {t(`You reviewed ${acted} of ${p.intents.length} intents`, `Você revisou ${acted} de ${p.intents.length} intents`)}
        </span>
        <Button asChild size="sm" variant="outline">
          <a href={href(`proposals/${p.id}/conversation`)}>{t("Finish your review", "Concluir sua revisão")}</a>
        </Button>
      </div>
      {setupCount > 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2 text-xs" data-testid="demos-need-setup">
          <span className="size-2 rounded-full bg-amber-500" aria-hidden />
          {t(
            `${setupCount} ${setupCount === 1 ? "demonstration needs" : "demonstrations need"} setup`,
            `${setupCount} ${setupCount === 1 ? "demonstração precisa" : "demonstrações precisam"} de configuração`,
          )}
        </p>
      )}
      <ul className="grid gap-1">
        {p.useCases.map((f) => {
          const open = f.useCase === c?.useCase;
          return (
            <li key={f.useCase} className="grid gap-0.5" data-testid="menu-feature" data-feature={f.useCase}>
              <MenuLink href={href(featurePath(p, f.useCase))} selected={open && !it}>
                <span className="min-w-0 flex-1 truncate font-medium" title={f.name}>
                  {f.name}
                </span>
                <IdPill id={f.useCase} />
              </MenuLink>
              {open && (
                <ul className="grid gap-0.5">
                  {intentsOf(p, f).map((i) => {
                    const tone = toneOf(p, i, reviewer);
                    const lacks = lacksRequired(i.kinds, (demoSet?.demonstrations ?? []).filter((d) => d.intent === i.id));
                    return (
                      <li key={i.id} data-testid="menu-intent" data-intent={i.id}>
                        <MenuLink href={href(featurePath(p, f.useCase, i.id))} selected={it?.id === i.id} nested>
                          <Dot tone={tone} label={t(...TONE_LABEL[tone])} />
                          <span className="min-w-0 flex-1 truncate" title={i.name}>
                            {i.name}
                          </span>
                          {lacks && (
                            <span className="shrink-0" data-testid="missing-required" title={t("A demonstration its kinds require is missing", "Falta uma demonstração que os seus kinds exigem")}>
                              <CircleX className="size-3.5 text-red-600" aria-hidden />
                              <span className="sr-only">{t("A demonstration its kinds require is missing", "Falta uma demonstração que os seus kinds exigem")}</span>
                            </span>
                          )}
                          <IdPill id={shortId(i.id)} />
                        </MenuLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );

  return (
    <MenuAndContent
      storageKey="proposal-changes"
      label={t("Features and intents", "Features e intents")}
      menu={menu}
      content={!c ? <p className="text-sm text-muted-foreground">{t("This proposal changes no feature.", "Esta proposta não muda nenhuma feature.")}</p> : it ? <IntentView p={p} c={c} it={it} proofs={proofs} /> : <FeatureView p={p} c={c} />}
    />
  );
}
