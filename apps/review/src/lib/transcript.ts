/**
 * A proposal's AI steps as an AI SDK conversation (UIMessage parts), scripted with the @shadcn/helpers AI SDK
 * helper: each request Lastro wrote is a user message (turn k is messages 2k and 2k+1), each answer an assistant message whose data parts carry
 * the intents or proofs it proposed. Fixed ids and times, so the same files give the same conversation.
 */
import { createChat } from "@shadcn/helpers/ai-sdk";
import type { UIMessage } from "ai";
import type { HandoffTurn } from "@/lib/api-types";

export interface AnsweredIntent {
  slug: string;
  name: string;
  description: string;
  quote: string;
  useCase: string;
}

export interface AnsweredProof {
  intent: string;
  name: string;
  description: string;
  kind: string;
}

export type TranscriptData = {
  intents: AnsweredIntent[];
  proofs: AnsweredProof[];
  answer: unknown;
};

export type TranscriptMessage = UIMessage<{ createdAt?: string }, TranscriptData>;

const STEP: Record<string, string> = { extract: "Extract the intents", derive: "Derive the proofs" };
export const stepTitle = (step: string) => STEP[step] ?? step;

function list<T>(answer: unknown, key: string): T[] {
  const v = (answer as Record<string, unknown> | null)?.[key];
  return Array.isArray(v) ? (v as T[]) : [];
}

export function transcriptMessages(proposal: string, turns: HandoffTurn[]): TranscriptMessage[] {
  const chat = createChat<TranscriptMessage>({ messageIdPrefix: `${proposal}-`, now: new Date(0) });
  for (const t of turns) {
    // The helper's user turns are text; the request itself stays with the turn (messages pair with turns in order).
    chat.user(`${stepTitle(t.step)} (${t.id})`);
    if (t.answer === undefined) {
      chat.assistant([{ type: "text", text: "No answer yet: an agent or a person writes the answer file next to the request." }]);
      continue;
    }
    const intents = list<AnsweredIntent>(t.answer, "intents").filter((i) => typeof i?.quote === "string");
    const proofs = list<AnsweredProof>(t.answer, "proofs").filter((x) => typeof x?.intent === "string");
    const summary = [intents.length && `${intents.length} intent${intents.length > 1 ? "s" : ""}`, proofs.length && `${proofs.length} proof${proofs.length > 1 ? "s" : ""}`].filter(Boolean).join(" and ");
    chat.assistant([
      { type: "text", text: summary ? `Proposed ${summary}.` : "Answered." },
      ...(intents.length ? [{ type: "data-intents" as const, data: intents }] : []),
      ...(proofs.length ? [{ type: "data-proofs" as const, data: proofs }] : []),
      { type: "data-answer", data: t.answer },
    ]);
  }
  return chat.get();
}
