// An intent's demonstrations (P-024, F-104), as `lastro demonstrate` stored them: one tab per demonstration named by
// its kind, a switch of the views that fit the kind, the canvas viewer, and for one that could not be built the steps
// tried with the repository's demonstration tools. Each kind is composed by its component of the kit
// (P-compose-demonstrations-by-kind): this file only picks which one, by the demonstration's kind.
import { useEffect, useState } from "react";
import { AlertTriangle, Check, CircleX, Copy, Expand, Wrench, X } from "lucide-react";
import type { Demonstration, DemonstrationKind, DemonstrationSet, DemonstrationSetup, Proposal, ProposalIntent } from "@lastro/sdk";
import { Button } from "@lastro/ui/components/ui/button";
import { Compare, type CompareSide } from "@lastro/ui/components/demo/compare";
import { DiagramCompare, type DiagramView } from "@lastro/ui/components/demo/diagram";
import { DataCompare, type DataView } from "@lastro/ui/components/demo/json-diff";
import { ApiCompare, type ApiView } from "@lastro/ui/components/demo/api-contract";
import { TerminalCompare, type TerminalView } from "@lastro/ui/components/demo/terminal";
import { ExamplesTable, type ExamplesView } from "@lastro/ui/components/demo/examples-table";
import { DIAGRAM_KINDS, VIEWS, VIEW_LABELS, type DemoView } from "@lastro/ui/lib/compose";
import { CanvasViewer } from "@lastro/ui/components/demo/viewer";
import { fileUrl } from "@/components/Evidence";
import { useT } from "@/lib/i18n";
import { missingTabs } from "@/lib/kinds";
import { shortId } from "@/lib/review";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

export const KIND_LABEL: Record<DemonstrationKind, [string, string]> = {
  screenshot: ["Screenshot", "Captura de tela"],
  recording: ["Recording", "Gravação"],
  flowchart: ["Flowchart", "Fluxograma"],
  sequence: ["Sequence", "Sequência"],
  statechart: ["State machine", "Máquina de estados"],
  data: ["Data", "Dados"],
  examples: ["Examples", "Exemplos"],
  terminal: ["Terminal", "Terminal"],
  api: ["API contract", "Contrato da API"],
};

const EXPLORABLE: DemonstrationKind[] = ["screenshot", "flowchart", "sequence", "statechart"];

/** A proposal's stored demonstrations and the repository's tools (none: the proposal was never demonstrated). */
export function useDemonstrations(p: Proposal): { set?: DemonstrationSet; setup: DemonstrationSetup } {
  const { data } = useWorkspace();
  return { set: data?.demonstrations?.[p.id], setup: data?.demonstrationSetup ?? { tools: [] } };
}

/** The demonstrations that could not be built for missing tools. */
export const needingSetup = (set?: DemonstrationSet) => (set?.demonstrations ?? []).filter((d) => d.status === "failed");

