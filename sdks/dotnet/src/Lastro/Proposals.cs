using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Lastro;

// Features, proposals, intents and proofs (proposal/v1), field for field the TS SDK's
// (sdks/typescript/src/proposal.ts), so the CLIs share one .lastro/ workspace and compute the same hashes.
//
//   prose ─▶ PROPOSAL ─extract─▶ INTENTS (add / modify / remove one feature) ─▶ review ─▶ approve
//         ─derive─▶ PROOFS (pending) ─▶ code (anyone) ─▶ prove (+ every feature's proofs) ─▶ apply

/// <summary>How proposals are reviewed (the <c>review</c> block of <c>.lastro.yaml</c>).</summary>
public sealed class ProposalPolicy
{
    /// <summary>Distinct reviewers who must approve each intent. Default 1.</summary>
    public int Approvals { get; set; } = 1;
    /// <summary>Whether the person who submitted the prose counts as a reviewer. Default true.</summary>
    public bool SubmitterCanApprove { get; set; } = true;
}

/// <summary>A clause ("requires ⇒ ensures" for every input) or a scenario (one input and an expectation).</summary>
public sealed class ProofCheck
{
    /// <summary><c>clause</c>, <c>scenario</c>, <c>machine</c>, <c>driven</c> or <c>property</c>.</summary>
    public string Kind { get; set; } = "clause";
    /// <summary>A machine clause: <c>invariant</c>, <c>step</c> or <c>reach</c>.</summary>
    public string? Clause { get; set; }
    public Expr? Requires { get; set; }
    public Expr? Ensures { get; set; }
    public List<string>? Assumptions { get; set; }
    public Env? Input { get; set; }
    public Expr? Expect { get; set; }
    /// <summary>Driven and property: <c>{kind, locator}</c>, kept as written.</summary>
    public JsonNode? Surface { get; set; }
    /// <summary>Driven: <c>[{input, expect, reference?}]</c>, kept as written.</summary>
    public JsonNode? Steps { get; set; }
    /// <summary>Driven: the share of pixels a screenshot may change (absent when 0).</summary>
    public double? Tolerance { get; set; }
    /// <summary>Property: the actions to sequence, kept as written.</summary>
    public JsonNode? Actions { get; set; }
    public Expr? Invariant { get; set; }
    public string? Machine { get; set; }
    public List<string>? Events { get; set; }
}

/// <summary>A deterministic check of one intent. Once it passes and its proposal is applied, it belongs to its feature.</summary>
public sealed class ProofEntry
{
    /// <summary>A letter and a number (<c>PRF412</c>), given when it is first written; no reference and no hash has it.</summary>
    public string? Id { get; set; }
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    /// <summary>The intent it checks; null on a proof derived straight from its feature (<c>F-012.PF-01</c>).</summary>
    public string? Intent { get; set; }
    public string Feature { get; set; } = "";
    public string Model { get; set; } = "";
    public string Subject { get; set; } = "";
    public ProofCheck Check { get; set; } = new();
    /// <summary>
    /// The words each condition comes from: one quote per condition line of the readable notation
    /// (requires, then ensures; one for a scenario). Display-only: never part of a check or a verdict.
    /// </summary>
    public List<string>? Because { get; set; }
    /// <summary>The proof in Lean 4 (tactics) the derivation wrote, kept even when the kernel refuses it.</summary>
    public string? Lean { get; set; }
    /// <summary>The superseded proofs this one takes the place of.</summary>
    public List<string>? Replaces { get; set; }
    /// <summary><c>pending</c>, <c>passed</c> or <c>failed</c>.</summary>
    public string Status { get; set; } = "pending";
    public string? Verdict { get; set; }
    public string? Evidence { get; set; }
    /// <summary>The language its name and description were written in (P-022); absent means en-US.</summary>
    public string? Language { get; set; }
}

