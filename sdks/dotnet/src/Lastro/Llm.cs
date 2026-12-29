using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Lastro;

/// <summary>One request to an LLM for a single JSON value matching <see cref="Schema"/>.</summary>
public sealed record LlmRequest(string Step, string System, string User, JsonObject Schema);

/// <summary>The system prompt and the answer's schema of one of Lastro's AI steps.</summary>
public sealed record Instructions(string Step, string System, JsonObject Schema);

/// <summary>
/// Any LLM transport: the Anthropic API (see Lastro.Claude), the calling agent's own model (CLI handoff),
/// a test double. Nothing it returns is trusted as is: quotes are anchored and plans are validated as LSL.
/// </summary>
public delegate Task<JsonNode?> AskJson(LlmRequest request, CancellationToken cancellationToken = default);

/// <summary>prose → proposed intents (non-deterministic; a human reviews them).</summary>
public interface IIntentExtractor
{
    Task<IntentArtifact> ExtractAsync(string prose, string? context = null, CancellationToken cancellationToken = default);
}

/// <summary>approved intents + model → proof plan (non-deterministic; checked by <see cref="Plans.Validate"/>).</summary>
public interface IProofDeriver
{
    Task<ProofPlan> DeriveAsync(IntentArtifact artifact, Model model, CancellationToken cancellationToken = default);
}

/// <summary>Deterministic stand-ins for tests, examples and offline use.</summary>
public sealed class StaticExtractor(Func<string, IntentArtifact> build) : IIntentExtractor
{
    public Task<IntentArtifact> ExtractAsync(string prose, string? context = null, CancellationToken cancellationToken = default) => Task.FromResult(build(prose));
}

public sealed class StaticDeriver(Func<IntentArtifact, Model, ProofPlan> build) : IProofDeriver
{
    public Task<ProofPlan> DeriveAsync(IntentArtifact artifact, Model model, CancellationToken cancellationToken = default) => Task.FromResult(build(artifact, model));
}

/// <summary>A gap the proofs cannot see, found by the LLM gap review. Evidence for humans, never proof.</summary>
public sealed class Gap
{
    public string IntentId { get; set; } = "";
    [JsonPropertyName("gap")]
    public string Description { get; set; } = "";
    public string Suggestion { get; set; } = "";
    public string Severity { get; set; } = "low";
}

/// <summary>Prompts, schemas and the deterministic conversions shared by every transport.</summary>
public static class LlmPrompts
{
    /// <summary>What a step tells the LLM: extract, derive, gapReview, propose, recombine, deriveProofs, deriveFeatureProofs, quoteProofs or demonstrate.</summary>
    public static Instructions Instructions(string step) => EngineProcess.Call<Instructions>("instructions", step);

    public static string ExtractUserPrompt(string prose, string? context = null) =>
        EngineProcess.Call<LlmRequest>("extractAsk", prose, context).User;

    /// <summary>Turns an extraction answer into an artifact. Throws <see cref="ArtifactException"/> on any problem.</summary>
    public static IntentArtifact ArtifactFromExtraction(string prose, JsonNode? answer) =>
        EngineProcess.Call<IntentArtifact>("artifactFromExtraction", prose, answer);

    public static string DeriveUserPrompt(IntentArtifact artifact, Model model) =>
        EngineProcess.Call<LlmRequest>("deriveAsk", artifact, model).User;

    /// <summary>Parses and validates the deriver's answer. Throws with every problem found.</summary>
    public static ProofPlan PlanFromDerivation(IntentArtifact artifact, Model model, JsonNode? answer) =>
        EngineProcess.Call<ProofPlan>("planFromDerivation", artifact, model, answer);

    public static string GapReviewUserPrompt(IntentArtifact artifact, ProofPlan plan, string source) =>
        EngineProcess.Call<LlmRequest>("gapReviewAsk", artifact, plan, source).User;
}

public sealed class LlmIntentExtractor(AskJson ask) : IIntentExtractor
{
    public async Task<IntentArtifact> ExtractAsync(string prose, string? context = null, CancellationToken cancellationToken = default) =>
        LlmPrompts.ArtifactFromExtraction(prose, await EngineProcess.AskAsync(ask, cancellationToken, "extractAsk", prose, context).ConfigureAwait(false));
}

public sealed class LlmProofDeriver(AskJson ask) : IProofDeriver
{
    public async Task<ProofPlan> DeriveAsync(IntentArtifact artifact, Model model, CancellationToken cancellationToken = default) =>
        LlmPrompts.PlanFromDerivation(artifact, model, await EngineProcess.AskAsync(ask, cancellationToken, "deriveAsk", artifact, model).ConfigureAwait(false));
}

/// <summary>LLM gap review: what the proofs cannot see. Evidence for humans, never proof.</summary>
public sealed class LlmGapReviewer(AskJson ask)
{
    public async Task<List<Gap>> ReviewAsync(IntentArtifact artifact, ProofPlan plan, string source, CancellationToken cancellationToken = default)
    {
        var answer = await EngineProcess.AskAsync(ask, cancellationToken, "gapReviewAsk", artifact, plan, source).ConfigureAwait(false);
        return answer?["gaps"] is { } gaps ? LastroJson.FromNode<List<Gap>>(gaps) : [];
    }
}
