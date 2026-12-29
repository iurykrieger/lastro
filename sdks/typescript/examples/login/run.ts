/**
 * End-to-end demo, offline: prose -> intents -> review -> approve -> plan -> verify -> receipt.
 *   npm run example                   (correct implementation)
 *   npm run example -- <bug>          (plant a bug, e.g. refuse-everyone)
 *   npm run example -- --no-review    (approve the AI's intents as-is, including its mistake)
 */
import { approve, renderReceipt, review, validatePlan, verify } from "../../src/index.js";
import { BUGS, FIXED_I5, deriveLoginPlan, extractLogin, makeLogin } from "./login.js";

const args = process.argv.slice(2);
const bug = args.find((a) => !a.startsWith("--"));
if (bug && !BUGS.some((b) => b.id === bug)) {
  console.error(`Unknown bug '${bug}'. Options: ${BUGS.map((b) => b.id).join(", ")}`);
  process.exit(2);
}

let r = review(extractLogin()).approveAll().answer("D1", 0).answer("D2", 0);
if (!args.includes("--no-review")) r = r.amend("I5", FIXED_I5, {}, "the AI read 'invalid'; the prose says the email wins");
const artifact = approve(r.done());
const plan = deriveLoginPlan(artifact);
const uncovered = validatePlan(artifact, plan);
if (uncovered.length) console.warn("Intents with no obligation:", uncovered);

const report = await verify(artifact, plan, { subject: makeLogin(bug) });
console.log(renderReceipt(report, plan));
process.exit(report.ok ? 0 : 1);