/// <summary>One thing the application does, as the code implements it, with the proofs that keep it working.</summary>
public sealed class Feature
{
    /// <summary>A letter and a number (<c>F81</c>), given when it is first written; no reference and no hash has it.</summary>
    public string? Id { get; set; }
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public List<ProofEntry> Proofs { get; set; } = [];
    /// <summary>Applied proposals that added or changed it.</summary>
    public List<string> History { get; set; } = [];
    /// <summary>How a user or client reaches it (see Features.cs); optional, so older files stay valid.</summary>
    public List<Surface>? Surfaces { get; set; }
    /// <summary>The ids of the features it needs to work.</summary>
    public List<string>? DependsOn { get; set; }
    /// <summary>The language its name and description were written in (P-022); absent means en-US.</summary>
    public string? Language { get; set; }
}

public sealed class ProofReplacement
{
    public string Proof { get; set; } = "";
    public string Reason { get; set; } = "";
}

/// <summary>Adds, modifies or removes one feature, in natural language.</summary>
/// <remarks>
/// An intent is one decision of the change. Its own Change, Feature, Replaces and Sentence are the first feature it affects
/// and Also holds the others, so an intent on one feature keeps the format and the hash it always had. Read them all with
/// <see cref="Affects"/>.
/// </remarks>
public sealed class ProposalIntent : IIntentAffect
{
    public string Id { get; set; } = "";
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    /// <summary><c>add</c>, <c>modify</c> or <c>remove</c>.</summary>
    public string Change { get; set; } = "add";
    public string Feature { get; set; } = "";
    public string Provability { get; set; } = "formal";
    public string? BeyondProofReason { get; set; }
    public SourceSpan Source { get; set; } = new();
    public List<ProofReplacement> Replaces { get; set; } = [];
    /// <summary><c>proposed</c>, <c>approved</c>, <c>amended</c> or <c>rejected</c>.</summary>
    public string Status { get; set; } = "proposed";
    public List<string> Approvals { get; set; } = [];
    public string? ReviewNote { get; set; }
    public string? OriginalDescription { get; set; }
    /// <summary>Kept as written (the TS SDK's bootstrap sets it), so hashes match.</summary>
    public JsonNode? Grounds { get; set; }
    /// <summary>Pictures extracted with the intent (P-009). The proposal's hash covers them, so approving the intent approves them.</summary>
    public List<IntentView>? Views { get; set; }
    /// <summary>
    /// The sentence of its feature's description the intent changes, before and after, copied verbatim ("" for a sentence
    /// it adds or removes). Covered by the proposal's hash. Absent on intents extracted before P-024 (D5).
    /// </summary>
    public IntentSentence? Sentence { get; set; }
    /// <summary>
    /// What the intent changes, from Lastro's fixed list (P-025): they decide its required demonstrations. Covered by the
    /// proposal's hash. Absent on intents extracted before P-025, which require none.
    /// </summary>
    public List<string>? Kinds { get; set; }
    /// <summary>The other features the decision affects; null when there is only one.</summary>
    public List<IntentAffect>? Also { get; set; }
    /// <summary>Features a reviewer took off the list when amending.</summary>
    public List<IntentAffect>? Dropped { get; set; }
    /// <summary>Set when an approved or amended intent came back to review after a re-extraction: what the reviewer had approved. The next review of the intent clears it.</summary>
    public PreviousWording? Previous { get; set; }

    /// <summary>Every feature the intent affects, the first one first.</summary>
    public List<IIntentAffect> Affects() => [this, .. Also ?? []];

    /// <summary>How the intent affects one feature; null when it does not.</summary>
    public IIntentAffect? AffectOf(string feature) => Affects().FirstOrDefault(a => a.Feature == feature);
}

/// <summary>How an intent affects one feature: the intent itself for the first one, an <see cref="IntentAffect"/> for the others.</summary>
public interface IIntentAffect
{
    string Change { get; }
    string Feature { get; }
    List<ProofReplacement> Replaces { get; set; }
    IntentSentence? Sentence { get; }
}

/// <summary>One feature an intent affects: how, the sentence it changes there, and the proofs of that feature it replaces.</summary>
public sealed class IntentAffect : IIntentAffect
{
    /// <summary><c>add</c>, <c>modify</c> or <c>remove</c>.</summary>
    public string Change { get; set; } = "add";
    public string Feature { get; set; } = "";
    public List<ProofReplacement> Replaces { get; set; } = [];
    /// <summary>
    /// The sentence of the feature's description the intent changes, before and after, copied verbatim ("" for a sentence
    /// it adds or removes). Covered by the proposal's hash. Absent on intents extracted before P-024 (D5).
    /// </summary>
    public IntentSentence? Sentence { get; set; }
}

