import { A, C, Callout, Code, CodeTabs, DataTable, H1, H2, H3, Lead, P, Ul } from "@/components/doc";
import { OUT, PROOF, SHOW, STREAM, USECASE } from "@/content/outputs";
import { KINDS } from "@/content/kinds";
import kindsTs from "../../examples/shipping/kinds.ts?raw";

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export function CliOverview() {
  return (
    <>
      <H1>Commands</H1>
      <Lead>
        The CLI is the SDK as a command line, for people and for any agent harness. Every command prints one JSON object on stdout and keeps its state as JSON
        files in <C>.lastro/</C>.
      </Lead>

      <P>
        There are three CLIs with the same commands, output and workspace: <C>lastro</C> (TypeScript), <C>lastro-go</C> (Go) and <C>lastro</C> (.NET tool). They
        differ only in how <C>prove</C> loads the code under proof.
      </P>

      <H2>Usage</H2>
      <Code
        lang="text"
        title="lastro (no arguments)"
        code={`lastro <command> [options]

  init [--model <model.json>] [--subject <module.js>[#export]] [--approvals N] [--submitter-cannot-approve]
                                                start a .lastro/ workspace (or add a model to it)
  propose <prose-file> [--section <heading>] [--as <submitter>] [--proposal <P>]
                                                create a proposal and extract its intents against the use cases;
                                                --proposal re-extracts an existing one and keeps its review
  scan [--scope <paths>] [--max-commits N] [--since <date>]
                                                read the repository (files, tests, commits) without an LLM:
                                                its size, areas and the scopes a bootstrap can be split into
  bootstrap [--scope <paths>] [--max-commits N] [--since <date>] [--budget <chars>] [--as <name>] [--proposal <P>]
                                                for an existing repository: survey the code and its history into
                                                a bootstrap proposal of the use cases it implements today, to
                                                review, derive, prove against the code as it is, and apply
  bootstrap --surfaces [--as <name>]            survey how each feature without surfaces is reached (screens, routes,
                                                commands, apis) and what it depends on, into a bootstrap proposal
  map [<P>]                                     the feature map: surfaces, dependencies and dependents; with a
                                                proposal, as it would be after it, with the affected features
  snapshot <P> [before|after]                   take the before (or after) snapshots of the intents' features
  explore [<request.json>]                      explore a state machine over a recorded step table (stdin without a
                                                file), as the Rust prover does: the engines' cross-check
  status [<P>]                                  proposals with their status and stage, or one proposal's intents and pending items
  review <P> --as <name> <action> ...           approve <I..> | approve-all | amend <I> <text> | reject <I> <note>
                                                answer <D> <option> | comment <I|PF|UC|prose> <text> | reply <T> <text>
                                                resolve <T> | rewrite <UC> <after> | recombine <UC> [instructions]
                                                after the proof run: signoff <I> [<screenshot>..] | request-changes <I> <note>
                                                accept <U> | reference <screenshot>
  demonstrate <P> [--intents I-05,I-07] [--setup] [--skip I-05,..]
                                                ask the calling agent (always by handoff) to build each intent's
                                                demonstrations and each feature's global one under
                                                .lastro/demonstrations/<P>/, with the steps it tried; --intents tries
                                                those again, --setup sets the repository's tools up first, --skip
                                                marks failed ones as skipped
  derive <P>                                    derive the pending proofs of the approved intents
  derive --usecases [UC-003,UC-016]             derive proofs straight from the established use cases (default:
                                                every use case with no passed proof) into .lastro/proof/
  prove <P> [<module.js>] [--export name] [--stream]
                                                run its proofs and every use case's proofs (regression);
                                                writes the receipt next to the proposal
  prove --usecases [<module.js>] [--export name]
                                                run the use cases' pending proofs with every passed one; a pending
                                                proof that passes becomes a regression test
  feedback <P>                                  the last run's failures, as a brief for whoever writes the code
  derive --quotes                               link every established proof with no quotes to the words it checks
                                                (only the quotes change; checks and verdicts stay)
  show <proof-id> [--json]                      print one proof in the readable notation (from a proposal or
                                                from .lastro/proof/); --json adds each line's quote
  apply <P>                                     write the proofs to .lastro/proof/ and sync .lastro/usecases/
  regress [<module.js>] [--export name]         run every use case's passed proofs alone
  whoami                                        the reviewer Lastro would use on this machine: name, avatar and source
                                                (env, claude, codex, git or none), as JSON
  ui [<P>] [--port N]                           serve the review UI on 127.0.0.1 (first free port from 5175, or
                                                the running one: .lastro/plugin/ui.json) and print the proposal's
                                                page as { url, pid }; it stops after 30 minutes without a request

  <P> is a proposal id (P-001, or 1) or slug; without it, the latest open proposal.
  --dir <path>          workspace (default .lastro)
  --llm anthropic|handoff`}
      />

      <P>
        Everything lives in the workspace: <C>.lastro/config.json</C> (models, subjects, review policy), one file per use case in <C>.lastro/usecases/</C>, one file per proof in <C>.lastro/proof/</C>, and
        one file per proposal in <C>.lastro/proposals/</C> with its prose (<C>.md</C>) and its last receipt (<C>.receipt.md</C>). See{" "}
        <A to="concepts/proposals">use cases and proposals</A>. A workspace from an older version (<C>intents.json</C>, <C>spec.json</C>, <C>proof.json</C>) is
        refused: delete those files and run <C>propose</C> again.
      </P>

      <H2>Exit codes</H2>
      <DataTable
        head={["Code", "Meaning"]}
        rows={[
          [<C>0</C>, "done, or ok"],
          [<C>1</C>, "not ok: review pending, decisions raised, refused (problems listed), or failing proofs"],
          [<C>2</C>, "usage error or failure (the JSON has an error field)"],
          [<C>3</C>, <>an LLM answer is needed (see <A to="cli/llm">LLM handoff</A>)</>],
        ]}
      />

      <H2>init</H2>
      <P>
        Starts a workspace from a model file, or adds a model to it. <C>--subject</C> declares the code under proof (a module and its export, relative to the
        folder that holds <C>.lastro/</C>) so <C>prove</C> and <C>regress</C> need no arguments. <C>--approvals</C> and <C>--submitter-cannot-approve</C> set the{" "}
        <A to="concepts/review">review policy</A> (default: one approval, and the submitter counts).
      </P>
      <Code lang="bash" code={`$ lastro init --model model.json --subject dist/shipping.js#shippingFee --approvals 2`} />
      <Code lang="json" title="lastro init --model model.json · stdout" code={OUT.init} />

      <H2>propose</H2>
      <P>
        Creates the next proposal (<C>P-001</C>, <C>P-002</C>...) from a prose file and extracts its intents against the current use cases and their proofs (AI
        step). <C>--as</C> records who submitted the prose. Each intent adds, changes or removes one use case and lists the existing proofs it replaces on purpose.
        Exits 1 while the review is pending. To change the prose, edit <C>.lastro/proposals/P-001-&lt;slug&gt;.md</C> and run <C>propose</C> on it again (or pass{" "}
        <C>--proposal P-001</C>): intents that did not change keep their review, and when every review carries over and nothing waits, the proposal stays approved. Intents may come with <A to="concepts/intents">views</A>; the request lists the
        workspace's models and their fields, and a view the SDK drops is reported under <C>warnings</C>.
      </P>
      <Code lang="bash" code={`$ lastro propose docs/shipping.md --as ana`} />

      <H2>status</H2>
      <P>Without a proposal: the use cases, their proofs, the unproved ones and every proposal with its status and its <A to="concepts/proposals">stage</A>. With one: its stage, its intents, approvals, decisions, threads and what is pending. Exit 0 means nothing is pending.</P>
      <Code lang="json" title="lastro status · stdout" code={OUT.status} />

      <H2>review</H2>
      <P>
        Reviews a proposal as one person. <C>--as</C> is required, so every approval is signed. Intent ids can be short (<C>I-01</C>). Amending or rejecting an
        intent makes its use case's description stale: <C>rewrite</C> it by hand or <C>recombine</C> it (AI, part of the extract step); either way that use
        case's intents need review again. When nothing is pending, the proposal is approved, bound to the current use cases.
      </P>
      <Code
        lang="bash"
        code={`$ lastro review P-001 --as ana approve I-01 I-02
$ lastro review P-001 --as ana approve-all
$ lastro review P-001 --as ana amend I-03 "A non-member order under 100 pays exactly 15."
$ lastro review P-001 --as ana reject I-04 "Out of scope for this change"
$ lastro review P-001 --as ana answer D1 1          # option index, from 0
$ lastro review P-001 --as bob comment I-02 "Gold members only?"
$ lastro review P-001 --as bob resolve T1
$ lastro review P-001 --as ana recombine UC-001 "keep the wording short"`}
      />
      <P>
        After the proof run, four more actions settle the <A to="runtime/evidence">before and after evidence</A>: <C>signoff</C> an intent beyond proof (naming
        the after screenshots that become references), <C>request-changes</C> on it, <C>accept</C> an unexpected change (<C>U1</C>...), and make one screenshot
        a <C>reference</C>. Until every sign-off and acceptance is in, the proposal is not proved.
      </P>

      <H2>demonstrate</H2>
      <P>
        Asks the calling agent to build demonstrations of the proposal's intents, so that reviewers see each change before and after: a Screenshot, a Recording,
        a Flowchart, a Sequence, a State machine, Data, Examples, Terminal output or an API contract. It is no AI step of Lastro and never runs on{" "}
        <C>--llm anthropic</C>: like a handoff, it writes a <C>demonstrate</C> request and exits 3; the agent builds the files under{" "}
        <C>.lastro/demonstrations/&lt;P&gt;/</C> with the repository's own means, answers with each demonstration's kind, files and every step it tried (whether it
        worked and what was missing), and runs the command again. Lastro checks the answer (a file outside that folder is refused) and keeps it. Once every
        intent of a feature has a built demonstration, the next round asks for the feature's global one; trying an intent again marks that global one stale.
      </P>
      <P>
        Exit 0 when every demonstration is built (status <C>demonstrated</C>), 1 when one could not be built (<C>needs-setup</C>, with the command that sets the
        tools up). <C>--intents</C> tries those intents again, <C>--setup</C> asks the agent to set the missing tools up first, <C>--skip</C> marks the failed ones
        as skipped. The review app shows them on each intent.
      </P>

      <H3 id="intent-kinds">Intent kinds and required demonstrations</H3>
      <P>
        Extraction gives every intent one or more <em>kinds</em>, from a fixed list Lastro defines, and the intent's hash covers them. Each kind requires one type
        of demonstration; an intent's required demonstrations are the union of what its kinds require, and an intent without kinds (extracted before kinds
        existed) requires none. A reviewer who amends an intent can change its kinds too (<C>review &lt;P&gt; --as &lt;name&gt; amend &lt;I&gt; &lt;text&gt; --kinds ui,logic</C>).
        A repository adds no kind and changes nothing they require: it only says how it builds each demonstration.
      </P>
      <DataTable
        head={["Kind", "The intent changes", "Requires"]}
        rows={[
          [<C>ui</C>, "how a screen looks", "Screenshot"],
          [<C>flow</C>, "how a person moves from one step or screen to another", "Recording"],
          [<C>data</C>, "the shape of a file, schema or payload", "Data"],
          [<C>logic</C>, "a rule, or the output for given inputs", "Examples"],
          [<C>lifecycle</C>, "the states something goes through", "State machine"],
          [<C>integration</C>, "a dependency, or an exchange with another part or system", "Sequence"],
          [<C>api</C>, "a request or a response", "API contract"],
          [<C>command</C>, "what a command prints", "Terminal"],
          [<C>tests</C>, "the tests", "Terminal"],
        ]}
      />
      <P>
        How to build each type is the repository's business, written in its <em>guides folder</em>: one <C>&lt;type&gt;.md</C> per demonstration type, in{" "}
        <C>docs/demonstrations/</C> unless <C>.lastro/config.json</C> names another (<C>{`{ "demonstrations": { "guides": "docs/demos" } }`}</C>). The{" "}
        <C>demonstrate</C> request gives each intent its <C>kinds</C> and <C>required</C> demonstrations, and the guide of each required type. A guide that does
        not exist is marked <C>missing</C>, and <C>--setup</C> asks the agent to write it before building. Lastro refuses an answer that leaves an intent without
        a demonstration of a required type (built, or failed with the steps that show why), and asks for a feature's global demonstration only once every
        intent has its required ones built. In the review app, a required demonstration never generated is a tab with a red X, and its intent has a red mark in
        the Changes menu.
      </P>
      <Code lang="ts" title="apps/docs/examples/shipping/kinds.ts" code={kindsTs} />
      <Code
        lang="json"
        title="requiredFor(['ui', 'logic', 'tests', 'command']), then guidesFor(P-001) with I-01 logic, I-04 ui and only examples.md"
        code={JSON.stringify(KINDS, null, 2)}
      />

      <H2>derive</H2>
      <P>
        Derives the pending proofs of the approved and amended intents (AI step), each a clause or a scenario naming its model and subject. Refuses while the
        review is pending (status <C>review-pending</C>). Contradictions, a removal the model cannot express, or an existing proof the change breaks without an
        intent replacing it come back as decisions: the proposal goes back to review (status <C>back-to-review</C>, exit 1).
      </P>

      <H3>derive --usecases</H3>
      <P>
        Derives proofs straight from the use cases' descriptions, with no proposal and no intents: they were already reviewed, and they state what the code does
        today. By default it takes every use case with no passed proof; <C>--usecases UC-003,UC-016</C> names them, and a named use case that already has passed
        proofs is refused (exit 1), since its proofs change only through a proposal. Each proof is numbered inside its use case (<C>UC-003.PF-01</C>), written to{" "}
        <C>.lastro/proof/</C> as <C>pending</C>, and replaces that use case's earlier pending or failed ones. A use case no declared model can express gets no proof
        and comes back under <C>unprovable</C> with the reason: declare a model for it with <C>lastro init --model</C> and derive again.
      </P>
      <Code
        lang="bash"
        code={`$ lastro derive --usecases          # exit 3: answer the handoff request, then run it again
$ lastro prove --usecases           # exit 0 when every pending proof passes; they are regression tests from now on`}
      />
      <P>
        <C>prove --usecases</C> runs every pending or failed use-case proof together with every passed one. A pending proof that passes becomes <C>passed</C> and
        from then on runs in <C>prove</C> and <C>regress</C>. One that fails becomes <C>failed</C>, and the output carries a <C>note</C>: the code is the reference,
        so either the description is wrong (change it with a proposal) or the code has a bug for you to decide about. It is never sent back to the code as feedback.
      </P>

      <H3>derive --quotes</H3>
      <P>
        Links every established proof that has no <C>because</C> quotes (one derived before quotes existed) to the words it checks: an AI step that sends each
        such proof with its intent's text (or, without an intent, its use case's description) and asks for one verbatim quote per condition. Only{" "}
        <C>because</C> changes; checks, hashes and verdicts stay. A quote not found in the text rejects the answer. With nothing to quote it answers{" "}
        <C>nothing-to-quote</C>. See <A to="concepts/notation">reading proofs</A>.
      </P>

      <H2>show</H2>
      <P>
        Prints one proof in the <A to="concepts/notation">readable notation</A>, as plain text: from <C>.lastro/proof/</C>, or else from the proposal that derived it.
        An unknown id exits 1. <C>--json</C> returns <C>{`{ status: "show", proof, text, lines }`}</C>, where <C>lines</C> maps each condition line (1-based)
        to its quote.
      </P>
      <Code lang="text" title="lastro show P-001.PF-03" code={SHOW} />

      <H2>prove</H2>
      <P>
        Runs the proposal's proofs and every use case's proofs (a failing one is a regression) against the code, and writes the receipt next to the proposal.
        Exits 1 when anything fails. Its output includes the failures, the regressions, the replaced proofs that still pass, the unproved use cases and the
        feedback brief.
      </P>
      <CodeTabs
        variants={[
          {
            label: "TypeScript",
            lang: "bash",
            title: "an ES module that exports the function",
            code: `$ lastro prove P-001                            # the subjects declared in .lastro/config.json
$ lastro prove P-001 ./decide.js                # the default export
$ lastro prove P-001 ./decide.js --export decideLogin`,
          },
          {
            label: "Go",
            lang: "bash",
            title: "any program, or a recorded table",
            code: `$ lastro-go prove P-001 --cmd "./decide"       # JSON lines: one input per line in, one output per line out
$ lastro-go prove P-001 --table rows.json       # a recorded input/output table
$ lastro-go prove P-001 --cmd "python3 decide.py" --prover ./target/release/lastro-prove`,
          },
          {
            label: ".NET",
            lang: "bash",
            title: "a public static method in an assembly",
            code: `$ lastro prove P-001 ./bin/Release/net8.0/Shop.dll --export Shop.Shipping.Fee`,
          },
        ]}
      />
      <Code lang="json" title="lastro prove P-001 ./shipping-buggy.mjs · stdout · exit 1" code={OUT.notProved} />
      <P>
        The TypeScript CLI runs the Rust prover from <C>wasm/lastro_core.wasm</C> when it was built; the Go and .NET CLIs use the <C>lastro-prove</C> binary. Either
        way, <C>enginesAgree</C> in the output says whether both engines gave every proof the same verdict.
      </P>

      <H3>Streaming a run</H3>
      <P>
        With <C>--stream</C>, every CLI prints one JSON object per line as the run goes, instead of the single result: <C>start</C> (the proposal and its proof
        ids), a <C>progress</C> event every 100 runs of the code under proof, one <C>proof</C> event per proof (its role: <C>proposal</C>, <C>regression</C> or{" "}
        <C>superseded</C>, its verdict, and its counterexample when it fails), <C>crosscheck</C> when the Rust prover ran, and <C>result</C>, which carries the
        same body as without the flag. Exit codes and files are unchanged. The <A to="plugins/agents">agent plugins</A> use it to show each proof as it is
        checked.
      </P>
      <Code lang="json" title="lastro prove P-001 ./shipping-buggy.mjs --stream" code={STREAM} />

      <P>
        When a proposal's intents touch features with surfaces or models, <C>prove</C> also takes the after snapshots and compares them with the before ones.
        If a sign-off or an unexpected change is due, the status is <C>waiting-for-review</C> (exit 1) with <C>signoffsDue</C> and <C>unexpected</C> in the
        output.
      </P>

      <H2>map, snapshot and explore</H2>
      <P>
        <C>map</C> prints the <A to="runtime/feature-map">feature map</A>, or with a proposal the map it would leave and the features it affects (exit 1 with{" "}
        <C>invalid-map</C> on a missing dependency or a cycle). <C>snapshot P-006 before|after</C> takes one side of the{" "}
        <A to="runtime/evidence">snapshots</A> again. <C>explore</C> reads <C>{`{machine, clauses, table, limit?, path?}`}</C> from a file or stdin and prints the
        report, the statechart and its Mermaid text for a <A to="runtime/state-machines">state machine</A>, exactly as every engine computes it.
      </P>

      <H2>feedback</H2>
      <P>Prints the failures of the proposal's last run (its proofs and the regressions) as a brief for whoever writes the code. Exit 1 while there are failures.</P>
      <Code lang="json" title="stdout" code={OUT.feedback} />

      <H2>apply</H2>
      <P>
        Runs only when the proposal is approved, its baseline still matches the use cases, and its last run passed every proof, new and regression. It writes
        each use case the proposal adds or changes, deletes the removed ones, writes each proof to <C>.lastro/proof/</C> as a regression test of its use case, deletes the superseded proofs' files
        and records the proposal in each use case's <C>history</C>. Use cases still without proofs are reported as <C>unproved</C>; they do not block it.
      </P>
      <Code lang="json" title="lastro apply P-001 · stdout" code={OUT.applied} />

      <H2>scan and bootstrap</H2>
      <P>
        For a repository that already has code: <C>scan</C> reads its files, tests and commits without an LLM, and <C>bootstrap</C> turns them into a bootstrap
        proposal through the <C>survey</C> step, reviewed, derived, proved and applied like any other. See <A to="bootstrap">Existing repositories</A>.
      </P>

      <H2>regress</H2>
      <P>Runs every use case's passed proofs alone, against the declared subjects or one module. Exit 1 on any regression. Pending and failed proofs derived from a use case are not regression tests yet.</P>
      <Code lang="json" title="lastro regress ./shipping.mjs · stdout" code={OUT.regress} />

      <H2>whoami</H2>
      <P>
        Prints the reviewer Lastro would use on this machine, its picture and where the name came from, as <C>{"{ reviewer, avatar, source }"}</C>. The
        GitHub CLI is a required dependency, so the reviewer is the account signed in to it: the active github.com account in <C>gh auth status</C>{" "}
        (<C>github</C>), with its login as the name and its GitHub avatar as the picture. Without one, the reviewer is git's <C>user.name</C> (<C>git</C>),
        and the review app draws the name's initials. <C>LASTRO_REVIEWER</C>, when set, overrides both (<C>env</C>), for tests and CI only. With none, the
        source is <C>none</C>: the review app says to run <C>gh auth login</C> and refuses review actions. No email address and no token is ever asked for,
        printed or recorded. An agent's name (claude, codex, agent, assistant, ai, bot) is printed as found, and the review app refuses every action under it.{" "}
        <C>lastro ui</C> starts the review app with this reviewer; <C>lastro review --as</C> still records the name it is given. <C>lastro-go</C> and the .NET
        CLI print the same.
      </P>
      <Code lang="json" title="lastro whoami · stdout" code={`{\n  "reviewer": "iurykrieger",\n  "avatar": "https://github.com/iurykrieger.png",\n  "source": "github"\n}`} />

      <H2>Global flags</H2>
      <DataTable
        head={["Flag", "Default", "Meaning"]}
        rows={[
          [<C>--dir &lt;path&gt;</C>, <C>.lastro</C>, "The workspace directory. Keep one per decision core."],
          [<C>--llm anthropic|handoff</C>, <>anthropic if <C>ANTHROPIC_API_KEY</C> is set, else handoff</>, <>Where the AI steps run. See <A to="cli/llm">LLM handoff</A>.</>],
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export function CliWorkspace() {
  return (
    <>
      <H1>The .lastro/ workspace</H1>
      <Lead>Plain JSON files, in the same format the SDKs use in memory. Commit them, diff them in review, or hand them to another CLI.</Lead>
      <Code
        lang="text"
        title=".lastro/"
        code={`.lastro/
├── config.json                         models, subjects, review policy, drivers and SMT solver (init)
├── usecases/
│   └── UC-001-charge-shipping.json     one use case: its description and its history (apply)
├── proof/
│   ├── P-001.PF-01-free-from-100.json  one proof of a use case, found by its useCase (apply)
│   └── UC-003.PF-01-<slug>.json        a proof derived straight from a use case (derive --usecases)
├── proposals/
│   ├── P-001-shipping-fee.md           the prose (propose)
│   ├── P-001-shipping-fee.json         the proposal: intents, review, proofs, last run (propose … prove)
│   ├── P-001-shipping-fee.receipt.md   the receipt for the pull request (prove, apply)
│   ├── P-001-shipping-fee.runs.jsonl   every prove run, one JSON line each (prove)
│   ├── P-001-shipping-fee.stages.jsonl every change of stage, one JSON line each
│   └── P-001-shipping-fee.demonstrations.json  its demonstrations and the steps tried (demonstrate)
├── demonstrations/
│   ├── setup.json                      the repository's demonstration tools and their status (demonstrate)
│   └── P-001/…                         the files the agent built for P-001's demonstrations
├── docs/
│   └── P-001/UC-001/I-01/before/…      the before and after snapshots of each intent (propose, prove, snapshot)
└── llm/
    ├── extract-<id>.request.json       what an AI step needs (handoff)
    ├── extract-<id>.answer.json        the answer the calling agent wrote
    ├── derive-<id>.request.json
    └── derive-<id>.answer.json`}
      />
      <DataTable
        head={["File", "Written by", "Contents"]}
        rows={[
          [<C>config.json</C>, <C>init</C>, <><C>{`{ models, subjects, review: { approvals, submitterCanApprove }, drivers?, smt?: { command, timeoutMs } }`}</C>; see <A to="runtime/drivers">drivers</A> (the older <C>model</C> and <C>requiredApprovals</C> keys are still read)</>],
          [<C>usecases/&lt;id&gt;-&lt;slug&gt;.json</C>, <C>apply</C>, <><C>{`{ id, slug, name, description, history }`}</C>: the application, one use case per file. An older file that still has a <C>proofs</C> list is read as before, and its proofs move to <C>proof/</C> the next time the use case is written</>],
          [<C>proof/&lt;proof-id&gt;-&lt;slug&gt;.json</C>, <><C>apply</C>, <C>derive --usecases</C>, <C>prove --usecases</C></>, <><C>{`{ id, slug, name, description, intent?, useCase, model, subject, check, replaces?, status, verdict?, evidence? }`}</C>: one proof of a use case. Passed ones are its regression tests</>],
          [<C>proposals/&lt;id&gt;-&lt;slug&gt;.json</C>, <><C>propose</C>, <C>review</C>, <C>derive</C>, <C>prove</C>, <C>apply</C></>, <>a <A to="concepts/proposals">proposal</A>: prose, intents, use-case changes, decisions, threads, policy, proofs, last run</>],
          [<C>proposals/&lt;id&gt;-&lt;slug&gt;.md</C>, <><C>propose</C>, or you</>, "the prose; edit it and run propose on it again"],
          [<C>proposals/&lt;id&gt;-&lt;slug&gt;.receipt.md</C>, <><C>prove</C>, <C>apply</C></>, "the Markdown receipt"],
          [<C>proposals/&lt;id&gt;-&lt;slug&gt;.runs.jsonl</C>, <C>prove</C>, <>one line per run: <C>{`{ run, at, commit?, dirty?, ok, outcomes, regressions, replacedStillPass, unproved, enginesAgree? }`}</C>. Nothing hashes it</>],
          [<C>proposals/&lt;id&gt;-&lt;slug&gt;.stages.jsonl</C>, <>any command that writes the proposal</>, <>one line each time its <A to="concepts/proposals">stage</A> changes: <C>{`{ stage, outcome?, closed, at, back? }`}</C>. Nothing hashes it</>],
          [<C>proposals/&lt;id&gt;-&lt;slug&gt;.demonstrations.json</C>, <C>demonstrate</C>, <><C>{`{ proposal, demonstrations: [{ intent, useCase, kind, title, status, before, after, rows, tools, steps, stale? }] }`}</C>; <C>intent</C> is empty for a feature's global demonstration. Nothing hashes it</>],
          [<C>demonstrations/setup.json</C>, <C>demonstrate</C>, <><C>{`{ tools: [{ id, name, status, note }] }`}</C>: the repository's demonstration tools (ready, missing or unknown)</>],
          [<C>docs/&lt;P&gt;/&lt;feature&gt;/&lt;intent&gt;/before|after/</C>, <><C>propose</C>, <C>prove</C>, <C>snapshot</C></>, <>screenshots, contracts, data structure and examples, hashed in the proposal; committed with it (see <A to="runtime/evidence">evidence</A>)</>],
          [<C>llm/*.json</C>, <>handoff, and the calling agent</>, "AI requests and their answers"],
        ]}
      />
      <P>A use case after <C>apply</C>, and one of the four proofs that now guard it:</P>
      <Code lang="json" title=".lastro/usecases/UC-001-charge-shipping.json" code={USECASE} />
      <Code lang="json" title=".lastro/proof/P-001.PF-01-free-from-100.json" code={PROOF} />

      <H2>What to commit</H2>
      <P>
        Commit the whole workspace. The proposals make the review itself reviewable in a pull request, and <C>proof/</C> holds the proofs every later change is
        checked against. Committing the <C>llm/*.answer.json</C> files makes the AI steps replayable: a CI job can re-run <C>propose</C>, <C>derive</C> and{" "}
        <C>prove</C> with <C>--llm handoff</C> and no model, and get the same hashes, because a request whose answer file exists is answered from the file.
      </P>

      <H2>Several decision cores</H2>
      <P>
        Use one workspace per decision core with <C>--dir</C>:
      </P>
      <Code
        lang="bash"
        code={`$ lastro init --dir .lastro/login --model login/model.json
$ lastro propose --dir .lastro/login login/prose.md
$ lastro prove P-001 --dir .lastro/shipping ./shipping.js`}
      />

      <H2>One workspace, three CLIs</H2>
      <P>
        The TypeScript, Go and .NET CLIs share the format, the hashes and even the handoff request ids. One person can propose with <C>lastro</C>, another
        review and prove a Go service with <C>lastro-go</C>:
      </P>
      <Code
        lang="bash"
        code={`$ lastro propose prose.md && lastro review P-001 --as ana approve-all && lastro derive P-001
$ lastro-go prove P-001 --cmd ./shipping     # continues the same .lastro/`}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// LLM handoff
// ---------------------------------------------------------------------------

export function CliLlm() {
  return (
    <>
      <H1>LLM handoff</H1>
      <Lead>
        The two AI steps can run on the Anthropic API, or be handed to the agent that is calling the CLI, which answers with its own model. No API key, no plugin
        for a specific harness.
      </Lead>

      <H2>Choosing a mode</H2>
      <DataTable
        head={["Mode", "When", "How"]}
        rows={[
          [<C>--llm anthropic</C>, <>default when <C>ANTHROPIC_API_KEY</C> is set</>, "Calls Claude through the Anthropic SDK of the CLI's language, with structured output."],
          [<C>--llm handoff</C>, "default otherwise", "Writes the request to a file and exits 3. The caller answers and runs the same command again."],
        ]}
      />
      <Callout kind="note" title="TypeScript CLI and the Anthropic SDK">
        <C>@anthropic-ai/sdk</C> is an optional peer dependency of the TypeScript SDK. Install it to use <C>--llm anthropic</C>; the handoff needs nothing.
      </Callout>

      <H2>The protocol</H2>
      <Code lang="bash" code={`$ lastro propose prose.md --as ana`} />
      <Code lang="json" title="stdout · exit 3" code={OUT.proposeNeedsLlm} />
      <P>The request file has everything a model needs:</P>
      <DataTable
        head={["Field", "Contents"]}
        rows={[
          [<C>instructions</C>, "What to do: act as the system, read the user message, write only a JSON value matching the schema to the answer path, then run the same command again."],
          [<C>step</C>, <><C>extract</C> (intents from prose, or recombining a use case's description), <C>derive</C> (proofs), or <C>demonstrate</C> (the calling agent builds demonstrations; no AI step of Lastro)</>],
          [<C>system</C>, "The step's system prompt, identical in every SDK."],
          [<C>user</C>, "The data: the prose and the use cases with their proofs, or the models and the approved intents."],
          [<C>schema</C>, "The JSON Schema the answer must match."],
        ]}
      />
      <P>
        The id is the step plus the first 12 hex digits of a SHA-256 over the request, so the same question always gets the same file name, in every CLI. When the
        answer file exists, the CLI reads it instead of asking. Answers are never trusted blindly: quotes are anchored in the prose, and LSL is validated against
        the model.
        Use-case references, replaced proofs and coverage are checked too, and every problem comes back at once.
      </P>

      <H2>Wiring it into an agent</H2>
      <P>Any agent that can run commands and write files can drive Lastro. The whole loop, in pseudo-shell:</P>
      <Code
        lang="bash"
        title="a harness-agnostic driver"
        code={`run() {
  out=$(lastro "$@"); code=$?
  while [ $code -eq 3 ]; do
    req=$(echo "$out" | jq -r .request); ans=$(echo "$out" | jq -r .answer)
    your-model --system "$(jq -r .system "$req")" --user "$(jq -r .user "$req")" \\
               --schema "$(jq -c .schema "$req")" > "$ans"
    out=$(lastro "$@"); code=$?
  done
  echo "$out"; return $code
}

run propose prose.md --as ana
# … people review: lastro review P-001 --as <name> …
run derive P-001
run prove P-001 ./decide.js || lastro feedback P-001
# … when every proof passes: lastro apply P-001`}
      />
      <H3>Telling your agent</H3>
      <P>
        For Claude Code or Codex, the <A to="plugins/agents">Lastro plugin</A> does this and more: it gates code edits on your review and proves the code when
        the agent stops. Without the plugin, a short instruction in the agent's project notes is enough:
      </P>
      <Code
        lang="markdown"
        title="AGENTS.md / CLAUDE.md"
        code={`When a \`lastro\` command exits with code 3, open the \`request\` file it printed. Act as the
system prompt in \`system\`, read \`user\`, and write ONLY a JSON value matching \`schema\` to the
\`answer\` path. Then run the same command again. Never edit .lastro/usecases/ or
.lastro/proposals/*.json by hand: use \`lastro review\`.`}
      />
      <Callout kind="warning" title="The agent answers, people review">
        The handoff lets an agent do the AI steps, not the human one. Approvals still come from <C>lastro review --as &lt;name&gt;</C>, and your policy decides how
        many are needed.
      </Callout>
    </>
  );
}
