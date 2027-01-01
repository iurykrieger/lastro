import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { loadEngine } from "@lastro/sdk";
import wasmUrl from "@lastro/wasm/lastro_core.wasm?url";
import { Layout } from "@/components/Layout";
import { Empty } from "@/components/bits";
import { ProposalPage } from "@/pages/Proposal";
import { ProposalsPage } from "@/pages/Proposals";
import { SharePage } from "@/pages/Share";
import { FeaturePage, FeaturesPage } from "@/pages/Features";
import { AllFeaturesPage, AllProposalsPage, ElsewherePage } from "@/pages/All";
import { HUB, useRoute } from "@/lib/router";
import { WorkspaceProvider, useWorkspace } from "@/lib/workspace";
import { TranslationProvider } from "@/lib/translation";
import "./index.css";
import { plural, t } from "@/lib/i18n";

function Pages() {
  const route = useRoute();
  const { data, error } = useWorkspace();
  const [top = "proposals", sub] = route.path;
  const section = top === "features" ? "features" : "proposals";
  useEffect(() => {
    if (!sub) document.title = `${section === "features" ? t("Features") : t("Proposals")} · Lastro Review`;
  }, [section, sub]);

  // The card `lastro share` takes a picture of: the page alone, without the app around it.
  if (top === "share") return <SharePage route={route} />;

  let page;
  if (error && !data) page = <Empty>{t("Could not read the workspace: {error}", { error })}</Empty>;
  else if (!data) page = <p className="text-sm text-muted-foreground">{t("Loading the workspace…")}</p>;
  else if (HUB === "" && (top === "features" || top === "proposals")) page = sub ? <ElsewherePage route={route} /> : top === "features" ? <AllFeaturesPage /> : <AllProposalsPage route={route} />;
  else if (top === "features") page = sub ? <FeaturePage route={route} /> : <FeaturesPage route={route} />;
  else if (top === "proposals") page = sub ? <ProposalPage route={route} /> : <ProposalsPage route={route} />;
  else page = <Empty>{t("There is nothing at this address.")}</Empty>;
  return (
    <TranslationProvider to={data?.language?.language ?? "en-US"}>
      <Layout section={section}>{page}</Layout>
    </TranslationProvider>
  );
}

// The SDK's functions are the engine's (lastro-core, WASM), so it loads before the first page.
await loadEngine(await (await fetch(wasmUrl)).arrayBuffer());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WorkspaceProvider>
      <Pages />
    </WorkspaceProvider>
  </StrictMode>,
);