/// <summary>An intent's sentence of its feature, before and after (P-024, D5).</summary>
public sealed class IntentSentence
{
    public string Before { get; set; } = "";
    public string After { get; set; } = "";
}

/// <summary>The wording a reviewer approved before a re-extraction sent the intent back to review.</summary>
public sealed class PreviousWording
{
    public string Description { get; set; } = "";
    /// <summary>The slug of the (first) feature the approved intent changed.</summary>
    public string Feature { get; set; } = "";
    /// <summary>The slugs of every feature it affected, when there were several.</summary>
    public List<string>? Features { get; set; }
    public List<string> Approvals { get; set; } = [];
    /// <summary>The views the reviewer approved, when the approved intent had any.</summary>
    public List<IntentView>? Views { get; set; }
}

/// <summary>What a proposal does to one feature.</summary>
public sealed class FeatureChange
{
    public string Feature { get; set; } = "";
    public string Slug { get; set; } = "";
    public string Change { get; set; } = "add";
    public string Name { get; set; } = "";
    /// <summary>modify: the feature's name before a change that renames it; null (omitted, so hashes stay) otherwise.</summary>
    public string? RenamedFrom { get; set; }
    /// <summary>Copied from the feature by the SDK (modify and remove), never by the LLM.</summary>
    public string? Before { get; set; }
    /// <summary>The complete new description, every intent combined (add and modify).</summary>
    public string? After { get; set; }
    public List<string> Intents { get; set; } = [];
    /// <summary>Set when an intent of this feature was amended or rejected: After must be rewritten.</summary>
    public bool? Stale { get; set; }
    /// <summary>add/modify: the surfaces and dependencies after the change (a modify keeps those it does not remove).</summary>
    public List<Surface>? Surfaces { get; set; }
    public List<string>? DependsOn { get; set; }
}

public sealed class ProposalDecision
{
    public string Id { get; set; } = "";
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary><c>extraction</c>, <c>derivation</c> or <c>consistency-check</c>.</summary>
    public string Origin { get; set; } = "extraction";
    public string Question { get; set; } = "";
    public List<DecisionOption> Options { get; set; } = [];
    public int Recommended { get; set; }
    public List<string> Intents { get; set; } = [];
    public int? Chosen { get; set; }
    public string? AnsweredBy { get; set; }
}

public sealed class ThreadComment
{
    public string By { get; set; } = "";
    public string Text { get; set; } = "";
    /// <summary>In an agent's reply, the pieces of the intent's text it changed since the thread started.</summary>
    public List<WordingChange>? Change { get; set; }
}

/// <summary>One piece of an intent's text before and after an agent changed it.</summary>
public sealed class WordingChange
{
    public string Before { get; set; } = "";
    public string After { get; set; } = "";
}

/// <summary>A review conversation on an intent, a proof, a feature or the prose.</summary>
public sealed class ReviewThread
{
    public string Id { get; set; } = "";
    public string On { get; set; } = "";
    public string By { get; set; } = "";
    public List<ThreadComment> Comments { get; set; } = [];
    public bool Resolved { get; set; }
    public string? ResolvedBy { get; set; }
    /// <summary><c>question</c>, which changes nothing, or <c>change</c>; null in threads started before types, which count as change requests.</summary>
    public string? Type { get; set; }
    /// <summary>What the intent said when the thread started: its description, then its sentence in each feature.</summary>
    public List<string>? Wording { get; set; }
}

/// <summary>The input that breaks a proof and what the code returned.</summary>
public sealed class ProofCounterexample
{
    /// <summary>JSON as the run wrote it: a driven step's input and output can nest objects.</summary>
    public JsonNode Input { get; set; } = new JsonObject();
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)]
    public JsonNode? Output { get; set; }
    /// <summary>What the code said when it failed on this input, instead of an output.</summary>
    public string? Error { get; set; }
}

