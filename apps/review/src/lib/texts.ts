// The texts of a page that the review app can show in translation (P-022, UC-087), each with the language it was
// written in. Ids, slugs, quotes, LSL, code and links are never among them: only names, descriptions, prose and the
// words of decisions, use cases and proofs.
import type { Proposal, UseCase } from "@lastro/sdk";
import type { SourceText } from "./translation-types.ts";

const EN = "en-US";
const lang = (x: { language?: string } | undefined) => x?.language ?? EN;

/** A proposal's texts a reader may want in another language, each with the language it was written in. */
export function proposalTexts(p: Proposal, useCases: UseCase[] = []): SourceText[] {
  const from = lang(p);
  const out: SourceText[] = [
    { text: p.name, from },
    { text: p.description, from },
    { text: p.prose, from },
    ...p.notPromised.map((text) => ({ text, from })),
  ];
  for (const it of p.intents) out.push({ text: it.name, from }, { text: it.description, from });
  for (const c of p.useCases) {
    out.push({ text: c.name, from });
    if (c.after) out.push({ text: c.after, from });
    const u = useCases.find((x) => x.id === c.useCase);
    if (u) out.push({ text: u.description, from: lang(u) }, { text: u.name, from: lang(u) });
    if (c.before) out.push({ text: c.before, from: u ? lang(u) : from });
  }
  for (const d of p.decisions) {
    out.push({ text: d.question, from });
    if (d.name) out.push({ text: d.name, from });
    for (const o of d.options) out.push({ text: o.label, from }, ...(o.consequence ? [{ text: o.consequence, from }] : []));
  }
  for (const pf of p.proofs) out.push({ text: pf.name, from: lang(pf) }, { text: pf.description, from: lang(pf) });
  return out;
}

/** A use case's texts and its proofs'. */
export function useCaseTexts(u: UseCase): SourceText[] {
  return [{ text: u.name, from: lang(u) }, { text: u.description, from: lang(u) }, ...u.proofs.flatMap((pf) => [{ text: pf.name, from: lang(pf) }, { text: pf.description, from: lang(pf) }])];
}


/** The proposals list: each proposal's name and description. */
export function proposalsListTexts(proposals: Proposal[]): SourceText[] {
  return proposals.flatMap((p) => [p.name, p.description].map((text) => ({ text, from: lang(p) })));
}

/** The use cases list: each use case's name and description. */
export function useCasesListTexts(useCases: UseCase[]): SourceText[] {
  return useCases.flatMap((u) => [u.name, u.description].map((text) => ({ text, from: lang(u) })));
}
