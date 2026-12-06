/**
 * Where a proof condition's quote sits in an intent's text: the first match, where whitespace in the quote matches
 * any run of whitespace (the quote was copied verbatim, but lines may wrap). Undefined when it is not there.
 */
export function quoteRange(text: string, quote: string | undefined): { start: number; end: number } | undefined {
  const words = (quote ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  const m = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")).exec(text);
  return m ? { start: m.index, end: m.index + m[0].length } : undefined;
}