/// <summary>One proof's result in a run.</summary>
public sealed class ProofOutcome
{
    public string Proof { get; set; } = "";
    public string Feature { get; set; } = "";
    public string? Intent { get; set; }
    /// <summary>
    /// <c>proposal</c> (derived for it), <c>regression</c> (a feature's passed proof), <c>superseded</c> (replaced by it)
    /// or <c>feature</c> (a feature's pending or failed proof, derived from its description).
    /// </summary>
    public string Role { get; set; } = "proposal";
    public string Verdict { get; set; } = "not-run";
    public bool Passed { get; set; }
    public ProofCounterexample? Counterexample { get; set; }
    public string? Note { get; set; }
    /// <summary>When the run this result was reused from happened (ISO 8601); null when the proof ran now.</summary>
    public string? ReusedFrom { get; set; }
}

/// <summary>The result of proving a proposal (or of <c>regress</c>).</summary>
public sealed class ProposalRun
{
    public bool Ok { get; set; }
    public List<ProofOutcome> Outcomes { get; set; } = [];
    public List<string> Regressions { get; set; } = [];
    /// <summary>Proofs of any role that could not run on this machine (verdict not-run). Absent in runs recorded before it existed.</summary>
    public List<string>? NotRun { get; set; }
    public List<string> ReplacedStillPass { get; set; } = [];
    public List<string> Unproved { get; set; } = [];
}

/// <summary>A reviewer's waiver of a regression that could not run on this machine.</summary>
public sealed class Waiver
{
    public string Proof { get; set; } = "";
    public string By { get; set; } = "";
    public string Reason { get; set; } = "";
    public string At { get; set; } = "";
}

/// <summary>The problem a proposal solves, and who corrected the extraction's reading of it.</summary>
public sealed class ProblemStatement
{
    public string Text { get; set; } = "";
    /// <summary>What the extraction wrote, once a reviewer corrected it.</summary>
    public string? Original { get; set; }
    public string? By { get; set; }
}

/// <summary>One change: its prose, the intents extracted from it, its review and its proofs.</summary>
public sealed class Proposal
{
    public string Lastro { get; set; } = "proposal/v1";
    /// <summary>A letter and a number (<c>P12</c>), given when it is first written; no reference and no hash has it.</summary>
    public string? Id { get; set; }
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    /// <summary>Written by the extraction, corrected by a reviewer. Outside the reviewed core; absent before it existed.</summary>
    public ProblemStatement? Problem { get; set; }
    /// <summary><c>open</c>, <c>changes-requested</c>, <c>approved</c>, <c>proving</c>, <c>proved</c>, <c>applied</c> or <c>closed</c>.</summary>
    public string Status { get; set; } = "open";
    public string SubmittedBy { get; set; } = "";
    public string Prose { get; set; } = "";
    public string Baseline { get; set; } = "";
    public List<ProposalIntent> Intents { get; set; } = [];
    public List<FeatureChange> Features { get; set; } = [];
    public List<ProposalDecision> Decisions { get; set; } = [];
    public List<ReviewThread> Threads { get; set; } = [];
    public List<string> NotPromised { get; set; } = [];
    public ProposalPolicy Policy { get; set; } = new();
    public List<ProofEntry> Proofs { get; set; } = [];
    public List<string> Supersedes { get; set; } = [];
    public ProposalRun? LastRun { get; set; }
    /// <summary>Regressions a reviewer waived because they could not run here (not-run in the last run). Outside the approval hash.</summary>
    public List<Waiver>? Waivers { get; set; }
    public string? Hash { get; set; }
    /// <summary>Kept as written (the TS SDK's bootstrap sets them); approval binds them when present.</summary>
    public JsonNode? Origin { get; set; }
    public JsonNode? Setup { get; set; }
    /// <summary>The before and after snapshots kept under .lastro/docs/, with their SHA-256 (see Snapshots.cs).</summary>
    public List<SnapshotRecord>? Snapshots { get; set; }
    /// <summary>Each after snapshot paired with its before.</summary>
    public List<Comparison>? Comparisons { get; set; }
    /// <summary>Example changes no approved clause explains; each waits for the policy's acceptances.</summary>
    public List<UnexpectedChange>? Unexpected { get; set; }
    /// <summary>Reviewers' looks at intents beyond proof for human judgment, after the proof run.</summary>
    public List<SignOff>? Signoffs { get; set; }
    /// <summary>The Mermaid drawings of the state-machine models the proofs use, by model name.</summary>
    public Dictionary<string, string>? Statecharts { get; set; }
    /// <summary>The language its texts were written in (P-022); absent means en-US. Outside the reviewed core.</summary>
    public string? Language { get; set; }
    /// <summary>Reviewers who read it in translation (P-022). Outside the reviewed core: it never changes the hash.</summary>
    public List<TranslatedRead>? ReadInTranslation { get; set; }
    /// <summary>Reviews given in the chat, each with the reviewer's exact phrase (see Chat.cs). Outside the reviewed core.</summary>
    public List<ChatAnswer>? ChatAnswers { get; set; }
    /// <summary>Where <c>lastro share</c> had its document published, to update it there. Outside the reviewed core.</summary>
    public PublishedDocument? Document { get; set; }
    /// <summary>The branch it is worked on, when it is not the main one. Outside the reviewed core.</summary>
    public string? Branch { get; set; }
    /// <summary>The pull requests that carry its work, in stack order (<c>lastro link</c>). Outside the reviewed core.</summary>
    public List<PullRequestLink>? PullRequests { get; set; }
    /// <summary>Every extraction since it left draft, oldest first. Outside the reviewed core.</summary>
    public List<Revision>? Revisions { get; set; }
    /// <summary>Set by apply: what it replaced, so an amendment can take the apply back. Outside the reviewed core.</summary>
    public AppliedFrom? AppliedFrom { get; set; }
    /// <summary>Set when it was applied with proofs that had not passed: the enforcement level then and those proofs.</summary>
    public AppliedWith? AppliedWith { get; set; }
}

