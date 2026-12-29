using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>An established proof with no quotes, and the text its quotes must come from.</summary>
public sealed record QuoteTarget(ProofEntry Proof, string Text);

/// <summary>The features whose proofs gained quotes, and the proofs quoted.</summary>
public sealed class QuoteBackfill
{
    public List<Feature> Features { get; set; } = [];
    public List<string> Quoted { get; set; } = [];
}

// Quotes for established proofs (lastro derive --quotes, P-010), ported from the TS SDK's feature-proofs.ts:
// link every proof with no quotes to the words it checks. Only Because changes; checks and verdicts stay.
public static partial class Proposals
{
    /// <summary>A proof's condition lines in the readable notation, in the order its quotes follow.</summary>
    public static List<string> ConditionLines(ProofEntry p, Model? model) =>
        EngineProcess.Call<List<string>>("conditionLines", p, model);

    /// <summary>
    /// Every proof of the features with no quotes, with its text: the description of the intent it checks (from the
    /// proposal that derived it), or else its feature's.
    /// </summary>
    public static List<QuoteTarget> QuoteTargets(IReadOnlyList<Feature> features, IReadOnlyList<Proposal> proposals) =>
        EngineProcess.Call<List<QuoteTarget>>("quoteTargets", features, proposals);

    /// <summary>Checks the quotes and attaches them. The checks themselves never change.</summary>
    public static QuoteBackfill FromQuotes(IReadOnlyList<Feature> features, IReadOnlyList<QuoteTarget> targets, JsonNode? answer) =>
        EngineProcess.Call<QuoteBackfill>("quotesFromAnswer", features, targets, answer);

    /// <summary>The user turn of the quotes step, built like the TS SDK's.</summary>
    public static string QuoteProofsUserPrompt(IReadOnlyList<QuoteTarget> targets) =>
        QuoteProofsRequest(targets).User;

    public static LlmRequest QuoteProofsRequest(IReadOnlyList<QuoteTarget> targets) =>
        EngineProcess.Call<LlmRequest>("quoteProofsAsk", targets);

    /// <summary>Asks the LLM (step "derive") for the quotes of every established proof with none.</summary>
    public static async Task<QuoteBackfill> QuoteProofsAsync(AskJson ask, IReadOnlyList<Feature> features, IReadOnlyList<Proposal> proposals, CancellationToken cancellationToken = default)
    {
        var targets = QuoteTargets(features, proposals);
        if (targets.Count == 0) return new QuoteBackfill { Features = [.. features] };
        return FromQuotes(features, targets, await ask(QuoteProofsRequest(targets), cancellationToken).ConfigureAwait(false));
    }
}
