import { A, C, Callout, Code, DataTable, H1, H2, Lead, P, Step, Steps } from "@/components/doc";
import { BOARDS } from "@/content/outputs";

// ---------------------------------------------------------------------------
// Claude Code and Codex
// ---------------------------------------------------------------------------

export function PluginAgents() {
  return (
    <>
      <H1>Claude Code and Codex</H1>
      <Lead>
        One plugin for both harnesses. Every implementation the agent proposes becomes intents you review like a pull request. Once you approve them, the proofs
        are derived into the repository, and the agent's code is checked against them before it stops.
      </Lead>

      <P>
        The plugin lives in <C>plugins/lastro</C>. It wraps the <A to="cli/overview">CLI</A>, so it decides nothing itself: every intent, decision, spec and proof
        comes from <C>lastro</C> and the files in <C>.lastro/</C>. It adds three things the CLI alone cannot: a gate that keeps code edits behind your review, a
        hook that runs the proofs when the agent stops, and a progress board.
      </P>

      <H2>Install</H2>
      <Code lang="text" title="Claude Code" code={`/plugin marketplace add iurykrieger/lastro
/plugin install lastro@lastro`} />
      <Code lang="bash" title="Codex" code={`$ codex plugin marketplace add iurykrieger/lastro`} />
      <P>
        To turn it on for everyone who works in a repository, commit a <C>.claude/settings.json</C> that declares the marketplace and enables the plugin; Claude
        Code offers to install it when someone trusts the folder. The Lastro repository does this for itself.
      </P>
      <Code
        lang="json"
        title=".claude/settings.json"
        code={`{
  "extraKnownMarketplaces": { "lastro": { "source": { "source": "github", "repo": "iurykrieger/lastro" } } },
  "enabledPlugins": { "lastro@lastro": true, "lastro-board@lastro": true }
}`}
      />
      <P>
        In Codex, enable <C>lastro</C> from <C>/plugins</C>. On Codex versions where hooks are still behind a flag, set <C>codex_hooks = true</C> under{" "}
        <C>[features]</C> in <C>~/.codex/config.toml</C>. The plugin needs Node 20 or later and a Lastro CLI (<C>npm i -D lastro</C>, or <C>lastro-go</C>).
      </P>

      <H2>The flow</H2>
      <Steps>
        <Step title="Set up the repository">
          <P>
            Ask the agent to set up Lastro (the <C>setup</C> skill). It drafts the <A to="concepts/spec">model</A> of the decision core with you, runs{" "}
            <C>lastro init</C>, and adds the <C>plugin</C> key to <C>.lastro.yaml</C>. If the repository already has code, ask it to bootstrap the repository (the{" "}
            <C>bootstrap</C> skill): it reads the code and its history into the features you review first, see{" "}
            <A to="bootstrap">Existing repositories</A>.
          </P>
        </Step>
        <Step title="The agent proposes, before its first edit">
          <P>
            Whatever the mode (plan mode, auto mode, an informal plan in the chat, or none), the first attempt to edit source code is the trigger. The edit is
            denied with the steps: write the change as prose in <C>.lastro/proposals/&lt;slug&gt;.md</C>, run <C>lastro propose</C>, start your review (the{" "}
            <C>propose</C> skill). The agent answers the <A to="cli/llm">LLM handoff</A> with its own model. When Claude Code leaves plan mode, the plan is
            saved there as a draft right away. <C>lastro propose</C> turns the draft into a{" "}
            <A to="concepts/proposals">proposal</A> named <C>P-&lt;slug&gt;</C>, with intents grouped by the feature they add, change or remove.
          </P>
        </Step>
        <Step title="You review, like a pull request">
          <P>
            The intents are the code review. The agent is the author and never approves. Once the proposal is extracted, the plugin starts the{" "}
            <A to="plugins/review-app">review app</A> with <C>lastro ui</C> and opens the proposal's page: in the agent app's own browser (the Claude Desktop app's,
            for example) or in your default browser. You answer each open decision there and approve, request changes to (amend) or reject each intent; the agent says
            where the review is and waits. Before it asks you to review, it builds each intent's demonstrations with <A to="cli/overview"><C>lastro demonstrate</C></A>:
            the before is today's behavior and the after is the planned one, replaced by the real result once the change is implemented. Once they are built, the agent also publishes the document <A to="cli/overview"><C>lastro share</C></A> writes, with its app's document
            tool, and sends you the link, so you can review from your phone. A proposal keeps that one document: when an intent, a demonstration, a decision, a proof or a
            result changes, the agent updates it at the same address. Without a document tool, the review comes as text in the conversation. An intent that replaces an existing proof is marked <C>⚠ replaces</C>, so you see which regression tests the change drops.
            With <C>--approvals 2</C>, the proposal waits for a second reviewer. When the UI cannot start (no Node.js, no free port), the agent asks you in the chat
            instead and records only your answers with <C>lastro review shipping-fee --as you</C>.
          </P>
          <P>
            You may answer in the conversation too: "I approve I1", "reject I2, out of scope", "on D1, the second one", "I approve everything". An answer counts only
            when it cites the intent or the decision, or says it approves everything. The agent records it with your exact words (<C>--said</C>). In Claude Code the
            plugin looks for that phrase, as whole sentences, in a message this conversation received after the current version was posted: when it is there, the
            answer is recorded with no other prompt; when it is not, or cannot be checked, a permission prompt asks you, and that click is your approval. This keeps the
            agent from making up your answer. It does not prove who wrote it: a message another agent sent to the conversation can pass the check.
          </P>
          <P>
            In Claude Code you never have to say you are done. Each approval, amendment, rejection, answer or comment, in the review UI or on the command line,
            wakes the conversation that last stopped in this folder. It gets everything you did since the last notice, with each intent's name, what still waits for
            you and the next step. The agent answers a comment at once and changes only the intent it is about; it writes nothing for an approval that does not end
            the review. The notice approves nothing: what counts is what the proposal records. While the agent works, or with the conversation closed, for over seven
            days, in Codex or in <C>claude -p</C>, the notice is kept, and comes once when the agent stops or with the next conversation or message in the folder. The review UI shows, below
            your review's progress and in Reviewers, whether a conversation is waiting, when the agent was told, or that none is waiting.
          </P>
          <Code lang="text" title="the board, review pending" code={BOARDS.review} />
        </Step>
        <Step title="The proofs are derived into the repository">
          <P>
            With every intent approved, <C>lastro derive</C> writes the proofs into the proposal. The gate opens. The agent implements from the approved
            intents; there is no other brief.
          </P>
          <Code lang="text" title="the board, implementing" code={BOARDS.implementing} />
        </Step>
        <Step title="The harness checks the implementation">
          <P>
            When the agent stops, the <C>Stop</C> hook builds and runs <C>lastro prove</C>: the proposal's proofs and every proof of the existing features. Failing proofs block the stop and go back to the agent with their
            counterexamples, up to <C>maxIterations</C>; then you take over. The board shows each proof: <C>✓</C> proved, <C>≈</C> evidenced, <C>✗</C> violated,{" "}
            <C>!</C> weak or vacuous, <C>○</C> pending.
          </P>
          <Code lang="text" title="the board, a proof failed" code={BOARDS.failed} />
          <P>
            When the run took <A to="runtime/evidence">before and after snapshots</A>, the review also lists their paths, the unexpected changes to accept and the
            sign-offs still due; the user gives them with <C>lastro review</C>, and the proposal is not proved until they are in.
          </P>
          <P>
            Once every proof passes, <C>lastro apply</C> adds the proofs to their features and the change is done: the next source edit is a new proposal,
            and the flow starts again with its own intents.
          </P>
        </Step>
      </Steps>

      <H2>Hooks</H2>
      <DataTable
        head={["Event", "What the plugin does"]}
        rows={[
          [<C>SessionStart</C>, "Adds the board and the rules (the agent is the author, the user reviews) to the agent's context. When the installed plugin is older than the one the repository publishes in its marketplace, it opens with one line naming both versions and the update command (start a new session after updating); every denied edit ends with the same line."],
          [<C>UserPromptSubmit</C>, "One short line (the board's summary and the rule) when the board changed since the agent last saw it in this session; nothing otherwise, since every prompt's context stays in the conversation."],
          [<C>PreToolUse</C>, "Denies the first source edit of a change, in any mode, with the steps to extract its intents; lets edits through only while the approved proposal's proofs have not passed yet. Denies edits to files only the CLI writes. Asks you before each review command, in any shell (PowerShell too), unless this conversation already received the answer it records; refuses --as with an agent's name."],
          [<C>PostToolUse</C>, "Shows the board after each lastro command. When something new waits for review (a new proposal, a re-extraction, intents a derivation sent back), starts lastro ui and opens the proposal's page once, in the agent app's browser or the default one; the agent says where the review is and waits. Asks the agent to build the demonstrations of every intent to review that has none, before it asks for the review. Asks the agent to publish the proposal's document once its demonstrations are built, and to update that same document whenever something it shows changes. Reminds it that an intent is cited with its name, what it changes and its link, never by its id alone. When the UI cannot start, hands the agent the review as Markdown (one list item per decision and intent, grouped, with its quote) to ask in the chat. Marks the last proof stale after a code edit. Saves Claude Code's plan (ExitPlanMode) as a proposal draft; reminds Codex after update_plan."],
          [<C>Stop</C>, "Builds, runs lastro prove --stream into .lastro/plugin/progress.jsonl, and sends failing proofs back to the agent; shows the board either way. When they pass and the proposal has a published document, asks the agent once to update it."],
          [<><C>Stop</C> (Claude Code, in the background)</>, "Waits, without holding the session, for the next review action on an open proposal, then resumes the conversation with a notice of what the reviewer did (an asyncRewake hook). It reads .lastro/ on this computer once a second and opens no port. A message from you in the conversation ends the wait; it starts again at the next stop."],
          [<><C>SessionEnd</C> (Claude Code)</>, "Ends the wait, so the notice is kept for the next conversation."],
        ]}
      />
      <P>
        Both harnesses send the same hook input and read the same answers, and Codex sets <C>CLAUDE_PLUGIN_ROOT</C> for plugin hooks, so one script serves both.
        Codex has no per-command permission prompt from hooks: there, review commands follow your Codex approval policy.
      </P>

      <H2>Configuration</H2>
      <Code
        lang="yaml"
        title=".lastro.yaml"
        code={`plugin:
  cli: npx lastro
  build: npm run build
  prove: dist/shipping.js --export shippingFee
  allow: [docs/**, "**/*.md"]
  maxIterations: 5`}
      />
      <DataTable
        head={["Key", "Default", "Meaning"]}
        rows={[
          [<C>cli</C>, <C>lastro</C>, <>How to run the CLI. The <C>LASTRO_CLI</C> environment variable overrides it.</>],
          [<C>dir</C>, <C>.lastro</C>, "The workspace."],
          [<C>build</C>, "none", "Runs before each proof."],
          [<C>prove</C>, "none", <>The arguments after <C>lastro prove &lt;proposal&gt;</C>. Leave it out when the subjects are declared in <C>docs/subjects/</C>: the CLI then knows what to prove.</>],
          [<C>enabled</C>, <C>true</C>, <><C>false</C> turns the plugin off in this repository: no gate, no proofs on Stop, no board.</>],
          [<C>allow</C>, <C>[]</C>, "Paths (globs) the gate never blocks."],
          [<C>maxIterations</C>, <C>5</C>, "How many failing proofs the Stop hook sends back before handing over to you."],
          [<C>ui</C>, <C>true</C>, "false reviews in the chat instead of the review app."],
          [<C>browser</C>, "by app", "Who opens the review app: agent (the agent app's own browser, the default in the Claude Desktop app), system (the hook opens your default browser, the default elsewhere) or none. LASTRO_BROWSER overrides it."],
        ]}
      />
      <Callout kind="note" title="What to commit">
        Commit <C>.lastro/</C> with the change: the approved intents and the proofs travel with the code. Ignore <C>.lastro/plugin/</C>, which holds local hook
        state.
      </Callout>

      <H2>The live board in Claude Code</H2>
      <P>
        The <C>lastro-board</C> mod draws the same board in a pane beside the chat: each decision, each intent with its approvals out of the policy's count, and
        each proof, updated as <C>lastro prove --stream</C> reports it (<C>…</C> while it runs). A proof's <strong>Rule</strong> button opens its{" "}
        <A to="concepts/notation">readable notation</A> under its verdict and counterexample. A one-line summary sits above the prompt, and a toast says when
        every intent is approved and when a run ends. It reads <C>.lastro/</C> and decides nothing. Mods are a Claude Code feature; Codex shows the text
        board.
      </P>
      <Code lang="text" title="Claude Code" code={`/plugin install lastro-board@lastro`} />

      <H2>A status line</H2>
      <P>In Claude Code, the board fits a status line:</P>
      <Code
        lang="json"
        title="~/.claude/settings.json"
        code={`{ "statusLine": { "type": "command", "command": "node /path/to/plugins/lastro/scripts/lastro-plugin.mjs board --line" } }`}
      />
      <Code lang="text" title="status line" code={`Lastro · proofs 2/3 passed · ✗ 1 failed · FAILED`} />

      <Callout kind="warning" title="Limits">
        The gate sees edit tools (<C>Edit</C>, <C>Write</C>, <C>MultiEdit</C>, <C>NotebookEdit</C>, <C>apply_patch</C>), not files a shell command changes. The
        Stop hook still proves whatever the code is. One workspace per repository for now.
      </Callout>
    </>
  );
}