/// <summary>The enforcement level an apply ran under and the proofs, new and regression, that had not passed.</summary>
public sealed class AppliedWith
{
    public string Enforcement { get; set; } = "required";
    public List<string> Unpassed { get; set; } = [];

    /// <summary>How the Markdown records an apply with proofs that had not passed.</summary>
    public List<string> Lines() =>
        EngineProcess.Call<List<string>>("appliedWithLines", this);
}

/// <summary>Every problem found in an LLM answer or a refused step.</summary>
public sealed class ProposalException(IReadOnlyList<string> problems) : Exception("Invalid proposal:\n - " + string.Join("\n - ", problems))
{
    public IReadOnlyList<string> Problems { get; } = problems;
}

/// <summary>The input of a proposal's extraction.</summary>
/// <remarks><paramref name="Models"/> are the models views may name; <paramref name="Warnings"/>, when given, receives one line per dropped view.</remarks>
/// <remarks>An empty <paramref name="Slug"/> is the answer's.</remarks>
public sealed record ProposeInput(string Slug, string Prose, string SubmittedBy, IReadOnlyList<Feature> Features, ProposalPolicy Policy, Proposal? Previous = null,
    IReadOnlyDictionary<string, Model>? Models = null, List<string>? Warnings = null);

/// <summary>What proofs may name: the declared models (in config order) and subjects.</summary>
public sealed record ProofSetup(IReadOnlyDictionary<string, Model> Models, IReadOnlyList<string> Subjects, IReadOnlyDictionary<string, MachineModel>? Machines = null);

/// <summary>The code under proof by subject name, and the models.</summary>
public sealed record RunOptions(IReadOnlyDictionary<string, Subject> Subjects, IReadOnlyDictionary<string, Model> Models, VerifyOptions? Verify = null,
    IReadOnlyDictionary<string, MachineModel>? Machines = null, IDriveRunner? Drive = null);

/// <summary>An applied proposal; <paramref name="Unpassed"/> are the proofs, new and regression, that had not passed (only under warn or none).</summary>
public sealed record Applied(Proposal Proposal, List<Feature> Features, List<string> Written, List<string> Removed, string Baseline, List<string> Unpassed);

