namespace Lastro;

public sealed record PlanCheck(IReadOnlyList<string> Errors, IReadOnlyList<string> Uncovered);

public sealed class PlanException(IReadOnlyList<string> errors)
    : Exception($"Invalid proof plan:\n - {string.Join("\n - ", errors)}")
{
    public IReadOnlyList<string> Errors { get; } = errors;
}

/// <summary>Deterministic checks on a derived plan. The deriver may be an LLM; this keeps its output honest.</summary>
public static class Plans
{
    public static PlanCheck Check(IntentArtifact artifact, ProofPlan plan) =>
        EngineProcess.Call<PlanCheck>("checkPlan", artifact, plan);

    /// <summary>Throws on structural errors; returns approved intents with no obligation (reported as gaps).</summary>
    public static IReadOnlyList<string> Validate(IntentArtifact artifact, ProofPlan plan) =>
        EngineProcess.Call<List<string>>("validatePlan", artifact, plan);
}