// ---------------------------------------------------------------------------
// Review app
// ---------------------------------------------------------------------------

export function PluginReviewApp() {
  return (
    <>
      <H1>Review app</H1>
      <Lead>
        A web app to browse the features, their proofs and the proposals, and to review intents together, the way a team reviews a pull request. Intent review
        replaces code review, so it gets the same tools: a diff per feature, approvals per reviewer, threads, and a merge box that says what still blocks.
      </Lead>

      <H2>Run it</H2>
      <Code lang="bash" title="from any repository with a .lastro/ workspace" code={`$ npx lastro ui shipping-fee
{
  "status": "ui",
  "url": "http://127.0.0.1:5175/#/proposals/shipping-fee",
  "pid": 41302,
  "port": 5175,
  "reused": false,
  "proposal": "shipping-fee"
}`} />
      <P>
        <C>lastro ui [&lt;P&gt;]</C> serves the app, built into the <C>lastro</C> package, on <C>127.0.0.1</C> only, on the first free port from 5175, and prints the
        proposal's page. One server runs per workspace: a second <C>lastro ui</C> finds it through <C>.lastro/plugin/ui.json</C> and prints its address. It stops by
        itself after 30 minutes without a request. The server is part of the program every package installs, so <C>lastro-go ui</C> and the .NET tool open it
        without Node.js. The <A to="plugins/agents">plugin</A> runs it for you whenever
        intents wait for review.
      </P>
      <Code lang="bash" title="one address for every worktree of the repository" code={`$ npx lastro ui --hub                         # http://127.0.0.1:5170/, until stopped`} />
      <P>
        <C>lastro ui --hub</C> runs the repository's persistent server in the foreground: on <C>127.0.0.1:5170</C> (or <C>--port N</C>, which fails when taken
        instead of moving), it never stops by itself and serves every git worktree of the repository that has a <C>.lastro/</C> at <C>/w/&lt;folder&gt;/</C>,
        reading the worktree list on every request. Its home page lists each worktree's open proposals, newest first. While it answers, <C>lastro ui</C> in any of
        those worktrees prints the proposal's page there (<C>"hub": true</C>) instead of starting a server of its own. Start it with the machine (a login item, a
        scheduled task) to keep review links working.
      </P>
      <Code lang="bash" title="from this repository, while working on the app" code={`$ npm install
$ npm run review                              # this repository's .lastro/, at http://localhost:5175
$ LASTRO_DIR=../shop/.lastro npm run review   # any other workspace`} />
      <P>
        The app lives in <C>apps/review</C>. It reads and writes the <A to="cli/workspace">workspace</A> through the TypeScript SDK (<C>reviewProposal</C>,{" "}
        <C>approveProposal</C>, <C>recombineAfter</C>), so every action means exactly what <C>lastro review</C> means. It runs on a small server (<C>lastro ui</C>, or
        Vite's dev server while working on the app), never as a static page, because it writes files.
      </P>

      <H2>What you see</H2>
      <DataTable
        head={["Page", "What it shows"]}
        rows={[
          [
            "Proposals",
            "Every proposal with its status, how many intents are settled, what blocks it, and how many intents wait for you. Search its text and intents, and filter by stage, waiting for me, submitter and feature; each choice shows its count, and the filters stay in the address, so a link shares the same list. Press / to search.",
          ],
          [
            "Summary",
            "The first tab, where every proposal opens, for someone who did not follow the review: the problem it solves in one sentence, which anyone reviewing can correct without losing an approval, with the status beside it; the title of each intent with its proofs, each linked to its details; and the demonstrations of every intent in a carousel, one at a time, with a strip of thumbnails to pick from (or the arrow keys, or a swipe). The Markdown for the pull request says the same, without the demonstrations.",
          ],
          [
            "Conversation",
            "Like a pull request's conversation: one timeline of what happened, each item saying who and when. The proposal's opening (its prose up to the end of the first section, with Read more, and what it does not promise), each AI step as a short event (a new extraction says how many intents are new, changed and unchanged; the request and answer open in a side panel), each stage the proposal entered as a dated milestone, the review actions grouped by person, each decision with its answer or a link to give it, the comments, the proof runs, and a box to comment. Beside it, and beside the Summary and the Decisions, a sticky sidebar holds the reviewers, the stage list, the kinds, the features and the stack of pull requests. On a window narrower than 1280 px, every tab shows them instead as a one-line strip that stays in sight and opens the same sections downwards.",
          ],
          [
            "Decisions",
            "Shown when the proposal has decisions, and the only place to answer them: what depends on you, one card per decision with its question, the options, the recommended one marked, and the intents it changes. A yellow badge on the tab says how many still wait for your answer, and an answered card names who chose and lets you change the answer.",
          ],
          [
            "Changes",
            "Its tab shows a yellow badge with how many intents wait for your review. On top, a strip says what the implementation still waits for (intents, decisions, threads and stale texts), green when done and yellow with a link when missing. Like a pull request's files: a side menu of the intents, each once with a dot for where its review stands and, inside it, the features it affects. Beside it, every intent in one feed: scroll from one to the next, and the menu marks the intent and the feature on screen (on a phone it is a bar of numbers). Each intent's header stays on top while you read it, with its status, Request changes and Approve, and Amend and Reject in a menu. Its tabs hold its demonstrations, the features it changes (only the part that changes in each, as differences, only the before or only the after) and the comments. A feature's name opens its page, with its description before and after as a line diff, one sentence per line, and one demonstration of the whole feature once every intent has its own. When you agree with all of it, the side menu approves every intent that waits for you, and a feature's page approves only its own, after one confirmation: rejected intents, intents another reviewer amended, those with an open thread and those of a feature whose text is stale stay out, and decisions and threads are left as they are.",
          ],
          [
            "Proofs",
            "Each intent with its proofs and their state in every run; a proof shows its kind, its result in the last run, the rule in the readable notation (hovering or focusing a condition highlights the words it comes from) and the payloads it was checked with, failing cases first.",
          ],
          [
            "Runs",
            "Every lastro prove run, newest first, with its time and how many proofs passed and failed; a grid of proofs by run that marks the run each proof first passed in and how many runs it took; and for a failing proof, its troubleshooting: the smallest failing case, what was expected and what happened, the likely cause, its history and the log, with Run again, Open the brief and Comment.",
          ],
          [
            "Features",
            "The application today: every feature, its regression proofs, its history, and the changes open proposals make to it. Search ids, names, behavior and proof names, and filter by proofs (proved, without proofs, failing), changing and proposal.",
          ],
        ]}
      />

      <H2>Reviewing</H2>
      <P>
        Approve, amend or reject each intent, answer each decision, and comment in threads. In an intent's Comments tab you talk to the agent about that intent: Ask changes nothing and leaves the intent as it is; Request a change makes the agent change that intent and send it back to you. The agent answers there under its own name, with the part it changed before and after; its answer approves nothing and resolves nothing. Every open thread, a question too, waits to be resolved before the proposal is approved. Rejecting or amending an intent, which can also take a feature off it, makes the after of the features it affects stale: write
        it by hand (<C>Edit after</C>) or ask the LLM to recombine it from the remaining intents; either way those intents need review again. When nothing blocks,
        the app approves the proposal under its policy, as the CLI does, and the approved intents become the brief for whoever writes the code.
      </P>
      <Callout kind="note" title="People review, agents author">
        The LLM is the author of the intents; every person is a reviewer. The app refuses agent names (<C>claude</C>, <C>codex</C>, <C>agent</C>,{" "}
        <C>assistant</C>, <C>ai</C>, <C>bot</C>) as reviewers, and the policy in <C>.lastro.yaml</C> decides how many approvals an intent needs and
        whether the submitter counts.
      </Callout>

      <H2>Reading in your language</H2>
      <P>
        Texts keep the language they were written in: an AI step writes in the project's language at the time, and the proposal, its proofs and the features it
        writes record that language under <C>language</C> (no field means <C>en-US</C>). When a page holds texts in another language than the project's, a{" "}
        <C>Translate</C> button shows it machine-translated into the project's language, marked as a translation, with <C>Show original</C> to go back.
        Translation happens in the browser only: the browser's built-in translator (the Translator API in Chrome), else a bundled local model (NLLB-200, downloaded
        once and kept by the browser). Translations are cached in the browser's storage, keyed by a hash of the original, so a page opens translated again
        without the engine. Ids, code, links and decision and thread names are never sent to the engine. Nothing is written to <C>.lastro/</C> or git, and Lastro
        has no translate command: translation is a reading aid, not part of the framework.
      </P>
      <P>
        Reviews sent from a translated page are recorded for the original text as always. The proposal also notes, under <C>readInTranslation</C>, who reviewed
        it in translation and from which language into which, outside the hash, so approving never depends on a translation. The proposal's sidebar shows that note under Reviewers.
      </P>

      <H2>Evidence for each intent</H2>
      <P>
        Each intent card shows the feature's place in the <A to="runtime/feature-map">feature map</A> (its surfaces, what it depends on, what depends on it and
        what the change affects), the statechart of its <A to="runtime/state-machines">state-machine model</A> with the counterexample path, and its{" "}
        <A to="runtime/evidence">snapshots</A>: the before ones during review, then after the proof run the before and after side by side for screens, a
        structural diff for contracts and data, the changed rows for examples, and every proof's verdict with its counterexample. Unexpected changes are
        accepted there, and an intent beyond proof is signed off (its after screenshots become the references) or sent back with a request for changes.
      </P>

      <H2>Demonstrations</H2>
      <P>
        <C>lastro demonstrate</C> asks the calling agent to build each intent's demonstrations, and the app shows them on the intent in tabs named by their kind
        (Screenshot, Recording, Flowchart, Sequence, State machine, Data, Examples, Terminal, API contract). A bar on top offers the views that fit
        the kind. A screenshot: side by side, a slider that uncovers the after over the before, onion skin, before only and after only; a recording: side by side,
        before only and after only. A flowchart, sequence or state machine is drawn by Mermaid, bundled with the app and loaded only when a diagram opens: side by side,
        unified (one drawing that marks the nodes and edges that entered in green and the ones that left in red, struck; a sequence opens on it), before only, after only and code; a file
        Mermaid cannot draw shows its error and its text. Data and an API contract: differences (a JSON tree compared by the path of each value, marking
        what entered, left or changed and folding the rest; a CSV file is a table with its changed rows and cells marked; an API contract heads it with
        its method, path and status), side by side and text. A terminal looks like one, the command line set apart: side by side, unified, before only and after only. Examples:
        the changed rows (a toggle adds the rows around each change) and all rows, with the changes marked. On a screenshot or a diagram the bar also zooms and fits (Ctrl and the wheel zoom
        too), and dragging moves the picture, both sides together. Full screen opens any demonstration over the whole window, and Esc closes it. Above each side,
        a short sentence the agent wrote says what happens there; demonstrations built before those sentences open without them. A demonstration that could not be built shows the steps the
        agent tried, whether each worked and what is missing, with Set up this demonstration (the repository's tools and their status, from{" "}
        <C>.lastro/demonstrations/setup.json</C>), Try again and Skip; the side menu counts them. The buttons give the command to run in the agent's session.
      </P>
      <P>
        An intent's <A to="cli/overview~intent-kinds">kinds</A> show as chips in its full text, at the end of its demonstrations. Each demonstration its kinds require that was never generated is
        one more tab, with a red X: it says the demonstration was not generated, names the repository's guide for it, and Ask the agent to generate it gives{" "}
        <C>lastro demonstrate &lt;P&gt; --intents &lt;I&gt; --setup</C>. Such an intent has a red mark in the Changes menu. Amend edits the kinds too.
      </P>

      <H2>Following the implementation</H2>
      <P>
        Once a proposal is approved and its proofs derived, each <C>lastro prove</C> appends its run to{" "}
        <C>.lastro/proposals/P-&lt;slug&gt;.runs.jsonl</C>: when it ran, the commit and whether the tree had uncommitted changes, and every proof's
        outcome. The Runs tab draws that history and updates as new runs land, so you can watch an agent's implementation converge, see which intent
        started passing when, spot a regression the moment it appears, and open the counterexample of any run to troubleshoot.
      </P>

      <H2>Reviewing together</H2>
      <P>
        Collaboration is file-backed, like the rest of Lastro. Who you are is the avatar and name in the header: the
        account signed in to the GitHub CLI, else git's <C>user.name</C> with its initials (see <C>lastro whoami</C>). The page cannot change it, and every
        action is recorded as the reviewer the server found; with neither, the header says to run <C>gh auth login</C> and actions are refused. Everyone who opens the same server reviews the same files: actions are applied one at a time to the latest file, and every
        open page updates as soon as a file in <C>.lastro/</C> changes, whether a reviewer, an agent running the CLI, or a <C>git pull</C> changed it. Reviewers on
        other machines run the app on their own checkout and share the proposal file through git, like any other change.
      </P>
      <P>
        Recombining an after asks the LLM: with <C>ANTHROPIC_API_KEY</C> set on the server it calls Claude; without it, it writes the same{" "}
        <A to="cli/llm">handoff</A> request as the CLI to <C>.lastro/llm/</C>, an agent answers it, and you recombine again.
      </P>
    </>
  );
}

