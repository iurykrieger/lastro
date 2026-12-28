import { A, C, Callout, Code, CodeTabs, DataTable, H1, H2, H3, Lead, P, Ul } from "@/components/doc";
import { OUT, SHOW } from "@/content/outputs";
import { DRIVEN_TEXT, LABELED_MODEL, MACHINE_TEXT, NOTATION_OPS, PROPERTY_TEXT, REGIONAL_INTENT, REGIONAL_PLAIN, REGIONAL_PROOF, REGIONAL_TEXT, SCENARIO_TEXT } from "@/content/notation";

export function ConceptNotation() {
  return (
    <>
      <H1>Reading proofs</H1>
      <Lead>
        A proof is stored and proved as <A to="reference/lsl">LSL</A>, a JSON tree. Reviewers read it in Lastro's readable notation instead: one condition
        per line, each under the words of the intent it comes from, so you can check that the rule says what you asked for.
      </Lead>

      <H2>One proof, line by line</H2>
      <P>
        The quickstart's third proof, as <C>lastro show P-non-member-pays-15.F-charge-shipping</C> prints it. The intent it checks is "A non-member order under 100 pays a shipping fee of
        exactly 15."
      </P>
      <Code lang="text" title="lastro show P-non-member-pays-15.F-charge-shipping" code={SHOW} />
      <Ul>
        <li>
          <C>proof … on …</C> names the proof and the <A to="concepts/spec">model</A> it talks about.
        </li>
        <li>
          <C>when</C> holds the conditions an input must meet for the proof to apply (the clause's <C>requires</C>). A proof that applies to every input has no{" "}
          <C>when</C> block.
        </li>
        <li>
          <C>ensures</C> holds what the code's output must then satisfy. Proved means: for every input in the model's domain that meets every <C>when</C> line,
          every <C>ensures</C> line holds.
        </li>
        <li>
          Each top-level <C>and</C> starts a new line. Read the lines of a block as a list that must all hold.
        </li>
        <li>
          A <C>-- "…"</C> line is a comment: the words of the intent the next line comes from, copied verbatim when the proof was derived. If a line has no quote,
          or the quote does not say what the line says, that is what to question in review.
        </li>
      </Ul>
      <P>
        <C>--json</C> returns the same text with the map from each condition line to its quote, which the <A to="plugins/review-app">review app</A> uses to
        highlight the words when you hover or focus a condition:
      </P>
      <Code lang="json" title="lastro show P-non-member-pays-15.F-charge-shipping --json" code={OUT.showJson} />

      <H2>Operators</H2>
      <P>Operators print as words or plain signs. From loosest to tightest:</P>
      <DataTable
        head={["LSL op", "Notation", "Binds"]}
        rows={NOTATION_OPS.map(([op, shown, binds]) => [<C>{op}</C>, <span className="font-mono text-[13px]">{shown}</span>, binds])}
      />
      <P>
        Parentheses appear only where precedence needs them. <C>and</C> inside <C>or</C> is always parenthesized, comparisons and implications never chain,
        and <C>a - (b - c)</C> keeps its parentheses. When a block has several lines, a line that is an <C>or</C>, an implication or an <C>if</C> is
        parenthesized, so <C>and (a or b)</C> cannot be misread.
      </P>

      <H2>Labels</H2>
      <P>
        Inputs print as <C>input.&lt;name&gt;</C> and outputs as <C>output.&lt;name&gt;</C>. A model can give a domain a <C>label</C>, and the notation then uses it:{" "}
        <C>input "order subtotal"</C>. A label is for reading only: it never changes a domain, a verdict or a proof's hash.
      </P>
      <Code lang="json" title="the model" code={JSON.stringify(LABELED_MODEL, null, 2)} />
      <P>The intent: "{REGIONAL_INTENT}"</P>
      <CodeTabs
        variants={[
          { label: "Notation", lang: "text", code: REGIONAL_TEXT },
          { label: "Without quotes or labels", lang: "text", code: REGIONAL_PLAIN },
          { label: "LSL", lang: "json", code: JSON.stringify(REGIONAL_PROOF.check, null, 2) },
        ]}
      />

      <H2>Scenarios</H2>
      <P>
        A scenario is one concrete example: <C>given</C> lists its input, one field per line in alphabetical order, and <C>expect</C> what the output must
        satisfy. It is evidence, never proof. Its one quote sits above <C>given</C>.
      </P>
      <Code lang="text" title="lastro show P-guest-with-40.F-charge-shipping" code={SCENARIO_TEXT} />

      <H2>State machines, driven scenarios and properties</H2>
      <P>
        A clause over a state-machine model reads by its kind: an invariant under <C>always</C>, a state that must be reachable under <C>reachable</C>,
        and a step as <C>when</C> (the state before and the event, as <C>input.*</C>) and <C>after each step</C> (the next state, as <C>output.*</C>).
      </P>
      <Code lang="text" title="lastro show P-counter-steps.F-order-counter" code={MACHINE_TEXT} />
      <P>
        A driven scenario names the surface it runs on, then its steps, numbered, each with what it does and what must be seen, one quote per step. It is
        evidence, never proof.
      </P>
      <Code lang="text" title="lastro show P-orders-listed.F-orders-page" code={DRIVEN_TEXT} />
      <P>
        A property names its surface, the actions its fixed-seed sequences pick from (as JSON), and under <C>always</C> the invariant that must hold after
        every action.
      </P>
      <Code lang="text" title="lastro show P-cart-round-trip.F-cart-api" code={PROPERTY_TEXT} />

      <H2>Where the quotes come from</H2>
      <P>
        <C>lastro derive</C> asks for a <C>because</C> quote per condition (each top-level part of <C>requires</C>, then of <C>ensures</C>; one for a scenario, one per step of a driven scenario, one per top-level part of a property's invariant),
        copied from the intent's text, or from the feature's description with <C>derive --features</C>. A quote that is not found verbatim rejects the answer,
        like any other invalid derivation.
      </P>
      <P>
        Proofs derived before quotes existed render without comments. <C>lastro derive --quotes</C> adds them once: it asks only for the quotes of the proofs
        that have none, and changes nothing else in them. See the <A to="cli/overview">CLI</A>.
      </P>

      <H3>What the notation is not</H3>
      <Callout title="LSL stays the source">
        The engines read, prove and hash LSL only. The notation is generated from it deterministically and is never parsed back. The prompts sent to the LLM
        keep the compact symbol form (<C>¬in.member ∧ (in.subtotal &lt; 100)</C>). The TypeScript, Go and .NET SDKs print the same notation byte for byte.
      </Callout>
      <P>Where you see it:</P>
      <Ul>
        <li>
          <C>lastro show &lt;proof-id&gt;</C> (the same in the Go and .NET CLIs), for a proof in a feature's <C>proofs/</C> or in a proposal.
        </li>
        <li>
          The <A to="concepts/receipts">receipt of a plan</A>, in a code block under each clause.
        </li>
        <li>
          The <A to="plugins/review-app">review app</A>, under each intent, with a toggle to the raw LSL.
        </li>
        <li>
          The <A to="plugins/agents">agent plugins</A>: the review in the chat, and the Lastro pane in Claude Code, where a proof's <strong>Rule</strong> button opens it.
        </li>
      </Ul>
    </>
  );
}
