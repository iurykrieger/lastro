/** The proposal page's tabs and the addresses that open them. No imports, so Lastro's proofs load it as it is. */
export type Tab = "summary" | "conversation" | "features" | "proofs" | "runs" | "revisions";

/** Old addresses still open their tab: changes and behavior are now features, timeline is now runs, receipt is now the summary. */
const TABS: Record<string, Tab> = {
  summary: "summary",
  receipt: "summary",
  conversation: "conversation",
  features: "features",
  changes: "features",
  behavior: "features",
  proofs: "proofs",
  runs: "runs",
  timeline: "runs",
  revisions: "revisions",
};

/** The tab an address opens; a proposal's own address opens its summary. */
export const tabOf = (address?: string): Tab => (address && Object.hasOwn(TABS, address) ? TABS[address]! : "summary");

/** The tab selecting a stage opens: the review, the proofs or, once done, the summary. */
export const tabOfStage = (stage: string): Tab => (stage === "proposed" || stage === "in-review" ? "features" : stage === "done" ? "summary" : "proofs");
