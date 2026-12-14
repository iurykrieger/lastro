/** The name of a proposal's AI step (an LLM handoff), in the app's language. */
import { t } from "./i18n";

const STEP: Record<string, string> = { extract: "Extract the intents", derive: "Derive the proofs" };
export const stepTitle = (step: string) => (STEP[step] ? t(STEP[step]!) : step);
