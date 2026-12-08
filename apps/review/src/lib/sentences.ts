// A feature's description before and after a proposal as a line diff, one sentence per line (P-024), with each
// changed line given to the intent that changed it.

export interface Line {
  kind: "same" | "removed" | "added";
  text: string;
  /** The intent that changed this line; absent on an unchanged line. */
  intent?: string;
}

/** Sentences of a description: split after ".", "!" or "?" followed by a space and a capital, a digit or a quote. */
export function sentences(text: string | undefined): string[] {
  if (!text?.trim()) return [];
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+(?=["“(A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The line diff of two lists of sentences (longest common subsequence), removed lines before added ones. */
export function lineDiff(before: string[], after: string[]): Line[] {
  const n = before.length;
  const m = after.length;
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = before[i] === after[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: Line[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      out.push({ kind: "same", text: before[i]! });
      i++;
      j++;
    } else if (i < n && (j >= m || L[i + 1]![j]! >= L[i]![j + 1]!)) out.push({ kind: "removed", text: before[i++]! });
    else out.push({ kind: "added", text: after[j++]! });
  }
  return out;
}

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/** How much two texts share: the words of `a` also in `b`, over the words of `a`. */
function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / a.size;
}

/**
 * Each changed line goes to the intent whose words it shares most (decision D5's fallback until extraction records
 * each intent's sentence). With one intent, every changed line is its own.
 */
export function assign(lines: Line[], intents: { id: string; text: string }[]): Line[] {
  if (!intents.length) return lines;
  const bags = intents.map((i) => ({ id: i.id, bag: words(i.text) }));
  return lines.map((l) => {
    if (l.kind === "same") return l;
    if (bags.length === 1) return { ...l, intent: bags[0]!.id };
    const w = words(l.text);
    let best = bags[0]!;
    let score = -1;
    for (const b of bags) {
      const s = overlap(w, b.bag);
      if (s > score) {
        score = s;
        best = b;
      }
    }
    return { ...l, intent: best.id };
  });
}

/** A feature's diff, each changed line with its intent. */
export function featureDiff(before: string | undefined, after: string | undefined, intents: { id: string; text: string }[]): Line[] {
  return assign(lineDiff(sentences(before), sentences(after)), intents);
}
