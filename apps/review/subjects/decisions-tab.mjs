// aba-de-decisoes-e-pendencias as subjects Lastro can prove: the place and address of the Decisions tab
// (src/lib/tabs.ts), the tabs' badges and the strip of what the implementation waits for (src/lib/pending.ts), loaded
// by Node as they are, and the Playwright tests that keep them true. The models are in docs/models/M-dt_*.json.
import { existsSync, readFileSync } from "node:fs";
import { pendingItems, stripShown, tabBadge as badge } from "../src/lib/pending.ts";
import { tabOf, tabsOf } from "../src/lib/tabs.ts";

// dt_tab: the tab an address opens. "decision" is the address of one decision, whose tab segment is the same.
const ADDRESSES = { none: [], decisions: ["decisions"], decision: ["decisions", "D1"] };
export const decisionsAddress = ({ address }) => ({ tab: tabOf(ADDRESSES[address][0]) });

// dt_tabs: where the tabs sit, counted from 0 (the Summary); a tab the page does not have is at 0.
export function decisionsPlace({ decisions, revisions }) {
  const tabs = tabsOf({ decisions, revisions: revisions ? 1 : 0 });
  const at = (tab) => Math.max(0, tabs.indexOf(tab));
  return { conversationAt: at("conversation"), decisionsAt: at("decisions") };
}

// dt_badge: the count a tab shows.
export const tabBadge = ({ waiting, total }) => badge(waiting, total);

// dt_strip: when the strip shows, when it says the proposal is ready, and where each item leads.
export function pendingStrip({ status, ...waits }) {
  const ids = (name) => Array.from({ length: waits[name] }, (_, k) => `${name}-${k + 1}`);
  const items = pendingItems("P", { intents: ids("intents"), decisions: ids("decisions"), threads: ids("threads"), stale: ids("stale") });
  const to = (id, address, name) => {
    const found = items.find((i) => i.id === id).to;
    return found === undefined ? "none" : found === address ? name : "other";
  };
  return {
    shown: stripShown(status),
    ready: items.every((i) => !i.to),
    intentsTo: to("intents", "P/features/intents-1", "first"),
    decisionsTo: to("decisions", "P/decisions/decisions-1", "first"),
    threadsTo: to("threads", "P/conversation", "conversation"),
    staleTo: to("stale", "P/features/stale-1", "first"),
  };
}

// dt_ui_tests: each Playwright test exists under its title and checks what its intent promises.
const TESTS = {
  "tab-and-badge": ["decisions-tab", [/\["Summary", "Conversation", "Decisions"\]/, /2 for you/, /2 decisions depend on you/, /0 of 2 answered/, /decision-affects/]],
  "answer-and-change": ["decisions-tab", [/Recommended/, /name: "Answer"/, /decision-chosen/, /decision-by/, /Change answer/, /1 for you/]],
  "no-decisions": ["decisions-tab", [/\/\^Decisions\/ \}\)\)\.toHaveCount\(0\)/]],
  "stage-link": ["decisions-tab", [/review-box/, /1 decision to answer/, /decisions\\\/D1/]],
  "decisions-column": ["decisions-tab", [/1279/, /1280/, /toBeHidden/, /"Reviewers", "Stage", "Kinds", "Features", "Implementation"/]],
  "changes-badge": ["pending", [/3 for you/, /name: "Approve"/, /2 for you/, /tab-waiting/, /toHaveCount\(0\)/]],
  "pending-strip": ["pending", [/data-ok/, /features\/free-shipping\/I1/, /decisions\/D1/, /conversation/, /ready for the implementation/, /"proving"/, /toHaveCount\(0\)/]],
};
export function decisionsTabTests({ test }) {
  const [spec, fragments] = TESTS[test];
  const file = new URL(`../e2e/${spec}.spec.ts`, import.meta.url);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const at = text.indexOf(`test("${test}: `);
  if (at < 0) return { present: false };
  const next = text.indexOf("\ntest(", at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  return { present: fragments.every((f) => f.test(body)) };
}
