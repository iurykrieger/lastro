// What a reviewer answered in the chat about an intent or a decision (P-review-from-the-chat): their exact phrase, and
// that the action came from there. Lastro does not prove who wrote it, so the page says where it was read, not who typed.
import { MessageCircle } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { t } from "@/lib/i18n";

const ACTION: Record<string, string> = {
  approve: "{name} approved, from the chat",
  "approve-all": "{name} approved everything, from the chat",
  amend: "{name} amended, from the chat",
  reject: "{name} rejected, from the chat",
  comment: "{name} requested changes, from the chat",
};

export function ChatAnswers({ p, on }: { p: Proposal; on: string }) {
  const answers = (p.chatAnswers ?? []).filter((a) => a.on.includes(on));
  if (!answers.length) return null;
  return (
    <ul className="grid gap-1.5 text-sm" data-testid="chat-answers" aria-label={t("Answered in the chat")}>
      {answers.map((a, n) => (
        <li key={n} className="flex gap-2 rounded-md border bg-muted/40 px-3 py-2" data-action={a.action}>
          <MessageCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="grid min-w-0 gap-0.5">
            <q className="break-words" data-testid="chat-phrase">
              {a.phrase}
            </q>
            <span className="text-xs text-muted-foreground">{t(ACTION[a.action] ?? "{name} answered, from the chat", { name: a.by })}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
