import { A, C, Callout, Code, CodeTabs, DataTable, H1, H2, H3, Lead, P, Ul } from "@/components/doc";
import libraryTs from "../../examples/shipping/library.ts?raw";
import goLibrary from "../../examples/shipping/go-library/main.go?raw";
import goLines from "../../examples/shipping/go/main.go?raw";
import dotnetProgram from "../../examples/shipping/dotnet/Program.cs?raw";

const SAME_RESULT = (
  <P>
    Run against the <A to="quickstart">quickstart</A>'s answers, it produces the same intent hash (<C>sha256:c23c5326…</C>), plan hash (
    <C>sha256:e68a4212…</C>) and receipt as the CLI and the other SDKs.
  </P>
);

// ---------------------------------------------------------------------------
// TypeScript
// ---------------------------------------------------------------------------

const ASK = `import type { AskJson } from "lastro";

// Any model, any provider: return one JSON value matching request.schema.
const ask: AskJson = async ({ step, system, user, schema }) => {
  const reply = await myModel.complete({ system, user, jsonSchema: schema });
  return JSON.parse(reply.text);
};`;

const OFFLINE = `import { createArtifact, review, approve, validatePlan, verify, renderReceipt } from "lastro";

const artifact = approve(
  review(createArtifact(prose, drafts, decisions, notPromised), "ana").approveAll().answer("D1", 0).done(),
);
const plan = myPlan(artifact);                    // a ProofPlan you wrote, or StaticDeriver
const uncovered = validatePlan(artifact, plan);   // throws PlanError on invalid plans; returns uncovered intents
const report = await verify(artifact, plan, { subject: decide });
console.log(renderReceipt(report, plan));`;

