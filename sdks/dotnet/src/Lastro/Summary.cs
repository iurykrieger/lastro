namespace Lastro;

/// <summary>
/// One proof of the summary. <c>Mark</c> is <c>proved</c> (every case), <c>sampled</c> (examples or samples),
/// <c>beyond</c>, <c>failed</c> or <c>not-run</c>; <c>Reason</c> is why it failed, did not run or was waived.
/// </summary>
public sealed record SummaryProof(string Slug, string Name, string Mark, ProofCounterexample? Counterexample = null, string? Reason = null, string? WaivedBy = null);

/// <summary>Why an intent has no proof, and who signed it off.</summary>
public sealed record SummaryBeyond(string Reason, IReadOnlyList<string> SignedBy);

/// <summary>
/// An intent with its proofs. <c>Mark</c> is the worst of theirs (null before the first run); <c>Shown</c> holds the
/// first three and every one that is not proved, and <c>More</c> counts the rest.
/// </summary>
public sealed record SummaryIntent(string Id, string Name, string? Mark, IReadOnlyList<SummaryProof> Proofs, IReadOnlyList<SummaryProof> Shown, int More, SummaryBeyond? Beyond = null);

/// <summary>
/// The summary as data. <c>Status</c> is <c>proved</c>, <c>partial</c>, <c>failed</c> or <c>unproved</c>;
/// <c>Regressions</c> are other changes' proofs that broke, did not run here or were waived.
/// </summary>
public sealed record ProposalSummary(string Name, string? Problem, bool Ran, string Status, IReadOnlyList<SummaryIntent> Intents, IReadOnlyList<SummaryProof> Regressions);

/// <summary>
/// The summary of a proposal: the problem it solves, what changed (its intents, each with the proofs that hold it) and
/// whether it was proved. A port of the TS SDK's <c>summary.ts</c>: test/summary.fixture.json holds the same text for both.
/// </summary>
public static partial class Summaries
{
    /// <summary>What the summary says, as data. <paramref name="features"/> gives other changes' proofs their names.</summary>
    public static ProposalSummary Summarize(Proposal p, IReadOnlyList<Feature> features) =>
        EngineProcess.Call<ProposalSummary>("summarizeProposal", p, features);

    /// <summary>The summary as Markdown, in the project's language (en-US for a language Lastro does not ship).</summary>
    public static string Render(Proposal p, IReadOnlyList<Feature> features, string? language = null) =>
        EngineProcess.Call<string>("renderProposalSummary", p, features, language);
}
