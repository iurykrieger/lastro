import { ArrowRight, CheckCircle2, FileText, ListChecks, ShieldCheck, Sigma } from "lucide-react";
import { A, C, Callout, Code, CodeTabs, DataTable, H1, H2, Lead, Ol, P, Step, Steps, Ul } from "@/components/doc";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@lastro/ui/components/ui/card";
import { href } from "@/lib/router";
import { Pipeline } from "@/components/Pipeline";
import prose from "../../examples/shipping/prose.md?raw";
import model from "../../examples/shipping/model.json?raw";
import buggy from "../../examples/shipping/shipping-buggy.mjs?raw";
import proposeAnswer from "../../examples/shipping/answers/propose.json?raw";
import { SUMMARY, OUT, PROOF, FEATURE } from "@/content/outputs";

// ---------------------------------------------------------------------------
// Introduction
// ---------------------------------------------------------------------------

const CARDS = [
  { icon: ListChecks, title: "Quickstart", body: "Prove a real function from a paragraph of prose with the CLI.", to: "quickstart" },
  { icon: Sigma, title: "Concepts", body: "Intents, review policy, decisions, the formal spec and what each verdict means.", to: "concepts/pipeline" },
  { icon: FileText, title: "CLI", body: "Nine commands, JSON out, state in .lastro/, usable from any agent harness.", to: "cli/overview" },
  { icon: ShieldCheck, title: "SDKs", body: "TypeScript, Go and .NET: one data model, the same hashes and verdicts.", to: "sdks/typescript" },
];

