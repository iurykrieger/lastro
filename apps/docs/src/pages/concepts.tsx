import { A, C, Callout, Code, CodeTabs, DataTable, H1, H2, H3, Lead, Ol, P, Ul } from "@/components/doc";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Pipeline } from "@/components/Pipeline";
import { OUT, PROOF, FEATURE, SUMMARY } from "@/content/outputs";
import { ClauseAnatomy, SamplingPlayground } from "@/live/shipping";

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

export function ConceptPipeline() {
  return (
    <>
      <H1>The pipeline</H1>
      <Lead>
        Every change is a <A to="concepts/proposals">proposal</A> that moves through five stages. Two of them use an LLM, one is human, and the rest is fully
        deterministic.
      </Lead>
      <Pipeline />

      <DataTable
        head={["Stage", "Takes", "Returns", "CLI"]}
        rows={[
          ["Propose", "prose and the current features", "a proposal: intents that add, change or remove features, and decisions", <C>lastro propose prose.md</C>],
          ["Review", "the proposal, a reviewer name", "the proposal, with verdicts; approved under a hash once nothing is pending", <C>lastro review shipping-fee --as ana …</C>],
          ["Derive", "an approved proposal", "proofs for the approved intents, or decisions when they contradict", <C>lastro derive shipping-fee</C>],
          ["Prove", "the proofs, the features' proofs and the code", "a verdict per proof, regressions, a summary and feedback", <C>lastro prove shipping-fee ./code.js</C>],
          ["Apply", "a proved proposal", "the features with their new descriptions and proofs", <C>lastro apply shipping-fee</C>],
        ]}
      />
      <P>
        Under the CLI sits the engine the library exposes: <C>createLastro</C> runs the same steps (<C>plan</C>, <C>review</C>, <C>spec</C>, <C>prove</C>) over one
        intent artifact in memory, without features or a workspace. The rest of these concept pages describe that engine; the proposal layer reuses it for every
        proof it runs.
      </P>

      <H2>Every stage is plain data</H2>
      <P>
        Each stage takes and returns JSON-serializable objects. That is what lets the same pipeline run as a library call, as a CLI command that keeps state in{" "}
        <C>.lastro/</C>, or across SDKs: a proposal approved by the TypeScript CLI is intact for the Go and .NET CLIs, and all three compute the same hashes.
      </P>

      <H2>Only two AI steps</H2>
      <P>
        Lastro uses an LLM to <strong>extract intents</strong> from prose and to <strong>derive the proofs</strong> from approved intents. Neither answer is trusted
        as is:
      </P>
      <Ul>
        <li>every intent's quote is anchored in the prose, so the reviewer sees where it came from;</li>
        <li>every LSL expression is validated against the model (only declared variables and definitions, the right arity for every operator);</li>
        <li>the plan is checked to cite only approved intents and to cover every approved intent with an obligation or a reason it is beyond proof.</li>
      </Ul>
      <P>
        Proving is deterministic: fixed seeds, canonical JSON, and hashes over approved artifacts. Run it twice and you get the same verdicts and the same summary.
      </P>

      <H2>Who writes the code</H2>
      <P>
        Not Lastro. The implementation comes from any coding agent or person. Lastro's job ends at a verdict and, when the code fails, a list of failures with
        counterexamples that any agent can act on. The loop "write, prove, read the feedback, fix" lives in your harness:
      </P>
      <Code
        lang="text"
        title="the loop, outside Lastro"
        code={`while true; do
  your-agent "implement the approved intents of shipping-fee"   # Claude Code, Codex, a person…
  lastro prove shipping-fee ./decide.js && break                # exit 0: every proof passes
  lastro feedback shipping-fee                                  # failures + counterexamples → back to the agent
done
lastro apply shipping-fee                                       # the proofs join their features`}
      />
      <Callout kind="note" title="Harness-agnostic by design">
        Nothing in the SDKs depends on a specific agent product. New surfaces (an MCP server, an IDE panel, a CI step) wrap <C>createLastro</C> or call the CLI.
      </Callout>
    </>
  );
}

// ---------------------------------------------------------------------------
// Features and proposals
// ---------------------------------------------------------------------------

const PROPOSAL_INTENT = `{
  "id": "free-from-80.I1",
  "change": "modify",
  "feature": "charge-shipping",
  "name": "Free shipping from 80",
  "description": "An order with a subtotal of 80 or more pays no shipping.",
  "provability": "formal",
  "source": { "quote": "Lower the free-shipping threshold to 80.", "start": 0, "end": 40 },
  "replaces": [{ "proof": "free-from-100", "reason": "The threshold moves from 100 to 80." }],
  "status": "approved",
  "approvals": ["ana"]
}`;