public static partial class Proposals
{
    public static readonly string[] ChangeKinds = ["add", "modify", "remove"];

    /// <summary>Whether the text is an id: <c>P12</c>, <c>F81</c>, <c>PRF412</c>.</summary>
    public static bool IsId(string text) => EngineProcess.Call<bool>("isId", text);

    /// <summary>
    /// The proposal, feature or proof (the kind) a person names by its slug, its id in any case, or its old prefixed id
    /// (<c>P-&lt;slug&gt;</c>, <c>F-&lt;slug&gt;</c>); null when there is none.
    /// </summary>
    public static T? ItemOf<T>(IReadOnlyList<T> items, string kind, string text) where T : class =>
        EngineProcess.Call<T?>("itemOf", items, kind, text);

    /// <summary>A proposal written before ids had numbers, as it is written now, its approval as valid as it was.</summary>
    public static Proposal Modern(JsonNode p) => EngineProcess.Call<Proposal>("modernProposal", p);

    /// <summary>A proof's file name in its feature's proofs/: <c>&lt;slug&gt;.json</c>.</summary>
    public static string FileNameOf(string slug) => $"{slug}.json";

    /// <summary>sha256 over the canonical features without their proofs: what the prose was read against.</summary>
    public static string BaselineOf(IEnumerable<Feature> features) =>
        EngineProcess.Call<string>("baselineOf", features);

    /// <summary>Whitespace- and case-insensitive search, so a quote with reflowed lines still anchors.</summary>
    public static SourceSpan? Anchor(string prose, string quote) =>
        EngineProcess.Call<SourceSpan?>("anchor", prose, quote);

    /// <summary>Builds a proposal from the extract step's answer. Throws <see cref="ProposalException"/> with every problem found.</summary>
    public static Proposal FromExtraction(ProposeInput input, JsonNode? answer)
    {
        var r = EngineProcess.Call<JsonObject>("proposalFromExtraction", new { slug = input.Slug == "" ? null : input.Slug, input.Prose, input.SubmittedBy, input.Features, input.Policy, input.Models }, answer);
        input.Warnings?.AddRange(LastroJson.FromNode<List<string>>(r["warnings"]));
        return LastroJson.FromNode<Proposal>(r["proposal"]);
    }

    /// <summary>
    /// Carries a previous review over to a fresh extraction of edited prose, like a pull request keeps the
    /// approvals of untouched files. Same rules as the TS SDK's carryProposalReview: intents match on the
    /// features they affect and how (in any order), description, views and kinds; an approved or amended intent that comes back keeps the approved wording as Previous.
    /// </summary>
    public static Proposal CarryReview(Proposal previous, Proposal next) =>
        EngineProcess.Call<Proposal>("carryProposalReview", previous, next);

    /// <summary>Approvals that count under the proposal's policy.</summary>
    public static List<string> CountedApprovals(Proposal p, ProposalIntent it) =>
        EngineProcess.Call<List<string>>("countedApprovals", p, it);

    /// <summary>Intents that go forward to derivation and implementation.</summary>
    public static List<ProposalIntent> ForwardIntents(Proposal p) =>
        EngineProcess.Call<List<ProposalIntent>>("forwardIntents", p);

    /// <summary>Feature changes that still apply (at least one intent not rejected).</summary>
    public static List<FeatureChange> LiveChanges(Proposal p) =>
        EngineProcess.Call<List<FeatureChange>>("liveChanges", p);

    /// <summary>What blocks approval: unreviewed intents, missing approvals, stale features, open decisions and threads.</summary>
    public static List<string> Pending(Proposal p) =>
        EngineProcess.Call<List<string>>("pendingProposal", p);

    public static List<string> SupersedesOf(Proposal p) =>
        EngineProcess.Call<List<string>>("supersedesOf", p);

    /// <summary>True when the reviewed part has not changed since approval.</summary>
    public static bool IsApproved(Proposal p) =>
        EngineProcess.Call<bool>("isProposalApproved", p);

    /// <summary>The status that follows from the proposal's content (applied and closed are kept).</summary>
    public static Proposal WithStatus(Proposal p) =>
        EngineProcess.Call<Proposal>("withStatus", p);

