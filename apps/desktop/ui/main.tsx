// What the window shows while there is no review server to show: that one is starting, why none can, or the question of
// which repository. Everything else the app shows is the review app itself, from the server.
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Alert } from "@lastro/ui/components/ui/alert";
import { Button } from "@lastro/ui/components/ui/button";
import { Card } from "@lastro/ui/components/ui/card";
import "./index.css";

type Page =
  | { page: "looking" }
  | { page: "starting"; folder: string }
  | { page: "busy"; port: number; by: "other-repository" | "other-program"; repository: string }
  | { page: "failed"; why: string }
  | { page: "choose"; refused?: string };

const pt = navigator.language.toLowerCase().startsWith("pt");
const t = (en: string, br: string) => (pt ? br : en);
document.documentElement.lang = pt ? "pt-BR" : "en";

function Shown({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md space-y-4 p-5">
        <h1 className="flex items-center gap-3 text-lg font-semibold">
          <span className="flex size-6 shrink-0 items-center justify-center rounded bg-brass text-[11px] font-bold text-white" aria-hidden>
            L
          </span>
          {title}
        </h1>
        <div className="break-words text-sm text-muted-foreground" role="status">
          {children}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </Card>
    </main>
  );
}

function App() {
  const [now, set] = useState<Page>({ page: "looking" });
  useEffect(() => {
    // Listen first: a change between the two would be lost.
    const off = listen<Page>("page", (e) => set(e.payload));
    void off.then(() => invoke<Page>("page")).then(set);
    return () => void off.then((stop) => stop());
  }, []);

  const retry = <Button onClick={() => void invoke("retry")}>{t("Try again", "Tentar de novo")}</Button>;
  const change = (
    <Button variant="outline" onClick={() => void invoke("choose")}>
      {t("Change repository", "Trocar repositório")}
    </Button>
  );
  switch (now.page) {
    case "looking":
      return null;
    case "starting":
      return <Shown title={t("Starting the review server", "Iniciando o servidor de revisão")}>{now.folder}</Shown>;
    case "busy":
      return (
        <Shown title={t(`Port ${now.port} is taken`, `A porta ${now.port} está ocupada`)} actions={<>{retry}{change}</>}>
          {now.by === "other-repository"
            ? t(`The server of another repository is using it: ${now.repository}.`, `O servidor de outro repositório está usando a porta: ${now.repository}.`)
            : t("Another program is using it.", "Outro programa está usando a porta.")}
        </Shown>
      );
    case "failed":
      return (
        <Shown title={t("The review server did not start", "O servidor de revisão não iniciou")} actions={<>{retry}{change}</>}>
          {now.why}
        </Shown>
      );
    case "choose":
      return (
        <Shown
          title={t("Choose the repository", "Escolha o repositório")}
          actions={<Button onClick={() => void invoke("choose")}>{now.refused ? t("Choose another folder", "Escolher outra pasta") : t("Choose folder", "Escolher pasta")}</Button>}
        >
          {now.refused ? <Alert variant="destructive">{now.refused}</Alert> : t("The folder of a git repository that uses Lastro.", "A pasta de um repositório git que usa o Lastro.")}
        </Shown>
      );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
