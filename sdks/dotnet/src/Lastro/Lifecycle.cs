using System.Text.RegularExpressions;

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
    private static readonly string[] States = ["open", "merged", "closed"];

    private static string HeadingOf(string prose)
    {
        var m = Regex.Match(prose, "^#+\\s*(.+)$", RegexOptions.Multiline);
        return (m.Success ? m.Groups[1].Value : prose.Trim().Split('\n')[0]).Trim();
    }

    /// <summary>A draft's slug: the file's own name (<c>P-&lt;slug&gt;.md</c>), else its first heading.</summary>
    public static string DraftSlug(string prose, string? fileName = null)
    {
        var named = fileName is null ? Match.Empty : Regex.Match(fileName, "^P-([a-z0-9]+(?:-[a-z0-9]+)*)\\.md$");
        if (named.Success) return named.Groups[1].Value;
        var folded = new string(HeadingOf(prose).ToLowerInvariant().Normalize(System.Text.NormalizationForm.FormD)
            .Where(c => System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark).ToArray());
        var s = Regex.Replace(folded, "[^a-z0-9]+", "-").Trim('-');
        if (s.Length > 60) s = s[..60].TrimEnd('-');
        return s == "" ? "draft" : s;
    }

    /// <summary><c>lastro draft</c>: the prose as a proposal with status draft and nothing else; again on the same draft only
    /// its prose (and the name its heading gives) changes. A proposal out of draft is never turned back into one.</summary>
    public static Proposal Draft(string prose, string slug, string submittedBy, IReadOnlyList<Feature> features, ProposalPolicy policy, Proposal? previous = null)
    {
        if (previous is not null)
        {
            if (previous.Status != "draft") throw new ProposalException([$"{previous.Id} is {previous.Status}, not a draft: amend it with `lastro propose`"]);
            var p = LastroJson.Clone(previous);
            p.Prose = prose;
            if (HeadingOf(prose) is { Length: > 0 } h) p.Name = h;
            return p;
        }
        var name = HeadingOf(prose);
        return new Proposal
        {
            Id = Proposals.ProposalIdOf(slug), Slug = slug, Name = name == "" ? slug : name, Status = "draft", SubmittedBy = submittedBy, Prose = prose,
            Baseline = Proposals.BaselineOf(features), Policy = policy,
        };
    }

    /// <summary><c>lastro link</c>: appends each pull request not linked yet, in the order given; one already linked keeps its
    /// place. <paramref name="state"/> (open by default for a new link) is set on every pull request named.</summary>
    public static Proposal Link(Proposal p, IReadOnlyList<string> urls, string? state = null)
    {
        if (urls.Count == 0) throw new ProposalException(["link needs at least one pull request url"]);
        if (state is not null && !States.Contains(state)) throw new ProposalException([$"unknown state {state}: open, merged or closed"]);
        var next = LastroJson.Clone(p);
        next.PullRequests ??= [];
        foreach (var url in urls)
        {
            if (next.PullRequests.FirstOrDefault(x => x.Url == url) is { } have)
            {
                if (state is not null) have.State = state;
            }
            else next.PullRequests.Add(new PullRequestLink { Url = url, State = state ?? "open" });
        }
        return next;
    }

    /// <summary>Sealed: at least one linked pull request, none still open, at least one merged. A sealed proposal is never amended.</summary>
    public static bool IsSealed(Proposal p) => p.PullRequests is { Count: > 0 } prs && !prs.Any(x => x.State == "open") && prs.Any(x => x.State == "merged");

    /// <summary>The current revision's number, 0 for a draft or a proposal written before revisions existed.</summary>
    public static int RevisionOf(Proposal p) => p.Revisions is { Count: > 0 } r ? r[^1].N : 0;

    /// <summary>Adds to <paramref name="next"/> the revision its extraction makes, compared with the last one of <paramref name="previous"/>.</summary>
    public static Proposal WithRevision(Proposal? previous, Proposal next, string at)
    {
        var revisions = previous?.Revisions is { } r ? LastroJson.Clone(r) : [];
        var last = revisions.Count > 0 ? revisions[^1] : null;
        static string Norm(string s) => Regex.Replace(s.Trim(), "\\s+", " ").ToLowerInvariant();
        var before = (last?.Intents ?? []).ToDictionary(i => i.Slug, StringComparer.Ordinal);
        var intents = next.Intents.Select(i => new RevisionIntent { Id = i.Id, Slug = i.Slug, Name = i.Name, Description = i.Description }).ToList();
        var now = intents.Select(i => i.Slug).ToHashSet(StringComparer.Ordinal);
        revisions.Add(new Revision
        {
            N = (last?.N ?? 0) + 1, At = at, By = next.SubmittedBy, Prose = next.Prose, Intents = intents,
            Added = [.. intents.Where(i => !before.ContainsKey(i.Slug)).Select(i => i.Id)],
            Changed = [.. intents.Where(i => before.TryGetValue(i.Slug, out var b) && Norm(b.Description) != Norm(i.Description)).Select(i => i.Id)],
            Removed = [.. (last?.Intents ?? []).Where(i => !now.Contains(i.Slug)).Select(i => i.Id)],
        });
        next.Revisions = revisions;
        return next;
    }

    /// <summary>Takes back the apply of an applied proposal: the features it changed or removed return to what they were,
    /// those it added go, and the proposal goes back to open for its re-extraction.</summary>
    public static (Proposal Proposal, List<Feature> Features, List<string> Written, List<string> Removed) Unapply(Proposal p, IReadOnlyList<Feature> features)
    {
        if (p.Status != "applied") throw new ProposalException([$"{p.Id} is {p.Status}, not applied"]);
        var o = LastroJson.Clone(features.ToList());
        var written = new List<string>();
        var removed = new List<string>();
        if (p.AppliedFrom is { } from)
        {
            foreach (var id in from.Added)
            {
                o.RemoveAll(u => u.Id == id);
                removed.Add(id);
            }
            foreach (var u in from.Features)
            {
                o.RemoveAll(x => x.Id == u.Id);
                o.Add(LastroJson.Clone(u));
                written.Add(u.Id);
            }
        }
        else
        {
            // Applied before apply recorded what it replaced: the descriptions come back from each change's "before".
            foreach (var c in p.Features)
            {
                if (c.Change == "add")
                {
                    o.RemoveAll(u => u.Id == c.Feature);
                    removed.Add(c.Feature);
                }
                else if (c.Change == "modify" && o.FirstOrDefault(u => u.Id == c.Feature) is { } u)
                {
                    u.Description = c.Before ?? u.Description;
                    u.History = [.. u.History.Where(h => h != p.Id)];
                    written.Add(c.Feature);
                }
                else if (c.Change == "remove") throw new ProposalException([$"{p.Id} removed {c.Feature} before apply kept what it replaced: restore it from git before amending"]);
            }
        }
        o.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));
        var next = LastroJson.Clone(p);
        next.Status = "open";
        next.AppliedFrom = null;
        return (next, o, written, removed);
    }

    /// <summary>What an apply that wrote and removed these features replaced.</summary>
    internal static AppliedFrom AppliedFromOf(IReadOnlyList<Feature> features, IReadOnlyList<string> written, IReadOnlyList<string> removed) => new()
    {
        Features = [.. features.Where(u => written.Contains(u.Id) || removed.Contains(u.Id)).Select(LastroJson.Clone)],
        Added = [.. written.Where(id => !features.Any(u => u.Id == id))],
    };

    /// <summary>The receipt's lines on the revision the proofs ran on and the pull requests, in stack order.</summary>
    internal static IEnumerable<string> ReceiptLines(Proposal p)
    {
        yield return $"Revision: **{RevisionOf(p)}**";
        if (p.PullRequests is { Count: > 0 } prs) yield return "Pull requests: " + string.Join(" · ", prs.Select((x, i) => $"{i + 1}. {x.Url} ({x.State})"));
        yield return "";
    }
}
