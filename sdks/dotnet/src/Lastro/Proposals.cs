using System.Globalization;
using System.Text.Json;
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
    public string Id { get; set; } = "";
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
    public string Id { get; set; } = "";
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

    /// <summary>Takes features off the list, remembering them in <see cref="Dropped"/>. At least one stays.</summary>
    internal void Drop(IReadOnlyCollection<string> features)
    {
        var all = Affects().Select(a => new IntentAffect { Change = a.Change, Feature = a.Feature, Replaces = a.Replaces, Sentence = a.Sentence }).ToList();
        foreach (var f in features)
            if (!all.Any(a => a.Feature == f)) throw new InvalidOperationException($"{Id} does not affect {f}");
        var kept = all.Where(a => !features.Contains(a.Feature)).ToList();
        if (kept.Count == 0) throw new InvalidOperationException($"{Id}: an intent affects at least one feature; reject it instead");
        (Change, Feature, Replaces, Sentence) = (kept[0].Change, kept[0].Feature, kept[0].Replaces, kept[0].Sentence);
        Also = kept.Count > 1 ? kept[1..] : null;
        Dropped = [.. Dropped ?? [], .. all.Where(a => features.Contains(a.Feature))];
    }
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
}

/// <summary>The input that breaks a proof and what the code returned.</summary>
public sealed class ProofCounterexample
{
    /// <summary>JSON as the run wrote it: a driven step's input and output can nest objects.</summary>
    public JsonNode Input { get; set; } = new JsonObject();
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)]
    public JsonNode? Output { get; set; }

    public static JsonNode? Of(Env? e) => e is null ? null : LastroJson.ToNode(e);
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
    public bool? EnginesAgree { get; set; }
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
    public string Id { get; set; } = "";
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
    public List<string> Lines() => [$"Applied under enforcement `{Enforcement}` with proofs that had not passed:", "", .. Unpassed.Select(id => $"- `{id}`")];
}

/// <summary>Every problem found in an LLM answer or a refused step.</summary>
public sealed class ProposalException(IReadOnlyList<string> problems) : Exception("Invalid proposal:\n - " + string.Join("\n - ", problems))
{
    public IReadOnlyList<string> Problems { get; } = problems;
}

/// <summary>The input of a proposal's extraction.</summary>
/// <remarks><paramref name="Models"/> are the models views may name; <paramref name="Warnings"/>, when given, receives one line per dropped view.</remarks>
/// <remarks>An empty <paramref name="Id"/> is <c>P-&lt;slug&gt;</c> from the answer's slug.</remarks>
public sealed record ProposeInput(string Id, string Prose, string SubmittedBy, IReadOnlyList<Feature> Features, ProposalPolicy Policy, Proposal? Previous = null,
    IReadOnlyDictionary<string, Model>? Models = null, List<string>? Warnings = null);

/// <summary>What proofs may name: the declared models (in config order) and subjects.</summary>
public sealed record ProofSetup(IReadOnlyDictionary<string, Model> Models, IReadOnlyList<string> Subjects, IReadOnlyDictionary<string, MachineModel>? Machines = null);

/// <summary>The code under proof by subject name, the models, and optionally the Rust prover.</summary>
public sealed record RunOptions(IReadOnlyDictionary<string, Subject> Subjects, IReadOnlyDictionary<string, Model> Models, IRustProver? Rust = null, VerifyOptions? Verify = null,
    IReadOnlyDictionary<string, MachineModel>? Machines = null, IDriveRunner? Drive = null)
{
    /// <summary>How many pairs of model and subject run at once; with more than 1, the subjects are called by several at the same time.</summary>
    public int Jobs { get; init; } = 1;
    /// <summary>The subjects that run alone, with no other at the same time.</summary>
    public IReadOnlySet<string>? Exclusive { get; init; }
    /// <summary>Gives back the results of the pairs in which nothing changed.</summary>
    public IPairReuse? Reuse { get; init; }
}

/// <summary>The result of <c>Proposals.Apply</c>.</summary>
/// <summary>An applied proposal; <paramref name="Unpassed"/> are the proofs, new and regression, that had not passed (only under warn or none).</summary>
public sealed record Applied(Proposal Proposal, List<Feature> Features, List<string> Written, List<string> Removed, string Baseline, List<string> Unpassed);

public static partial class Proposals
{
    public static readonly string[] ChangeKinds = ["add", "modify", "remove"];

    public static readonly Regex Slug = new("^[a-z0-9]+(-[a-z0-9]+)*$", RegexOptions.CultureInvariant);

    private static readonly string[] Reasons = ["external-code", "world-facts", "termination-timing", "human-judgment", "unstated"];

    private static string Pad(int n, int width) => n.ToString(CultureInfo.InvariantCulture).PadLeft(width, '0');

    /// <summary>A feature's id: its type prefix and its slug (<c>F-extract-intents</c>). Ids carry no number.</summary>
    public static string FeatureIdOf(string slug) => $"F-{slug}";

    /// <summary>A proposal's id: <c>P-&lt;proposal-slug&gt;</c>.</summary>
    public static string ProposalIdOf(string slug) => $"P-{slug}";

