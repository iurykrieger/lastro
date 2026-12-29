using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>One pull request that carries the proposal's work, in stack order: <c>open</c>, <c>merged</c> or <c>closed</c>.</summary>
public sealed class PullRequestLink
{
    public string Url { get; set; } = "";
    public string State { get; set; } = "open";
}

/// <summary>An intent as one revision had it.</summary>
public sealed class RevisionIntent
{
    public string Id { get; set; } = "";
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
}

/// <summary>One extraction of a proposal that left draft.</summary>
public sealed class Revision
{
    public int N { get; set; }
    public string At { get; set; } = "";
    public string By { get; set; } = "";
    public string Prose { get; set; } = "";
    public List<RevisionIntent> Intents { get; set; } = [];
    public List<string> Added { get; set; } = [];
    public List<string> Changed { get; set; } = [];
    public List<string> Removed { get; set; } = [];
}

/// <summary>What apply replaced: the features as they were, and the ids of those it added.</summary>
public sealed class AppliedFrom
{
    public List<Feature> Features { get; set; } = [];
    public List<string> Added { get; set; } = [];
}

/// <summary>A proposal's life around its review (P-iterate-on-drafts-and-amend-until-merged), as the TS SDK's lifecycle.ts:
/// drafts, linked pull requests, the seal, revisions and taking back an apply. None of it is in the approval hash.</summary>
public static class Lifecycle
{
    /// <summary>A draft's slug: the file's own name (<c>P-&lt;slug&gt;.md</c>), else its first heading.</summary>
    public static string DraftSlug(string prose, string? fileName = null) =>
        EngineProcess.Call<string>("draftSlug", prose, fileName);

    /// <summary><c>lastro draft</c>: the prose as a proposal with status draft and nothing else; again on the same draft only
    /// its prose (and the name its heading gives) changes. A proposal out of draft is never turned back into one.</summary>
    public static Proposal Draft(string prose, string slug, string submittedBy, IReadOnlyList<Feature> features, ProposalPolicy policy, Proposal? previous = null) =>
        EngineProcess.Call<Proposal>("draftProposal", new { prose, slug, submittedBy, features, policy, previous });

    /// <summary><c>lastro link</c>: appends each pull request not linked yet, in the order given; one already linked keeps its
    /// place. <paramref name="state"/> (open by default for a new link) is set on every pull request named.</summary>
    public static Proposal Link(Proposal p, IReadOnlyList<string> urls, string? state = null) =>
        EngineProcess.Call<Proposal>("linkPullRequests", p, urls, state);

    /// <summary>Sealed: at least one linked pull request, none still open, at least one merged. A sealed proposal is never amended.</summary>
    public static bool IsSealed(Proposal p) =>
        EngineProcess.Call<bool>("isSealed", p);

    /// <summary>The current revision's number, 0 for a draft or a proposal written before revisions existed.</summary>
    public static int RevisionOf(Proposal p) =>
        EngineProcess.Call<int>("revisionOf", p);

    /// <summary>Adds to <paramref name="next"/> the revision its extraction makes, compared with the last one of <paramref name="previous"/>.</summary>
    public static Proposal WithRevision(Proposal? previous, Proposal next, string at) =>
        EngineProcess.Call<Proposal>("withRevision", previous, next, at);

    /// <summary>Takes back the apply of an applied proposal: the features it changed or removed return to what they were,
    /// those it added go, and the proposal goes back to open for its re-extraction.</summary>
    public static (Proposal Proposal, List<Feature> Features, List<string> Written, List<string> Removed) Unapply(Proposal p, IReadOnlyList<Feature> features)
    {
        var r = EngineProcess.Call<JsonObject>("unapplyProposal", p, features);
        return (LastroJson.FromNode<Proposal>(r["proposal"]), LastroJson.FromNode<List<Feature>>(r["features"]), LastroJson.FromNode<List<string>>(r["written"]), LastroJson.FromNode<List<string>>(r["removed"]));
    }
}
