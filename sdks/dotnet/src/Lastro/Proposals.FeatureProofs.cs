using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>The features derive --features worked on, with their new pending proofs.</summary>
public sealed class FeatureDerivation
{
    /// <summary>The targets with their new pending proofs (earlier pending or failed ones are replaced).</summary>
    public List<Feature> Features { get; set; } = [];
    public List<ProofEntry> Derived { get; set; } = [];
    public List<Unprovable> Unprovable { get; set; } = [];
}

/// <summary>A target feature the declared models cannot express, with the reason.</summary>
public sealed class Unprovable
{
    public string Feature { get; set; } = "";
    public string Reason { get; set; } = "";
}

/// <summary>The result of proving the features' proofs (<c>prove --features</c>).</summary>
public sealed class FeatureRun
{
    public bool Ok { get; set; }
    public List<ProofOutcome> Outcomes { get; set; } = [];
    /// <summary>Feature proofs (pending or failed before the run) that failed: they go to the user, never to the code.</summary>
    public List<string> Failed { get; set; } = [];
    public List<string> Regressions { get; set; } = [];
    /// <summary>Proofs that could not run on this machine (verdict not-run).</summary>
    public List<string> NotRun { get; set; } = [];
    public List<string> Unproved { get; set; } = [];
    public string? Note { get; set; }
}

// Proofs derived straight from the established features (P-004), ported from the TS SDK's feature-proofs.ts.
// A feature's description was already reviewed: these proofs need no proposal and no intents. They are named
// by their slug and feature (P-<proof-slug>.F-<feature-slug>), start pending, and become regression tests once they pass.
public static partial class Proposals
{
    /// <summary>Printed with every failing feature proof: it never goes back to the code.</summary>
    public const string FeatureFeedbackNote =
        "These proofs come from the features' own descriptions, and the code is the reference: a failing one means the description is wrong (change it with a proposal) or the code has a bug the user decides about. Do not change the code to make it pass.";

    /// <summary>A feature's passed proofs: its regression tests. Pending and failed ones are not.</summary>
    public static List<ProofEntry> PassedProofs(Feature u) => u.Proofs.Where(x => x.Status == "passed").ToList();

    /// <summary>True when <paramref name="s"/> is a comma-separated list of feature ids (<c>F-cart,F-checkout</c>).</summary>
    public static bool IsFeatureList(string? s) =>
        EngineProcess.Call<bool>("isFeatureList", s);

    /// <summary>
    /// The features derive --features works on: without ids, every feature with no passed proof; with ids, those,
    /// refusing any that already has passed proofs (its proofs change only through a proposal).
    /// </summary>
    public static List<Feature> FeatureTargets(IReadOnlyList<Feature> features, IReadOnlyList<string>? ids = null)
    {
        var chosen = EngineProcess.Call<List<string>>("featureTargets", features, ids);
        return [.. chosen.Select(id => features.First(f => f.Id == id))];
    }

    /// <summary>
    /// Checks the derive step's answer for <paramref name="targets"/> and attaches the pending proofs. Every target gets
    /// at least one proof or is listed as unprovable; anything else is refused, with every problem listed.
    /// </summary>
    public static FeatureDerivation FromFeatureDerivation(IReadOnlyList<Feature> features, IReadOnlyList<string> targets, ProofSetup setup, JsonNode? answer) =>
        EngineProcess.Call<FeatureDerivation>("proofsFromFeatures", features, targets, Setup(setup), answer);

    /// <summary>The user turn of the derive step for established features, built like the TS SDK's.</summary>
    public static string DeriveFeatureProofsUserPrompt(IReadOnlyList<Feature> targets, IReadOnlyList<Feature> features, ProofSetup setup) =>
        DeriveFeatureProofsRequest(targets, features, setup).User;

    public static LlmRequest DeriveFeatureProofsRequest(IReadOnlyList<Feature> targets, IReadOnlyList<Feature> features, ProofSetup setup) =>
        EngineProcess.Call<LlmRequest>("deriveFeatureProofsAsk", targets.Select(t => t.Id), features, ModelsOf(setup), setup.Subjects);

    /// <summary>Asks the LLM for proofs of established features (every one with no passed proof, or ids) and checks its answer.</summary>
    public static async Task<FeatureDerivation> DeriveFeaturesAsync(AskJson ask, IReadOnlyList<Feature> features, IReadOnlyList<string>? ids, ProofSetup setup, CancellationToken cancellationToken = default)
    {
        var targets = FeatureTargets(features, ids);
        if (targets.Count == 0) return new FeatureDerivation { Features = [.. features] };
        var answer = await ask(DeriveFeatureProofsRequest(targets, features, setup), cancellationToken).ConfigureAwait(false);
        return FromFeatureDerivation(features, [.. targets.Select(t => t.Id)], setup, answer);
    }

    /// <summary>
    /// Runs every feature's pending and failed proofs (role <c>feature</c>) with every passed one (role
    /// <c>regression</c>). A feature proof that passes becomes passed; one that fails becomes failed. Returns the features
    /// whose proofs changed.
    /// </summary>
    public static async Task<(List<Feature> Features, FeatureRun Run)> ProveFeaturesAsync(IReadOnlyList<Feature> features, RunOptions o)
    {
        var (outcomes, _) = await RunWorkAsync(o, false, "featuresRun", features).ConfigureAwait(false);
        var r = EngineProcess.Call<JsonObject>("afterFeaturesRun", features, outcomes);
        return (LastroJson.FromNode<List<Feature>>(r["features"]), LastroJson.FromNode<FeatureRun>(r["run"]));
    }
}
