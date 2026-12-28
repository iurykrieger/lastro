// The cut of a long card drawn for the chat (P-review-from-the-chat) as a subject Lastro can prove: src/lib/share.ts,
// loaded by Node as it is. What the card shows is tested in e2e/share.spec.ts. The model is in docs/models/.
import { cutAt } from "../src/lib/share.ts";

// Heights in hundreds of pixels; the notice is there exactly when something was cut.
export function shareCut({ height }) {
  const { drawn, notice } = cutAt(height * 100);
  return { drawn: drawn / 100, notice };
}
