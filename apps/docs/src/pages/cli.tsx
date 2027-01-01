import { A, C, Callout, Code, CodeTabs, DataTable, H1, H2, H3, Lead, P, Ul } from "@/components/doc";
import { OUT, PROOF, SHOW, TESTS, STREAM, FEATURE } from "@/content/outputs";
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
        There is one CLI, written in Rust, and three packages install it: npm and NuGet as <C>lastro</C>, Go as <C>lastro-go</C>. The commands, the arguments, the
        output and the workspace are the same. To run your code, it starts a small runner of that language.
      </P>

      <H2>Usage</H2>
      <Code
        lang="text"
        title="lastro (no arguments)"
        code={`lastro <command> [options]

  init [--model <model.json>] [--subject <module.js>[#export]] [--approvals N] [--submitter-cannot-approve] [--language <tag>]
                                                write .lastro.yaml and start the workspace (or add a model to it), and install
                                                Z3, cvc5 and Lean 4 on this machine (about 760 MB, once, outside the repository)
  config language [<tag>]                       print or set the project's language (BCP 47: en-US, pt-BR...);
                                                Lastro's texts and the AI steps use it
  draft <prose-file> [--as <submitter>]         keep an idea still being discussed as a draft: its prose only, no
                                                intents and no review; again on the same file updates its prose
  propose <prose-file> [--section <heading>] [--as <submitter>] [--proposal <P>]
                                                create a proposal (or make a draft ready) and extract its intents
                                                against the features; --proposal re-extracts an existing one and
                                                keeps its review. A proposal stays open to amendments until it is
                                                sealed; amending an applied one takes its apply back first
  link <P> <url>... [--state open|merged|closed]
                                                link the pull requests that carry the proposal's work, in stack
                                                order; --state sets their state. Merged, with none open: sealed
  worktree <P>                                  open the proposal's branch and worktree, both named by its slug;
                                                when they exist, say where
  scan [--scope <paths>] [--max-commits N] [--since <date>]
                                                read the repository (files, tests, commits) without an LLM:
                                                its size, areas and the scopes a bootstrap can be split into
  bootstrap [--scope <paths>] [--max-commits N] [--since <date>] [--budget <chars>] [--as <name>] [--proposal <P>]
                                                for an existing repository: survey the code and its history into
                                                a bootstrap proposal of the features it implements today, to
                                                review, derive, prove against the code as it is, and apply
  bootstrap --surfaces [--as <name>]            survey how each feature without surfaces is reached (screens, routes,
                                                commands, apis) and what it depends on, into a bootstrap proposal
  map [<P>]                                     the feature map: surfaces, dependencies and dependents; with a
                                                proposal, as it would be after it, with the affected features
  snapshot <P> [before|after]                   take the before (or after) snapshots of the intents' features
  explore [<request.json>]                      explore a state machine over a recorded step table (stdin without a
                                                file)
  status [<P>]                                  proposals with their status and stage, or one proposal's intents and pending items
  review <P> --as <name> <action> ...           approve <I..> | approve-all | amend <I> <text> | reject <I> <note>
                                                answer <D> <option> | comment <I|PF|F|prose> <text> [--kind question|change] | reply <T> <text>
                                                (an agent only replies: --as claude reply <T> <text>; it approves nothing)
                                                resolve <T> | rewrite <F> <after> | recombine <F> [instructions]
                                                problem <text>: correct the problem it solves; no approval is lost
                                                after the proof run: signoff <I> [<screenshot>..] | request-changes <I> <note>
                                                accept <U> | reference <screenshot>
                                                --said "<phrase>": the reviewer answered in the chat; their exact
                                                words, which must cite the intent or the decision, or approve everything
  share <P> [--intents I5,I7 | --at <url>]  the proposal as one Markdown document to publish, with its images: where it is,
                                                the open decisions and every intent with its demonstrations (drawn with an
                                                installed Chrome, Edge or Chromium), its proofs and its link. --at records where it
                                                was published, to update it there. --intents gives the summary of those intents
                                                instead. LASTRO_REVIEW_URL is the review app's address outside this computer
  demonstrate <P> [--intents I5,I7] [--setup] [--skip I5,..]
                                                ask the calling agent (always by handoff) to build each intent's
                                                demonstrations and each feature's global one under
                                                .lastro/demonstrations/<P>/, with the steps it tried; --intents tries
                                                those again, --setup sets the repository's tools up first, --skip
                                                marks failed ones as skipped
  derive <P>                                    derive the pending proofs of the approved intents
  derive --features [<slug>,<slug>]             derive proofs straight from the established features (default:
                                                every feature with no passed proof) into each feature's proofs/
  prove <P> [<module.js>] [--export name] [--stream] [--jobs <n>] [--fresh]
                                                run its proofs and every feature's proofs (regression);
                                                writes its summary (<slug>.summary.md), for a pull request; --jobs runs n pairs of model
                                                and subject at once (default: proofs.jobs, else half the cores), and
                                                --fresh runs every proof instead of reusing the unchanged ones that
                                                passed (apply needs a run that reused nothing)
  prove --features [<module.js>] [--export name] [--jobs <n>] [--fresh]
                                                run the features' pending proofs with every passed one; a pending
                                                proof that passes becomes a regression test
  feedback <P>                                  the last run's failures, as a brief for whoever writes the code
  derive --quotes                               link every established proof with no quotes to the words it checks
                                                (only the quotes change; checks and verdicts stay)
  show <proof> [--json]                         print one proof in the readable notation (from a proposal or
                                                from a feature's proofs/); --json adds each line's quote
  tests <proof> [--run <n>] [--failed]          the recorded tests of a proof in its last prove run, or in --run: input,
                                                output, what the code printed, its time, and each line of the rule with
                                                the expected and the obtained value; --failed leaves only the ones that
                                                did not pass
  waive <proof> --reason <text> [--as <name>] [--proposal <P>]
                                                waive a regression that could not run on this machine (not-run in
                                                the last run), so apply can go through; --as defaults to whoami
  export [<P>] [--out <file>]                   bundle the proposal's local files (record, runs, stages, summary,
                                                snapshots) into one self-checking <slug>.lastro-bundle.json
  import <bundle> [--force]                     check a bundle (hashes, paths, approval, baseline) and write the
                                                proposal here; --force replaces a different local copy
  apply <P>                                     sync docs/features/ and write the proofs into each feature's proofs/
  regress [<module.js>] [--export name] [--jobs <n>] [--fresh]
                                                run every feature's passed proofs alone
  whoami                                        the reviewer Lastro would use on this machine: name, avatar and source
                                                (env, github, git or none), as JSON
  ui [<P>] [--port N]                           serve the review UI on 127.0.0.1 (first free port from 5175, or
                                                the running one: .lastro/plugin/ui.json) and print the proposal's
                                                page as { url, pid }; it stops after 30 minutes without a request.
                                                When the repository's persistent server answers on 5170, it prints
                                                the page there instead ({ url, pid, hub: true })
  ui --hub [--port N]                           the repository's persistent server, in the foreground: 127.0.0.1:5170,
                                                every git worktree with a .lastro/ at /w/<folder>/, never idles

  <P> is a proposal: its number (P12) or its slug (shipping-fee); without it, the latest open one.
  Features and proofs are cited the same way: F81 or their slug, PRF412 or their slug. Intents are I1, or P12.I1 outside it.
  --dir <path>          workspace (default .lastro)
  --llm anthropic|handoff
  --help, -h            print this usage (or one command's) and exit 0; changes nothing`}
      />

      <P>
        What stays is versioned in <C>docs/</C>: one folder per feature in <C>docs/features/</C> with its proofs in <C>proofs/</C>, the models in{" "}
        <C>docs/models/</C>, the subjects in <C>docs/subjects/</C> and the text of each proposal in <C>docs/proposals/</C>. <C>.lastro.yaml</C> at the root holds what a
        person decides (language, review policy, proofs enforcement, the plugin's options). <C>.lastro/</C> keeps, out of git, each open proposal (<C>.lastro/proposals/</C>) with its last summary (<C>.summary.md</C>). See{" "}
        <A to="concepts/proposals">features and proposals</A>. A workspace from an older version (<C>intents.json</C>, <C>spec.json</C>, <C>proof.json</C>) is
        refused: delete those files and run <C>propose</C> again.
      </P>

      <H2>Exit codes</H2>
      <DataTable
        head={["Code", "Meaning"]}
        rows={[
          [<C>0</C>, "done, or ok; also --help and -h, which print the usage (the whole of it, or one command's) as plain text, or as JSON with --json, and change nothing"],
          [<C>1</C>, <>not ok: review pending, decisions raised, refused (problems listed), or failing proofs (only with <C>proofs.enforcement: required</C>)</>],
          [<C>2</C>, "usage error or failure (the JSON has an error field)"],
          [<C>3</C>, <>an LLM answer is needed (see <A to="cli/llm">LLM handoff</A>)</>],
        ]}
      />

      <H2>init</H2>
      <P>
        Writes <C>.lastro.yaml</C> with the defaults and starts a workspace from a model file, or adds a model to it. <C>--subject</C> declares the code under proof (a module and its export, relative to the
        folder that holds <C>.lastro/</C>) so <C>prove</C> and <C>regress</C> need no arguments. <C>--approvals</C> and <C>--submitter-cannot-approve</C> set the{" "}
        <A to="concepts/review">review policy</A> (default: one approval, and the submitter counts). <C>--language</C> sets the project's language (see{" "}
        <C>config</C> below). In an existing project it changes only the keys its flags name.
      </P>
      <P>
        It also installs the tools the <A to="concepts/verdicts">engine</A> uses: Z3, cvc5 and Lean 4, at the versions Lastro pins, each download checked against its
        SHA-256. They go to <C>~/.lastro/tools</C> (<C>LASTRO_TOOLS</C> names another folder), once per machine, and nothing is written in the repository.{" "}
        <C>installed</C> in the output lists what this run installed. When one is missing, <C>prove</C> and <C>regress</C> stop and ask for <C>lastro init</C>. On CI,
        run <C>lastro engine install</C> and cache that folder.
      </P>
      <Code lang="bash" code={`$ lastro init --model model.json --subject dist/shipping.js#shippingFee --approvals 2`} />
      <Code lang="json" title="lastro init --model model.json · stdout" code={OUT.init} />

      <H2>config</H2>
      <P>
        <C>.lastro.yaml</C> is plain YAML (mappings, lists and scalars; no anchors, tags or flow mappings). A missing key keeps its default, an unknown key is
        a warning and is ignored, and a value of the wrong kind or invalid YAML stops every command with exit 2. <C>lastro config</C> prints the whole
        configuration with its defaults; <C>lastro config &lt;key&gt;</C> prints one key and <C>lastro config &lt;key&gt; &lt;value&gt;</C> changes it, keeping the
        file's other lines and comments. The keys it sets are <C>language</C>, <C>review.approvals</C>, <C>review.submitterCanApprove</C> and{" "}
        <C>proofs.enforcement</C>.
      </P>
      <Code
        lang="yaml"
        title=".lastro.yaml"
        code={`language: en-US
review:
  approvals: 1
  submitterCanApprove: true
proofs:
  enforcement: required   # required, warn or none
  jobs: 4                 # pairs of model and subject proved at once (default: half the cores)`}
      />
      <DataTable
        head={["proofs.enforcement", "prove, regress", "apply"]}
        rows={[
          [<C>required</C>, "exit 1 when a proof fails", "needs every proof passed"],
          [<C>warn</C>, "exit 0, failures listed", <>needs a proof run; the proofs that did not pass join their feature as <C>pending</C></>],
          [<C>none</C>, "exit 0, failures listed", <>needs no proof run; unpassed proofs join as <C>pending</C></>],
        ]}
      />
      <P>
        The output of <C>prove</C>, <C>regress</C> and <C>apply</C> names the level under <C>enforcement</C>, and an apply that let unpassed proofs through
        records the level and their ids in the proposal's record and Markdown.
      </P>
      <H3>config language</H3>
      <P>
        Prints the project's language, or sets it: a BCP 47 tag under <C>language</C> in <C>.lastro.yaml</C> (default <C>en-US</C>). Lastro's own texts (the
        CLI's errors, warnings and next steps, the review app, the plugin's review, the board and the pane) ship in <C>en-US</C> and <C>pt-BR</C>; the extraction and
        derivation prompts ask the model to write names and descriptions in the language. Any other tag keeps Lastro's texts in <C>en-US</C>, with a warning, while
        the AI steps still write in it. Ids, slugs, statuses, verdicts, JSON keys, commands, flags, LSL and hashes never change with the language, and changing it
        does not translate or reopen earlier proposals. Proposals, proofs and features written in a language other than <C>en-US</C> record it under{" "}
        <C>language</C>; the <A to="plugins/review-app">review app</A> translates earlier texts on demand, in the browser. The review app's header has the same
        choice, for every reviewer of the workspace.
      </P>
      <Code
        lang="json"
        title="lastro config language pt-BR · stdout"
        code={`{
  "status": "configured",
  "language": "pt-BR",
  "texts": "pt-BR",
  "shipped": ["en-US", "pt-BR"]
}`}
      />
      <P>
        A tag that is not BCP 47 exits 2. The Go CLI (<C>lastro-go config language</C>) and the .NET CLI read and write the same key.
      </P>

      <H2>propose</H2>
      <P>
        Creates a proposal, called by its slug (<C>shipping-fee</C>) and numbered (<C>P12</C>), from a prose file and extracts its intents against the current features and their proofs (AI
        step). <C>--as</C> records who submitted the prose. Each intent is one decision, said once, with every feature it affects (<C>affects</C>): whether it adds, changes or
        removes it, the sentence that changes and the existing proofs it replaces on purpose. Two intents that change the same sentence of a feature are refused.
        Exits 1 while the review is pending. To change the prose, edit <C>docs/proposals/shipping-fee.md</C> above its marker line and run <C>propose</C> on it again (or pass{" "}
        <C>--proposal shipping-fee</C>): intents that did not change keep their review, and when every review carries over and nothing waits, the proposal stays approved. Intents may come with <A to="concepts/intents">views</A>; the request lists the
        workspace's models and their fields, and a view the SDK drops is reported under <C>warnings</C>.
      </P>
      <Code lang="bash" code={`$ lastro propose docs/proposals/shipping-fee.md --as ana   # the file names the proposal`} />
      <P>
        Every extraction adds a numbered revision to the proposal (its time, submitter, prose and the intents it added, changed and removed); <C>status</C> shows the current
        one as <C>revision</C>. A proposal is amended this way, under the same slug and number, until it is sealed. Amending an applied proposal first takes its apply back: the
        features it changed return to what they were, and it applies again once its proofs pass. A sealed or closed proposal is refused (exit 1): the next change is a new proposal.
      </P>

      <H2>draft</H2>
      <P>
        Keeps an idea that is still being discussed as a draft, already numbered, its slug from the file's name in <C>docs/proposals/</C> or its first heading, with its
        prose only. No intents, no AI step and nothing to review: <C>review</C> on a draft exits 2, and the plugin never opens the review UI for one. Run <C>draft</C> on the
        same file again to update its prose. Once the plan is formal, <C>propose</C> on its file extracts the intents under the same slug and number, and its review starts.
      </P>
      <Code lang="bash" code={`$ lastro draft docs/proposals/gift-wrapping.md --as ana   # status draft, stage draft`} />

      <H2>worktree</H2>
      <P>
        Opens the branch where the proposal is worked on, named by its slug and starting from main, in a worktree folder of the same name,{" "}
        <C>.lastro/worktrees/&lt;slug&gt;</C> of the main checkout. An open proposal goes along. When both exist, it says where they are and changes nothing. When a
        branch with that name belongs to something else, it exits 1 and changes nothing. A session that already works on a branch of its own keeps it: Lastro never
        renames a branch, and the review app shows its name when it is not the slug.
      </P>
      <Code
        lang="bash"
        code={`$ lastro worktree shipping-fee
{ "status": "created", "proposal": "shipping-fee", "branch": "shipping-fee", "folder": "/home/you/shop/.lastro/worktrees/shipping-fee" }`}
      />

      <H2>link</H2>
      <P>
        Links the pull requests that carry a proposal's work, in stack order (a pull request already linked keeps its place). <C>--state</C> sets the state of each one
        named: <C>open</C> (the default for a new link), <C>merged</C> or <C>closed</C>; any other state, or no url, exits 2. Once at least one is merged and none is open,
        the proposal is <em>sealed</em>: <C>status</C> says so (<C>sealed</C>, with <C>pullRequests</C>), and the review app lists them with the revision. The plugin links the
        pull request a successful <C>gh pr create</C> opens, and reads their states again with <C>gh</C>.
      </P>
      <Code lang="bash" code={`$ lastro link shipping-fee https://github.com/acme/shop/pull/41 https://github.com/acme/shop/pull/42
$ lastro link shipping-fee https://github.com/acme/shop/pull/41 --state merged`} />

      <H2>status</H2>
      <P>Without a proposal: the features, their proofs, the unproved ones and every proposal with its status and its <A to="concepts/proposals">stage</A>. With one: its stage, its intents, approvals, decisions, threads and what is pending. Exit 0 means nothing is pending.</P>
      <Code lang="json" title="lastro status · stdout" code={OUT.status} />

      <H2>review</H2>
      <P>
        Reviews a proposal as one person. <C>--as</C> is required, so every approval is signed. Intent ids can be short (<C>I1</C>). Amending or rejecting an
        intent makes its feature's description stale: <C>rewrite</C> it by hand or <C>recombine</C> it (AI, part of the extract step); either way that feature's
        intents need review again. An intent that affects several features is approved or rejected in all of them; amending with <C>--drop</C> takes some of
        them off it. When nothing is pending, the proposal is approved, bound to the current features.
      </P>
      <Code
        lang="bash"
        code={`$ lastro review shipping-fee --as ana approve I1 I2
$ lastro review shipping-fee --as ana approve-all
$ lastro review shipping-fee --as ana amend I3 "A non-member order under 100 pays exactly 15."
$ lastro review shipping-fee --as ana amend I2 "Members never pay shipping." --drop gift-orders   # no longer affects it
$ lastro review shipping-fee --as ana reject I4 "Out of scope for this change"
$ lastro review shipping-fee --as ana answer D1 1          # option index, from 0
$ lastro review shipping-fee --as ana problem "Buyers cannot tell what shipping will cost."
$ lastro review shipping-fee --as bob comment I2 "Gold members only?"
$ lastro review shipping-fee --as bob resolve T1
$ lastro review shipping-fee --as ana recombine charge-shipping "keep the wording short"`}
      />
      <P>
        <C>problem</C> corrects the sentence that says which problem the proposal solves, which the extraction writes. Everything approved stays approved, it works
        at any stage, and a summary already written is written again. An empty text is refused.
      </P>
      <P>
        After the proof run, four more actions settle the <A to="runtime/evidence">before and after evidence</A>: <C>signoff</C> an intent beyond proof (naming
        the after screenshots that become references), <C>request-changes</C> on it, <C>accept</C> an unexpected change (<C>U1</C>...), and make one screenshot
        a <C>reference</C>. Until every sign-off and acceptance is in, the proposal is not proved.
      </P>

      <P>
        <C>--said "&lt;phrase&gt;"</C> records an answer the reviewer gave in a chat, with their exact words. It is refused unless the phrase cites the intent or the
        decision (<C>I1</C>, "aprova a 1", or its whole name) or, for <C>approve-all</C>, says it approves everything: praise or a loose "ok" approves nothing. The phrase is
        kept beside the action, and the review app shows it, marked as given in the chat. The CLI does not know who wrote the phrase: whoever runs the
        command answers for it, and the <A to="plugins/agents">agent plugin</A> checks that the conversation received it.
      </P>
      <Code lang="bash" code={`$ lastro review shipping-fee --as ana approve I1 --said "aprovo a I1"`} />

      <H2>share</H2>
      <P>
        Writes the proposal as one document to publish, for any agent, script or CI: Lastro publishes nothing itself. The document is Markdown: where the proposal
        is, the open decisions with their options, and every intent, in any state, with what it changes before and after, the proofs it replaces, its
        demonstrations and, once they are derived, its own proofs with their result: ✅ passed, ❌ failed, ⚠️ not run yet, or not on this machine. The title of each intent is the link that opens it in the review app.
      </P>
      <Code
        lang="bash"
        code={`$ lastro share shipping-fee                         # .lastro/share/shipping-fee/proposal.md and its images
$ lastro share shipping-fee --at https://docs.example.com/d/1   # where you published it
$ lastro share shipping-fee --intents I1,I2     # only the summary of these, in any state`}
      />
      <P>
        A proposal has one document. <C>--at</C> records where it was published, and <C>share</C> gives that address back in <C>published</C>: when the proposal
        changes, run <C>share</C> again and update the document there.
      </P>
      <P>
        Each demonstration is one line the reader opens and closes. Inside, the review app draws it as an image as wide as a phone, before and after, with no
        buttons. A screenshot goes as its original files, and a recording as its video files with one frame of each side. A content too long is cut, and
        the image says so. The images need a Chrome, Edge or Chromium already installed (<C>LASTRO_CHROME</C> names another one); Lastro installs none.
        Without one, the document still comes with its text, links and original files, and it and <C>note</C> say why the images are missing. Everything is written
        under <C>.lastro/share/&lt;P&gt;/</C> (out of git), and <C>files</C> lists the images and videos the document uses.
      </P>
      <P>
        A link opens its intent in the review app: on the repository's persistent server when it runs, else on the one <C>lastro ui</C> starts. It is this
        computer's address, and the top of the document says it opens only there. When you already reach that server from other devices, through a private network for example,
        set <C>LASTRO_REVIEW_URL</C> to that address on this machine and the links use it. Lastro creates no network and still listens only on <C>127.0.0.1</C>.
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
        How to build each type is the repository's business, written in its <em>guides folder</em>: one <C>D-&lt;type&gt;.md</C> per demonstration type, in{" "}
        <C>docs/demonstrations/</C> unless <C>.lastro.yaml</C> names another (<C>demonstrations.guides: docs/demos</C>). The{" "}
        <C>demonstrate</C> request gives each intent its <C>kinds</C> and <C>required</C> demonstrations, and the guide of each required type. A guide that does
        not exist is marked <C>missing</C>, and <C>--setup</C> asks the agent to write it before building. Lastro refuses an answer that leaves an intent without
        a demonstration of a required type (built, or failed with the steps that show why), and asks for a feature's global demonstration only once every
        intent has its required ones built. In the review app, a required demonstration never generated is a tab with a red X, and its intent has a red mark in
        the Changes menu.
      </P>
      <Code lang="ts" title="apps/docs/examples/shipping/kinds.ts" code={kindsTs} />
      <Code
        lang="json"
        title="requiredFor(['ui', 'logic', 'tests', 'command']), then guidesFor(P-001) with I1 logic, I4 ui and only examples.md"
        code={JSON.stringify(KINDS, null, 2)}
      />

      <H2>derive</H2>
      <P>
        Derives the pending proofs of the approved and amended intents (AI step), each a clause or a scenario naming its model and subject. Refuses while the
        review is pending (status <C>review-pending</C>). Contradictions, a removal the model cannot express, or an existing proof the change breaks without an
        intent replacing it come back as decisions: the proposal goes back to review (status <C>back-to-review</C>, exit 1).
      </P>

      <H3>derive --features</H3>
      <P>
        Derives proofs straight from the features' descriptions, with no proposal and no intents: they were already reviewed, and they state what the code does
        today. By default it takes every feature with no passed proof; <C>--features charge-shipping,checkout</C> names them, and a named feature that already has passed
        proofs is refused (exit 1), since its proofs change only through a proposal. Each proof is named by its slug (<C>free-from-100</C>), numbered (<C>PRF412</C>), written into its{" "}
        folder's <C>proofs/</C> as <C>pending</C>, and replaces that feature's earlier pending or failed ones. A feature no declared model can express gets no proof
        and comes back under <C>unprovable</C> with the reason: declare a model for it with <C>lastro init --model</C> and derive again.
      </P>
      <Code
        lang="bash"
        code={`$ lastro derive --features          # exit 3: answer the handoff request, then run it again
$ lastro prove --features           # exit 0 when every pending proof passes; they are regression tests from now on`}
      />
      <P>
        <C>prove --features</C> runs every pending or failed feature proof together with every passed one. A pending proof that passes becomes <C>passed</C> and
        from then on runs in <C>prove</C> and <C>regress</C>. One that fails becomes <C>failed</C>, and the output carries a <C>note</C>: the code is the reference,
        so either the description is wrong (change it with a proposal) or the code has a bug for you to decide about. It is never sent back to the code as feedback.
      </P>

      <H3>derive --quotes</H3>
      <P>
        Links every established proof that has no <C>because</C> quotes (one derived before quotes existed) to the words it checks: an AI step that sends each
        such proof with its intent's text (or, without an intent, its feature's description) and asks for one verbatim quote per condition. Only{" "}
        <C>because</C> changes; checks, hashes and verdicts stay. A quote not found in the text rejects the answer. With nothing to quote it answers{" "}
        <C>nothing-to-quote</C>. See <A to="concepts/notation">reading proofs</A>.
      </P>

      <H2>show</H2>
      <P>
        Prints one proof in the <A to="concepts/notation">readable notation</A>, as plain text: from its feature's <C>proofs/</C>, or else from the proposal that derived it.
        A name that is no proof exits 1. <C>--json</C> returns <C>{`{ status: "show", proof, text, lines }`}</C>, where <C>lines</C> maps each condition line (1-based)
        to its quote.
      </P>
      <Code lang="text" title="lastro show non-member-pays-15" code={SHOW} />

      <H2>prove</H2>
      <P>
        Runs the proposal's proofs and every feature's proofs (a failing one is a regression) against the code, and writes the proposal's <A to="concepts/receipts">summary</A> next to it.
        Exits 1 when anything fails. Its output includes the failures, the regressions, the replaced proofs that still pass, the unproved features and the
        feedback brief.
      </P>
      <CodeTabs
        variants={[
          {
            label: "TypeScript",
            lang: "bash",
            title: "an ES module that exports the function",
            code: `$ lastro prove shipping-fee                            # the subjects declared in docs/subjects/
$ lastro prove shipping-fee ./decide.js                # the default export
$ lastro prove shipping-fee ./decide.js --export decideLogin`,
          },
          {
            label: "Go",
            lang: "bash",
            title: "a main package that serves its functions with lastro.Serve",
            code: `$ lastro-go prove shipping-fee ./cmd/proofs --export Shipping`,
          },
          {
            label: ".NET",
            lang: "bash",
            title: "a public static method in an assembly",
            code: `$ lastro prove shipping-fee ./bin/Release/net8.0/Shop.dll --export Shop.Shipping.Fee`,
          },
          {
            label: "Any language",
            lang: "bash",
            title: "any program, or a recorded table",
            code: `$ lastro prove shipping-fee --cmd "python3 decide.py"   # JSON lines: one input per line in, one output per line out
$ lastro prove shipping-fee --table rows.json           # a recorded table: [{ input, output }]`,
          },
        ]}
      />
      <Code lang="json" title="lastro prove shipping-fee ./shipping-buggy.mjs · stdout · exit 1" code={OUT.notProved} />
      <P>
        Every verdict comes from <A to="reference/engine">the engine</A>, which is this same program (<C>LASTRO_PROGRAM</C> points a package at another one). Without
        it, or without one of its tools, <C>prove</C>, <C>prove --features</C> and <C>regress</C> stop with an error (exit 2): nothing is proved by other means.
      </P>
      <P>
        Code that throws, or answers a value outside its domain, breaks the proof with that input as the counterexample. Only a <C>SetupError</C>, code that
        cannot run on this machine, leaves the proof <C>not-run</C>.
      </P>

      <H3 id="faster-runs">Faster runs</H3>
      <P>
        The proofs of one model on one subject are a <strong>pair</strong>. A pair runs the code once per distinct input, and that table of inputs and outputs serves
        every clause and every scenario. The pairs run at the same time, each in its own process: <C>--jobs &lt;n&gt;</C> says how many, else{" "}
        <C>proofs.jobs</C> in <C>.lastro.yaml</C>, else half the cores; anything but a whole number of 1 or more is an error (exit 2). The verdicts,
        the counterexamples and their order do not depend on the number. A subject that shares a port, a folder or a device with others declares{" "}
        <C>"exclusive": true</C> and runs with no other at the same time.
      </P>
      <P>
        A subject can also name the files it depends on. While none of them changes, and neither do the subject, the model, the pair's proofs and the engine, a pair
        that passed is not run again: its result is reused.
      </P>
      <Code
        lang="json"
        title="docs/subjects/S-shipping.json"
        code={`{
  "name": "shipping",
  "module": "./dist/shipping.js",
  "export": "shippingFee",
  "sources": ["src/shipping/**", "package-lock.json"],
  "exclusive": false
}`}
      />
      <P>
        <C>sources</C> are paths relative to the repository's root; <C>*</C> and <C>?</C> stay in one folder and <C>**</C> crosses them. Name everything the code reads:
        Lastro does not guess, and a file left out is a change it cannot see. A subject with no <C>sources</C>, or with a pattern that matches no file, always runs, and so
        does a pair whose last run failed or could not run. Every reused result says so, with the date of the run it came from: under <C>reused</C> in the output and in the receipt.
        The results live in <C>.lastro/reuse.json</C> and <C>.lastro/reuse/</C>, on this machine only. <C>--fresh</C> runs everything, and <C>apply</C> refuses a proposal whose
        last run reused anything.
      </P>

      <H3>Streaming a run</H3>
      <P>
        With <C>--stream</C>, every CLI prints one JSON object per line as the run goes, instead of the single result: <C>start</C> (the proposal and its proof
        ids), a <C>progress</C> event every 100 runs of the code under proof, one <C>proof</C> event per proof (its role: <C>proposal</C>, <C>regression</C> or{" "}
        <C>superseded</C>, its verdict, and its counterexample when it fails), and <C>result</C>, which carries the
        same body as without the flag. Exit codes and files are unchanged. The <A to="plugins/agents">agent plugins</A> use it to show each proof as it is
        checked.
      </P>
      <Code lang="json" title="lastro prove shipping-fee ./shipping-buggy.mjs --stream" code={STREAM} />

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

      <H2>tests</H2>
      <P>
        Every <C>prove</C> of a proposal records each test it ran: the exact input, the output or the error of the code, what the code printed and the
        milliseconds it took, whether it passed or not. <C>lastro tests &lt;proof&gt;</C> prints the ones of a proof in its last run, and each line of its{" "}
        <C>ensures</C> with the value the rule expects and the one obtained. <C>--run &lt;n&gt;</C> picks another run of the proposal, and <C>--failed</C> leaves
        only the tests that did not pass.
      </P>
      <Code lang="json" title="lastro tests free-from-100 --failed" code={TESTS} />
      <P>
        The expected value comes from the rule and the input, never from an AI. A comparison of an output shows the value it is compared with, with its sign
        (<C>≥ 2</C>); a line with <C>exactly when</C> shows that value or its opposite, as the input decides; any other line shows <C>true</C>. A test the rule's{" "}
        <C>when</C> leaves out has <C>"applies": false</C> and no lines. An output outside the model's domains has a <C>problem</C>.
      </P>
      <P>
        <C>printed</C> keeps up to 20,000 characters of what the code wrote to stdout and stderr for that input; when there was more, <C>cut</C> has how many there
        were. A command given with <C>--cmd</C> answers on stdout and its stderr goes to the terminal, so its tests have no <C>printed</C>. A reused pair brings the
        tests of its original run, with the date in <C>reusedFrom</C>. Recording changes no verdict.
      </P>
      <P>
        The tests of all runs stay until the proposal is applied; then only the last run keeps them. It exits 1 when no run has the proof, when there is no such run, and when
        that run recorded no tests. A property and a proof of steps drive an application instead of running over inputs, so they have none.
      </P>

      <H2>feedback</H2>
      <P>
        Prints the failures of the proposal's last run (its proofs and the regressions) as a brief for whoever writes the code. Exit 1 while there are failures.
        Proofs that could not run on this machine (verdict <C>not-run</C>, with the note that says why) come in a section of their own, apart from the
        violated ones: they are not a failure of the code. <C>prove</C> lists them in <C>notRun</C>, apart from <C>failures</C>.
      </P>
      <Code lang="json" title="stdout" code={OUT.feedback} />

      <H2>apply</H2>
      <P>
        Runs only when the proposal is approved, its baseline still matches the features, and its last run passed every proof, new and regression. It writes
        each feature the proposal adds or changes (creating the folder of an added one), deletes the whole folder of a removed one, writes each proof into its feature's{" "}
        <C>proofs/</C> as a regression test, deletes the superseded proofs' files
        and records the proposal in each feature's <C>history</C>. Features still without proofs are reported as <C>unproved</C>; they do not block it. A
        regression that did not run here blocks it too, unless a reviewer waived it; the refusal names the violated proofs apart from the ones that did not run.
        A last run that <A to="cli/overview">reused</A> earlier results blocks it as well, at every enforcement level: run <C>prove --fresh</C> first.
      </P>
      <Code lang="json" title="lastro apply shipping-fee · stdout" code={OUT.applied} />

      <H2>waive</H2>
      <P>
        A subject or a driver that cannot run on a machine (a missing toolchain, file or build) throws <C>SetupError</C> (any error named{" "}
        <C>LastroSetupError</C>): every proof it backs ends <C>not-run</C> with the note <C>setup: …</C>, never <C>violated</C>. When the only failures of the
        last run are regressions that did not run here, a reviewer can waive each one with a reason, and <C>apply</C> goes through. The reviewer is{" "}
        <C>--as</C>, by default the one <C>whoami</C> finds; the submitter only when the policy lets the submitter approve, and never an agent. Only a
        regression whose verdict in the last run is <C>not-run</C> can be waived, never a proposal's own proof. The waiver records who, why and when, outside
        the approval; the next <C>prove</C> drops it once the regression runs again. A waived proof is never counted as proved or evidenced: the summary shows
        it as not run here, with who waived it and why. The review app has the same action next to each regression that did not run.
      </P>
      <Code
        lang="json"
        title="lastro waive members-free --reason &quot;runs on CI&quot; · stdout"
        code={`{\n  "status": "waived",\n  "proposal": "shipping-fee",\n  "waiver": {\n    "proof": "members-free",\n    "by": "iurykrieger",\n    "reason": "runs on CI",\n    "at": "2026-12-14T12:00:00.000Z"\n  },\n  "blocking": []\n}`}
      />

      <H2>Carry a proposal to another machine</H2>
      <P>
        An open proposal lives only in the <C>.lastro/</C> of the machine that works on it. To review it on one machine and prove or apply it on another (a CI
        runner, a cloud agent), <C>lastro export</C> writes everything local to it (its record with the review, approval, proofs and last run, its run and stage
        logs, its summary and its snapshots) into one file, <C>P-&lt;slug&gt;.lastro-bundle.json</C>, or where <C>--out</C> says. It leaves out <C>llm/</C>,{" "}
        <C>.lastro.yaml</C> and everything in <C>docs/</C>, which git carries. The bundle is canonical JSON with each file's path, sha256 and bytes in base64, and a
        sha256 over the whole: the same content gives the same bytes in the three CLIs. Export refuses when a recorded snapshot is missing or altered, naming it.
      </P>
      <P>
        On the other machine, check out the commit the proposal was reviewed on and run <C>lastro import</C>. It checks everything before it writes a file: the
        bundle's sha256 and each file's, that no path leaves the workspace, that an approved proposal's approval still matches its review, and that the local
        features have the proposal's baseline. A different local copy of the proposal blocks it unless <C>--force</C>. Any problem exits 1 with every problem
        listed and nothing written; importing the same bundle twice changes nothing. The proposal arrives in the stage it left, so <C>prove</C> and{" "}
        <C>apply</C> work there as they did at the origin. The bundle proves integrity, not who approved: the approval hash is not signed.
      </P>
      <Code
        lang="bash"
        title="from the reviewer's machine to CI"
        code={`$ lastro export shipping-fee --out ship.lastro-bundle.json
{ "status": "exported", "proposal": "shipping-fee", "file": ".../ship.lastro-bundle.json", "sha256": "…", "files": 9 }
$ lastro import ship.lastro-bundle.json          # on the other machine, same commit
{ "status": "imported", "proposal": "shipping-fee", "stage": { "stage": "implementing", "closed": false }, "files": 9 }`}
      />

      <H2>scan and bootstrap</H2>
      <P>
        For a repository that already has code: <C>scan</C> reads its files, tests and commits without an LLM, and <C>bootstrap</C> turns them into a bootstrap
        proposal through the <C>survey</C> step, reviewed, derived, proved and applied like any other. See <A to="bootstrap">Existing repositories</A>.
      </P>

      <H2>regress</H2>
      <P>Runs every feature's passed proofs alone, against the declared subjects or one module. Exit 1 on any regression. It takes <C>--jobs</C> and <C>--fresh</C>, as <C>prove</C> does. Pending and failed proofs derived from a feature are not regression tests yet.</P>
      <Code lang="json" title="lastro regress ./shipping.mjs · stdout" code={OUT.regress} />

      <H2>whoami</H2>
      <P>
        Prints the reviewer Lastro would use on this machine, its picture and where the name came from, as <C>{"{ reviewer, avatar, source }"}</C>. The
        GitHub CLI is a required dependency, so the reviewer is the account signed in to it: the active github.com account in <C>gh auth status</C>{" "}
        (<C>github</C>), with its login as the name and its GitHub avatar as the picture. On Windows, the <C>gh</C> it runs is the one your terminal
        would: the first PATH folder holding <C>gh</C> with a PATHEXT extension, so a <C>gh.cmd</C> shim counts. Without one, the reviewer is git's <C>user.name</C> (<C>git</C>),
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
      <H1>The workspace: .lastro.yaml, docs/ and .lastro/</H1>
      <Lead>
        Plain JSON and Markdown files, in the same format the SDKs use in memory. What stays is versioned in <C>docs/</C>: the features with their proofs, the
        models, the subjects, the text of each proposal and the demonstration guides; <C>.lastro.yaml</C> at the root holds the configuration. <C>.lastro/</C> is
        each machine's work in progress, and <C>init</C> puts it in <C>.gitignore</C>.
      </Lead>
      <Code
        lang="text"
        title=".lastro.yaml, docs/ and .lastro/"
        code={`.lastro.yaml                            language, review policy, proofs enforcement, drivers, docs folder, plugin (init, config); versioned

docs/                                   versioned
├── features/
│   ├── index.json                      the feature map: each feature, its surfaces and what it depends on (apply)
│   └── charge-shipping/                one folder per feature, named by its slug (apply)
│       ├── charge-shipping.json      its description and its history
│       ├── demonstrations/             the after of the proposal that last changed it (apply)
│       └── proofs/
│           └── free-from-100.json   a regression proof (apply, derive --features)
├── proposals/
│   └── shipping-fee.md               the prose and, below it, the intents and what apply wrote (propose … apply)
├── demonstrations/
│   └── D-<kind>.md                     how this repository demonstrates each kind (you)
├── models/
│   └── M-shipping_fee.json             one model per file (init, apply)
└── subjects/
    └── S-shipping.json                 one subject per file: the code under proof (init, apply)

.lastro/                                not versioned
├── proposals/                          not versioned: each open proposal on this machine
│   ├── shipping-fee.json             the proposal: intents, review, proofs, last run (propose … prove)
│   ├── shipping-fee.summary.md       the short summary for the pull request (prove, apply)
│   ├── shipping-fee.runs.jsonl       every prove run, one JSON line each (prove)
│   ├── shipping-fee.stages.jsonl     every change of stage, one JSON line each
│   └── shipping-fee.demonstrations.json  its demonstrations and the steps tried (demonstrate)
├── tests/
│   └── shipping-fee/1.jsonl            the tests of each prove run, one JSON line per model and subject (prove)
├── demonstrations/                     not versioned: generated again on demand
│   ├── setup.json                      the repository's demonstration tools and their status (demonstrate)
│   └── shipping-fee/…                the files the agent built for shipping-fee's demonstrations
├── docs/
│   └── shipping-fee/charge-shipping/I1/before/…   the before and after snapshots of each intent (propose, prove, snapshot)
└── llm/
    ├── extract-<id>.request.json       what an AI step needs (handoff)
    ├── extract-<id>.answer.json        the answer the calling agent wrote
    ├── derive-<id>.request.json
    └── derive-<id>.answer.json`}
      />
      <P>
        Files, folders and the references between them use slugs; the number is only written inside each item. A slug is unique among things of its kind in the
        whole repository. Models (<C>M-&lt;name&gt;</C>), subjects (<C>S-&lt;name&gt;</C>) and guides (<C>D-&lt;kind&gt;</C>) keep their names. See{" "}
        <A to="concepts/proposals">numbers and slugs</A>.
      </P>
      <DataTable
        head={["File", "Written by", "Contents"]}
        rows={[
          [<C>.lastro.yaml</C>, <><C>init</C>, <C>config</C>, or you</>, <><C>language</C>, <C>review: {`{ approvals, submitterCanApprove }`}</C>, <C>proofs: {`{ enforcement, jobs }`}</C>, <C>docs</C>, <C>demonstrations: {`{ guides }`}</C>, <C>drivers</C>, <C>plugin</C>; see <A to="runtime/drivers">drivers</A>. <C>docs</C> names the versioned folder (default <C>docs</C>), <C>demonstrations.guides</C> the guides folder (default <C>docs/demonstrations</C>); <C>language</C> is a BCP 47 tag (default <C>en-US</C>)</>],
          [<C>docs/subjects/S-&lt;name&gt;.json</C>, <><C>init</C>, <C>apply</C></>, <><C>{`{ name, module, export?, sources?, exclusive?, cases?, onlyCases? }`}</C>: one subject, the code a model's proofs run against. <C>cases</C> names a JSON file with <A to="sdks/tests">your test cases</A></>],
          [<C>docs/models/M-&lt;name&gt;.json</C>, <><C>init</C>, <C>apply</C></>, "one model the proofs are written over"],
          [<C>docs/features/index.json</C>, <C>apply</C>, <><C>{`{ features: [{ id, slug, name, surfaces, dependsOn }] }`}</C>: the feature map</>],
          [<C>docs/features/&lt;slug&gt;/&lt;slug&gt;.json</C>, <C>apply</C>, <><C>{`{ id, slug, name, description, history }`}</C>: the application, one folder per feature. Features are flat: a feature folder never holds another feature</>],
          [<C>docs/features/&lt;slug&gt;/proofs/&lt;proof-slug&gt;.json</C>, <><C>apply</C>, <C>derive --features</C>, <C>prove --features</C></>, <><C>{`{ id, slug, name, description, intent?, model, subject, check, because?, replaces?, status, verdict?, evidence? }`}</C>: one proof of the feature whose folder holds it. Passed ones are its regression tests; a proposal's proofs join the folder only at <C>apply</C></>],
          [<C>docs/features/&lt;slug&gt;/demonstrations/</C>, <C>apply</C>, "the after demonstrations of the proposal that last changed the feature: the before of the next change"],
          [<C>docs/proposals/&lt;slug&gt;.md</C>, <><C>propose</C>, <C>apply</C>, or you</>, "the prose (edit it and run propose on it again); below a marker line, the intents and, once applied, the features it changed and the proofs it added"],
          [<C>docs/demonstrations/D-&lt;kind&gt;.md</C>, "you", "how this repository builds the demonstration of each kind"],
          [<C>.lastro/proposals/&lt;slug&gt;.json</C>, <><C>propose</C>, <C>review</C>, <C>derive</C>, <C>prove</C>, <C>apply</C></>, <>a <A to="concepts/proposals">proposal</A>: prose, intents, feature changes, decisions, threads, policy, proofs, last run</>],
          [<C>.lastro/proposals/&lt;slug&gt;.summary.md</C>, <><C>prove</C>, <C>apply</C></>, <>the proposal's <A to="concepts/receipts">summary</A>, in Markdown</>],
          [<C>.lastro/proposals/&lt;slug&gt;.runs.jsonl</C>, <C>prove</C>, <>one line per run: <C>{`{ run, at, commit?, dirty?, ok, outcomes, regressions, replacedStillPass, unproved }`}</C>. Nothing hashes it</>],
          [<C>.lastro/tests/&lt;slug&gt;/&lt;run&gt;.jsonl</C>, <C>prove</C>, <>the <A to="cli/overview">tests</A> of a run, one line per model and subject: <C>{`{ proofs, model, subject, reusedFrom?, rows: [{ input, output | error, printed?, cut?, ms }] }`}</C>. Once the proposal is applied, only the last run's</>],
          [<><C>.lastro/reuse.json</C>, <C>.lastro/reuse/</C></>, <><C>prove</C>, <C>regress</C></>, "the results of the pairs that passed, with their tests, reused while nothing they depend on changes; never committed"],
          [<C>.lastro/proposals/&lt;slug&gt;.stages.jsonl</C>, <>any command that writes the proposal</>, <>one line each time its <A to="concepts/proposals">stage</A> changes: <C>{`{ stage, outcome?, closed, at, back? }`}</C>. Nothing hashes it</>],
          [<C>.lastro/docs/&lt;P&gt;/&lt;feature&gt;/&lt;intent&gt;/before|after/</C>, <><C>propose</C>, <C>prove</C>, <C>snapshot</C></>, <>screenshots, contracts, data structure and examples, hashed in the proposal; generated again on demand, never committed (see <A to="runtime/evidence">evidence</A>)</>],
          [<C>.lastro/proposals/&lt;slug&gt;.demonstrations.json</C>, <C>demonstrate</C>, <><C>{`{ proposal, demonstrations: [{ intent, feature, kind, title, status, before, after, rows, tools, steps, stale? }] }`}</C>; <C>intent</C> is empty for a feature's global demonstration. Nothing hashes it, and it is never committed</>],
          [<C>.lastro/demonstrations/setup.json</C>, <C>demonstrate</C>, <><C>{`{ tools: [{ id, name, status, note }] }`}</C>: the repository's demonstration tools (ready, missing or unknown)</>],
          [<C>.lastro/demonstrations/&lt;P&gt;/</C>, <>the calling agent, through <C>demonstrate</C></>, "the files of a proposal's demonstrations; generated again on demand, never committed"],
          [<C>.lastro/llm/*.json</C>, <>handoff, and the calling agent</>, "AI requests and their answers"],
        ]}
      />
      <P>A feature after <C>apply</C>, and one of the four proofs that now guard it:</P>
      <Code lang="json" title="docs/features/charge-shipping/charge-shipping.json" code={FEATURE} />
      <Code lang="json" title="docs/features/charge-shipping/proofs/free-from-100.json" code={PROOF} />

      <H2>What to commit</H2>
      <P>
        Commit <C>.lastro.yaml</C> and <C>docs/</C>, nothing else: <C>init</C> adds <C>.lastro/</C> to <C>.gitignore</C>. Each feature's <C>proofs/</C> holds the proofs every later change is checked against, and each proposal's Markdown keeps the text that
        grounds the next ones, pointing to the features and proofs it produced. The open proposals, their runs, snapshots, demonstration outputs and handoff files
        stay on the machine that works on them: review, implement and apply a proposal on one machine (or carry it to another with <C>lastro export</C> and <C>lastro import</C>: see <A to="cli/overview">Commands</A>), and generate demonstrations again whenever they are needed.
      </P>

      <H2>Several decision cores</H2>
      <P>
        Use one workspace per decision core with <C>--dir</C>:
      </P>
      <Code
        lang="bash"
        code={`$ lastro init --dir .lastro/login --model login/model.json
$ lastro propose --dir .lastro/login login/prose.md
$ lastro prove shipping-fee --dir .lastro/shipping ./shipping.js`}
      />

      <H2>One workspace, three CLIs</H2>
      <P>
        The TypeScript, Go and .NET CLIs share the format, the hashes and even the handoff request ids. One person can propose with <C>lastro</C>, another
        review and prove a Go service with <C>lastro-go</C>:
      </P>
      <Code
        lang="bash"
        code={`$ lastro propose prose.md && lastro review shipping-fee --as ana approve-all && lastro derive shipping-fee
$ lastro-go prove shipping-fee --cmd ./shipping     # continues the same .lastro/`}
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
          [<C>step</C>, <><C>extract</C> (intents from prose, or recombining a feature's description), <C>derive</C> (proofs), or <C>demonstrate</C> (the calling agent builds demonstrations; no AI step of Lastro)</>],
          [<C>system</C>, "The step's system prompt, identical in every SDK."],
          [<C>user</C>, "The data: the prose and the features with their proofs, or the models and the approved intents."],
          [<C>schema</C>, "The JSON Schema the answer must match."],
        ]}
      />
      <P>
        The id is the step plus the first 12 hex digits of a SHA-256 over the request, so the same question always gets the same file name, in every CLI. When the
        answer file exists, the CLI reads it instead of asking. Answers are never trusted blindly: quotes are anchored in the prose, and LSL is validated against
        the model.
        Feature references, replaced proofs and coverage are checked too, and every problem comes back at once.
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
# … people review: lastro review shipping-fee --as <name> …
run derive shipping-fee
run prove shipping-fee ./decide.js || lastro feedback shipping-fee
# … when every proof passes: lastro apply shipping-fee`}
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
\`answer\` path. Then run the same command again. Never edit docs/features/ or
.lastro/proposals/*.json by hand: use \`lastro review\`.`}
      />
      <Callout kind="warning" title="The agent answers, people review">
        The handoff lets an agent do the AI steps, not the human one. Approvals still come from <C>lastro review --as &lt;name&gt;</C>, and your policy decides how
        many are needed.
      </Callout>
    </>
  );
}