    /// <summary>A proof's id: its slug and the feature it guards, <c>P-&lt;proof-slug&gt;.F-&lt;feature-slug&gt;</c>.</summary>
    public static string ProofIdOf(string slug, string feature) => $"P-{slug}.{feature}";

    /// <summary>The slug inside a prefixed id (<c>F-extract-intents</c> -> <c>extract-intents</c>).</summary>
    public static string SlugOfId(string id) => Regex.Replace(id, "^[A-Z]-", "");

    /// <summary>A proof's file name in its feature's proofs/: <c>&lt;proof-id&gt;.json</c>.</summary>
    public static string FileNameOf(string id) => $"{id}.json";

    /// <summary>sha256 over the canonical features without their proofs: what the prose was read against.</summary>
    public static string BaselineOf(IEnumerable<Feature> features)
    {
        var core = new JsonArray();
        foreach (var u in features.OrderBy(u => u.Id, StringComparer.Ordinal))
            core.Add(new JsonObject { ["id"] = u.Id, ["slug"] = u.Slug, ["name"] = u.Name, ["description"] = u.Description });
        return "sha256:" + Canonical.Sha256Hex(JsJson.Canonical(core));
    }

    /// <summary>Whitespace- and case-insensitive search, so a quote with reflowed lines still anchors.</summary>
    public static SourceSpan? Anchor(string prose, string quote)
    {
        var exact = string.IsNullOrEmpty(quote) ? -1 : prose.IndexOf(quote, StringComparison.Ordinal);
        if (exact >= 0) return new SourceSpan { Quote = quote, Start = exact, End = exact + quote.Length };
        var words = quote.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        if (words.Length == 0) return null;
        var m = Regex.Match(prose, string.Join("\\s+", words.Select(Regex.Escape)), RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        return m.Success ? new SourceSpan { Quote = m.Value, Start = m.Index, End = m.Index + m.Length } : null;
    }

    private static string S(JsonNode? n) => n is JsonValue v && v.GetValueKind() == JsonValueKind.String ? v.GetValue<string>() : "";

    private static int I(JsonNode? n) => n is JsonValue v && v.GetValueKind() == JsonValueKind.Number ? (int)v.GetValue<double>() : 0;

    private static List<JsonNode?> A(JsonNode? n) => n is JsonArray a ? [.. a] : [];

    private static List<DecisionOption> Options(JsonNode? n) =>
        A(n).Select(o => new DecisionOption { Label = S(o?["label"]), Consequence = S(o?["consequence"]) }).ToList();

    private static string ChangeWord(string k) => k == "add" ? "added" : k == "modify" ? "modified" : "removed";

    /// <summary>Builds a proposal from the extract step's answer. Throws <see cref="ProposalException"/> with every problem found.</summary>
    public static Proposal FromExtraction(ProposeInput input, JsonNode? answer)
    {
        var o = answer as JsonObject ?? throw new ProposalException(["the extraction is not a JSON object"]);
        var (prose, features) = (input.Prose, input.Features);
        var id = string.IsNullOrEmpty(input.Id) ? ProposalIdOf(S(o["slug"])) : input.Id;
        var problems = new List<string>();
        Feature? BySlug(string s) => features.FirstOrDefault(u => u.Slug == s);
        var reserved = new List<(string Slug, string Id)>();
        string? UcId(string slug, string change)
        {
            if (BySlug(slug) is { } e) return e.Id;
            if (change != "add") return null;
            var r = reserved.FirstOrDefault(x => x.Slug == slug);
            if (r.Id is not null) return r.Id;
            var nid = FeatureIdOf(slug);
            reserved.Add((slug, nid));
            return nid;
        }
        var outSlug = S(o["slug"]);
        if (!Slug.IsMatch(outSlug)) problems.Add($"proposal slug \"{outSlug}\" is not kebab-case");
        IntentAffect AffectFrom(string iid, JsonNode? a)
        {
            var (change, ucSlug) = (S(a?["change"]), S(a?["feature"]));
            if (!ChangeKinds.Contains(change)) problems.Add($"{iid}: unknown change \"{change}\"");
            var existing = BySlug(ucSlug);
            if (change == "add" && existing is not null) problems.Add($"{iid}: add names existing feature {existing.Id} ({ucSlug}); an add names a new slug");
            if (change != "add" && existing is null) problems.Add($"{iid}: {change} names unknown feature \"{ucSlug}\"");
            if (change == "add" && !Slug.IsMatch(ucSlug)) problems.Add($"{iid}: new feature slug \"{ucSlug}\" is not kebab-case");
            var feature = UcId(ucSlug, change) ?? ucSlug;
            var replaces = A(a?["replaces"]).Select(r => new ProofReplacement { Proof = S(r?["proof"]), Reason = S(r?["reason"]) }).ToList();
            if (change == "remove" && existing is not null) replaces = existing.Proofs.Select(p => new ProofReplacement { Proof = p.Id, Reason = "the feature is removed" }).ToList();
            else if (change == "add" && replaces.Count > 0) problems.Add($"{iid}: an add cannot replace proofs");
            else
                foreach (var r in replaces)
                {
                    var owner = features.FirstOrDefault(u => u.Proofs.Any(p => p.Id == r.Proof));
                    if (owner is null) problems.Add($"{iid}: replaces unknown proof {r.Proof}");
                    else if (owner.Id != feature) problems.Add($"{iid}: replaces {r.Proof}, which belongs to {owner.Id}, not {feature}");
                }
            return new IntentAffect
            {
                Change = change, Feature = feature, Replaces = replaces,
                Sentence = a is JsonObject an && (an.ContainsKey("sentenceBefore") || an.ContainsKey("sentenceAfter"))
                    ? new IntentSentence { Before = S(a["sentenceBefore"]), After = S(a["sentenceAfter"]) } : null,
            };
        }
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var intents = new List<ProposalIntent>();
        var n = 0;
        foreach (var d in A(o["intents"]))
        {
            var iid = $"{id}.I-{Pad(++n, 2)}";
            var (slug, quote, provability) = (S(d?["slug"]), S(d?["quote"]), S(d?["provability"]));
            if (!Slug.IsMatch(slug)) problems.Add($"{iid}: slug \"{slug}\" is not kebab-case");
            if (!seen.Add(slug)) problems.Add($"{iid}: duplicate intent slug \"{slug}\"");
            var source = Anchor(prose, quote);
            if (source is null) problems.Add($"{iid}: quote not found in prose: \"{quote}\"");
            var rawReason = S(d?["beyondProofReason"]);
            var reason = rawReason is "" or "none" ? null : rawReason;
            if (provability == "beyond-proof" && reason is null) problems.Add($"{iid}: beyond-proof intent needs a beyondProofReason");
            if (reason is not null && !Reasons.Contains(reason)) problems.Add($"{iid}: unknown beyondProofReason \"{reason}\"");
            // An answer written before the list existed names its only feature directly.
            List<JsonNode?> listed = d?["affects"] is JsonArray la ? [.. la] : [d];
            if (listed.Count == 0)
            {
                problems.Add($"{iid}: an intent affects at least one feature");
                listed = [new JsonObject { ["change"] = "modify", ["feature"] = "" }];
            }
            var affects = new List<IntentAffect>();
            for (var k = 0; k < listed.Count; k++)
            {
                var at = S(listed[k]?["feature"]);
                if (listed.Take(k).Any(x => S(x?["feature"]) == at)) problems.Add($"{iid}: lists {at} twice");
                affects.Add(AffectFrom(iid, listed[k]));
            }
            var (views, warnings) = Views.CheckAll(iid, d?["views"], input.Models);
            input.Warnings?.AddRange(warnings);
            List<string>? kinds = null;
            if (d is JsonObject dk && dk.ContainsKey("kinds"))
            {
                if (dk["kinds"] is not JsonArray { Count: > 0 } ka) problems.Add($"{iid}: an intent has at least one kind");
                else
                {
                    foreach (var k in ka.Where(k => !IntentKinds.IsKind(S(k))))
                        problems.Add($"{iid}: unknown kind \"{(k is JsonValue kv && kv.TryGetValue<string>(out var ks) ? ks : k?.ToJsonString() ?? "null")}\" (kinds: {string.Join(", ", IntentKinds.All)})");
                    kinds = IntentKinds.Ordered(ka.Select(S));
                }
            }
            intents.Add(new ProposalIntent
            {
                Id = iid, Slug = slug, Name = S(d?["name"]), Description = S(d?["description"]), Change = affects[0].Change, Feature = affects[0].Feature, Replaces = affects[0].Replaces, Sentence = affects[0].Sentence,
                Also = affects.Count > 1 ? affects[1..] : null, Provability = provability,
                BeyondProofReason = reason, Source = source ?? new SourceSpan { Quote = quote, Start = 0, End = 0 },
                Views = views.Count > 0 ? views : null,
                Kinds = kinds is { Count: > 0 } ? kinds : null,
            });
        }

        // Exactly one FeatureChange per touched feature; kinds must fit together.
        var decisions = new List<ProposalDecision>();
        var changes = new List<FeatureChange>();
        var outFeatures = A(o["features"]);
        foreach (var uc in intents.SelectMany(i => i.Affects()).Select(a => a.Feature).Distinct(StringComparer.Ordinal).ToList())
        {
            var its = intents.SelectMany(i => i.Affects().Where(a => a.Feature == uc).Select(a => (i.Id, a.Change, a.Sentence))).ToList();
            var slug = reserved.FirstOrDefault(x => x.Id == uc).Slug ?? features.FirstOrDefault(u => u.Id == uc)?.Slug ?? uc;
            var entries = outFeatures.Where(c => S(c?["slug"]) == slug).ToList();
            if (entries.Count != 1)
            {
                problems.Add($"{uc} ({slug}): expected exactly one feature change, got {entries.Count}");
                continue;
            }
            var entry = entries[0];
            var entryChange = S(entry?["change"]);
            var kinds = its.Select(i => i.Change).Distinct(StringComparer.Ordinal).ToList();
            if (kinds.Count > 1)
                decisions.Add(new ProposalDecision
                {
                    Slug = $"change-kind-{slug}", Name = $"How {slug} changes", Origin = "extraction",
                    Question = $"The intents on {uc} ({slug}) disagree on whether it is added, modified or removed. Which one is meant?",
                    Options = kinds.Select(k => new DecisionOption { Label = k, Consequence = $"{uc} is {ChangeWord(k)}; reject the intents that say otherwise." }).ToList(),
                    Recommended = 0, Intents = its.Select(i => i.Id).ToList(),
                });
            else if (entryChange != kinds[0]) problems.Add($"{uc} ({slug}): the feature change says {entryChange} but its intents say {kinds[0]}");
            var existing = features.FirstOrDefault(u => u.Id == uc);
            var after = S(entry?["after"]);
            if (entryChange != "remove" && string.IsNullOrWhiteSpace(after)) problems.Add($"{uc} ({slug}): {entryChange} needs the complete after description");
            foreach (var i in its.Where(x => x.Sentence is not null))
            {
                var (sb, sa) = (i.Sentence!.Before, i.Sentence.After);
                if (sb != "" && !(existing?.Description ?? "").Contains(sb, StringComparison.Ordinal)) problems.Add($"{i.Id}: sentenceBefore is not in {uc}'s description: \"{sb}\"");
                if (sa != "" && !after.Contains(sa, StringComparison.Ordinal)) problems.Add($"{i.Id}: sentenceAfter is not in {uc}'s after: \"{sa}\"");
                if (sb == "" && sa == "") problems.Add($"{i.Id}: sentenceBefore and sentenceAfter are both empty");
                var twin = its.TakeWhile(x => x.Id != i.Id).FirstOrDefault(x => x.Sentence is not null && ((sb != "" && x.Sentence.Before == sb) || (sa != "" && x.Sentence.After == sa)));
                if (twin.Id is not null) problems.Add($"{twin.Id} and {i.Id} change the same sentence of {uc}: they are one decision, so write one intent");
            }
            var renaming = entryChange == "modify" && existing is not null;
            var name = S(entry?["name"]);
            if (renaming && name.Trim() == existing!.Name) name = existing.Name;
            var linksNode = entry?["links"];
            var links = linksNode is JsonObject ? LastroJson.FromNode<LinksChange>(linksNode) : null;
            var (surfaces, dependsOn) = FeatureMaps.LinksOf(entryChange, links, existing,
                s => reserved.FirstOrDefault(x => x.Slug == s).Id ?? BySlug(s)?.Id, problems, $"{uc} ({slug})");
            var finalName = name != "" ? name : existing?.Name is { Length: > 0 } en ? en : slug;
            changes.Add(new FeatureChange
            {
                Feature = uc, Slug = slug, Change = entryChange, Name = finalName,
                RenamedFrom = renaming && finalName != existing!.Name ? existing.Name : null,
                Before = existing is not null && entryChange != "add" ? existing.Description : null,
                After = entryChange != "remove" ? after : null,
                Intents = its.Select(i => i.Id).ToList(),
                Surfaces = surfaces,
                DependsOn = dependsOn,
            });
        }
        foreach (var c in outFeatures)
        {
            var slug = S(c?["slug"]);
            if (!changes.Any(x => x.Slug == slug) && !problems.Any(p => p.Contains($"({slug})", StringComparison.Ordinal))) problems.Add($"feature change \"{slug}\" has no intent");
        }

        var intentBySlug = intents.ToDictionary(i => i.Slug, i => i.Id, StringComparer.Ordinal);
        foreach (var d in A(o["decisions"]))
        {
            var dslug = S(d?["slug"]) is { Length: > 0 } ds ? ds : $"decision-{decisions.Count + 1}";
            var options = Options(d?["options"]);
            var recommended = I(d?["recommended"]);
            if (options.Count < 2) problems.Add($"decision \"{dslug}\" needs at least two options");
            if (recommended < 0 || recommended >= options.Count) problems.Add($"decision \"{dslug}\": recommended out of range");
            var refs = new List<string>();
            foreach (var x in A(d?["intents"]).Select(S))
            {
                if (intentBySlug.TryGetValue(x, out var iid)) refs.Add(iid);
                else if (intents.Any(i => i.Id == x)) refs.Add(x);
                else problems.Add($"decision \"{dslug}\": unknown intent \"{x}\"");
            }
            var question = S(d?["question"]);
            decisions.Insert(0, new ProposalDecision
            {
                Slug = dslug, Name = S(d?["name"]) is { Length: > 0 } dn ? dn : question, Origin = "extraction", Question = question,
                Options = options, Recommended = recommended, Intents = refs,
            });
        }
        if (intents.Count == 0) problems.Add("the extraction found no intent");
        if (problems.Count > 0) throw new ProposalException(problems);
        for (var k = 0; k < decisions.Count; k++) decisions[k].Id = $"D{k + 1}";
        return new Proposal
        {
            Problem = ProblemOf(S(o["problem"]).Trim()),
            Id = id, Slug = outSlug, Name = S(o["name"]), Description = S(o["description"]), SubmittedBy = input.SubmittedBy, Prose = prose,
            Baseline = BaselineOf(features), Intents = intents, Features = changes, Decisions = decisions,
            NotPromised = A(o["notPromised"]).Select(S).ToList(),
            Policy = new ProposalPolicy { Approvals = input.Policy.Approvals, SubmitterCanApprove = input.Policy.SubmitterCanApprove },
        };
    }

    private static ProblemStatement? ProblemOf(string text) => text == "" ? null : new ProblemStatement { Text = text };

    private static string Norm(string s) => Regex.Replace(s, "\\s+", " ").Trim().ToLowerInvariant();

    /// <summary>The slug of the feature an intent changes (ids of added features are reserved again on every extraction; slugs are stable).</summary>
    public static string FeatureSlugOf(Proposal p, string feature) => p.Features.FirstOrDefault(c => c.Feature == feature)?.Slug ?? SlugOfId(feature);

    /// <summary>
    /// Takes features off an intent's list, in the proposal too: the feature's text is stale while other intents change it,
    /// and the proposal no longer changes a feature no intent is left on.
    /// </summary>
    internal static void TakeOff(Proposal p, ProposalIntent it, IReadOnlyCollection<string> features)
    {
        it.Drop(features);
        foreach (var c in p.Features.Where(x => features.Contains(x.Feature)))
        {
            c.Intents = [.. c.Intents.Where(i => i != it.Id)];
            c.Stale = c.Intents.Any(i => p.Intents.FirstOrDefault(x => x.Id == i)?.Status != "rejected") ? true : null;
        }
        p.Features = [.. p.Features.Where(c => c.Intents.Count > 0)];
    }

    /// <summary>
    /// Carries a previous review over to a fresh extraction of edited prose, like a pull request keeps the
    /// approvals of untouched files. Same rules as the TS SDK's carryProposalReview: intents match on the
    /// features they affect and how (in any order), description, views and kinds; an approved or amended intent that comes back keeps the approved wording as Previous.
    /// </summary>
    public static Proposal CarryReview(Proposal previous, Proposal next)
    {
        var o = LastroJson.Clone(next);
        var moved = new Dictionary<string, string>(StringComparer.Ordinal);
        string Key(Proposal p, ProposalIntent i, string d, List<IntentAffect>? dropped = null) => $"{string.Join(",", i.Affects().Concat(dropped ?? []).Select(a => $"{a.Change}|{FeatureSlugOf(p, a.Feature)}").Order(StringComparer.Ordinal))}|{Norm(d)}|{JsJson.Canonical(LastroJson.ToNode(i.Views ?? []))}|{JsJson.Canonical(LastroJson.ToNode(i.Kinds ?? []))}";
        var reviewed = previous.Intents.Where(i => i.Status != "proposed" || i.Approvals.Count > 0).ToList();
        foreach (var it in o.Intents)
        {
            var same = reviewed.FirstOrDefault(p => Key(previous, p, p.Description) == Key(o, it, it.Description));
            var amended = reviewed.FirstOrDefault(p => p.Status == "amended" && p.OriginalDescription is not null && Key(previous, p, p.OriginalDescription, p.Dropped) == Key(o, it, it.Description) && Norm(p.Source.Quote) == Norm(it.Source.Quote));
            var from = same ?? amended;
            if (from is null)
            {
                var before = previous.Intents.FirstOrDefault(p => p.Slug == it.Slug) ?? previous.Intents.FirstOrDefault(p => Norm(p.Source.Quote) == Norm(it.Source.Quote));
                if (before is not null && before.Status is "approved" or "amended")
                    it.Previous = new PreviousWording { Description = before.Description, Feature = FeatureSlugOf(previous, before.Feature), Features = before.Also is null ? null : [.. before.Affects().Select(a => FeatureSlugOf(previous, a.Feature))], Approvals = [.. before.Approvals], Views = before.Views is { Count: > 0 } ? LastroJson.Clone(before.Views) : null };
                else if (before?.Previous is { } pw && before.Status == "proposed")
                    it.Previous = LastroJson.Clone(pw);
                continue;
            }
            if (amended is not null && same is null)
            {
                it.OriginalDescription = it.Description;
                it.Description = amended.Description;
                if (amended.Dropped is not null)
                {
                    var gone = amended.Dropped.Select(a => FeatureSlugOf(previous, a.Feature)).ToList();
                    TakeOff(o, it, [.. it.Affects().Select(a => a.Feature).Where(f => gone.Contains(FeatureSlugOf(o, f)))]);
                }
                foreach (var a in it.Affects())
                    a.Replaces = LastroJson.Clone(amended.Affects().First(b => FeatureSlugOf(previous, b.Feature) == FeatureSlugOf(o, a.Feature)).Replaces);
            }
            else
            {
                if (same?.OriginalDescription is not null) it.OriginalDescription = same.OriginalDescription;
                if (same?.Dropped is not null) it.Dropped = LastroJson.Clone(same.Dropped);
            }
            moved[from.Id] = it.Id;
            it.Status = from.Status;
            it.Approvals = [.. from.Approvals];
            if (from.ReviewNote is not null) it.ReviewNote = from.ReviewNote;
        }
        foreach (var d in o.Decisions)
        {
            var prev = previous.Decisions.FirstOrDefault(p => Norm(p.Question) == Norm(d.Question));
            if (prev?.Chosen is { } c && c < d.Options.Count)
            {
                d.Chosen = c;
                moved[prev.Id] = d.Id;
                if (prev.AnsweredBy is not null) d.AnsweredBy = prev.AnsweredBy;
            }
        }
        // A corrected problem stays while the extraction reads the same problem, or none.
        if (previous.Problem is { } was && (o.Problem is null || Norm(o.Problem.Text) == Norm(was.Original ?? was.Text))) o.Problem = LastroJson.Clone(was);
        o.Threads = LastroJson.Clone(previous.Threads);
        o.ChatAnswers = Chat.Carry(previous.ChatAnswers, moved);
        o.Policy = new ProposalPolicy { Approvals = previous.Policy.Approvals, SubmitterCanApprove = previous.Policy.SubmitterCanApprove };
        o.SubmittedBy = previous.SubmittedBy;
        return WithStatus(o);
    }

    // -----------------------------------------------------------------------
    // Review
    // -----------------------------------------------------------------------

    private static bool Counts(ProposalIntent i) => i.Status is "approved" or "amended";

    /// <summary>Approvals that count under the proposal's policy.</summary>
    public static List<string> CountedApprovals(Proposal p, ProposalIntent it) =>
        Counts(it) ? it.Approvals.Where(a => p.Policy.SubmitterCanApprove || a != p.SubmittedBy).ToList() : [];

    /// <summary>Intents that go forward to derivation and implementation.</summary>
    public static List<ProposalIntent> ForwardIntents(Proposal p) => p.Intents.Where(Counts).ToList();

    /// <summary>Feature changes that still apply (at least one intent not rejected).</summary>
    public static List<FeatureChange> LiveChanges(Proposal p)
    {
        var live = ForwardIntents(p).Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
        return p.Features.Where(c => c.Intents.Any(live.Contains)).ToList();
    }

    /// <summary>What blocks approval: unreviewed intents, missing approvals, stale features, open decisions and threads.</summary>
    public static List<string> Pending(Proposal p)
    {
        var o = new List<string>();
        var need = Math.Max(1, p.Policy.Approvals);
        foreach (var it in p.Intents)
        {
            if (it.Status == "rejected") continue;
            var n = CountedApprovals(p, it).Count;
            if (it.Status == "proposed" && it.Approvals.Count == 0) o.Add($"{it.Id} not reviewed");
            else if (n < need) o.Add($"{it.Id} needs {need - n} more approval(s){(!p.Policy.SubmitterCanApprove ? " from someone other than the submitter" : "")}");
        }
        foreach (var c in p.Features)
            if (c.Stale == true && c.Intents.Any(i => p.Intents.FirstOrDefault(x => x.Id == i)?.Status != "rejected")) o.Add($"{c.Feature} after is stale: rewrite it or recombine it");
        foreach (var d in p.Decisions)
            if (d.Chosen is null) o.Add($"{d.Id} unanswered: {d.Question}");
        foreach (var t in p.Threads)
            if (!t.Resolved) o.Add($"{t.Id} open thread on {t.On}");
        return o;
    }

    /// <summary>The part of a proposal that approval binds.</summary>
    private static JsonObject ReviewCore(Proposal p)
    {
        var all = LastroJson.ToNode(p)!.AsObject();
        var core = new JsonObject();
        foreach (var k in new[] { "lastro", "id", "slug", "name", "description", "submittedBy", "prose", "baseline", "intents", "features", "decisions", "threads", "notPromised", "policy", "supersedes", "origin", "setup" })
            if (all[k] is { } v) core[k] = v.DeepClone();
        return core;
    }

    public static List<string> SupersedesOf(Proposal p) =>
        ForwardIntents(p).SelectMany(i => i.Affects()).SelectMany(a => a.Replaces.Select(r => r.Proof)).Distinct(StringComparer.Ordinal).OrderBy(x => x, StringComparer.Ordinal).ToList();

    private static string HashOf(Proposal p) => "sha256:" + Canonical.Sha256Hex(JsJson.Canonical(ReviewCore(p)));

    /// <summary>True when the reviewed part has not changed since approval.</summary>
    public static bool IsApproved(Proposal p) => p.Hash is not null && HashOf(p) == p.Hash;

    /// <summary>The status that follows from the proposal's content (applied and closed are kept).</summary>
    public static Proposal WithStatus(Proposal p)
    {
        if (p.Status is "applied" or "closed" or "draft") return p;
        if (IsApproved(p))
        {
            var due = DueOf(p);
            p.Status = due.ChangesRequested.Count > 0 ? "changes-requested"
                : p.Proofs.Count == 0 ? "approved"
                : p.LastRun is { Ok: true } && p.Proofs.All(x => x.Status == "passed") && due.Signoffs.Count == 0 && due.Unexpected.Count == 0 ? "proved"
                : "proving";
        }
        else
        {
            p.Hash = null;
            var stale = p.Features.Any(c => c.Stale == true);
            var raised = p.Decisions.Any(d => d.Origin != "extraction" && d.Chosen is null);
            p.Status = stale || raised ? "changes-requested" : "open";
        }
        return p;
    }

    public static ProposalReview Review(Proposal p, string reviewer) => new(p, reviewer);

    /// <summary>
    /// Approves a fully reviewed proposal. The hash binds the baseline: if the features changed since
    /// extraction, the approval is refused and the prose must be extracted again.
    /// </summary>
    public static Proposal Approve(Proposal p, IReadOnlyList<Feature> features)
    {
        if (IsApproved(p)) return p;
        var pending = Pending(p);
        if (BaselineOf(features) != p.Baseline) pending.Add($"the features changed since {p.Id} was extracted: run propose again");
        if (pending.Count > 0) throw new ProposalException(pending);
        var o = LastroJson.Clone(p);
        o.Hash = null;
        o.Supersedes = SupersedesOf(o);
        o.Proofs = [];
        o.LastRun = null;
        o.Hash = HashOf(o);
        return WithStatus(o);
    }
}

/// <summary>One person's review of a proposal. Chain the actions, then call <see cref="Done"/>.</summary>
public sealed class ProposalReview
{
    private readonly Proposal _p;
    private readonly string _reviewer;

