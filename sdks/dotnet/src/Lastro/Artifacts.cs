namespace Lastro;

/// <summary>An intent as an extractor (or a reviewer adding one) proposes it.</summary>
public sealed record IntentDraft(string Statement, IntentKind Kind, Provability Provability, string Quote, BeyondProofReason? BeyondProofReason = null);

/// <summary>A decision as an extractor proposes it.</summary>
public sealed record DecisionDraft(IReadOnlyList<string> IntentIds, string Question, IReadOnlyList<DecisionOption> Options, int Recommended);

/// <summary>Optional changes to an intent's classification when amending it.</summary>
public sealed record IntentPatch(IntentKind? Kind = null, Provability? Provability = null, BeyondProofReason? BeyondProofReason = null);

public sealed class ArtifactException(IReadOnlyList<string> problems)
    : Exception($"Invalid intent artifact:\n - {string.Join("\n - ", problems)}")
{
    public IReadOnlyList<string> Problems { get; } = problems;
}

/// <summary>
/// Intent artifacts: creation, review rules, approval and re-extraction.
/// Extraction is non-deterministic; review is where a human catches "the AI misunderstood";
/// <see cref="Approve"/> pins the reviewed artifact with a content hash, and everything after is bound to it.
/// </summary>
public static class Artifacts
{
    /// <summary>Builds an artifact from extractor output. Quotes are anchored to the prose (intent map).</summary>
    public static IntentArtifact Create(string prose, IReadOnlyList<IntentDraft> drafts, IReadOnlyList<DecisionDraft>? decisions = null, IReadOnlyList<string>? notPromised = null) =>
        EngineProcess.Call<IntentArtifact>("createArtifact", prose, drafts, decisions ?? [], notPromised ?? []);

    /// <summary>Starts a review as one person. <paramref name="reviewer"/> is required when the policy asks for several approvals.</summary>
    public static Review Review(IntentArtifact artifact, string? reviewer = null) => new(artifact, reviewer);

    public static int RequiredApprovals(IntentArtifact a) =>
        EngineProcess.Call<int>("requiredApprovals", a);

    /// <summary>Approvals an intent has collected (legacy single-reviewer approvals count as one).</summary>
    public static int ApprovalCount(Intent it) =>
        EngineProcess.Call<int>("approvalCount", it);

    /// <summary>What blocks approval: intents without enough approvals and unanswered decisions.</summary>
    public static List<string> PendingReview(IntentArtifact a) =>
        EngineProcess.Call<List<string>>("pendingReview", a);

    public static IntentArtifact Approve(IntentArtifact a) =>
        EngineProcess.Call<IntentArtifact>("approve", a);

    public static IntentArtifact Reopen(IntentArtifact a) =>
        EngineProcess.Call<IntentArtifact>("reopen", a);

    /// <summary>True when the artifact was not modified after <see cref="Approve"/>.</summary>
    public static bool IsApproved(IntentArtifact a) =>
        EngineProcess.Call<bool>("isApproved", a);

    public static List<Intent> ApprovedIntents(IntentArtifact a) =>
        EngineProcess.Call<List<Intent>>("approvedIntents", a);

    /// <summary>
    /// Sends spec problems back to the team: contradictions (or any decision raised after derivation)
    /// become unanswered decision cards on a reopened copy, so it cannot be approved until someone answers them.
    /// </summary>
    public static IntentArtifact RaiseDecisions(IntentArtifact a, IEnumerable<DecisionCard> cards) =>
        EngineProcess.Call<IntentArtifact>("raiseDecisions", a, cards);

    /// <summary>
    /// Carries a previous review over to a fresh extraction of edited prose. Intents whose statement
    /// matches a reviewed one keep its verdict; an amendment is reapplied when the AI repeats its old
    /// reading of the same quote; decisions with the same question keep their answer.
    /// </summary>
    public static IntentArtifact CarryReview(IntentArtifact previous, IntentArtifact next) =>
        EngineProcess.Call<IntentArtifact>("carryReview", previous, next);
}

/// <summary>One person's review of an artifact. Chain approve/amend/reject/answer, then <see cref="Done"/>.</summary>
public sealed class Review
{
    private IntentArtifact _a;
    private readonly string? _reviewer;

    public Review(IntentArtifact artifact, string? reviewer = null)
    {
        EngineProcess.Call<object?>("openReview", artifact);
        _a = artifact;
        _reviewer = reviewer;
    }

    private Review Act(object action)
    {
        _a = EngineProcess.Call<IntentArtifact>("reviewArtifact", _a, _reviewer, action);
        return this;
    }

    public Review Approve(params string[] ids) =>
        Act(new { type = "approve", intents = ids });

    /// <summary>Approves every intent this reviewer has not signed yet (rejected ones stay rejected).</summary>
    public Review ApproveAll() =>
        Act(new { type = "approve-all" });

    /// <summary>The AI got it wrong and the intent must not be built at all.</summary>
    public Review Reject(string id, string note) =>
        Act(new { type = "reject", intent = id, note });

    /// <summary>The AI got it partially wrong: rewrite the statement. Amended intents count as approved; other approvals reset.</summary>
    public Review Amend(string id, string statement, IntentPatch? patch = null, string note = "amended by reviewer") =>
        Act(new { type = "amend", intent = id, statement, patch, note });

    /// <summary>Adds an intent the extractor missed (an unstated requirement made explicit).</summary>
    public Review Add(IntentDraft draft) =>
        Act(new { type = "add", draft });

    /// <summary>
    /// Answers a decision. A decision raised after extraction (a contradiction in the spec) changes
    /// what is promised: its answer becomes an intent, which the team approves like any other.
    /// </summary>
    public Review Answer(string decisionId, int option) =>
        Act(new { type = "answer", decision = decisionId, option });

    public Review NotPromised(params string[] items) =>
        Act(new { type = "not-promised", items });

    public IntentArtifact Done() =>
        _a;
}
