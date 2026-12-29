namespace Lastro;

/// <summary>Where a proposal is (P-017): its stage, how a Done proposal ended (<c>proved</c> or <c>applied</c>), and
/// whether it was closed at that stage. Field for field the TS SDK's <c>ProposalStage</c>.</summary>
public sealed record ProposalStage(string Stage, string? Outcome, bool Closed);

/// <summary>One line of <c>&lt;id&gt;-&lt;slug&gt;.stages.jsonl</c>: the proposal entered a stage.</summary>
public sealed record StageRecord(string Stage, string? Outcome, bool Closed, string At, bool? Back);

/// <summary>The five stages every proposal goes through, computed as the TS and Go SDKs do.</summary>
public static class ProposalStages
{
    public static readonly IReadOnlyList<string> All = ["proposed", "in-review", "implementing", "testing", "done"];

    public static readonly IReadOnlyDictionary<string, string> Labels = new Dictionary<string, string>
    {
        ["draft"] = "Draft, iterating", ["proposed"] = "Proposed", ["in-review"] = "In review", ["implementing"] = "Implementing", ["testing"] = "Testing", ["done"] = "Done",
    };

    /// <summary>True once anyone reviewed the proposal: an intent reviewed (or sent back after a review), a decision answered, a thread started.</summary>
    public static bool IsReviewStarted(Proposal p) =>
        EngineProcess.Call<bool>("isReviewStarted", p);

    /// <summary>The stage of a proposal, from its status, its review and its proof runs; the status itself does not
    /// change. A closed proposal keeps the stage its content reached.</summary>
    public static ProposalStage Of(Proposal p) =>
        EngineProcess.Call<ProposalStage>("proposalStage", p);

    /// <summary>The stage as one line of text, the current stage marked.</summary>
    public static string Line(ProposalStage s) =>
        EngineProcess.Call<string>("stageLine", s);

    /// <summary>The record to append when a proposal is written: one for a new proposal (<paramref name="before"/>
    /// null) and one for each change of stage, null when the stage is the same.</summary>
    public static StageRecord? RecordOf(Proposal? before, Proposal after, string at) =>
        EngineProcess.Call<StageRecord?>("stageRecord", before, after, at);
}