    public ProposalReview(Proposal proposal, string reviewer)
    {
        if (proposal.Status is "applied" or "closed") throw new InvalidOperationException($"{proposal.Id} is {proposal.Status}");
        if (proposal.Status == "draft") throw new InvalidOperationException($"{proposal.Id} is a draft: nothing to review until `lastro propose` extracts it");
        if (string.IsNullOrEmpty(reviewer)) throw new InvalidOperationException("review needs the reviewer's name");
        _p = LastroJson.Clone(proposal);
        _reviewer = reviewer;
    }

    private ProposalIntent Intent(string id) =>
        _p.Intents.FirstOrDefault(x => x.Id == id || x.Id == $"{_p.Id}.{id}" || x.Slug == id) ?? throw new InvalidOperationException($"Unknown intent {id}");

    private FeatureChange Change(string feature) =>
        _p.Features.FirstOrDefault(x => x.Feature == feature || x.Slug == feature) ?? throw new InvalidOperationException($"{feature} is not touched by {_p.Id}");

    /// <summary>Signs intents. Approving an intent accepts the replacement of the proofs it lists.</summary>
    public ProposalReview Approve(params string[] ids)
    {
        if (_reviewer == _p.SubmittedBy && !_p.Policy.SubmitterCanApprove)
            throw new InvalidOperationException($"{_reviewer} submitted {_p.Id}; under this policy the submitter can amend but not approve");
        foreach (var id in ids)
        {
            var it = Intent(id);
            if (it.Status == "rejected") throw new InvalidOperationException($"{it.Id} is rejected; amend it to bring it back");
            if (it.Status == "proposed") it.Status = "approved";
            if (!it.Approvals.Contains(_reviewer)) it.Approvals.Add(_reviewer);
            it.Previous = null;
        }
        return this;
    }

