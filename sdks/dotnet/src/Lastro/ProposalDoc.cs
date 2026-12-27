namespace Lastro;

/// <summary>
/// A proposal's versioned text, docs/proposals/P-&lt;slug&gt;.md: the prose as written, then a generated part with its
/// intents and, once applied, the ids of the features it changed and the proofs it produced. Ported from the TS SDK's
/// proposal-doc.ts. The proposal never copies a feature.
/// </summary>
public static class ProposalDoc
{
    /// <summary>The line that starts the generated part. Everything above it is the prose.</summary>
    public const string GeneratedMark = "<!-- lastro: generated below from the proposal; edit the prose above -->";

    /// <summary>The prose of a proposal's Markdown: the text above the generated part.</summary>
    public static string ProseOf(string md)
    {
        var at = md.IndexOf(GeneratedMark, StringComparison.Ordinal);
        return (at < 0 ? md : md[..at]).Trim();
    }

    /// <summary>The Markdown kept for a proposal: its prose, its intents and, once applied, what it changed (by id).</summary>
    public static string Markdown(Proposal p)
    {
        var lines = new List<string> { p.Prose.Trim(), "", GeneratedMark, "", "## Intents", "" };
        foreach (var i in p.Intents) lines.Add($"- **{i.Id[(i.Id.LastIndexOf('.') + 1)..]}** {string.Join(", ", i.Affects().Select(a => $"{a.Change} `{a.Feature}`"))} ({i.Status}): {i.Description}");
        if (p.Status == "applied")
        {
            lines.AddRange(["", "## Applied", ""]);
            foreach (var c in p.Features) lines.Add($"- {c.Change} `{c.Feature}`");
            var proofs = p.Proofs.Where(x => x.Status == "passed").Select(x => $"- `{x.Id}`").ToList();
            if (proofs.Count > 0) lines.AddRange(["", "Proofs:", "", .. proofs]);
            if (p.Supersedes.Count > 0) lines.AddRange(["", "Replaced:", "", .. p.Supersedes.Select(id => $"- `{id}`")]);
            if (p.AppliedWith is not null) lines.AddRange(["", .. p.AppliedWith.Lines()]);
        }
        return string.Join("\n", lines) + "\n";
    }
}
