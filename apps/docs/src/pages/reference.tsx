import { A, C, Callout, Code, CodeTabs, DataTable, H1, H2, Lead, P, Ul } from "@/components/doc";

// ---------------------------------------------------------------------------
// LSL
// ---------------------------------------------------------------------------

const OPS: [string, string, string, string][] = [
  ["and", "1+", "a ∧ b", "all hold"],
  ["or", "1+", "a ∨ b", "at least one holds"],
  ["not", "1", "¬a", "negation"],
  ["implies", "2", "a ⇒ b", "if a then b"],
  ["iff", "2", "a ⇔ b", "a exactly when b"],
  ["eq / neq", "2", "a = b, a ≠ b", "equality of any values"],
  ["lt / le / gt / ge", "2", "a < b, a ≤ b, a > b, a ≥ b", "numeric comparison"],
  ["add / mul", "2+", "a + b, a · b", "arithmetic"],
  ["sub", "2", "a - b", "subtraction"],
  ["ite", "3", "if c then a else b", "conditional value"],
  ["in", "2+", "a ∈ {x, y}", "a equals one of the values"],
  ["div / mod", "2", "a div b, a mod b", "whole division; the rest is never negative, and dividing by zero is an error"],
  ["length", "1", "length(a)", "characters of a text, items of a list"],
  ["concat", "2+", "a ++ b", "texts joined, or lists joined"],
  ["substring", "3", "substring(a, 1, 2)", "from a position, counted from 0, that many characters"],
  ["startsWith / endsWith", "2", "startsWith(a, b)", "how a text begins or ends"],
  ["contains", "2", "contains(a, b)", "a text has this part, or a list has this item"],
  ["item", "2", "a[0]", "the item at a position, counted from 0; outside the list is an error"],
];

