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
        p.Intents.Any(i => i.Status != "proposed" || i.Approvals.Count > 0 || i.Previous is not null)
        || p.Decisions.Any(d => d.Chosen is not null)
        || p.Threads.Count > 0;

    /// <summary>The stage of a proposal, from its status, its review and its proof runs; the status itself does not
    /// change. A closed proposal keeps the stage its content reached.</summary>
    public static ProposalStage Of(Proposal p)
    {
        var closed = p.Status == "closed";
        var status = p.Status;
        if (closed)
        {
            var q = LastroJson.Clone(p);
            q.Status = "open";
            status = Proposals.WithStatus(q).Status;
        }
        ProposalStage At(string stage, string? outcome = null) => new(stage, outcome, closed);
        return status switch
        {
            "draft" => At("draft"),
            "applied" => At("done", "applied"),
            "proved" => At("done", "proved"),
            "proving" => At(p.LastRun is not null ? "testing" : "implementing"),
            "approved" => At("implementing"),
            "changes-requested" => At("in-review"),
            _ => At(IsReviewStarted(p) ? "in-review" : "proposed"),
        };
    }

    /// <summary>The stage as one line of text, the current stage marked.</summary>
    public static string Line(ProposalStage s)
    {
        if (s.Stage == "draft") return $"● {Labels["draft"]} · not ready for review";
        var k = IndexOf(s.Stage);
        var line = string.Join(" › ", All.Select((x, i) => $"{(i < k ? "✓" : i == k ? "●" : "○")} {Labels[x]}{(i == k && s.Outcome is not null ? $" ({s.Outcome})" : "")}"));
        return s.Closed ? $"{line} · closed" : line;
    }

    /// <summary>The record to append when a proposal is written: one for a new proposal (<paramref name="before"/>
    /// null) and one for each change of stage, null when the stage is the same.</summary>
    public static StageRecord? RecordOf(Proposal? before, Proposal after, string at)
    {
        var next = Of(after);
        if (before is null) return new(next.Stage, next.Outcome, next.Closed, at, null);
        var prev = Of(before);
        if (prev == next) return null;
        return new(next.Stage, next.Outcome, next.Closed, at, IndexOf(next.Stage) < IndexOf(prev.Stage) ? true : null);
    }

    private static int IndexOf(string stage) => All.ToList().IndexOf(stage);
}