export function SdkTypeScript() {
  return (
    <>
      <H1>TypeScript SDK</H1>
      <Lead>
        The <C>lastro</C> package (<C>sdks/typescript</C>): <C>createLastro</C> and the building blocks underneath, the <C>lastro</C> CLI, workspaces on disk at{" "}
        <C>lastro/workspace</C> and a Claude transport at <C>lastro/claude</C>. It is a thin layer: everything but running your code and calling your AI is{" "}
        <A to="reference/engine">the engine</A>'s, in Rust.
      </Lead>
      <Code lang="bash" code={`$ npm install /path/to/lastro/sdks/typescript\n$ npm install @anthropic-ai/sdk   # only for lastro/claude`} />

      <H2>The whole pipeline</H2>
      <Code lang="ts" title="apps/docs/examples/shipping/library.ts" code={libraryTs} />
      {SAME_RESULT}

      <H2>createLastro options</H2>
      <DataTable
        head={["Option", "Type", "Meaning"]}
        rows={[
          [<C>model</C>, <C>Model</C>, <>The vocabulary of the proofs (required). See <A to="concepts/spec">Model and formal spec</A>.</>],
          [<C>ask</C>, <C>AskJson</C>, "One LLM transport for both AI steps."],
          [<C>extractor</C>, <C>IntentExtractor</C>, <>Replaces the extraction step (for example <C>StaticExtractor</C> in tests).</>],
          [<C>deriver</C>, <C>ProofDeriver</C>, <>Replaces the derivation step (<C>StaticDeriver</C>).</>],
          [<C>requiredApprovals</C>, <C>number</C>, "Distinct reviewers per intent. Default 1."],
          [<C>verify</C>, <C>VerifyOptions</C>, <><C>exhaustiveLimit</C> (100,000), <C>samples</C> (2,000), <C>seed</C> (42), <C>mutation</C>, <C>consistencyLimit</C> (4,096), <C>cases</C> and <C>onlyCases</C> (<A to="sdks/tests">your test cases</A>).</>],
        ]}
      />

      <H2>Methods</H2>
      <DataTable
        head={["Method", "Returns", "AI?"]}
        rows={[
          [<C>plan(prose, previous?)</C>, <C>Promise&lt;IntentArtifact&gt;</C>, "yes"],
          [<C>review(artifact, reviewer)</C>, <><C>Review</C>: chain actions, then <C>done()</C></>, "no"],
          [<C>pending(artifact)</C>, <C>string[]</C>, "no"],
          [<C>spec(artifact)</C>, <C>Promise&lt;Spec&gt;</C>, "yes"],
          [<C>returnDecisions(spec)</C>, <C>IntentArtifact</C>, "no"],
          [<C>prove(spec, subject, {"{ traces? }"})</C>, <C>Promise&lt;Proof&gt;</C>, "no"],
          [<C>gapReview(spec, source)</C>, <><C>Promise&lt;Gap[]&gt;</C>: what the proofs cannot see. Evidence for humans, never proof.</>, "yes"],
        ]}
      />

      <H2>The subject</H2>
      <P>
        The code under proof is a function from the model's inputs to its outputs, sync or async: <C>{"(input: Env) => Env | Promise<Env>"}</C>. It should be the
        decision core of your feature, with effects behind the inputs (did the database find the row?) and the outputs (which status, which role).
      </P>

      <H2>LLM transports</H2>
      <H3>Claude</H3>
      <Code
        lang="ts"
        code={`import { claudeAsk } from "lastro/claude";

const ask = claudeAsk();                                   // ANTHROPIC_API_KEY, default model claude-opus-5-5
const tuned = claudeAsk({ model: "claude-opus-5-5", effort: "high", client: new Anthropic({ maxRetries: 4 }) });`}
      />
      <H3>Your own</H3>
      <P>
        <C>AskJson</C> is the whole contract: a request with <C>step</C>, <C>system</C>, <C>user</C> and <C>schema</C>, and one JSON value back. The CLI's handoff is
        just another <C>AskJson</C>.
      </P>
      <Code lang="ts" code={ASK} />

      <H2>Building blocks</H2>
      <P>
        Everything <C>createLastro</C> does is exported, for tools that need a single step: artifacts (<C>createArtifact</C>, <C>review</C>, <C>approve</C>,{" "}
        <C>reopen</C>, <C>isApproved</C>, <C>carryReview</C>, <C>raiseDecisions</C>, <C>hashOf</C>), plans (<C>validatePlan</C>, <C>checkPlan</C>), the engine (
        <C>verify</C>, <C>explainRun</C>, <C>checkConsistency</C>), LSL (<C>L</C>, <C>evaluate</C>, <C>show</C>, <C>toSmtLib</C>), domains (<C>D</C>,{" "}
        <C>enumerateSpace</C>), what each AI step is told (<C>instructions(step)</C>), <C>renderReceipt</C> and <C>loadEngine</C>, which a browser calls once with the
        engine's WASM before proving (Node reads it from the package).
      </P>
      <Callout kind="note" title="Entry points that are gone">
        <C>lastro/reviewer</C>, <C>lastro/ui</C>, <C>lastro/scan</C>, <C>lastro/drive</C> and <C>lastro/solver</C> no longer exist: what they did is in the program.
        What an application needs of them is in <C>lastro/workspace</C>.
      </Callout>
      <P>
        Proofs that cannot run on a machine: a subject or a driver throws <C>new SetupError(message)</C> and every proof it backs ends <C>not-run</C> with the
        note <C>setup: message</C>, never <C>violated</C>. A run lists them in <C>notRun</C>. <C>waiveNotRun(proposal, proof, by, reason)</C> records a
        reviewer's waiver of a regression that did not run (see <A to="cli/overview">waive</A>), <C>waivableOf(proposal)</C> lists the ones that can be waived,
        and <C>blockingOf(proposal)</C> the failures that still block <C>applyProposal</C>. The .NET SDK has <C>SetupError</C> and{" "}
        <C>Proposals.WaiveNotRun</C>; the Go SDK returns a <C>*lastro.SetupError</C> (wrapped or not) and has <C>lastro.WaiveNotRun</C>.
      </P>
      <P>
        The project's language (<C>language</C> in <C>.lastro.yaml</C>, see <A to="cli/overview">config language</A>): <C>resolveLanguage(tag)</C> gives{" "}
        <C>{`{ language, texts, ai, warning? }`}</C> (Lastro's texts fall back to <C>en-US</C> for a language it does not ship, the AI steps keep the tag),{" "}
        <C>languageAsk(ask, tag)</C> wraps an <C>AskJson</C> so every AI step writes in it (en-US prompts stay byte for byte), and <C>localizeMessage</C> /{" "}
        <C>localizeBody</C> translate the CLI's messages. A workspace exposes <C>language()</C> and <C>setLanguage(tag)</C>. <C>SHIPPED_LANGUAGES</C> lists{" "}
        <C>en-US</C> and <C>pt-BR</C>.
      </P>
      <Code lang="ts" title="the pipeline without an LLM" code={OFFLINE} />
      <P>
        <C>sdks/typescript/examples/login</C> does exactly this for a store login with six planted bugs: <C>npm run example -w lastro -- refuse-everyone</C>.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Go
// ---------------------------------------------------------------------------

export function SdkGo() {
  return (
    <>
      <H1>Go SDK</H1>
      <Lead>
        The Go side of Lastro (<C>sdks/go</C>), over the same engine and with the same data model, hashes and <C>.lastro/</C> workspace, plus the <C>lastro-go</C> CLI. Its subjects
        can be programs in any language.
      </Lead>
      <Code lang="bash" code={`$ go get github.com/iurykrieger/lastro/sdks/go`} />

      <H2>The whole pipeline</H2>
      <Code lang="go" title="apps/docs/examples/shipping/go-library/main.go" code={goLibrary} />
      {SAME_RESULT}
      <Callout kind="note" title="The engine is a program">
        The SDK starts the <C>lastro</C> program once and keeps it open (<A to="reference/engine">where it finds it</A>). Without it every call that needs it stops
        with <C>ErrEngineMissing</C>, or panics when the function returns no error.
      </Callout>

      <H2>Options</H2>
      <DataTable
        head={["Field", "Meaning"]}
        rows={[
          [<C>Model</C>, "The vocabulary of the proofs: Fields keep their declared order."],
          [<C>Ask</C>, <><C>lastro.AskJSON</C>: <C>claude.Ask(claude.Options{"{}"})</C> or your own.</>],
          [<><C>Extractor</C>, <C>Deriver</C></>, <>Replace a single AI step (<C>ExtractorFunc</C>, <C>DeriverFunc</C>).</>],
          [<C>RequiredApprovals</C>, "Distinct reviewers per intent. Default 1."],
          [<C>Verify</C>, "Sampling and limits, as in the TypeScript SDK."],
        ]}
      />
      <P>
        Methods mirror the TypeScript SDK and take a <C>context.Context</C> where an LLM or the engine runs: <C>Plan</C>, <C>Review</C>, <C>Pending</C>,{" "}
        <C>Spec</C>, <C>ReturnDecisions</C>, <C>Prove</C>, <C>GapReview</C>. <C>Review(…).Done()</C> returns the artifact and the first error of the chain.
      </P>

      <H2>Subjects in any language</H2>
      <P>
        A subject is any <C>func(lastro.Env) (lastro.Env, error)</C>. Values arrive as JSON decodes them: numbers are <C>float64</C>. Two more ways to get one:
      </P>
      <Ul>
        <li>
          <C>lastro.ProcessSubject(ctx, name, args...)</C> starts a program once and speaks JSON lines with it: one input object per line on stdin, one output
          object per line on stdout. Python, Rust, a shell script: anything that can read a line.
        </li>
        <li>
          <C>lastro.TableSubject(rows)</C> answers from a recorded input/output table, for example one produced by another tool.
        </li>
      </Ul>
      <Code lang="go" title="apps/docs/examples/shipping/go/main.go (a JSON-lines program)" code={goLines} />
      <Code
        lang="bash"
        code={`$ go build -o shipping ./go
$ lastro-go prove --cmd ./shipping     # continues the workspace the TypeScript CLI started`}
      />

      <H2>The lastro-go CLI</H2>
      <P>
        The same program as the other packages install. To prove Go code, a <C>main</C> package gives it the functions:
      </P>
      <Code lang="go" title="cmd/proofs/main.go" code={`func main() {
	lastro.Serve(map[string]lastro.Subject{"Shipping": shipping})
}`} />
      <P>
        Then the subject's <C>module</C> is that package and its <C>export</C> the name: <C>lastro-go prove P-shipping-fee ./cmd/proofs --export Shipping</C>. See{" "}
        <A to="cli/overview">Commands</A>.
       The project's language works as in TypeScript: <C>ResolveLanguage</C>, <C>LanguageAsk</C>, <C>LocalizeMessage</C>, and <C>lastro-go config language [&lt;tag&gt;]</C>.
      </P>
      <Code lang="bash" code={`$ go install github.com/iurykrieger/lastro/sdks/go/cmd/lastro-go@latest`} />
    </>
  );
}

// ---------------------------------------------------------------------------
// .NET
// ---------------------------------------------------------------------------

export function SdkDotnet() {
  return (
    <>
      <H1>.NET SDK</H1>
      <Lead>
        The .NET side of Lastro (<C>sdks/dotnet</C>), over the same engine: <C>Lastro</C> (no dependencies beyond .NET 8), <C>Lastro.Claude</C> (over the official
        Anthropic C# SDK) and <C>Lastro.Cli</C>, the <C>lastro</C> .NET tool.
      </Lead>
      <Code lang="bash" code={`$ dotnet pack sdks/dotnet -o ./nupkg\n$ dotnet add package Lastro --source ./nupkg\n$ dotnet add package Lastro.Claude --source ./nupkg`} />

      <H2>The whole pipeline</H2>
      <Code lang="csharp" title="apps/docs/examples/shipping/dotnet/Program.cs" code={dotnetProgram} />
      {SAME_RESULT}

      <H2>LastroClient</H2>
      <DataTable
        head={["Member", "Meaning"]}
        rows={[
          [<C>LastroOptions</C>, <><C>Model</C> (required), <C>Ask</C>, <C>Extractor</C>, <C>Deriver</C>, <C>RequiredApprovals</C> (default 1), <C>Verify</C></>],
          [<C>PlanAsync(prose, previous?)</C>, "Extract intents; carries a previous review over."],
          [<><C>Review(a, reviewer)</C> … <C>Done()</C></>, <><C>Approve</C>, <C>ApproveAll</C>, <C>Amend</C>, <C>Reject</C>, <C>Answer</C>, <C>Add</C>, <C>NotPromised</C></>],
          [<C>Pending(a)</C>, "What still blocks the spec."],
          [<C>SpecAsync(a)</C>, "Approve, derive, validate, check consistency."],
          [<C>ReturnDecisions(spec)</C>, "Contradictions back to the team."],
          [<C>ProveAsync(spec, subject, traces?)</C>, <>A <C>Subject</C> or a <C>{"Func<Env, Env>"}</C>.</>],
          [<C>GapReviewAsync(spec, source)</C>, "What the proofs cannot see. Evidence, never proof."],
        ]}
      />

      <H2>Values</H2>
      <P>
        <C>Env</C> is a dictionary of <C>Value</C>. Read with <C>AsBool</C>, <C>AsLong</C>, <C>AsInt</C>, <C>AsNumber</C> and <C>AsString</C>; write with plain
        literals, which convert implicitly: <C>{`new Env { ["fee"] = 0 }`}</C>. <C>Env.From</C> and <C>ToObjects()</C> convert from and to CLR dictionaries.
      </P>

      <H2>The lastro .NET tool</H2>
      <P>
        The same program as the other packages install. <C>prove</C> loads a public static method from an assembly: it takes one argument (<C>Lastro.Env</C> or a
        dictionary of string to object, where integers arrive as <C>long</C>) and returns the same kinds, optionally as a <C>Task</C>. The assembly does not need
        to reference Lastro. <C>init --subject Shop.dll#Shop.Shipping.Fee</C>
        records the subject so <C>prove</C> and <C>regress</C> need no arguments.
       The project's language works as in TypeScript: <C>Languages.Resolve</C>, <C>Languages.Ask</C>, <C>Languages.Localize</C>, and <C>config language [&lt;tag&gt;]</C>.
      </P>
      <Code
        lang="bash"
        code={`$ dotnet tool install --global --add-source ./nupkg Lastro.Cli
$ lastro prove P-shipping-fee ./bin/Release/net8.0/Shop.dll --export Shop.Shipping.Fee`}
      />
      <P>
        Proposals, intents, proofs and features are in <C>Proposals</C> (<C>FromExtraction</C>, <C>Review</C>, <C>Approve</C>, <C>DeriveAsync</C>,{" "}
        <C>ProveAsync</C>, <C>Apply</C>, <C>RegressAsync</C>, <C>CorrectProblem</C>) and their summary in <C>Summaries</C> (<C>Render</C>). The building blocks are public too: <C>Artifacts</C>, <C>Plans</C>,{" "}
        <C>Engine</C>, <C>Lsl</C> and <C>L</C>, <C>D</C> and <C>Domains</C>, <C>Receipt</C>, <C>LlmPrompts</C> and <C>EngineProcess</C>. The engine is
        the <C>lastro</C> program the package brings; <C>EngineProcess.Locate()</C> says where it is, and without it every call stops with an{" "}
        <C>EngineException</C>.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Interop
// ---------------------------------------------------------------------------

export function SdkInterop() {
  return (
    <>
      <H1>Interoperability</H1>
      <Lead>Three SDKs, one format. Pick the language of your service; the review, the hashes and the verdicts do not change.</Lead>
      <DataTable
        head={["What is shared", "How it is kept equal"]}
        rows={[
          ["Wire format: camelCase JSON, kebab-case enums", "One program reads and writes the .lastro/ files, and each SDK's types keep all they hold."],
          ["Canonical JSON and SHA-256 hashes", "Computed once, in Rust: an artifact approved by one SDK is intact for the others."],
          ["Verdicts, seeded sampling", "Every SDK asks the same engine, lastro-core: WASM in TypeScript, the lastro program in Go and .NET."],
          ["Receipts and summaries", "Written by the engine; tests compare what each SDK shows byte by byte."],
          ["Prompts and JSON Schemas", "Text files in the engine, the only copy."],
        ]}
      />

      <H2>The tests that compare them</H2>
      <DataTable
        head={["Test", "Checks"]}
        rows={[
          [<C>crates/lastro-core/tests/engine.rs</C>, "the engine's verdicts, through the protocol every SDK speaks"],
          [<C>sdks/go/crosscheck_test.go</C>, "identical reports and hashes with the TypeScript SDK"],
          [<><C>pieces.fixture.json</C>, in the three SDKs' tests</>, "proposals, review, derivation, hashes, receipts, configuration, notation and instructions come out the same"],
          [<C>sdks/go/cmd/lastro-go/main_test.go</C>, "lastro-go and lastro share a workspace"],
          [<C>sdks/dotnet/tests/Lastro.Tests/InteropTests.cs</C>, "hashes, verdicts, receipts, prompts and handoff ids match the TypeScript SDK"],
          [<C>apps/docs/test/walkthrough.test.mjs</C>, "the quickstart in these docs runs as shown"],
        ]}
      />

      <H2>Running them</H2>
      <Code
        lang="bash"
        code={`$ cargo test -p lastro-core && cargo build --release -p lastro-core
$ npm run wasm && npm test -w lastro
$ (cd sdks/go && go test ./...)
$ npx tsc -p sdks/typescript && dotnet test sdks/dotnet`}
      />
      <Callout kind="note" title="Changing semantics">
        A verdict, a prompt, a schema or a command changes in one place, the engine. A new field in the data model also needs its place in the types of each SDK. In CI, <C>LASTRO_REQUIRE_CROSSCHECK=1</C> turns a skipped .NET comparison into a failure.
      </Callout>
    </>
  );
}

// ---------------------------------------------------------------------------
// Proofs in your own tests
// ---------------------------------------------------------------------------

const CHECK_TS = `import { test } from "node:test";          // or Jest, Vitest, Mocha…
import { checkProof } from "lastro/workspace";
import { shipping } from "../src/shipping.js";

test("shipping keeps its proofs", () => checkProof("F-charge-shipping", shipping));

test("the cases we already had, first", () =>
  checkProof("P-free-from-100.F-charge-shipping", shipping, { cases: [{ member: false, subtotal: 100 }] }));`;
const CHECK_GO = `func TestShippingKeepsItsProofs(t *testing.T) {
	_, err := lastro.CheckProof(t.Context(), "F-charge-shipping", shipping, "", lastro.VerifyOptions{
		Cases: []lastro.Env{{"member": false, "subtotal": 100}},
	})
	if err != nil {
		t.Fatal(err) // a *lastro.ProofError, with the counterexample
	}
}`;
const CHECK_CS = `[Fact]
public Task ShippingKeepsItsProofs() =>
    Proposals.CheckProofAsync("F-charge-shipping", Shipping, new VerifyOptions
    {
        Cases = [new Env { ["member"] = false, ["subtotal"] = 100 }],
    });`;

export function SdkTests() {
  return (
    <>
      <H1>Proofs in your tests</H1>
      <Lead>
        A proof the team approved also runs inside your application's tests, in the framework you already use, and the cases you already have can be inputs of the
        proofs.
      </Lead>

      <H2>Check a proof in a test</H2>
      <P>
        Give the id of a proof, or of a feature for all its proofs, and the function to check. The SDK reads the proof and its model from the workspace of the
        nearest folder above with a <C>.lastro.yaml</C>. No file of the workspace changes.
      </P>
      <CodeTabs
        variants={[
          { label: "TypeScript", lang: "ts", code: CHECK_TS },
          { label: "Go", lang: "go", code: CHECK_GO },
          { label: ".NET", lang: "csharp", code: CHECK_CS },
        ]}
      />
      <P>
        The test passes only when every proof is proved or evidenced. Otherwise it fails with the reason: the counterexample of a violated proof, what is missing of one
        that could not run, or the id that is not in the workspace.
      </P>
      <Code
        lang="text"
        title="a failing test"
        code={`P-free-from-100.F-charge-shipping is violated
  counterexample: for {"member":false,"subtotal":100} the code returned {"fee":15}`}
      />

      <H2>Your test cases as inputs</H2>
      <Ul>
        <li>
          <C>cases</C>: in a space small enough to enumerate they change nothing, since every input is checked. In a larger one they are checked before the samples, and
          the report says how many there were.
        </li>
        <li>
          <C>onlyCases</C>: checks your cases and nothing else. The result is evidenced, never proved.
        </li>
        <li>
          A case that does not fit the model is refused, and the error says which one and why: <C>test case 2 does not fit the model shipping_fee: subtotal is outside
          its domain</C>.
        </li>
      </Ul>
      <P>
        For <C>lastro prove</C> and <C>lastro regress</C>, the subject names a JSON file with the list of inputs:
      </P>
      <Code
        lang="json"
        title="docs/subjects/S-shipping.json"
        code={`{
  "name": "shipping",
  "module": "./dist/shipping.js",
  "export": "shippingFee",
  "cases": "./test/shipping-cases.json",
  "onlyCases": false
}`}
      />
      <P>State machines have no test cases: their inputs are the states the machine reaches.</P>
    </>
  );
}
