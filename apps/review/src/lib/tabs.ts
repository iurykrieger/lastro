/** The proposal page's tabs and the addresses that open them. No imports, so Lastro's proofs load it as it is. */
export type Tab = "summary" | "decisions" | "conversation" | "features" | "proofs" | "runs" | "revisions";

/** The page's tabs in order: Decisions only when the proposal has any, Revisions only once it was extracted again. */
export const tabsOf = (p: { decisions: number; revisions: number }): Tab[] => [
  "summary",
  "conversation",
  ...(p.decisions ? (["decisions"] as const) : []),
  "features",
  "proofs",
  "runs",
  ...(p.revisions ? (["revisions"] as const) : []),
];

/** Old addresses still open their tab: changes and behavior are now features, timeline is now runs, receipt is now the summary. */
const TABS: Record<string, Tab> = {
  summary: "summary",
  receipt: "summary",
  decisions: "decisions",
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
