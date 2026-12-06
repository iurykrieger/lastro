using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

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
    public List<string> Unproved { get; set; } = [];
    public bool? EnginesAgree { get; set; }
    public string? Note { get; set; }
}

// Proofs derived straight from the established features (P-004), ported from the TS SDK's feature-proofs.ts.
// A feature's description was already reviewed: these proofs need no proposal and no intents. They are numbered
// inside their feature (F-003.PF-01), start pending, and become regression tests once they pass.
public static partial class Proposals
{
    /// <summary>Printed with every failing feature proof: it never goes back to the code.</summary>
    public const string FeatureFeedbackNote =
        "These proofs come from the features' own descriptions, and the code is the reference: a failing one means the description is wrong (change it with a proposal) or the code has a bug the user decides about. Do not change the code to make it pass.";

    private static readonly Regex FeatureId = new(@"^F-\d+$", RegexOptions.CultureInvariant);

    /// <summary>A feature's passed proofs: its regression tests. Pending and failed ones are not.</summary>
    public static List<ProofEntry> PassedProofs(Feature u) => u.Proofs.Where(x => x.Status == "passed").ToList();

    /// <summary>True when <paramref name="s"/> is a comma-separated list of feature ids (<c>F-003,F-016</c>).</summary>
    public static bool IsFeatureList(string? s) => !string.IsNullOrEmpty(s) && s.Split(',').All(x => FeatureId.IsMatch(x.Trim()));

    /// <summary>
    /// The features derive --features works on: without ids, every feature with no passed proof; with ids, those,
    /// refusing any that already has passed proofs (its proofs change only through a proposal).
    /// </summary>
    public static List<Feature> FeatureTargets(IReadOnlyList<Feature> features, IReadOnlyList<string>? ids = null)
    {
        if (ids is null || ids.Count == 0) return features.Where(u => PassedProofs(u).Count == 0).ToList();
        var problems = new List<string>();
        var o = new List<Feature>();
        foreach (var id in ids)
        {
            var u = features.FirstOrDefault(x => x.Id == id || x.Slug == id);
            if (u is null) problems.Add($"no feature {id}");
            else if (PassedProofs(u).Count > 0) problems.Add($"{u.Id} already has proofs; they change only through a proposal");
            else if (!o.Contains(u)) o.Add(u);
        }
        if (problems.Count > 0) throw new ProposalException(problems);
        return o;
    }