/** A workspace path (".lastro/demonstrations/...") as the server's file address. */
const served = (path: string) => fileUrl(path.replace(/^\.lastro\//, ""));

function useText(path?: string): string | undefined {
  const [text, setText] = useState<string>();
  useEffect(() => {
    if (!path) return;
    let live = true;
    fetch(served(path))
      .then((r) => (r.ok ? r.text() : ""))
      .then((s) => live && setText(s));
    return () => {
      live = false;
    };
  }, [path]);
  return text;
}

/** One side of a demonstration, and whether its text is still loading. */
function useSide(d: Demonstration, side: "before" | "after"): [CompareSide, boolean] {
  const path = d[side][0];
  const media = path && /\.(png|jpe?g|gif|webp|svg)$/i.test(path) ? "image" : path && /\.(mp4|webm)$/i.test(path) ? "video" : path ? "text" : undefined;
  const text = useText(media === "text" ? path : undefined);
  if (!path || !media) return [undefined, false];
  if (media === "text") return [{ type: "text", text: text ?? "" }, text === undefined];
  return [{ type: media, src: served(path), alt: `${d.title}, ${side}` }, false];
}

const textOf = (s: CompareSide) => (s?.type === "text" ? s.text : undefined);

/** The composition of a demonstration's kind, in one of its views. */
function Composition({ d, view, before, after }: { d: Demonstration; view: DemoView; before: CompareSide; after: CompareSide }) {
  const t = useT();
  if (d.kind === "examples") return <ExamplesTable view={view as ExamplesView} rows={d.rows ?? []} words={t} />;
  if (DIAGRAM_KINDS.includes(d.kind)) return <DiagramCompare view={view as DiagramView} before={textOf(before)} after={textOf(after)} words={t} />;
  if (d.kind === "data") return <DataCompare view={view as DataView} before={textOf(before)} after={textOf(after)} csv={/\.csv$/i.test(d.after[0] ?? d.before[0] ?? "")} words={t} />;
  if (d.kind === "api") return <ApiCompare view={view as ApiView} before={textOf(before)} after={textOf(after)} words={t} />;
  if (d.kind === "terminal") return <TerminalCompare view={view as TerminalView} before={textOf(before)} after={textOf(after)} words={t} />;
  return <Compare mode={view as "side"} before={before} after={after} words={t} />;
}

/** The command that asks the agent; the reviewer copies it into the agent's session. */
function Command({ cmd, label }: { cmd: string; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1" data-testid="demo-command">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded-md border bg-muted/40 px-2 py-1 font-mono text-xs">{cmd}</code>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void navigator.clipboard?.writeText(cmd).then(() => setCopied(true), () => undefined)}
          aria-label={t("Copy the command", "Copiar o comando")}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}

/** Set up this demonstration: the repository's tools, each with its status and the demonstrations that use it. */
export function SetupPanel({ p, set, setup, onClose }: { p: Proposal; set?: DemonstrationSet; setup: DemonstrationSetup; onClose?: () => void }) {
  const t = useT();
  const tone = { ready: "bg-emerald-500", missing: "bg-red-500", unknown: "bg-muted-foreground" } as const;
  const label = { ready: t("Ready", "Pronta"), missing: t("Missing", "Faltando"), unknown: t("Unknown", "Desconhecida") };
  return (
    <section className="grid gap-3 rounded-lg border bg-card p-4" aria-labelledby="demo-setup" data-testid="setup-panel">
      <div className="flex items-center gap-2">
        <Wrench className="size-4" aria-hidden />
        <h4 id="demo-setup" className="type-name flex-1">
          {t("The repository's demonstration tools", "As ferramentas de demonstração do repositório")}
        </h4>
        {onClose && (
          <Button size="sm" variant="ghost" onClick={onClose} aria-label={t("Close", "Fechar")}>
            <X aria-hidden />
          </Button>
        )}
      </div>
      {setup.tools.length ? (
        <ul className="grid gap-2">
          {setup.tools.map((tool) => {
            const users = (set?.demonstrations ?? []).filter((d) => d.tools.includes(tool.id));
            return (
              <li key={tool.id} className="grid gap-0.5 text-sm" data-testid="setup-tool" data-tool={tool.id} data-status={tool.status}>
                <span className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", tone[tool.status])} aria-hidden />
                  <span className="font-medium">{tool.name}</span>
                  <span className="text-xs text-muted-foreground">{label[tool.status]}</span>
                </span>
                {tool.note && <span className="pl-4 text-xs text-muted-foreground">{tool.note}</span>}
                {users.length > 0 && (
                  <span className="pl-4 text-xs text-muted-foreground" data-testid="setup-users">
                    {t("Used by", "Usada por")} {users.map((d) => `${d.intent ? shortId(d.intent) : d.feature} ${t(...KIND_LABEL[d.kind])}`).join(", ")}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("No tool was checked yet.", "Nenhuma ferramenta foi verificada ainda.")}</p>
      )}
      <Command cmd={`lastro demonstrate ${p.id} --setup`} label={t("Ask the agent to set them up:", "Peça ao agente para configurá-las:")} />
    </section>
  );
}

/** A demonstration that could not be built: the steps tried, what is missing, and what the reviewer can do. */
function CouldNotBuild({ p, d, set, setup }: { p: Proposal; d: Demonstration; set?: DemonstrationSet; setup: DemonstrationSetup }) {
  const t = useT();
  const [action, setAction] = useState<"setup" | "again" | "skip">();
  const id = d.intent ? shortId(d.intent) : "";
  return (
    <div className="grid gap-3" data-testid="demo-failed">
      <p className="flex items-center gap-2 text-sm">
        <AlertTriangle className="size-4 text-amber-600" aria-hidden />
        {t("This demonstration could not be built.", "Esta demonstração não pôde ser construída.")}
      </p>
      <ol className="grid gap-1 text-sm" data-testid="demo-steps">
        {d.steps.map((s, n) => (
          <li key={n} data-ok={s.ok} className="flex gap-2">
            {s.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label={t("Worked", "Funcionou")} /> : <X className="mt-0.5 size-4 shrink-0 text-red-600" aria-label={t("Failed", "Falhou")} />}
            <span>
              {s.step}
              {s.missing && (
                <span className="block text-xs text-muted-foreground" data-testid="demo-missing">
                  {t("Missing: ", "Falta: ")}
                  {s.missing}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setAction("setup")}>
          {t("Set up this demonstration", "Configurar esta demonstração")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setAction("again")}>
          {t("Try again", "Tentar de novo")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAction("skip")}>
          {t("Skip", "Pular")}
        </Button>
      </div>
      {action === "setup" && <SetupPanel p={p} set={set} setup={setup} onClose={() => setAction(undefined)} />}
      {action === "again" && <Command cmd={`lastro demonstrate ${p.id}${id ? ` --intents ${id}` : ""}`} label={t("Ask the agent to try again:", "Peça ao agente para tentar de novo:")} />}
      {action === "skip" && <Command cmd={`lastro demonstrate ${p.id} --skip ${id}`} label={t("Review this intent without it:", "Revise esta intent sem ela:")} />}
    </div>
  );
}

function Built({ d }: { d: Demonstration }) {
  const t = useT();
  const modes = VIEWS[d.kind];
  const [mode, setMode] = useState<DemoView>(modes[0]!);
  const [open, setOpen] = useState(false);
  const [before, loadingBefore] = useSide(d, "before");
  const [after, loadingAfter] = useSide(d, "after");
  const explorable = EXPLORABLE.includes(d.kind) && (before || after);
  return (
    <div className="grid gap-2" data-testid="demo-built">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm font-medium">{d.title}</span>
        {explorable && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)} data-testid="demo-explore">
            <Expand aria-hidden /> {t("Explore", "Explorar")}
          </Button>
        )}
        <div role="radiogroup" aria-label={t("View", "Visualização")} className="inline-flex rounded-md border p-0.5" data-testid="demo-modes">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              data-mode={m}
              onClick={() => setMode(m)}
              className={cn("rounded px-2 py-0.5 text-xs", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
            >
              {t(...VIEW_LABELS[m])}
            </button>
          ))}
        </div>
      </div>
      {d.stale && (
        <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="demo-stale">
          {t("Built before one of its intents' demonstrations changed: it waits to be built again.", "Construída antes de uma demonstração das suas intents mudar: espera ser construída de novo.")}
        </p>
      )}
      {loadingBefore || loadingAfter ? (
        <p className="text-xs text-muted-foreground">{t("Loading…", "Carregando…")}</p>
      ) : open ? (
        <CanvasViewer title={d.title} onClose={() => setOpen(false)} words={t}>
          <Composition d={d} view={mode} before={before} after={after} />
        </CanvasViewer>
      ) : (
        <Composition d={d} view={mode} before={before} after={after} />
      )}
    </div>
  );
}

/** A required demonstration that was never generated (P-025): what is missing, its guide, and the command that asks the agent. */
function NotGenerated({ p, intent, kind }: { p: Proposal; intent: string; kind: DemonstrationKind }) {
  const t = useT();
  const { data } = useWorkspace();
  const [asked, setAsked] = useState(false);
  const guide = `${(data?.guidesFolder ?? "docs/demonstrations").replace(/\/+$/, "")}/D-${kind}.md`;
  const label = t(...KIND_LABEL[kind]);
  return (
    <div className="grid gap-3" data-testid="demo-missing-required" data-kind={kind}>
      <p className="flex items-center gap-2 text-sm">
        <CircleX className="size-4 shrink-0 text-red-600" aria-hidden />
        {t(
          `This demonstration was not generated: the intent's kinds require a ${label.toLowerCase()} demonstration, and the agent has not built one yet.`,
          `Esta demonstração não foi gerada: os kinds da intent exigem uma demonstração de ${label.toLowerCase()}, e o agente ainda não construiu nenhuma.`,
        )}
      </p>
      <p className="text-sm text-muted-foreground" data-testid="demo-guide">
        {t("The repository's guide on how to build it: ", "O guia do repositório sobre como construí-la: ")}
        <code className="font-mono text-xs">{guide}</code>
      </p>
      <div>
        <Button size="sm" onClick={() => setAsked(true)} data-testid="ask-agent">
          {t("Ask the agent to generate it", "Pedir ao agente que a gere")}
        </Button>
      </div>
      {asked && (
        <Command
          cmd={`lastro demonstrate ${p.id} --intents ${shortId(intent)} --setup`}
          label={t("Run this in the agent's session:", "Rode isto na sessão do agente:")}
        />
      )}
    </div>
  );
}

/**
 * Demonstrations in tabs named by kind; a tab of one that could not be built carries a warning. With the intent (P-025),
 * each type its kinds require with no demonstration at all gets a tab of its own with a red X: no other panel lists them.
 */
export function DemonstrationTabs({ p, demos, intent }: { p: Proposal; demos: Demonstration[]; intent?: ProposalIntent }) {
  const t = useT();
  const { set, setup } = useDemonstrations(p);
  const [n, setN] = useState(0);
  const missing = intent ? missingTabs(intent.kinds, demos) : [];
  const tabs: ({ demo: Demonstration } | { missing: DemonstrationKind })[] = [...demos.map((demo) => ({ demo })), ...missing.map((kind) => ({ missing: kind }))];
  const cur = tabs[Math.min(n, tabs.length - 1)];
  if (!cur) return null;
  return (
    <div className="grid gap-3" data-testid="demo-tabs">
      <div role="tablist" aria-label={t("Demonstrations", "Demonstrações")} className="flex flex-wrap gap-1 border-b">
        {tabs.map((x, k) => {
          const kind = "demo" in x ? x.demo.kind : x.missing;
          const status = "demo" in x ? x.demo.status : "missing";
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={k === n}
              data-kind={kind}
              data-status={status}
              data-testid="demo-tab"
              onClick={() => setN(k)}
              className={cn("-mb-px flex items-center gap-1 border-b-2 px-3 py-1.5 text-sm", k === n ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {status === "failed" && <AlertTriangle className="size-3.5 text-amber-600" aria-label={t("Could not be built", "Não pôde ser construída")} />}
              {status === "missing" && <CircleX className="size-3.5 text-red-600" aria-label={t("Not generated", "Não gerada")} data-testid="missing-icon" />}
              {t(...KIND_LABEL[kind])}
            </button>
          );
        })}
      </div>
      {"missing" in cur ? (
        <div role="tabpanel" data-testid="demo-panel" data-kind={cur.missing}>
          <NotGenerated key={n} p={p} intent={intent!.id} kind={cur.missing} />
        </div>
      ) : (
        <div role="tabpanel" data-testid="demo-panel" data-kind={cur.demo.kind}>
          {cur.demo.status === "failed" ? (
            <CouldNotBuild key={n} p={p} d={cur.demo} set={set} setup={setup} />
          ) : cur.demo.status === "skipped" ? (
            <p className="text-sm text-muted-foreground" data-testid="demo-skipped">
              {t("Skipped: reviewed without this demonstration.", "Pulada: revisada sem esta demonstração.")}
            </p>
          ) : (
            <Built key={n} d={cur.demo} />
          )}
        </div>
      )}
    </div>
  );
}
