// P-avisar-quando-a-revisao-termina (I-04): the Playwright tests that keep the review situation true, by title and body.
// The model is in docs/models/M-wake_ui_tests.json.
import { existsSync, readFileSync } from "node:fs";

const SPEC = new URL("../e2e/wake.spec.ts", import.meta.url);
const TESTS = {
  menu: ["the side menu shows, live, whether a conversation waits, the agent was told or nobody waits", [/threeStates\(page, "reviewed-count"\)/]],
  reviewers: ["Reviewers, in the Conversation, shows the same situations", [/threeStates\(page, "review-box"\)/]],
  live: ["a page left open learns that the wait's process died, which writes no file", [/waiter\.kill\(\)/, /toHaveText\("Nenhuma conversa está esperando/]],
};
/** What the shared steps must check for the first two tests to mean anything. */
const STEPS = [/toHaveText\("A conversation is waiting for your review"\)/, /toHaveText\(\/\^Agent told at/, /toHaveAttribute\("data-state", "none"\)/];

export function wakeTests({ test }) {
  const text = existsSync(SPEC) ? readFileSync(SPEC, "utf8") : "";
  const [title, fragments] = TESTS[test];
  const at = text.indexOf(`test("${title}"`);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: fragments.every((f) => f.test(body)) && STEPS.every((f) => f.test(text)) };
}
