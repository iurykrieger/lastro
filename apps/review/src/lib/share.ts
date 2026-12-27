// How tall a card drawn for the chat may be (P-review-from-the-chat). Pure, so Lastro's subject runs it as written.

/** The most content a card draws, in CSS pixels: a longer one is cut, and says so. */
export const MAX_HEIGHT = 2400;

/** How much of a content this tall is drawn, and whether the image says it was cut. */
export const cutAt = (height: number) => ({ drawn: Math.min(height, MAX_HEIGHT), notice: height > MAX_HEIGHT });
