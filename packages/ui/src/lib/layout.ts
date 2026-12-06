/**
 * How wide pages split into columns (UC-085, P-015). Pure functions, so the rules can be proved over their whole
 * domain without a browser: `columnsFor` decides how many columns the proposal page shows for a window width, and
 * `resizeBorder` moves the border between two neighboring columns.
 */

/** From this window width (px) the proposal page shows two columns: the intent list and the selected intent. */
export const TWO_COLUMNS_FROM = 1024;
/** From this window width (px) a third column shows the selected intent's Behavior panel and proofs. */
export const THREE_COLUMNS_FROM = 1536;
/** No column is dragged narrower than this share of the row. */
export const MIN_COLUMN_SHARE = 0.15;
/** One arrow-key press on a column border moves it by this share of the row. */
export const KEYBOARD_STEP = 0.02;

/** The number of columns the proposal page shows in a window this wide. */
export function columnsFor(width: number): 1 | 2 | 3 {
  if (width >= THREE_COLUMNS_FROM) return 3;
  if (width >= TWO_COLUMNS_FROM) return 2;
  return 1;
}

/** Shares that add up to 1, from any positive weights. */
export function normalize(weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  return total > 0 ? weights.map((w) => w / total) : weights.map(() => 1 / weights.length);
}

/**
 * Moves the border after column `border` by `delta` (a share of the row, positive to the right): the column on its
 * left grows by what the one on its right gives up, and neither gets narrower than `min`. Other columns keep their
 * share, and the shares still add up to the same total.
 */
export function resizeBorder(shares: number[], border: number, delta: number, min: number = MIN_COLUMN_SHARE): number[] {
  if (border < 0 || border >= shares.length - 1) return shares.slice();
  const left = shares[border]!;
  const right = shares[border + 1]!;
  const lo = Math.min(0, min - left);
  const hi = Math.max(0, right - min);
  const d = Math.min(hi, Math.max(lo, delta));
  const out = shares.slice();
  out[border] = left + d;
  out[border + 1] = right - d;
  return out;
}

/**
 * Reads saved shares for `count` columns, or null when there are none or they do not fit: wrong length, not
 * positive numbers, or a column under the minimum.
 */
export function savedShares(raw: string | null, count: number, min: number = MIN_COLUMN_SHARE): number[] | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v) || v.length !== count || !v.every((x) => typeof x === "number" && Number.isFinite(x) && x > 0)) return null;
    const shares = normalize(v as number[]);
    return shares.every((s) => s >= min - 1e-9) ? shares : null;
  } catch {
    return null;
  }
}