export function ConceptProposals() {
  return (
    <>
      <H1>Features and proposals</H1>
      <Lead>
        Your application is a list of features, each guarded by proofs. Every change is a proposal whose intents add, change or remove features, and whose proofs
        join them once they pass.
      </Lead>

      <H2>Four entities</H2>
      <P>Every entity has a stable kebab-case <C>slug</C>, a <C>name</C>, a <C>description</C> and an <C>id</C>, a short number to cite it by.</P>
      <DataTable
        head={["Entity", "Id", "Slug", "Where it lives", "What it is"]}
        rows={[
          ["Feature", <C>F81</C>, <C>charge-shipping</C>, <><C>docs/features/charge-shipping/charge-shipping.json</C>, its links in <C>docs/features/index.json</C></>, "One behavior of the application, described as the code implements it, with the proofs that guard it."],
          ["Proposal", <C>P12</C>, <C>shipping-fee</C>, <><C>docs/proposals/shipping-fee.md</C> (its text, versioned); while open, <C>.lastro/proposals/shipping-fee.json</C> on the machine working on it</>, "One change: its prose, the intents extracted from it, decisions, review threads and proofs."],
          ["Intent", <><C>I1</C>, or <C>P12.I1</C> outside it</>, <C>free-over-100</C>, "inside its proposal", "One decision of the change, in natural language, with every feature it adds, modifies or removes. People approve, amend or reject it once."],
          ["Proof", <C>PRF412</C>, <C>free-from-100</C>, <>in its proposal, then, from <C>apply</C>, its feature's <C>proofs/free-from-100.json</C></>, <>A clause or a scenario derived from one approved intent, or straight from an established feature. Once it passes, it is a regression test of its feature.</>],
        ]}
      />
      <P>
        The slug names the files, the folders, the proposal's branch and every reference, and is unique among things of its kind in the repository. The number is for
        people: commands and the review app's search take either, the number in any case. It never enters an approval or a baseline.
      </P>
      <P>
        Each kind has one numbering, and a number is never reused. A proposal gets its number when it is created, drafts included; new features and proofs get theirs
        when the proposal is applied, and until then the review shows them by slug, marked as new. The next number is one more than the highest on main or reserved by
        any worktree of the computer. If two computers took the same one, the item on main keeps it, and the next command that writes gives the other the next free
        number and says so under <C>renumbered</C>.
      </P>

      <H2>A feature</H2>
      <P>
        After the quickstart's <C>lastro apply shipping-fee</C>, the shipping rule is one feature with four proofs, each in its own file in the feature's folder, <C>docs/features/charge-shipping/proofs/</C>. Every
        later proposal runs them as regression tests.
      </P>
      <Code lang="json" title="docs/features/charge-shipping/charge-shipping.json" code={FEATURE} />
      <Code lang="json" title="docs/features/charge-shipping/proofs/free-from-100.json" code={PROOF} />

      <H2>Intents change features</H2>
      <P>
        <C>lastro propose</C> sends the prose together with every feature (its description and its proofs) to the extractor. Each intent it returns says what it does
        to which feature:
      </P>
      <DataTable
        head={["change", "Meaning", "replaces"]}
        rows={[
          [<C>add</C>, "A new feature. The proposal gives it a name, a slug and its description after the change.", "empty"],
          [<C>modify</C>, "Changes what an existing feature does. The proposal shows its description before and after.", "the proofs that stop holding, each with a reason"],
          [<C>remove</C>, "The feature goes away.", "every proof of the feature, filled in by Lastro"],
        ]}
      />
      <Code lang="json" title="an intent that moves the threshold" code={PROPOSAL_INTENT} />
      <P>
        <C>replaces</C> is the only way a proof stops running. Reviewers see it next to the intent (<C>⚠ replaces free-from-100</C>), so dropping a regression test is
        something people approve, never something an LLM decides. Every other proof of the feature keeps running.
      </P>

      <H2>Review, like a pull request</H2>
      <P>
        The LLM is the author of the intents and people are the reviewers. Besides <A to="concepts/review">approve, amend and reject</A>, a reviewer can open a thread on
        an intent or a decision (<C>comment</C>), others can <C>reply</C>, and the one who opened it or the submitter can <C>resolve</C> it. The policy in{" "}
        <C>review</C> in <C>.lastro.yaml</C> sets how many approvals an intent needs and whether the person who submitted the proposal can approve it.
      </P>
      <Code
        lang="bash"
        code={`$ lastro review free-from-80 --as bruno comment I1 "Does 80 include tax?"
$ lastro review free-from-80 --as ana reply T1 "No, the subtotal is before tax."
$ lastro review free-from-80 --as bruno resolve T1
$ lastro review free-from-80 --as bruno approve I1`}
      />
      <P>
        An intent is one decision, however many features it affects: approving it approves it in all of them, rejecting it takes it off all of them, and amending it
        can take one feature off. Proofs stay per feature: each affected feature gets its own, in its own folder.
      </P>
      <P>
        Amending an intent can make the new description of the features it affects stale: <C>review rewrite</C> writes it again, and <C>review recombine</C> asks the LLM to recombine
        the approved intents into one description.
      </P>
      <P>
        A change keeps the feature's name unless the prose asks for a new one. When a modify, a rewrite or a recombination does rename it, the feature change
        records the previous name in <C>renamedFrom</C>, and the review shows it crossed out next to the new one, so nobody approves a rename without seeing it.
      </P>

      <H2>Approval is bound to a baseline</H2>
      <P>
        A proposal is read against the features as they were: their slugs, names and descriptions hash to a <strong>baseline</strong>. Once nothing is pending,
        the proposal is approved under a SHA-256 hash of its reviewed content, which includes that baseline. If another proposal is applied first and changes those
        features, Lastro refuses to approve or apply it: run <C>lastro propose</C> on it again, and the review carries over to every intent the new reading
        keeps.
      </P>

      <H2>Status</H2>
      <DataTable
        head={["status", "When"]}
        rows={[
          [<C>open</C>, "Intents or decisions still need review."],
          [<C>changes-requested</C>, "A feature description is stale, or derivation raised a decision."],
          [<C>approved</C>, "The review is done and the approval hash holds; no proofs yet."],
          [<C>proving</C>, "Proofs are derived; they have not all passed yet."],
          [<C>proved</C>, "The last run passed: every proof of the proposal and every regression proof."],
          [<C>applied</C>, "The proofs joined their features."],
          [<C>closed</C>, "Withdrawn without applying."],
        ]}
      />

      <H2>Stages</H2>
      <P>
        Beside its status, every proposal is at one of five stages, computed from its status, its review and its proof runs by <C>proposalStage</C> (the same in
        the TypeScript, Go and .NET SDKs). The status itself does not change. <C>lastro status</C> shows each proposal's stage, the review app lists the stages top to bottom in the
        sidebar of the proposal's Summary, Conversation and Decisions, joined by a line (green once passed, yellow while current, gray before), with a line of dots in the same colors on each row
        of the list, and the plugin's board and the Lastro pane show them as a line of text.
      </P>
      <DataTable
        head={["stage", "When"]}
        rows={[
          [<C>proposed</C>, "The prose was read into intents and nobody reviewed any of them yet."],
          [<C>in-review</C>, "Someone reviewed an intent, answered a decision or started a thread, and the review is not approved yet (changes requested included)."],
          [<C>implementing</C>, "The review is approved and no proof run happened since."],
          [<C>testing</C>, "Proofs ran at least once and not every proof, new and regression, has passed yet."],
          [<C>done</C>, "Every proof passed; outcome proved, or applied once the features were synced."],
        ]}
      />
      <P>
        A closed proposal keeps the stage it reached, with <C>closed: true</C>. When a re-extraction or a derivation sends intents back to review, the stage goes back
        to In review. Each write of a proposal that changes its stage appends a line to <C>.lastro/proposals/P-&lt;slug&gt;.stages.jsonl</C> (the stage
        and when, with <C>back: true</C> for a step back), which the review app uses to say when the proposal entered each stage.
      </P>
      <Code
        lang="ts"
        code={`import { proposalStage, stageLine } from "lastro";

proposalStage(p); // { stage: "testing", closed: false }
stageLine(proposalStage(p)); // "✓ Proposed › ✓ In review › ✓ Implementing › ● Testing › ○ Done"`}
      />

      <H2>Proving and applying</H2>
      <P>
        <C>lastro prove shipping-fee ./code.js</C> runs the proposal's proofs and every proof of every feature, except the ones an intent replaces. A replaced proof still
        runs, only to report when it keeps passing (the change may not have happened). A failing proof of an existing feature is a <strong>regression</strong>, and it
        blocks the proposal like any other failure.
      </P>
      <P>
        <C>lastro apply shipping-fee</C> refuses unless the proposal is proved and its baseline still holds. It then writes each feature's new description, adds the passing
        proofs, drops the replaced ones, deletes removed features, and records the proposal in each feature's <C>history</C>. <C>lastro regress</C> runs every feature's
        proofs on their own, for CI.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Intents
// ---------------------------------------------------------------------------

const INTENT_JSON = `{
  "id": "I1",
  "statement": "An order with a subtotal of 100 or more pays no shipping.",
  "kind": "behavior",
  "provability": "formal",
  "source": { "quote": "Orders of 100 or more ship free.", "start": 0, "end": 32 },
  "status": "approved",
  "approvals": ["ana"]
}`;

export function ConceptIntents() {
  return (
    <>
      <H1>Prose and intents</H1>
      <Lead>
        An intent is one checkable promise, restated precisely and tied to the exact words of the prose it came from. The list of intents, not the code and not the
        proof, is what people review.
      </Lead>

      <H2>From prose to intents</H2>
      <P>
        <C>plan</C> sends the prose to the extractor with a fixed system prompt and a JSON Schema. The rules it follows are part of the SDK (and identical in every
        SDK):
      </P>
      <Ul>
        <li>One intent per promise: "only X and always Y" becomes two intents.</li>
        <li>The quote is copied verbatim from the prose, never paraphrased. It anchors the intent map.</li>
        <li>When the prose is ambiguous, the extractor must not guess. It adds a <A to="concepts/decisions">decision</A> instead.</li>
        <li>Things a reader might assume but the prose does not promise (timing, rate limits…) go to <C>notPromised</C>.</li>
      </Ul>
      <Code lang="json" title="one intent of the engine's artifact" code={INTENT_JSON} />
      <Callout kind="note" title="Intents in a proposal">
        The CLI keeps intents in a <A to="concepts/proposals">proposal</A>, where each one also names the feature it adds, changes or removes and the existing
        proofs it replaces. The rules below hold for both.
      </Callout>

      <H2>The intent map</H2>
      <P>
        <C>source.start</C> and <C>source.end</C> are offsets into the prose, counted in UTF-16 code units in every SDK, so a UI can highlight the words behind each
        intent. Matching tolerates differences in case and whitespace, but an extraction whose quote is not in the prose at all is rejected with an error.
      </P>

      <H2>Kind and provability</H2>
      <DataTable
        head={["kind", "Meaning"]}
        rows={[
          [<C>behavior</C>, "what must happen"],
          [<C>invariant</C>, "what must never happen"],
          [<C>preserve</C>, "existing behavior that must keep working"],
          [<C>non-functional</C>, "performance, UX and the like"],
        ]}
      />
      <DataTable
        head={["provability", "When"]}
        rows={[
          [<C>formal</C>, "a pure input → output fact about the decision logic"],
          [<C>empirical</C>, "can only be checked by running examples"],
          [<C>beyond-proof</C>, <>falls where proof stops; needs a <C>beyondProofReason</C> (see <A to="concepts/verdicts">verdicts</A>)</>],
        ]}
      />
      <P>The extractor proposes both; the reviewer can change them when amending.</P>

      <H2>Views beside each intent</H2>
      <P>
        Extraction may bind views to an intent: pictures the review shows beside its prose, so a reviewer sees what the intent decides. A view is JSON naming one
        picture from a fixed catalog and the fields it shows, never code and never an expression. The catalog: <C>layout</C> (a wireframe of the screen after the
        change, from the blocks page, sidebar, header, card, table, form, button, chart, graph and text, each marked add, change, remove or same), <C>table</C>,{" "}
        <C>heatmap</C>, <C>line</C> and <C>bar</C> (over a model's inputs and outputs, or over values the intent names), and <C>statechart</C>, <C>flow</C> and{" "}
        <C>graph</C> (nodes and labeled edges).
      </P>
      <P>
        The SDK checks each view against the catalog and the workspace's models and drops one naming an unknown kind, block, model or field, with a line in the
        command's <C>warnings</C>. Valid views are stored on the intent as <C>views</C>, so the approval hash covers them: approving the intent approves its
        views, and a re-extraction that changes them sends the intent back to review. Views decide no verdict and change no proof. The TypeScript, Go and .NET SDKs
        share the prompt, schema, catalog and checks.
      </P>

      <H2>The sentence each intent changes</H2>
      <P>
        Extraction also records, for each feature an intent affects, the sentence of that feature's description that it changes, before and after, copied verbatim (<C>sentence: {"{ before, after }"}</C>; empty for a sentence it adds or removes). The SDK refuses a sentence that is not in the description before or in the
        <C>after</C>. The approval hash covers it, and the review app uses it to show the intent next to its line of each feature; intents extracted before it
        existed have no <C>sentence</C>, and the app matches their words instead.
      </P>

      <H2>Editing the prose</H2>
      <P>
        Prose changes. Pass the previous artifact to <C>plan</C> (the CLI does it for you) and the review carries over: an intent whose statement matches one already
        reviewed keeps its verdict and approvals, an amendment is reapplied when the AI repeats its old reading of the same words, and decisions with the same
        question keep their answer. Everything else comes back as <C>proposed</C>, so people only look at what the edit changed.
      </P>
      <P>
        For proposals, an intent is matched on its change, the <em>slug</em> of the feature it touches and its description, so an intent on a feature the
        proposal adds keeps its approval whatever number that feature gets. The re-extraction request lists the reviewed intents and asks the AI
        to repeat them word for word unless the prose changed what they promise. An approved intent that still comes back carries the wording that was approved
        as <C>previous</C> (description, feature slug and approvers); the plugin's review, <C>lastro status</C> and the review app show it next to the new
        wording, until the intent is reviewed again.
      </P>
      <CodeTabs
        variants={[
          { label: "TypeScript", lang: "ts", code: `const next = await lastro.plan(editedProse, previous); // carryReview(previous, fresh)` },
          { label: "Go", lang: "go", code: `next, err := l.Plan(ctx, editedProse, &previous) // CarryReview(previous, fresh)` },
          { label: ".NET", lang: "csharp", code: `var next = await lastro.PlanAsync(editedProse, previous); // Artifacts.CarryReview(previous, fresh)` },
          { label: "CLI", lang: "bash", code: `$ lastro propose docs/proposals/shipping-fee.md   # re-extracts shipping-fee and carries its review` },
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

export function ConceptReview() {
  return (
    <>
      <H1>Review and approval policy</H1>
      <Lead>Review is where "the AI misunderstood" gets caught, before anyone writes a proof or a line of code.</Lead>

      <H2>Review actions</H2>
      <DataTable
        head={["Action", "Effect"]}
        rows={[
          [<C>approve(…ids)</C>, "Signs the intents with the reviewer's name."],
          [<C>approveAll()</C>, "Approves every intent this reviewer has not signed yet. Rejected intents stay rejected."],
          [<C>amend(id, statement)</C>, "Rewrites the statement (the original is kept). Amended intents count as approved, and the new wording needs fresh approvals from everyone else."],
          [<C>reject(id, note)</C>, "The intent should not be built at all. A note is required."],
          [<C>answer(decisionId, option)</C>, <>Answers a <A to="concepts/decisions">decision card</A>.</>],
          [<C>add(draft)</C>, "Adds an intent the extractor missed: the unstated requirement made explicit."],
          [<C>notPromised(…items)</C>, "Records what is explicitly not promised."],
        ]}
      />

      <H2>The approval policy</H2>
      <P>
        The team decides how many distinct reviewers must approve each intent when it creates the SDK. The default is one. The policy is stored in the artifact, so
        every later step and every SDK enforces the same rule.
      </P>
      <CodeTabs
        variants={[
          {
            label: "TypeScript",
            lang: "ts",
            code: `const lastro = createLastro({ model, ask, requiredApprovals: 2 });

let intents = await lastro.plan(prose);
intents = lastro.review(intents, "ana").approveAll().amend("I5", "If both are sent, the email wins.").done();
intents = lastro.review(intents, "bruno").approveAll().done();
lastro.pending(intents); // [] once every intent has two approvals and every decision an answer`,
          },
          {
            label: "Go",
            lang: "go",
            code: `l := lastro.New(lastro.Options{Model: model, Ask: ask, RequiredApprovals: 2})

intents, _ := l.Plan(ctx, prose, nil)
intents, _ = l.Review(intents, "ana").ApproveAll().Amend("I5", "If both are sent, the email wins.").Done()
intents, _ = l.Review(intents, "bruno").ApproveAll().Done()
l.Pending(intents) // [] once the policy is met`,
          },
          {
            label: ".NET",
            lang: "csharp",
            code: `var lastro = new LastroClient(new LastroOptions { Model = model, Ask = ask, RequiredApprovals = 2 });

var intents = await lastro.PlanAsync(prose);
intents = lastro.Review(intents, "ana").ApproveAll().Amend("I5", "If both are sent, the email wins.").Done();
intents = lastro.Review(intents, "bruno").ApproveAll().Done();
lastro.Pending(intents); // [] once the policy is met`,
          },
          {
            label: "CLI",
            lang: "bash",
            code: `$ lastro init --model model.json --approvals 2
$ lastro propose prose.md --as ana
$ lastro review shipping-fee --as ana approve-all
$ lastro review shipping-fee --as ana amend I5 "If both are sent, the email wins."
$ lastro review shipping-fee --as bruno approve-all
$ lastro status shipping-fee          # pending is empty once the policy is met`,
          },
        ]}
      />
      <P>
        <C>pending</C> lists what still blocks the spec, in words a person can act on: <C>I3 not reviewed</C>, <C>I5 needs 1 more approval(s)</C>,{" "}
        <C>D1 unanswered: …</C>.
      </P>

      <H2>Approval</H2>
      <P>
        <C>spec</C> approves the artifact first: it refuses while anything is pending, then computes a SHA-256 hash over the artifact's canonical JSON (sorted keys,
        no whitespace). Everything after (the plan, the report, the receipt) is tied to that hash, and <C>isApproved</C> recomputes it to show nothing changed after
        review. To review an approved artifact again, work on a copy from <C>reopen</C>; the library does this for you.
      </P>
      <Callout kind="warning" title="Approve what you mean">
        A green proof means the code does what the approved intents say. If the AI misread the prose and you approved it, the proof will faithfully prove the
        misreading. The <A to="installation">sandbox</A>'s login example shows exactly this with intent I5.
      </Callout>
    </>
  );
}

// ---------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------

const CARD = `{
  "id": "D1",
  "intentIds": ["I1"],
  "question": "Is the 100 threshold measured before or after discounts?",
  "options": [
    { "label": "Before discounts", "consequence": "A 110 order with a 20 discount still ships free." },
    { "label": "After discounts", "consequence": "The same order pays 15; the model input must be the discounted subtotal." }
  ],
  "recommended": 1,
  "chosen": 1,
  "origin": "extraction"
}`;

export function ConceptDecisions() {
  return (
    <>
      <H1>Decisions</H1>
      <Lead>Ambiguity becomes a question with consequences, never a silent guess. Lastro asks in two places: when it reads the prose, and when the spec contradicts itself.</Lead>

      <H2>The decision card</H2>
      <P>One question, two to four options each with its consequence, and one recommended option.</P>
      <Code lang="json" title="a decision card" code={CARD} />
      <DataTable
        head={["origin", "Raised by", "What an answer does"]}
        rows={[
          [<C>extraction</C>, "plan, when the prose is ambiguous", "Records the choice. The derivation sees every decision and its answer."],
          [<C>consistency-check</C>, "spec, when two clauses cannot both hold", "Adds an intent that records the decision. It must be approved like any other."],
          [<C>verification</C>, "the verification report", "Same as a contradiction."],
        ]}
      />

      <H2>Contradictions go back to the team</H2>
      <P>
        After derivation, a consistency check looks for inputs where the clauses cannot all hold. Each contradiction becomes a decision card on a reopened copy of
        the artifact, so it cannot be approved again until someone answers. The answer adds an intent like{" "}
        <em>"&lt;question&gt; Decided: &lt;option&gt; (&lt;consequence&gt;)."</em>, which goes through review before the spec is derived again.
      </P>
      <CodeTabs
        variants={[
          {
            label: "TypeScript",
            lang: "ts",
            code: `let spec = await lastro.spec(intents);
if (!spec.ok) {
  intents = lastro.returnDecisions(spec);                 // contradictions → unanswered decisions
  intents = lastro.review(intents, "ana").answer("D3", 0).approveAll().done();
  spec = await lastro.spec(intents);                      // derive again
}`,
          },
          {
            label: "Go",
            lang: "go",
            code: `spec, _ := l.Spec(ctx, intents)
if !spec.OK {
	intents = l.ReturnDecisions(spec)
	intents, _ = l.Review(intents, "ana").Answer("D3", 0).ApproveAll().Done()
	spec, _ = l.Spec(ctx, intents)
}`,
          },
          {
            label: ".NET",
            lang: "csharp",
            code: `var spec = await lastro.SpecAsync(intents);
if (!spec.Ok)
{
    intents = lastro.ReturnDecisions(spec);
    intents = lastro.Review(intents, "ana").Answer("D3", 0).ApproveAll().Done();
    spec = await lastro.SpecAsync(intents);
}`,
          },
          {
            label: "CLI",
            lang: "bash",
            code: `$ lastro derive shipping-fee                          # exit 1, status "back-to-review"
$ lastro review shipping-fee --as ana answer D3 0     # records the choice on the intents involved
$ lastro review shipping-fee --as ana approve-all
$ lastro derive shipping-fee`,
          },
        ]}
      />
      <P>
        The CLI says the same in its output: <em>"Derivation raised decisions. Answer them with <C>lastro review shipping-fee --as &lt;name&gt; answer &lt;D&gt; &lt;option&gt;</C>, review the intents they reopened, and run <C>lastro derive shipping-fee</C> again."</em>{" "}
        In a proposal, a derivation decision can also say that an approved intent breaks an existing proof of its feature: the proof is added to the intent's{" "}
        <C>replaces</C> and the intent goes back to review, so nobody drops a regression test without approving it.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Model and spec
// ---------------------------------------------------------------------------

const LOGIN_MODEL = `export const MODEL: Model = {
  name: "login_flow",
  inputs: {
    sends: D.enum("email", "username", "both", "neither"), // request fields
    accountFound: D.bool(),                                 // T1: find_by_email / find_by_username
    password: D.enum("right", "wrong", "bad-hash"),         // T2: check_password (bcrypt)
    infra: D.enum("ok", "db-fails", "signer-fails"),        // T1 db errors, T3 signer
  },
  outputs: {
    status: D.enum(200, 400, 401, 500),
    token: D.bool(),
    role: D.enum("none", "customer", "admin"),
  },
  defs: {
    named: {
      params: [],
      description: "the request names an account that exists and the database answered",
      body: L.and(L.neq(L.in("sends"), "neither"), L.in("accountFound"), L.neq(L.in("infra"), "db-fails")),
    },
  },
};`;

const CLAUSE = `{
  id: "C5",
  intentIds: ["I1"],
  description: "A wrong password for a readable account gets 401.",
  requires: L.and(L.call("named"), L.eq(L.in("password"), "wrong")),
  ensures: L.and(L.eq(L.out("status"), 401), L.not(L.out("token")), L.eq(L.out("role"), "none")),
  assumes: ["T2"],
}
// in LLM prompts: named() ∧ (in.password = "wrong") ⇒ (out.status = 401) ∧ ¬out.token ∧ (out.role = "none")`;

const TRUST = `{
  id: "T2",
  intentIds: ["I1"],
  piece: "check_password (bcrypt)",
  contract: "password=right iff the password matches the hash; bad-hash iff the hash is unreadable",
  youAccept: "bcrypt compares correctly",
  ifWrong: "any password may count as right: every password guarantee falls",
  checkedBy: ["S3"],
}`;

export function ConceptSpec() {
  return (
    <>
      <H1>Model and formal spec</H1>
      <Lead>
        The spec talks about a <em>decision core</em>: a pure function from the model's inputs to its outputs. Side effects and external code sit behind trusted
        pieces that the receipt names one by one.
      </Lead>

      <H2>The model</H2>
      <P>
        The model is the vocabulary of the proofs. You write it once per decision core. Inputs include facts that external pieces provide (did the database find the
        account? did bcrypt match?), like uninterpreted functions in a verifier.
      </P>
      <Code lang="ts" title="sdks/typescript/examples/login/login.ts" code={LOGIN_MODEL} />
      <DataTable
        head={["Domain", "JSON", "Size"]}
        rows={[
          [<C>D.bool()</C>, <C>{`{"type":"bool"}`}</C>, "2"],
          [<C>D.enum(…values)</C>, <C>{`{"type":"enum","values":[…]}`}</C>, "number of values"],
          [<C>D.int(min, max)</C>, <C>{`{"type":"int","min":0,"max":200}`}</C>, "max − min + 1; unbounded without both"],
          [<C>D.string(…examples)</C>, <C>{`{"type":"string","examples":[…]}`}</C>, "unbounded: sampled, never proved"],
        ]}
      />
      <P>
        When the product of the input domains is finite and at most 100,000 points, every input is checked. Otherwise the engine samples (2,000 inputs, seed 42) and
        the verdict can only be <Badge variant="evidence">evidenced</Badge>.
      </P>

      <H2>The proof plan</H2>
      <P>The derived spec is a proof plan with four kinds of obligation.</P>
      <H3>Clauses (formal)</H3>
      <P>
        "For every input: if <C>requires</C> holds, then <C>ensures</C> holds", written in <A to="reference/lsl">LSL</A>. One sentence of intent may need several
        clauses; the derivation prompt prefers both-ways clauses (the right password always gets a token <em>and</em> a wrong one never does), because a one-sided
        clause lets a program that refuses everyone pass.
      </P>
      <Code lang="ts" title="a clause" code={CLAUSE} />
      <ClauseAnatomy />
      <H3>Trusted pieces (assumptions)</H3>
      <P>The boundary of the proof, written as a trust card: what you accept, what breaks if it is wrong, and which scenarios check it.</P>
      <Code lang="ts" title="a trusted piece" code={TRUST} />
      <H3>Scenarios (empirical)</H3>
      <P>
        Given/When/Then examples with a concrete input for every model input and an LSL <C>expect</C>. They are evidence, never proof, and they are how trusted
        pieces get exercised.
      </P>
      <H3>Beyond proof</H3>
      <P>
        Intents (or parts of them) where proof stops, each with a reason: <C>external-code</C>, <C>world-facts</C>, <C>termination-timing</C>, <C>human-judgment</C>{" "}
        or <C>unstated</C>. See <A to="concepts/verdicts">where proof stops</A>.
      </P>

      <H2>Validation</H2>
      <P>Before anything runs, <C>validatePlan</C> checks the plan deterministically and rejects it when:</P>
      <Ul>
        <li>a clause, scenario or trusted piece cites an intent that was not approved;</li>
        <li>an expression uses a variable or definition the model does not declare, or an operator with the wrong number of arguments;</li>
        <li>an approved intent has neither an obligation nor a beyond-proof reason (reported as a <C>gap</C>).</li>
      </Ul>
      <P>
        Then the consistency check asks, for every input, whether at least one output satisfies every clause at once (when the output space has at most 4,096
        points). An input with no such output is a contradiction, and it goes back to the team as a <A to="concepts/decisions">decision</A> whose options are
        "Relax C<em>n</em>" for each clause involved.
      </P>
      <Code lang="json" title="lastro derive shipping-fee · stdout" code={OUT.derived} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Verdicts
// ---------------------------------------------------------------------------

export function ConceptVerdicts() {
  return (
    <>
      <H1>Proved, trusted, evidenced</H1>
      <Lead>Every result says how much it can be trusted. A green check that rests on samples is never called a proof.</Lead>

      <H2>Intent verdicts</H2>
      <DataTable
        head={["Verdict", "When", "Evidence"]}
        rows={[
          [<Badge variant="proved">proved</Badge>, <>Every clause of the intent was checked for <strong>every</strong> input of the declared domain.</>, "formal"],
          [<Badge variant="trusted">proved-under-assumptions</Badge>, "Proved, but it relies on trusted pieces (for example, that bcrypt compares correctly).", "formal + trusted"],
          [<Badge variant="evidence">evidenced</Badge>, "The space is too large for your code to be checked on all of it: sampling found no failure, or only scenarios or your test cases back it.", "empirical"],
          [<Badge variant="fail">violated</Badge>, "A counterexample was found, or a scenario failed. It is in the receipt.", "formal or empirical"],
          [<Badge variant="beyond">beyond-proof</Badge>, "The intent falls where proof stops and needs human sign-off.", "none"],
          [<Badge variant="outline">gap</Badge>, "An approved intent with no obligation.", "none"],
        ]}
      />
      <P>
        Each intent result also carries a <C>confidence</C>: 1 for proved, <C>1 − bound</C> for evidenced, 0 for violated and gaps.
      </P>

      <H2>Proved means every input</H2>
      <P>
        A clause is proved when your code was checked on every input the model declares. It is a real proof, not a sample, but it holds <em>for the model</em>. The
        bridge between the model and the world is the trusted pieces, listed one by one in the receipt.
      </P>

      <H2>How the engine chooses</H2>
      <P>You write LSL only. The engine picks the technology for each clause and moves to the next one when it cannot decide:</P>
      <DataTable
        head={["Technology", "When", "What it gives"]}
        rows={[
          ["Enumeration", "up to 100,000 inputs", "runs your code on every one of them"],
          ["Z3", "a larger space whose outputs the model defines in LSL", "a proof about the model, or a counterexample"],
          ["cvc5", "when Z3 does not decide, or the clause is about texts", "a second opinion: if the two contradict each other, the clause does not pass"],
          ["Lean 4", "when neither decides, or the proof needs induction", "its kernel checks a proof the derivation wrote; a proof with a hole or its own axioms is refused"],
          ["Samples", "when none of them decides", "evidence with a bound, never a proof"],
        ]}
      />
      <P>
        The report and the receipt say which one decided, and why the ones before it did not. Z3, cvc5 and Lean prove the <em>model</em>, so your code is compared with
        the model too: when that comparison covers every case the clause is proved, and otherwise it is evidenced, with a note naming the technology.{" "}
        <C>lastro init</C> installs the three tools; in a browser the engine only enumerates.
      </P>

      <H2>Evidenced means sampled, with a bound</H2>
      <P>
        When the input space is too large, the engine checks a deterministic sample (fixed seed). With <em>N</em> failure-free samples, the failure rate is at most{" "}
        <C>3/N</C> at 95% confidence (the rule of three), and the receipt says exactly that.
      </P>
      <SamplingPlayground />

      <H2>Clauses that prove nothing</H2>
      <P>Passing is not enough. Each clause is also checked for being useful:</P>
      <DataTable
        head={["Clause verdict", "Meaning"]}
        rows={[
          [<C>vacuous</C>, "No input makes the if-part true. The clause holds and proves nothing."],
          [<C>weak</C>, "No planted mutant was rejected: the clause verifies but rules out no bug (\"vibe verification\")."],
        ]}
      />
      <P>
        Mutants are wrong versions of the program's output: every boolean output flipped, every output of a small domain (16 values or fewer) forced to each of
        its values, every integer output moved by one. A clause that no mutant can break is checking nothing the program decides. Vacuous and weak clauses are reported as <strong>spec gaps</strong>: work for the team, not for whoever writes the code.
      </P>

      <H2>Production traces</H2>
      <P>
        You can also pass recorded real executions (<C>traces</C>). A model proof can hold while reality disagrees: if a trace violates a proved clause, the clause
        becomes <C>violated</C> with the note "proved on the model, but a real trace violates it: a trusted piece (assumption) does not hold".
 Try it on <A to="examples/trust">Trusted pieces and traces</A>.
      </P>

      <H2>Where proof stops</H2>
      <DataTable
        head={["Reason", "Example", "What Lastro does"]}
        rows={[
          [<C>external-code</C>, "bcrypt, the database driver, the JWT library", "becomes a trusted piece backed by scenarios"],
          [<C>world-facts</C>, "database contents, the clock", "becomes a model input plus a trusted piece"],
          [<C>termination-timing</C>, "\"must answer in 200 ms\", a hung query", "beyond proof; may get an empirical scenario"],
          [<C>human-judgment</C>, "\"the error message must be clear\"", "beyond proof; human sign-off in the receipt"],
          [<C>unstated</C>, "a requirement nobody wrote down", "listed under Not promised"],
        ]}
      />

      <H2>When is a proof ok?</H2>
      <P>
        <C>proof.ok</C> is true when no intent is violated, no approved intent is a gap, and the spec has no open contradictions.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------

export function ConceptReceipts() {
  return (
    <>
      <H1>Summary and feedback</H1>
      <Lead>A proof run produces two things for two audiences: a short summary for whoever opens the pull request, and a brief for whoever writes the code.</Lead>

      <H2>The summary</H2>
      <P>
        <C>lastro prove</C> writes <C>.lastro/proposals/P-&lt;slug&gt;.summary.md</C>, ready to paste into a pull request, and <C>apply</C> writes it again. It
        is made for someone who did not follow the review and has a minute:
      </P>
      <Code lang="markdown" title=".lastro/proposals/shipping-fee.summary.md" code={SUMMARY} wrap={false} />
      <Ol>
        <li>
          <strong>The problem</strong>, in one sentence, with the status next to it: Proved, Partly proved, Failed or Not proved. The extraction writes the
          sentence, and <C>lastro review &lt;P&gt; --as &lt;name&gt; problem "…"</C> or the review app corrects it without touching any approval.
        </li>
        <li>
          <strong>What changed and how it was proved</strong>: the titles of the intents that were not rejected, each with its proofs. An intent lists three proofs
          and says how many more it has; a proof that is not proved is always listed.
        </li>
      </Ol>
      <DataTable
        head={["Mark", "Meaning"]}
        rows={[
          ["✅", "proved in every case of the declared domain"],
          ["🟡", "checked on samples or examples only"],
          ["⚪", "beyond proof, with the reason and who signed it off"],
          ["❌", "failed, with the input that breaks it"],
          ["⏳", "not run on this machine, with the reason or who waived it"],
        ]}
      />
      <P>
        The status is <em>proved</em> only when everything is. A proof of another change that broke, did not run or was waived appears under its own line. The{" "}
        <A to="plugins/review-app">review app</A> opens every proposal on the same summary, where each proof links to its details and a third section gathers the
        demonstrations of all intents in a carousel. The formal rules, hashes and evidence stay in the other tabs. The TypeScript, Go and .NET SDKs write the same text, byte
        for byte.
      </P>

      <H2>The receipt of a plan</H2>
      <P>
        The library's plan pipeline (<C>createArtifact</C> to <C>verify</C>, with no proposal) ends in <C>renderReceipt</C>, the full technical record: the result
        and a count per verdict; the hashes of the approved intents and of the plan; the engine that gave the verdicts, its coverage and the hash of the table of inputs and outputs; every intent and clause with its
        verdict, method and formal statement in the <A to="concepts/notation">readable notation</A>; and the scenarios, the trusted pieces, where proof stops and
        what is not promised.
      </P>

      <H2>One engine</H2>
      <P>
        Every verdict, in every SDK, comes from <A to="reference/engine"><C>lastro-core</C></A>, written in Rust. It does not trust the caller: it enumerates the
        declared input space itself, asks for the code's answer on each input and only says proved when it saw them all. The receipt says how much it covered:
      </P>
      <Code lang="markdown" code={`Checked by: \`lastro-core 0.1.0\` · coverage 402/402 inputs · table \`sha256:fb37024e07e2…\``} />

      <H2>Failures and spec gaps</H2>
      <P>
        <C>proof.failures</C> are code problems: each violated clause or failed scenario, with the intents it serves, its formal statement and the input that breaks
        it. <C>proof.specGaps</C> are spec problems: vacuous or weak clauses, intents with no obligation, and contradictions. The CLI reports each failing proof
        with its feature, its intent, and whether it belongs to the proposal or is a regression of an existing feature:
      </P>
      <Code lang="json" title="lastro prove shipping-fee · failures[0]" code={JSON.stringify(JSON.parse(OUT.notProved).failures[0], null, 2)} />

      <H2>Feedback for the coding agent</H2>
      <P>
        <C>agentFeedback(proof)</C> renders the failures as a prompt-ready brief. Paste it into any agent, or let your harness do it.
      </P>
      <Code lang="text" title="lastro feedback" code={JSON.parse(OUT.feedback).feedback} />
      <CodeTabs
        variants={[
          { label: "TypeScript", lang: "ts", code: `import { agentFeedback } from "lastro";\nagentFeedback(proof);` },
          { label: "Go", lang: "go", code: `lastro.AgentFeedback(proof.Failures, proof.SpecGaps)` },
          { label: ".NET", lang: "csharp", code: `Feedback.AgentFeedback(proof);` },
          { label: "CLI", lang: "bash", code: `$ lastro feedback shipping-fee` },
        ]}
      />
    </>
  );
}