    public static ProposalReview Review(Proposal p, string reviewer) => new(p, reviewer);

    /// <summary>
    /// Approves a fully reviewed proposal. The hash binds the baseline: if the features changed since
    /// extraction, the approval is refused and the prose must be extracted again.
    /// </summary>
    public static Proposal Approve(Proposal p, IReadOnlyList<Feature> features) =>
        EngineProcess.Call<Proposal>("approveProposal", p, features);
}

/// <summary>One person's review of a proposal. Chain the actions, then call <see cref="Done"/>.</summary>
public sealed class ProposalReview
{
    private Proposal _p;
    private readonly string _reviewer;

    public ProposalReview(Proposal proposal, string reviewer)
    {
        _p = proposal;
        _reviewer = reviewer;
        Act(new { type = "" });
    }

    private ProposalReview Act(object action)
    {
        _p = EngineProcess.Call<Proposal>("review", _p, _reviewer, action);
        return this;
    }

    /// <summary>Signs intents. Approving an intent accepts the replacement of the proofs it lists.</summary>
    public ProposalReview Approve(params string[] ids) =>
        Act(new { type = "approve", intents = ids });

    /// <summary>Approves every intent that is not rejected.</summary>
    public ProposalReview ApproveAll() =>
        Act(new { type = "approve-all" });

    /// <summary>
    /// Rewrites an intent, and its kinds when given (P-025, D1). <paramref name="drop"/> takes features (ids or
    /// slugs) off its list. It needs approval again; the after of every feature it affects becomes stale.
    /// </summary>
    public ProposalReview Amend(string id, string description, IReadOnlyList<string>? kinds = null, IReadOnlyList<string>? drop = null) =>
        Act(new { type = "amend", intent = id, description, kinds, drop = drop ?? [] });

    /// <summary>The intent should not be built, in any feature. Their afters become stale.</summary>
    public ProposalReview Reject(string id, string note) =>
        Act(new { type = "reject", intent = id, note });

    /// <summary>Writes a feature's after by hand (or the LLM's recombination). Its intents need review again.</summary>
    public ProposalReview RewriteAfter(string feature, string after, string? name = null) =>
        Act(new { type = "rewrite", feature, after, name });

    public ProposalReview Answer(string decisionId, int option) =>
        Act(new { type = "answer", decision = decisionId, option });

    /// <summary>Starts a thread on an intent, a proof, a feature or the prose: a <c>question</c>, which changes nothing, or a <c>change</c> request.</summary>
    public ProposalReview Comment(string on, string text, string? kind = null) =>
        Act(new { type = "comment", on, text, kind });

    /// <summary>The one action an agent may take under its own name.</summary>
    public ProposalReview Reply(string threadId, string text) =>
        Act(new { type = "reply", thread = threadId, text });

    /// <summary>Threads are resolved by whoever started them or by the submitter.</summary>
    public ProposalReview Resolve(string threadId) =>
        Act(new { type = "resolve", thread = threadId });

    /// <summary>
    /// After the proof run, signs off an intent beyond proof for human judgment, having looked at its before and after
    /// snapshots. Reference screenshots come from driven scenarios, which only the TS SDK runs.
    /// </summary>
    public ProposalReview SignOff(string intentId, params string[] references) =>
        Act(new { type = "signoff", intent = intentId, references });

    /// <summary>Makes an after screenshot the reference of its driven scenario step; in this port no after snapshot is one.</summary>
    public ProposalReview Reference(string reference) =>
        Act(new { type = "reference", reference });

    /// <summary>After the proof run, requests changes on an intent beyond proof for human judgment.</summary>
    public ProposalReview RequestChanges(string intentId, string note) =>
        Act(new { type = "request-changes", intent = intentId, note });

    /// <summary>Accepts an unexpected change (U1, U2...): its new output is intended.</summary>
    public ProposalReview Accept(string changeId) =>
        Act(new { type = "accept", change = changeId });

    /// <summary>Ends the review. Any change after approval withdraws it: derived proofs and runs go with it.</summary>
    public Proposal Done() =>
        EngineProcess.Call<Proposal>("reviewed", _p);
}
