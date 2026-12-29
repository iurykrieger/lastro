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
    public static string ProseOf(string md) =>
        EngineProcess.Call<string>("proseOf", md);

    /// <summary>The Markdown kept for a proposal: its prose, its intents and, once applied, what it changed (by id).</summary>
    public static string Markdown(Proposal p) =>
        EngineProcess.Call<string>("proposalMarkdown", p);
}