    /// <summary>Approves every intent that is not rejected.</summary>
    public ProposalReview ApproveAll() => Approve([.. _p.Intents.Where(i => i.Status != "rejected").Select(i => i.Id)]);

    /// <summary>
    /// Rewrites an intent, and its kinds when given (P-025, D1). <paramref name="drop"/> takes features (ids or
    /// slugs) off its list. It needs approval again; the after of every feature it affects becomes stale.
    /// </summary>
    public ProposalReview Amend(string id, string description, IReadOnlyList<string>? kinds = null, IReadOnlyList<string>? drop = null)
    {
        var it = Intent(id);
        if (kinds is not null)
        {
            var bad = kinds.Where(k => !IntentKinds.IsKind(k)).ToList();
            if (bad.Count > 0) throw new InvalidOperationException($"unknown kind {string.Join(", ", bad.Select(k => $"\"{k}\""))} (kinds: {string.Join(", ", IntentKinds.All)})");
            if (kinds.Count == 0) throw new InvalidOperationException($"{it.Id}: an intent has at least one kind");
            it.Kinds = IntentKinds.Ordered(kinds);
        }
        if (drop is { Count: > 0 }) Proposals.TakeOff(_p, it, [.. drop.Select(f => Change(f).Feature)]);
        it.OriginalDescription ??= it.Description;
        it.Description = description;
        it.Status = "amended";
        it.Previous = null;
        it.ReviewNote = $"amended by reviewer ({_reviewer})";
        it.Approvals = [_reviewer];
        foreach (var a in it.Affects()) Change(a.Feature).Stale = true;
        return this;
    }

    /// <summary>The intent should not be built, in any feature. Their afters become stale.</summary>
    public ProposalReview Reject(string id, string note)
    {
        var it = Intent(id);
        it.Status = "rejected";
        it.Previous = null;
        it.ReviewNote = $"{note} ({_reviewer})";
        it.Approvals = [];
        foreach (var c in it.Affects().Select(a => Change(a.Feature)))
            c.Stale = c.Intents.Any(i => _p.Intents.FirstOrDefault(x => x.Id == i)?.Status != "rejected");
        return this;
    }

    /// <summary>Writes a feature's after by hand (or the LLM's recombination). Its intents need review again.</summary>
    public ProposalReview RewriteAfter(string feature, string after, string? name = null)
    {
        var c = Change(feature);
        if (c.Change == "remove") throw new InvalidOperationException($"{c.Feature} is removed; it has no after");
        c.After = after;
        if (!string.IsNullOrEmpty(name))
        {
            var original = c.RenamedFrom ?? c.Name;
            c.Name = name.Trim() == original ? original : name;
            c.RenamedFrom = c.Change == "modify" && c.Name != original ? original : null;
        }
        c.Stale = null;
        foreach (var i in c.Intents)
        {
            var it = Intent(i);
            if (it.Status == "rejected") continue;
            it.Approvals = [];
            if (it.Status == "approved") it.Status = "proposed";
        }
        return this;
    }

    public ProposalReview Answer(string decisionId, int option)
    {
        var d = _p.Decisions.FirstOrDefault(x => x.Id == decisionId || x.Slug == decisionId) ?? throw new InvalidOperationException($"Unknown decision {decisionId}");
        if (option < 0 || option >= d.Options.Count) throw new InvalidOperationException($"Option {option} out of range for {d.Id}");
        d.Chosen = option;
        d.AnsweredBy = _reviewer;
        return this;
    }

    /// <summary>Starts a thread on an intent, a proof, a feature or the prose.</summary>
    public ProposalReview Comment(string on, string text)
    {
        var full = $"{_p.Id}.{on}";
        var target = on == "prose" ? on
            : _p.Intents.FirstOrDefault(i => i.Id == on || i.Id == full || i.Slug == on)?.Id
              ?? _p.Proofs.FirstOrDefault(x => x.Id == on || x.Id == full || x.Slug == on)?.Id
              ?? _p.Features.FirstOrDefault(c => c.Feature == on || c.Slug == on)?.Feature
              ?? throw new InvalidOperationException($"Nothing called {on} in {_p.Id}");
        _p.Threads.Add(new ReviewThread { Id = $"T{_p.Threads.Count + 1}", On = target, By = _reviewer, Comments = [new ThreadComment { By = _reviewer, Text = text }] });
        return this;
    }

    private ReviewThread Thread(string id) => _p.Threads.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException($"Unknown thread {id}");

    public ProposalReview Reply(string threadId, string text)
    {
        Thread(threadId).Comments.Add(new ThreadComment { By = _reviewer, Text = text });
        return this;
    }

    /// <summary>Threads are resolved by whoever started them or by the submitter.</summary>
    public ProposalReview Resolve(string threadId)
    {
        var t = Thread(threadId);
        if (_reviewer != t.By && _reviewer != _p.SubmittedBy) throw new InvalidOperationException($"{t.Id} can be resolved by {t.By} or {_p.SubmittedBy}");
        t.Resolved = true;
        t.ResolvedBy = _reviewer;
        return this;
    }

    private ProposalIntent Judgment(string id)
    {
        var it = Intent(id);
        if (_p.LastRun is null) throw new InvalidOperationException($"{_p.Id} has not been proved yet: sign-offs come after the proof run");
        if (!Proposals.JudgmentIntents(_p).Contains(it.Id)) throw new InvalidOperationException($"{it.Id} is not beyond proof for human judgment; it needs no sign-off");
        return it;
    }

    private void SetSignOff(SignOff s)
    {
        var list = (_p.Signoffs ?? []).Where(x => !(x.Intent == s.Intent && x.By == s.By)).ToList();
        list.Add(s);
        _p.Signoffs = list;
    }

    /// <summary>
    /// After the proof run, signs off an intent beyond proof for human judgment, having looked at its before and after
    /// snapshots. Reference screenshots come from driven scenarios, which only the TS SDK runs.
    /// </summary>
    public ProposalReview SignOff(string intentId, params string[] references)
    {
        var it = Judgment(intentId);
        foreach (var r in references) Reference(r);
        SetSignOff(new SignOff { Intent = it.Id, By = _reviewer, Verdict = "signed-off" });
        return this;
    }

    /// <summary>Makes an after screenshot the reference of its driven scenario step; in this port no after snapshot is one.</summary>
    public ProposalReview Reference(string reference)
    {
        if (_p.LastRun is null) throw new InvalidOperationException($"{_p.Id} has not been proved yet: screenshots are signed off after the proof run");
        throw new InvalidOperationException($"{reference} is not an after screenshot of a driven scenario step of {_p.Id}");
    }

    /// <summary>After the proof run, requests changes on an intent beyond proof for human judgment.</summary>
    public ProposalReview RequestChanges(string intentId, string note)
    {
        var it = Judgment(intentId);
        SetSignOff(new SignOff { Intent = it.Id, By = _reviewer, Verdict = "changes-requested", Note = note });
        return this;
    }

    /// <summary>Accepts an unexpected change (U1, U2...): its new output is intended.</summary>
    public ProposalReview Accept(string changeId)
    {
        var u = (_p.Unexpected ?? []).FirstOrDefault(x => x.Id == changeId) ?? throw new InvalidOperationException($"Unknown unexpected change {changeId}");
        if (!u.AcceptedBy.Contains(_reviewer)) u.AcceptedBy.Add(_reviewer);
        return this;
    }

    /// <summary>Ends the review. Any change after approval withdraws it: derived proofs and runs go with it.</summary>
    public Proposal Done()
    {
        var o = LastroJson.Clone(_p);
        o.Supersedes = Proposals.SupersedesOf(o);
        if (o.Hash is not null && !Proposals.IsApproved(o))
        {
            o.Hash = null;
            o.Proofs = [];
            o.LastRun = null;
        }
        return Proposals.WithStatus(o);
    }
}