export function RefLsl() {
  return (
    <>
      <H1>LSL</H1>
      <Lead>
        The Lastro Spec Language is a tiny expression language written as JSON. It is safe to accept from an LLM because it is never evaluated as code: the
        engine interprets the AST, and every expression is validated against the model first.
      </Lead>

      <H2>Expressions</H2>
      <Code
        lang="text"
        code={`{"var": "in.<input>"}  |  {"var": "out.<output>"}  |  {"var": "<param>"}      variables
{"const": true | 15 | "admin"}                                                constants
{"op": "<operator>", "args": [ … ]}                                           operators
{"call": "<def>", "args": [ … ]}                                              model definitions
{"forall": "n", "in": <list>, "body": …}  |  {"exists": "n", "in": <list>, "body": …}   every item, some item`}
      />
      <P>
        Variables are namespaced: <C>in.*</C> are model inputs, <C>out.*</C> are outputs, and bare names are the parameters of a definition inside its body.
      </P>

      <H2>Operators</H2>
      <DataTable
        head={["op", "Arguments", "Shown as", "Meaning"]}
        rows={OPS.map(([op, n, shown, meaning]) => [<C>{op}</C>, n, <span className="font-mono text-[13px]">{shown}</span>, meaning])}
      />
      <P>
        Inside <C>forall</C> and <C>exists</C>, <C>{'{"var": "n"}'}</C> is the item. They read as <C>every n in input.items has n &lt;= 5</C> and{" "}
        <C>some n in input.items has n &gt; 5</C>.
      </P>

      <H2>Domains</H2>
      <P>
        An input or an output is a <C>bool</C>, an <C>int</C> (<C>min</C>, <C>max</C>), an <C>enum</C> (<C>values</C>), a <C>string</C>, a <C>decimal</C> (exact,
        with <C>places</C>) or a <C>list</C> of one of them (<C>items</C>, <C>max</C>). A list with a <C>max</C> and finite items is finite, so all its values can be
        checked; a decimal, a text and a list with no <C>max</C> are not.
      </P>

      <H2>A clause, three ways</H2>
      <P>
        "A non-member under 100 pays exactly 15", as the derivation returns it, as the builders write it, as reviewers and the receipt read it (the{" "}
        <A to="concepts/notation">readable notation</A>), and as the LLM prompts write it.
      </P>
      <CodeTabs
        variants={[
          {
            label: "JSON",
            lang: "json",
            code: `{
  "requires": { "op": "and", "args": [
    { "op": "not", "args": [{ "var": "in.member" }] },
    { "op": "lt", "args": [{ "var": "in.subtotal" }, { "const": 100 }] }
  ]},
  "ensures": { "op": "eq", "args": [{ "var": "out.fee" }, { "const": 15 }] }
}`,
          },
          { label: "TypeScript", lang: "ts", code: `import { L } from "lastro";\n\nconst requires = L.and(L.not(L.in("member")), L.lt(L.in("subtotal"), 100));\nconst ensures = L.eq(L.out("fee"), 15);` },
          { label: "Go", lang: "go", code: `requires := lastro.And(lastro.Not(lastro.In("member")), lastro.Lt(lastro.In("subtotal"), 100))\nensures := lastro.Eq(lastro.Out("fee"), 15)` },
          { label: ".NET", lang: "csharp", code: `var requires = L.And(L.Not(L.In("member")), L.Lt(L.In("subtotal"), 100));\nvar ensures = L.Eq(L.Out("fee"), 15);` },
          { label: "Notation", lang: "text", code: `when\n  not input.member\n  and input.subtotal < 100\nensures\n  output.fee = 15` },
          { label: "Prompts", lang: "text", code: `¬in.member ∧ (in.subtotal < 100) ⇒ out.fee = 15` },
        ]}
      />
      <P>
        Builders: <C>in</C>, <C>out</C>, <C>v</C> (a parameter), <C>c</C> (a constant), one per operator, <C>oneOf(a, …values)</C> for <C>in</C>, and{" "}
        <C>call(name, …args)</C>. Plain values are wrapped as constants.
      </P>

      <H2>Definitions</H2>
      <P>
        A model can name shared sub-expressions in <C>defs</C>, so clauses stay readable and the derivation reuses them. A definition can call itself when an integer
        argument or a list gets smaller in each call; evaluating one stops with an error at depth 64.
      </P>
      <Code
        lang="json"
        code={`"defs": {
  "named": {
    "params": [],
    "description": "the request names an account that exists and the database answered",
    "body": { "op": "and", "args": [
      { "op": "neq", "args": [{ "var": "in.sends" }, { "const": "neither" }] },
      { "var": "in.accountFound" },
      { "op": "neq", "args": [{ "var": "in.infra" }, { "const": "db-fails" }] }
    ]}
  }
}`}
      />

      <H2>Validation</H2>
      <P>
        <C>validateExpr(expr, model)</C> returns every problem it finds: unknown variables, unknown definitions, wrong arity, malformed nodes. The derivation's
        answer goes through it before a plan exists, so an LLM cannot smuggle in a variable the model does not have.
      </P>

      <H2>Translations</H2>
      <P>
        LSL is the only language proofs are written in. When a space is too large to enumerate, the engine translates the clause itself: to SMT-LIB for Z3 and
        cvc5, to Lean 4 for a proof by induction (<A to="concepts/verdicts">how it chooses</A>). <C>toSmtLib(model, clause)</C> gives you the SMT-LIB script, which
        asserts the negation of <C>requires ⇒ ensures</C>: <C>unsat</C> means the clause holds for every pair the domains allow.
      </P>
      <Code
        lang="text"
        title="toSmtLib(model, C1)"
        code={`(set-option :produce-models true)
(set-logic ALL)
(declare-const |in.member| Bool)
(declare-const |in.subtotal| Int)
(assert (and (>= |in.subtotal| 0) (<= |in.subtotal| 200)))
(declare-const |out.fee| Int)
(assert (or (= |out.fee| 0) (= |out.fee| 15)))
(assert (not (=> (>= |in.subtotal| 100) (= |out.fee| 0))))
(check-sat)
(get-value (|in.member| |in.subtotal| |out.fee|))
(exit)`}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Data model
// ---------------------------------------------------------------------------

export function RefDataModel() {
  return (
    <>
      <H1>Data model</H1>
      <Lead>
        Every artifact is versioned JSON with a <C>lastro</C> tag. The shapes are the same in every SDK: camelCase fields, kebab-case enum values.
      </Lead>

      <H2>Domain</H2>
      <Code
        lang="ts"
        code={`type Domain =
  | { type: "bool" }
  | { type: "enum"; values: (string | number)[] }
  | { type: "int"; min?: number; max?: number }
  | { type: "string"; examples?: string[] };`}
      />

      <H2>Model</H2>
      <Code
        lang="ts"
        code={`interface Model {
  name: string;
  inputs: Record<string, Domain>;
  outputs: Record<string, Domain>;
  defs?: Record<string, { params: string[]; body: Expr; description?: string }>;
}`}
      />

      <H2>IntentArtifact</H2>
      <Code
        lang="ts"
        code={`interface IntentArtifact {
  lastro: "intent-artifact/v0";
  prose: string;
  intents: Intent[];
  decisions: DecisionCard[];
  notPromised: string[];
  policy?: { requiredApprovals: number };
  hash?: string;                       // set by approve()
}

interface Intent {
  id: string;                          // "I1"
  statement: string;
  kind: "behavior" | "invariant" | "preserve" | "non-functional";
  provability: "formal" | "empirical" | "beyond-proof";
  beyondProofReason?: "external-code" | "world-facts" | "termination-timing" | "human-judgment" | "unstated";
  source: { quote: string; start: number; end: number };
  status: "proposed" | "approved" | "rejected" | "amended";
  reviewNote?: string;
  originalStatement?: string;          // kept when amended
  approvals?: string[];
  decisionId?: string;                 // the intent records the answer to this decision
}

interface DecisionCard {
  id: string;                          // "D1"
  intentIds: string[];
  question: string;
  options: { label: string; consequence: string }[];
  recommended: number;
  chosen?: number;
  origin: "extraction" | "consistency-check" | "verification";
}`}
      />

      <H2>ProofPlan</H2>
      <Code
        lang="ts"
        code={`interface ProofPlan {
  lastro: "proof-plan/v0";
  artifactHash: string;                // the approved intents it was derived from
  model: Model;
  clauses: { id: string; intentIds: string[]; description: string; requires?: Expr; ensures: Expr; assumes?: string[] }[];
  assumptions: { id: string; intentIds: string[]; piece: string; contract: string; youAccept: string; ifWrong: string; checkedBy: string[] }[];
  scenarios: { id: string; intentIds: string[]; given: string; when: string; then: string; input: Record<string, unknown>; expect: Expr }[];
  beyondProof: { intentId: string; reason: BeyondProofReason; note: string }[];
}`}
      />

      <H2>VerificationReport</H2>
      <Code
        lang="ts"
        code={`interface VerificationReport {
  lastro: "verification-report/v0";
  artifactHash: string;
  planHash: string;
  model: string;
  clauses: ClauseResult[];             // verdict, evidence, method, checked, counterexample?, mutants?, failureRateUpperBound95?
  scenarios: { scenarioId: string; status: "passed" | "failed"; output?: Env; error?: string }[];
  intents: IntentResult[];             // verdict, evidence[], clauses, assumptions, scenarios, confidence, notes
  assumptions: Assumption[];
  beyondProof: BeyondProofItem[];
  notPromised: string[];
  decisions: DecisionCard[];           // contradictions
  summary: Record<IntentVerdict, number>;
  ok: boolean;
}`}
      />
      <P>
        See <A to="concepts/verdicts">Proved, trusted, evidenced</A> for what each verdict means, and <A to="cli/workspace">the workspace</A> for where each
        object is stored.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

export function RefEngine() {
  return (
    <>
      <H1>The engine</H1>
      <Lead>
        <C>lastro-core</C> (<C>crates/lastro-core</C>), written in Rust, gives every verdict of every SDK and CLI. It does not trust the caller: it enumerates the
        declared input space itself and only says "proved" when it saw the code's answer on every point.
      </Lead>

      <H2>What it checks</H2>
      <Ul>
        <li>Coverage: the size of the input space, the inputs run, and what is missing.</li>
        <li>
          Per clause: violation (with a counterexample), vacuity, and output mutants. Code that throws or answers outside its domain violates the clause, with the
          input as the counterexample.
        </li>
        <li>A failure on an input the clause's if-part excludes is only noted, when that if-part reads nothing but inputs.</li>
        <li>State machines: every interleaving of their actors, with the shortest path to a violation.</li>
        <li>Consistency: clauses that cannot all hold together.</li>
        <li>A SHA-256 digest of the inputs and answers, so a receipt names exactly what was checked.</li>
      </Ul>
      <P>
        A run that does not cover the space yields <C>evidenced</C>, never <C>proved</C>.
      </P>

      <H2>The protocol</H2>
      <P>
        The engine never runs your code. It asks for what it needs, one JSON message at a time, and the SDK answers until the report comes:
      </P>
      <DataTable
        head={["Message", "Meaning"]}
        rows={[
          [<C>{'{ session, verify | machine | consistency }'}</C>, "opens a session: a plan, a state machine, or only the contradictions of a plan"],
          [<C>{'{ need: [input, …] }'}</C>, <>run the code on these; answer <C>{'{ session, rows: [{ input, output | error | setup }] }'}</C></>],
          [<C>{'{ solve: [{ tool, script }] }'}</C>, <>run a solver on these scripts; answer <C>{'{ session, solved: [what it printed] }'}</C></>],
          [<C>{'{ call, args }'}</C>, <>one function of the pipeline (<C>reviewProposal</C>, <C>hashOf</C>, <C>renderReceipt</C>, …), answered at once with <C>{'{ report }'}</C>. The SDKs' own functions are these calls</>],
          [<C>{'{ report }'}</C>, "the verdicts; the session is closed"],
          [<C>{'{ error }'}</C>, "the message was not understood, or the session does not exist"],
        ]}
      />

      <H2>As a process</H2>
      <Code
        lang="bash"
        code={`$ lastro engine     # one JSON message per line on stdin, one answer per line on stdout, until stdin closes`}
      />
      <P>
        A report, for the shipping example with its boundary bug:
      </P>
      <Code
        lang="json"
        code={`{
  "engine": "lastro-core 0.1.0",
  "coverage": { "space": 402, "rows": 402, "complete": true, "missing": 0, "failed": 0, "nondeterministic": 0 },
  "clauses": [
    { "clauseId": "C1", "verdict": "violated", "evidence": "formal", "method": "exhaustive", "checked": 202,
      "counterexample": { "input": { "member": false, "subtotal": 100 }, "output": { "fee": 15 } } },
    { "clauseId": "C2", "verdict": "proved", "evidence": "formal", "method": "exhaustive", "checked": 201,
      "mutants": { "killed": 1, "total": 2 } }, …
  ],
  "tableDigest": "sha256:8655d05f3ad696720f75e7c73eb72eb959b11d046200044b95d90ae1fa51f578", …
}`}
      />

      <H2>As WASM</H2>
      <P>
        The crate builds to <C>wasm32-unknown-unknown</C> with a raw ABI and no wasm-bindgen, so any host can load it:
      </P>
      <Ul>
        <li>
          <C>lastro_alloc(len) → ptr</C>, then write one UTF-8 message there;
        </li>
        <li>
          <C>lastro_handle(ptr, len) → u64</C>: the high 32 bits are the answer's pointer, the low 32 bits its length. Sessions stay open between calls;
        </li>
        <li>
          read the JSON answer, then <C>lastro_free(ptr, len)</C> both buffers.
        </li>
      </Ul>

      <H2>In the SDKs</H2>
      <DataTable
        head={["SDK", "Where it finds the engine"]}
        rows={[
          ["TypeScript", <><C>wasm/lastro_core.wasm</C> in the package (<C>$LASTRO_WASM</C> points at another), and the program for the platform in <C>engine/</C> (<C>$LASTRO_PROGRAM</C>). In a browser, call <C>loadEngine(bytes)</C> once.</>],
          [".NET", <><C>$LASTRO_PROGRAM</C>, else the program the package brings for the platform (<C>runtimes/</C>).</>],
          ["Go", <><C>$LASTRO_PROGRAM</C>, else the program released with this version of the SDK: the first use downloads it to <C>~/.lastro/program/</C> and checks its SHA-256.</>],
        ]}
      />
      <P>
        In a checkout of this repository, all of them also look in <C>target/release</C> and <C>target/debug</C>. Lastro ships the program for Windows (x64), Linux
        (x64, arm64) and macOS (x64, arm64); on another platform the error names it. Without the engine nothing is proved: <C>prove</C> and <C>regress</C> stop.
      </P>
    </>
  );
}