    private static int NextProofNumber(Feature u)
    {
        var re = new Regex($"^{Regex.Escape(u.Id)}\\.PF-(\\d+)$", RegexOptions.CultureInvariant);
        var nums = u.Proofs.Select(x => re.Match(x.Id)).Where(m => m.Success).Select(m => int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture)).ToList();
        return (nums.Count > 0 ? nums.Max() : 0) + 1;
    }

    /// <summary>
    /// Checks the derive step's answer for <paramref name="targets"/> and attaches the pending proofs. Every target gets
    /// at least one proof or is listed as unprovable; anything else is refused, with every problem listed.
    /// </summary>
    public static FeatureDerivation FromFeatureDerivation(IReadOnlyList<Feature> features, IReadOnlyList<string> targets, ProofSetup setup, JsonNode? answer)
    {
        var problems = new List<string>();
        var wanted = targets.ToHashSet(StringComparer.Ordinal);
        var byId = features.Where(u => wanted.Contains(u.Id)).ToList();
        foreach (var t in targets)
            if (byId.All(u => u.Id != t)) problems.Add($"no feature {t}");
        var next = byId.ToDictionary(u => u.Id, NextProofNumber, StringComparer.Ordinal);
        var slugs = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        var derived = new List<ProofEntry>();
        var answered = A(answer?["proofs"]);
        foreach (var d in answered)
        {
            var (ucId, slug, modelName, subject) = (S(d?["feature"]), S(d?["slug"]), S(d?["model"]), S(d?["subject"]));
            var u = byId.FirstOrDefault(x => x.Id == ucId);
            if (u is null)
            {
                problems.Add($"proof \"{slug}\": {ucId} is not one of the features to prove ({(targets.Count > 0 ? string.Join(", ", targets) : "none")})");
                continue;
            }
            var pid = $"{u.Id}.PF-{Pad(next[u.Id]++, 2)}";
            if (!Slug.IsMatch(slug)) problems.Add($"{pid}: slug \"{slug}\" is not kebab-case");
            if (!slugs.TryGetValue(u.Id, out var seen)) slugs[u.Id] = seen = new HashSet<string>(StringComparer.Ordinal);
            if (!seen.Add(slug)) problems.Add($"{pid}: duplicate proof slug \"{slug}\"");
            var hasModel = setup.Models.TryGetValue(modelName, out var model);
            MachineModel? machine = null;
            if (setup.Machines?.TryGetValue(modelName, out machine) == true) (hasModel, model) = (true, model ?? new Model { Name = modelName });
            if (!hasModel) problems.Add($"{pid}: unknown model \"{modelName}\" (declared: {Declared(setup.Models.Keys)})");
            if (!setup.Subjects.Contains(subject)) problems.Add($"{pid}: unknown subject \"{subject}\" (declared: {Declared(setup.Subjects)})");
            if (!hasModel) continue;
            if (CheckFromAnswer(pid, d, model!, problems, machine) is { } check)
                derived.Add(new ProofEntry { Id = pid, Slug = slug, Name = S(d?["name"]), Description = S(d?["description"]), Feature = u.Id, Model = modelName, Subject = subject, Check = check, Because = BecauseFromAnswer(pid, A(d?["because"]).Select(S).ToList(), check, u.Description, problems), Status = "pending" });
        }
        var unprovable = new List<Unprovable>();
        foreach (var x in A(answer?["unprovable"]))
        {
            var (ucId, reason) = (S(x?["feature"]), S(x?["reason"]));
            if (byId.All(u => u.Id != ucId)) problems.Add($"unprovable {ucId}: not one of the features to prove");
            else if (string.IsNullOrWhiteSpace(reason)) problems.Add($"unprovable {ucId}: needs a reason");
            else unprovable.Add(new Unprovable { Feature = ucId, Reason = reason });
        }
        foreach (var u in byId)
        {
            var has = answered.Any(d => S(d?["feature"]) == u.Id);
            var listed = unprovable.Any(x => x.Feature == u.Id);
            if (!has && !listed) problems.Add($"{u.Id}: no proof derived and not listed as unprovable");
            if (has && listed) problems.Add($"{u.Id}: has proofs and is also listed as unprovable");
        }
        if (problems.Count > 0) throw new ProposalException(problems);
        var updated = byId.Select(u =>
        {
            var v = LastroJson.Clone(u);
            var mine = derived.Where(x => x.Feature == u.Id).ToList();
            if (mine.Count > 0 || unprovable.Any(x => x.Feature == u.Id)) v.Proofs = [.. PassedProofs(v), .. mine.Select(LastroJson.Clone)];
            return v;
        }).ToList();
        return new FeatureDerivation { Features = updated, Derived = derived, Unprovable = unprovable };
    }

    /// <summary>The user turn of the derive step for established features, built like the TS SDK's.</summary>
    public static string DeriveFeatureProofsUserPrompt(IReadOnlyList<Feature> targets, IReadOnlyList<Feature> features, ProofSetup setup)
    {
        var wanted = targets.Select(u => u.Id).ToHashSet(StringComparer.Ordinal);
        var models = new JsonObject();
        foreach (var (name, model) in setup.Models) models[name] = LastroJson.ToNode(model);
        var toProve = new JsonArray([.. targets.Select(u => (JsonNode)new JsonObject { ["id"] = u.Id, ["name"] = u.Name, ["description"] = u.Description })]);
        var proven = new JsonArray([.. features.Where(u => !wanted.Contains(u.Id) && PassedProofs(u).Count > 0).Select(u =>
        {
            var v = LastroJson.Clone(u);
            v.Proofs = PassedProofs(u);
            return (JsonNode)new JsonObject { ["id"] = u.Id, ["name"] = u.Name, ["proofs"] = ProofView(v) };
        })]);
        return JsJson.Stringify(new JsonObject
        {
            ["models"] = models, ["subjects"] = new JsonArray([.. setup.Subjects.Select(s => (JsonNode)JsonValue.Create(s)!)]),
            ["featuresToProve"] = toProve, ["provenFeatures"] = proven,
        }, 2);
    }

    public static LlmRequest DeriveFeatureProofsRequest(IReadOnlyList<Feature> targets, IReadOnlyList<Feature> features, ProofSetup setup) =>
        new("derive", LlmPrompts.DeriveFeatureProofsSystem, DeriveFeatureProofsUserPrompt(targets, features, setup), (JsonObject)JsonNode.Parse(LlmPrompts.DeriveFeatureProofsSchemaJson)!);

    /// <summary>Asks the LLM for proofs of established features (every one with no passed proof, or ids) and checks its answer.</summary>
    public static async Task<FeatureDerivation> DeriveFeaturesAsync(AskJson ask, IReadOnlyList<Feature> features, IReadOnlyList<string>? ids, ProofSetup setup, CancellationToken cancellationToken = default)
    {
        var targets = FeatureTargets(features, ids);
        if (targets.Count == 0) return new FeatureDerivation();
        var answer = await ask(DeriveFeatureProofsRequest(targets, features, setup), cancellationToken).ConfigureAwait(false);
        return FromFeatureDerivation(features, [.. targets.Select(u => u.Id)], setup, answer);
    }

    /// <summary>
    /// Runs every feature's pending and failed proofs (role <c>feature</c>) with every passed one (role
    /// <c>regression</c>). A feature proof that passes becomes passed; one that fails becomes failed. Returns the features
    /// whose proofs changed.
    /// </summary>
    public static async Task<(List<Feature> Features, FeatureRun Run)> ProveFeaturesAsync(IReadOnlyList<Feature> features, RunOptions o)
    {
        var set = features.SelectMany(u => u.Proofs).Select(x => (x, x.Status == "passed" ? "regression" : "feature")).ToList();
        var (outcomes, agree) = await RunProofsAsync(set, o).ConfigureAwait(false);
        var changed = new List<Feature>();
        var after = new List<Feature>();
        foreach (var u in features)
        {
            if (u.Proofs.All(x => x.Status == "passed"))
            {
                after.Add(u);
                continue;
            }
            var v = LastroJson.Clone(u);
            foreach (var pr in v.Proofs.Where(x => x.Status != "passed"))
            {
                var r = outcomes.FirstOrDefault(x => x.Proof == pr.Id);
                if (r is null) continue;
                pr.Status = r.Passed ? "passed" : "failed";
                pr.Verdict = r.Verdict;
                pr.Evidence = r.Verdict switch { "proved" => "formal", "not-run" => "none", _ => "empirical" };
            }
            changed.Add(v);
            after.Add(v);
        }
        var run = new FeatureRun
        {
            Outcomes = outcomes,
            Failed = outcomes.Where(x => x.Role == "feature" && !x.Passed).Select(x => x.Proof).ToList(),
            Regressions = outcomes.Where(x => x.Role == "regression" && !x.Passed).Select(x => x.Proof).ToList(),
            Unproved = after.Where(u => PassedProofs(u).Count == 0).Select(u => u.Id).ToList(),
            EnginesAgree = agree,
        };
        run.Ok = run.Failed.Count == 0 && run.Regressions.Count == 0 && agree != false;
        if (run.Failed.Count > 0) run.Note = FeatureFeedbackNote;
        return (changed, run);
    }
}