// ---------------------------------------------------------------------------
// Desktop app
// ---------------------------------------------------------------------------

export function PluginDesktop() {
  return (
    <>
      <H1>Desktop app</H1>
      <Lead>
        The review in a Windows app of its own, always open in the tray. It shows the same pages as the web, from the same server, and has no review screens of
        its own.
      </Lead>

      <H2>Install it</H2>
      <P>
        Each Lastro release on GitHub carries <C>Lastro_&lt;version&gt;_x64-setup.exe</C>. It installs for your user only, without administrator rights, and
        brings the <C>lastro</C> program and the review app with it: no Node.js and no Rust. The installer has no paid code-signing certificate, so Windows may
        show the SmartScreen warning the first time. There is no macOS or Linux version yet.
      </P>

      <H2>The repository and its server</H2>
      <P>
        The first time, the app asks for the repository's folder. A folder that is not a git repository, or with no <C>.lastro.yaml</C> in any of its worktrees,
        is refused, and the window says why. It shows one repository at a time; Change repository in the tray's menu picks another.
      </P>
      <P>
        The window opens the home of the repository's persistent server, the one of <A to="plugins/review-app"><C>lastro ui --hub</C></A>. What the app does
        depends on who answers on port 5170 (or <C>LASTRO_HUB_PORT</C>):
      </P>
      <DataTable
        head={["On the port", "The app"]}
        rows={[
          ["This repository's server", "uses it, and never stops it"],
          ["Nobody", "starts the server it brings, starts it again if it dies, and stops it when you quit"],
          ["Another repository's server, or another program", "says which, and offers to try again"],
        ]}
      />
      <P>A link to anywhere outside the server opens in your default browser.</P>

      <H2>In the tray</H2>
      <P>
        Closing the window keeps the app in the tray; a click on its icon, or opening the app again, brings the window back on the page it was on. Only Quit in
        the tray's menu ends it. The app starts with Windows, straight to the tray, until you turn off Start with Windows in that menu.
      </P>

      <H2>Notices</H2>
      <P>
        When a proposal in any worktree has more intents or decisions waiting for you than it had before, Windows shows a notice with its name and how many, also
        with the window closed. A click opens that proposal. The same wait is told once, and not at all while you have that proposal in front of you. The tray's
        icon has a red dot while anything waits.
      </P>
      <Callout title="Waits for the list of open proposals">
        The app reads what waits from the server, at <C>/api/waiting</C>. The server does not give it yet: it comes with the page that lists every open proposal
        in one place. Until then the app shows no notices.
      </Callout>

      <H2>Updates</H2>
      <P>
        The app looks for a new version when it opens and once a day, tells you when there is one, and installs it only when you accept. An update whose
        signature does not match is refused, and the app stays on the version it has.
      </P>
    </>
  );
}
