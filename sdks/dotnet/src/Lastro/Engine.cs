using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Lastro;

public sealed class VerifyOptions
{
    public Subject? Subject { get; init; }
    public IReadOnlyList<Trace>? Traces { get; init; }
    /// <summary>Max input-space size enumerated exhaustively (default 100 000).</summary>
    public double ExhaustiveLimit { get; init; } = 100_000;
    /// <summary>Samples drawn when the space is too large (default 2000).</summary>
    public int Samples { get; init; } = 2000;
    public long Seed { get; init; } = 42;
    public bool Mutation { get; init; } = true;
    /// <summary>Max output-space size for the consistency check (default 4096).</summary>
    public double ConsistencyLimit { get; init; } = 4096;
    /// <summary>Inputs your own tests use. In a space too large to enumerate they are checked before the samples.</summary>
    public IReadOnlyList<Env>? Cases { get; init; }
    /// <summary>Checks the cases and nothing else: the clauses are at most evidenced, never proved.</summary>
    public bool OnlyCases { get; init; }

    public VerifyOptions With(Subject? subject, IReadOnlyList<Trace>? traces) => new()
    {
        Subject = subject,
        Traces = traces,
        ExhaustiveLimit = ExhaustiveLimit,
        Samples = Samples,
        Seed = Seed,
        Mutation = Mutation,
        ConsistencyLimit = ConsistencyLimit,
        Cases = Cases,
        OnlyCases = OnlyCases,
    };
}

[JsonConverter(typeof(KebabEnumConverter<ClauseStatus>))]
public enum ClauseStatus { IfPartFalse, Holds, Fails, Error }

public sealed record ClauseExplanation(string ClauseId, ClauseStatus Status, string? Error = null);

/// <summary>
/// Checks a plan against the program's final output. The verdicts are the engine's
/// (<c>crates/lastro-core/src/verify.rs</c>); this class asks it.
/// </summary>
public static class Engine
{
    /// <summary>Per-clause status for one run ("3 of 8 clauses apply, all hold").</summary>
    public static List<ClauseExplanation> ExplainRun(ProofPlan plan, Env input, Env output) =>
        EngineProcess.Call<List<ClauseExplanation>>("explainRun", plan, input, output);

    /// <summary>The options as the engine reads them.</summary>
    internal static object OptionsOf(VerifyOptions? opts)
    {
        var o = opts ?? new VerifyOptions();
        return new { o.ExhaustiveLimit, o.Samples, o.Seed, o.Mutation, o.ConsistencyLimit, Cases = o.Cases ?? [], o.OnlyCases };
    }

    /// <summary>
    /// For every input, is there at least one output satisfying all applicable clauses?
    /// If not, the spec contradicts itself and the team must decide.
    /// </summary>
    public static Task<List<DecisionCard>> CheckConsistencyAsync(ProofPlan plan, VerifyOptions? opts = null) =>
        EngineProcess.RunAsync<List<DecisionCard>>("consistency", new { plan, options = OptionsOf(opts) });

    public static async Task<VerificationReport> VerifyAsync(IntentArtifact artifact, ProofPlan plan, VerifyOptions? opts = null)
    {
        var check = Plans.Check(artifact, plan);
        if (check.Errors.Count > 0) throw new PlanException(check.Errors);
        var request = new
        {
            plan, intents = Artifacts.ApprovedIntents(artifact), uncovered = check.Uncovered, traces = opts?.Traces ?? [],
            source = opts?.Subject is null ? "none" : "code", options = OptionsOf(opts),
        };
        var decided = await EngineProcess.RunAsync<JsonNode>("verify", request, opts?.Subject).ConfigureAwait(false);
        return EngineProcess.Call<VerificationReport>("verificationReport", artifact, plan, decided);
    }
}
