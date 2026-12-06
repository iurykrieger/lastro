import { useMemo } from "react";
import { Bot, Braces, FileText, FlaskConical, ListChecks, Quote } from "lucide-react";
import type { Proposal } from "@lastro/sdk";
import { Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceDescription, TraceIcon, TraceLine, TraceTitle } from "@lastro/ui/components/ai-elements/trace";
import { Message, MessageContent, MessageGroup, MessageHeader } from "@lastro/ui/components/ui/message";
import { href } from "@/lib/router";
import { transcriptMessages } from "@/lib/transcript";
import { useWorkspace } from "@/lib/workspace";
import { plural, t } from "@/lib/i18n";

const Pre = ({ text }: { text: string }) => <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted/60 p-2 font-mono text-[11px] leading-relaxed">{text}</pre>;

/**
 * Extraction and derivation as a conversation of requests and answers, from this machine's LLM handoff files.
 * Each quote the AI anchored an intent to links to that intent.
 */
export function Transcript({ p }: { p: Proposal }) {
  const { data } = useWorkspace();
  const turns = data?.transcripts?.[p.id] ?? [];
  const messages = useMemo(() => transcriptMessages(p.id, turns), [p.id, turns]);
  if (!turns.length)
    return (
      <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground" data-testid="transcript-absent">
        {t("No AI transcript here: the requests and answers of {id}'s AI steps stay in .lastro/llm/ on the machine that ran the proposal, and are never committed.", { id: p.id })}
      </p>
    );
  return (
    <MessageGroup className="gap-4" data-testid="transcript">
      {messages.map((m, k) => {
        const turn = turns[Math.floor(k / 2)]!;
        if (m.role === "user")
          return (
            <Message key={m.id} align="end" data-testid="transcript-request">
              <MessageContent className="max-w-[90%] rounded-lg border bg-card p-3">
                <MessageHeader className="px-0">{t("Lastro asked")}</MessageHeader>
                <Trace>
                  <TraceCollapsible>
                    <TraceCollapsibleTrigger>
                      <TraceLine>
                        <TraceIcon>
                          <FileText />
                        </TraceIcon>
                        <TraceTitle>{m.parts.map((x) => (x.type === "text" ? x.text : "")).join("")}</TraceTitle>
                      </TraceLine>
                    </TraceCollapsibleTrigger>
                    <TraceCollapsibleContent className="grid gap-2">
                      <p className="text-xs font-medium">{t("System")}</p>
                      <Pre text={turn.system} />
                      <p className="text-xs font-medium">{t("Request")}</p>
                      <Pre text={turn.user} />
                    </TraceCollapsibleContent>
                  </TraceCollapsible>
                </Trace>
              </MessageContent>
            </Message>
          );
        return (
          <Message key={m.id} data-testid="transcript-answer">
            <MessageContent className="max-w-[90%] rounded-lg border bg-muted/30 p-3">
              <MessageHeader className="gap-1.5 px-0">
                <Bot className="size-3.5" aria-hidden /> {t("The AI answered")}
              </MessageHeader>
              {m.parts.map((part, j) => {
                if (part.type === "text") return <p key={j}>{part.text}</p>;
                if (part.type === "data-intents")
                  return (
                    <Trace key={j} aria-label={t("Intents proposed")}>
                      {part.data.map((i) => {
                        const it = p.intents.find((x) => x.slug === i.slug);
                        return (
                          <TraceLine key={i.slug} className="items-start" data-testid="transcript-intent">
                            <TraceIcon className="mt-0.5">
                              <ListChecks />
                            </TraceIcon>
                            <span className="grid min-w-0 gap-0.5">
                              <TraceTitle className="font-medium">
                                {it ? (
                                  <a className="hover:underline" href={href(`proposals/${p.id}/changes?intent=${it.id}`)}>
                                    {it.id} {i.name}
                                  </a>
                                ) : (
                                  <>{i.name} (not in the proposal now)</>
                                )}
                              </TraceTitle>
                              <span className="flex gap-1.5 text-xs">
                                <Quote className="mt-0.5 size-3 shrink-0" aria-hidden />
                                {it ? (
                                  <a className="italic hover:underline" href={href(`proposals/${p.id}/changes?intent=${it.id}`)} data-testid="transcript-quote">
                                    {i.quote}
                                  </a>
                                ) : (
                                  <span className="italic">{i.quote}</span>
                                )}
                              </span>
                            </span>
                          </TraceLine>
                        );
                      })}
                    </Trace>
                  );
                if (part.type === "data-proofs")
                  return (
                    <Trace key={j} aria-label={t("Proofs proposed")}>
                      {part.data.map((x, n) => (
                        <TraceLine key={n} data-testid="transcript-proof">
                          <TraceIcon>
                            <FlaskConical />
                          </TraceIcon>
                          <TraceTitle>{x.name}</TraceTitle>
                          <TraceDescription>
                            {x.kind} · {x.intent}
                          </TraceDescription>
                        </TraceLine>
                      ))}
                    </Trace>
                  );
                if (part.type === "data-answer")
                  return (
                    <Trace key={j}>
                      <TraceCollapsible>
                        <TraceCollapsibleTrigger>
                          <TraceLine>
                            <TraceIcon>
                              <Braces />
                            </TraceIcon>
                            <TraceTitle>{t("The answer as written")}</TraceTitle>
                            <TraceDescription>{turn.id}.answer.json</TraceDescription>
                          </TraceLine>
                        </TraceCollapsibleTrigger>
                        <TraceCollapsibleContent>
                          <Pre text={JSON.stringify(part.data, null, 2)} />
                        </TraceCollapsibleContent>
                      </TraceCollapsible>
                    </Trace>
                  );
                return null;
              })}
            </MessageContent>
          </Message>
        );
      })}
    </MessageGroup>
  );
}