export function Introduction() {
  return (
    <>
      <H1>Lastro</H1>
      <Lead>
        Lastro gives a plan written in prose a deterministic backing: intents a person reviewed, proof obligations derived from them, and a reproducible check of
        those obligations against what the code actually does.
      </Lead>
      <div className="mt-6 flex flex-wrap gap-1.5">
        <Badge variant="proved">Proved</Badge>
        <Badge variant="trusted">Proved under assumptions</Badge>
        <Badge variant="evidence">Evidenced</Badge>
        <Badge variant="fail">Violated</Badge>
        <Badge variant="beyond">Beyond proof</Badge>
      </div>
      <P>
        <em>Lastro</em> is Portuguese for "backing", as in the reserves behind a currency. It follows GitHub Next's{" "}
        <A to="https://githubnext.com/projects/pdd-kit/">PDD Kit</A> (Proof Driven Development): review moves up from code to intent, and every result says plainly
        whether it is proved, proved under trusted assumptions, evidenced to a stated confidence, or beyond proof.
      </P>

      <Pipeline />

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {CARDS.map((c) => (
          <a key={c.to} href={href(c.to)} className="group">
            <Card className="h-full transition-colors group-hover:border-brass/60">
              <CardHeader className="p-5">
                <c.icon className="mb-2 h-5 w-5 text-brass" />
                <CardTitle className="flex items-center gap-1 text-base">
                  {c.title} <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                </CardTitle>
                <CardDescription>{c.body}</CardDescription>
              </CardHeader>
            </Card>
          </a>
        ))}
      </div>
      <Callout kind="tip" title="Try it without installing anything">
        The <A to="examples/overview">examples</A> run the real SDK and engine in your browser: fix a bug until the proof passes, plant one in a login,
        or review the intents yourself and watch which code passes.
      </Callout>

      <H2>What Lastro does</H2>
      <P>
        Your application is a list of <A to="concepts/proposals">features</A>, each described as the code implements it and guarded by the proofs earlier
        changes left behind. Every change starts as a proposal.
      </P>
      <Ol>
        <li>
          <strong>Propose.</strong> An LLM reads your prose against the features and writes <A to="concepts/intents">intents</A>: each one adds, changes or removes
          one feature, anchored to the words it came from, and lists the existing proofs it replaces on purpose. Ambiguities come back as{" "}
          <A to="concepts/decisions">decision cards</A>, never as silent guesses.
        </li>
        <li>
          <strong>Review.</strong> People approve, amend or reject each intent, like the comments of a pull request. Your team's{" "}
          <A to="concepts/review">policy</A> sets how many approvals an intent needs. The reviewed proposal is approved under a SHA-256 hash, bound to the features
          it was read against.
        </li>
        <li>
          <strong>Derive.</strong> An LLM derives <A to="concepts/spec">proofs</A> from the approved intents, in LSL (a JSON AST that is never evaluated as code).
          Lastro validates them and checks them for contradictions, which go back to the team as decisions.
        </li>
        <li>
          <strong>Prove.</strong> Lastro checks the proposal's proofs and every feature's proofs against your code, deterministically, in two independent engines
          (TypeScript and Rust), and writes a <A to="concepts/receipts">summary</A>. Failures and regressions come with counterexamples, as a brief for whoever
          writes the code.
        </li>
        <li>
          <strong>Apply.</strong> When every proof passes, the proofs join their features as regression tests and the features take their new descriptions.
        </li>
      </Ol>

      <H2>What Lastro is not</H2>
      <Ul>
        <li>
          <strong>Not a code generator.</strong> Lastro's only AI steps are extracting intents and deriving proofs. Any coding agent (Claude Code, Codex, …) or a person
          writes the implementation, and Lastro judges it.
        </li>
        <li>
          <strong>Not tied to a harness or a CI.</strong> It is a library (<C>createLastro</C>) and a CLI that prints JSON. Use it in a script, a CI job, an app or any
          agent plugin. The CLI can even hand its AI steps to the calling agent's own model.
        </li>
        <li>
          <strong>Not a test runner that calls samples "proof".</strong> "Proved" means checked for every input of a finite declared domain. Anything sampled is
          "evidenced", with the confidence it actually earned.
        </li>
      </Ul>

      <H2>Where to go next</H2>
      <P>
        New here? Do the <A to="quickstart">quickstart</A>: about ten minutes, no API key needed. Then read <A to="concepts/verdicts">Proved, trusted, evidenced</A>{" "}
        before you trust a green check.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Installation
// ---------------------------------------------------------------------------

export function Installation() {
  return (
    <>
      <H1>Installation</H1>
      <Lead>Lastro is at v0 and not on a package registry yet. Build what you need from the repository. The packages built for a release bring the engine ready, so whoever uses one needs no Rust.</Lead>

      <H2>Prerequisites</H2>
      <DataTable
        head={["You want", "You need"]}
        rows={[
          ["The TypeScript SDK and the lastro CLI", "Node 20+ (CI uses 22)"],
          ["To build the engine from this repository", <>Rust stable with the <C>wasm32-unknown-unknown</C> target</>],
          ["Z3, cvc5 and Lean 4", <>nothing: <C>lastro init</C> installs them once per machine in <C>~/.lastro/tools</C> (about 760 MB), outside your repository</>],
          ["The Go SDK and lastro-go", "Go 1.25"],
          [".NET SDK and the lastro .NET tool", ".NET 8 SDK"],
        ]}
      />

      <H2>Clone and build</H2>
      <Code
        lang="bash"
        code={`$ git clone https://github.com/iurykrieger/lastro.git
$ cd lastro
$ rustup target add wasm32-unknown-unknown
$ npm install
$ npm test     # Rust tests, the engine as WASM, then the SDK tests`}
      />
      <P>
        <C>npm test</C> builds <C>sdks/typescript/wasm/lastro_core.wasm</C>. The TypeScript SDK loads it to run any proof. The CLI is a program
        of its own: build it with <C>cargo build --release -p lastro-core</C>, and the review app it serves with <C>npm run build:ui</C>.
      </P>

      <H2>Per SDK</H2>
      <CodeTabs
        variants={[
          {
            label: "TypeScript",
            lang: "bash",
            title: "TypeScript SDK + lastro CLI",
            code: `$ cargo build --release -p lastro-core
$ npm run build:ui                 # sdks/typescript/dist, and the review app
$ npm link -w lastro               # puts \`lastro\` on your PATH
$ lastro                           # prints usage

# in your project
$ npm install /path/to/lastro/sdks/typescript
$ npm install @anthropic-ai/sdk    # optional: only for the Claude transport`,
          },
          {
            label: "Go",
            lang: "bash",
            title: "Go SDK + lastro-go",
            code: `$ go get github.com/iurykrieger/lastro/sdks/go
$ go install github.com/iurykrieger/lastro/sdks/go/cmd/lastro-go@latest

# until a release is pinned, build the engine here and point at it
$ cargo build --release -p lastro-core
$ export LASTRO_PROGRAM=$PWD/target/release/lastro`,
          },
          {
            label: ".NET",
            lang: "bash",
            title: ".NET SDK + lastro tool",
            code: `$ dotnet pack sdks/dotnet -o ./nupkg
$ dotnet tool install --global --add-source ./nupkg Lastro.Cli   # the \`lastro\` command
$ dotnet add package Lastro --source ./nupkg
$ dotnet add package Lastro.Claude --source ./nupkg              # optional: the Claude transport

# until a package with the engine is released, build it here and point at it
$ cargo build --release -p lastro-core
$ export LASTRO_PROGRAM=$PWD/target/release/lastro`,
          },
        ]}
      />

      <Callout kind="note" title="One CLI, three packages">
        The npm and .NET packages install <C>lastro</C> and the Go one <C>lastro-go</C>. They start the same program, so they share a workspace, the commands and the
        output; see <A to="sdks/interop">Interoperability</A>.
      </Callout>

      <H2>The AI steps</H2>
      <P>
        Extracting intents and deriving proofs need an LLM. You have two options, and neither needs a plugin for a specific agent:
      </P>
      <Ul>
        <li>
          Set <C>ANTHROPIC_API_KEY</C> and the SDKs call Claude through the Anthropic SDK for your language.
        </li>
        <li>
          Use the CLI's <A to="cli/llm">LLM handoff</A>: it writes each request to a file and the calling agent answers with its own model.
        </li>
      </Ul>
      <P>
        Everything after the derivation (proving, the summary, feedback, apply) is deterministic and never calls a model.
      </P>

      <H2>Try the sandbox</H2>
      <P>
        <C>npm run sandbox</C> opens an interactive sandbox on <C>http://localhost:5173</C>: a store login with its prose, intents, code and live proofs in both
        engines. Plant a bug and watch the clause that catches it fail.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Quickstart
// ---------------------------------------------------------------------------

export function Quickstart() {
  return (
    <>
      <H1>Quickstart</H1>
      <Lead>
        Take a shipping rule written in prose, turn it into a proposal with reviewed intents, derive its proofs, prove a function against them, and apply it.
        Everything below is real output of the TypeScript CLI.
      </Lead>
      <Callout kind="tip" title="No API key needed">
        This walkthrough uses <C>--llm handoff</C>: the CLI writes each AI request to a file and you (or your agent) answer it. The answers are in{" "}
        <C>apps/docs/examples/shipping/answers</C>, and a test runs this exact walkthrough in CI so the outputs here stay true.
      </Callout>

      <Steps>
        <Step title="Write the prose and the model">
          <P>The prose is the rule as the team wrote it:</P>
          <Code lang="markdown" title="prose.md" code={prose} />
          <P>
            The model is the vocabulary of the proofs: the inputs the code decides on and the outputs it returns, each with a domain. Here the input space has 201
            × 2 = 402 points, small enough to check every one.
          </P>
          <Code lang="json" title="model.json" code={model} />
        </Step>

        <Step title="Start a workspace">
          <Code lang="bash" code={`$ lastro init --model model.json`} />
          <Code lang="json" title="stdout · exit 0" code={OUT.init} />
          <P>
            <C>--approvals 2</C> would require two distinct reviewers per intent, and <C>--submitter-cannot-approve</C> would keep whoever wrote the prose from
            approving it. The default policy is one approval, and the submitter counts.
          </P>
        </Step>

        <Step title="Propose the change">
          <Code lang="bash" code={`$ lastro propose prose.md --as ana`} />
          <P>
            Without <C>ANTHROPIC_API_KEY</C>, the CLI hands the step to you and exits with code 3:
          </P>
          <Code lang="json" title="stdout · exit 3" code={OUT.proposeNeedsLlm} />
          <P>
            The request file holds the system prompt, the prose with the current features (none yet) and a JSON Schema. An agent answers it with its own model
            and writes the answer to the path given. Ours adds one feature through four intents, and asks one question the prose leaves open:
          </P>
          <Code lang="json" title=".lastro/llm/extract-….answer.json" code={proposeAnswer} />
          <P>Run the same command again. The proposal is <C>P-shipping-fee</C>, named by the slug of the answer: its text goes to <C>docs/proposals/P-shipping-fee.md</C>, and the proposal itself, with its review, to <C>.lastro/proposals/</C>:</P>
          <Code lang="bash" code={`$ lastro propose prose.md --as ana`} />
          <Code lang="json" title="stdout · exit 1 (review pending)" code={OUT.proposed} />
        </Step>

        <Step title="Review">
          <P>Answer the decision and approve the intents. Each command signs with the reviewer's name; once nothing is pending, the proposal is approved.</P>
          <Code
            lang="bash"
            code={`$ lastro review P-shipping-fee --as ana answer D1 1      # "After discounts"
$ lastro review P-shipping-fee --as ana approve-all`}
          />
          <Code lang="json" title="stdout · exit 0" code={OUT.reviewed} />
        </Step>

        <Step title="Derive the proofs">
          <Code lang="bash" code={`$ lastro derive P-shipping-fee`} />
          <P>
            This is the second AI step, so it exits 3 with a <C>derive</C> request. Once answered, the CLI validates the proofs (only approved intents, only model
            variables, every intent covered) and checks them for contradictions:
          </P>
          <Code lang="json" title="stdout · exit 0" code={OUT.derived} />
        </Step>

        <Step title="Prove the code">
          <P>Someone (a coding agent, or you) wrote this implementation. It has an off-by-one:</P>
          <Code lang="js" title="shipping-buggy.mjs" code={buggy} />
          <Code lang="bash" code={`$ lastro prove P-shipping-fee ./shipping-buggy.mjs`} />
          <Code lang="json" title="stdout · exit 1" code={OUT.notProved} />
          <P>
            Lastro checked all 402 inputs and found the one that breaks <C>P-free-from-100.F-charge-shipping</C>. <C>lastro feedback P-shipping-fee</C> prints the same failures as a brief you
            can paste into any coding agent.
          </P>
        </Step>

        <Step title="Fix it and prove again">
          <Code lang="bash" code={`$ lastro prove P-shipping-fee ./shipping.mjs`} />
          <Code lang="json" title="stdout · exit 0" code={OUT.proved} />
          <P>
            The summary next to the proposal is ready for the pull request. It says partly proved, never more than the proofs do: one proof is an example, and "instantly" is
            beyond proof.
          </P>
          <Code lang="markdown" title=".lastro/proposals/P-shipping-fee.summary.md" code={SUMMARY} wrap={false} />
        </Step>

        <Step title="Apply it">
          <Code lang="bash" code={`$ lastro apply P-shipping-fee`} />
          <Code lang="json" title="stdout · exit 0" code={OUT.applied} />
          <P>The feature now exists, and its four proofs, each in its own file in the feature's folder, are what every later change is checked against:</P>
          <Code lang="json" title="docs/features/charge-shipping/F-charge-shipping.json" code={FEATURE} />
          <Code lang="json" title="docs/features/charge-shipping/proofs/P-free-from-100.F-charge-shipping.json" code={PROOF} />
        </Step>
      </Steps>

      <H2>What just happened</H2>
      <Ul>
        <li>
          <CheckCircle2 className="mr-1 inline h-4 w-4 text-proved" />
          I-01 to I-03 are <strong>proved</strong>: every one of the 402 inputs was checked.
        </li>
        <li>
          I-04 ("instantly") is <strong>beyond proof</strong>: timing is not a property of the decision. The summary says so instead of hiding it.
        </li>
        <li>
          The decision about discounts did not become code. It became a fact the team chose, recorded in the approved proposal.
        </li>
        <li>
          The next change to shipping starts from <C>F-charge-shipping</C>: an intent that changes the threshold must list <C>P-free-from-100.F-charge-shipping</C> as a proof it replaces, and every other proof
          of the feature keeps running as a regression test.
        </li>
      </Ul>
      <P>
        Next: the same flow <A to="sdks/typescript">as a library</A>, or <A to="cli/llm">wire the handoff into your agent</A>.
      </P>
    </>
  );
}
