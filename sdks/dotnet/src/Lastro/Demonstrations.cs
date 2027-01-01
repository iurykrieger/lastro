using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Lastro;

/// <summary>
/// A target of <c>lastro demonstrate</c>: an intent, or a feature's global demonstration (intent ""). An intent with
/// kinds (P-025) carries them and the demonstrations they require.
/// </summary>
public sealed record DemonstrateTarget(string Intent, string Feature, [property: JsonPropertyOrder(1)] IReadOnlyList<string>? Kinds = null, [property: JsonPropertyOrder(1)] IReadOnlyList<string>? Required = null)
{
    /// <summary>The other features the intent affects; null when there is only one.</summary>
    public IReadOnlyList<string>? Also { get; init; }
}

/// <summary>The repository's guide for building one type of demonstration: <c>&lt;guides folder&gt;/&lt;kind&gt;.md</c>.</summary>
public sealed record DemonstrationGuide(string Kind, string Path, string Content, bool Missing = false);

/// <summary>
/// Demonstrations (P-024, decision D1 "Agent handoff now"), as the TS SDK's demonstrate.ts: pictures, recordings,
/// diagrams and tables that show a reviewer each intent's behavior before and after. Lastro builds none of them and adds
/// no AI step: <c>lastro demonstrate</c> hands the work to the calling agent, checks its answer and keeps it under
/// <c>.lastro/</c> (<c>proposals/&lt;id&gt;-&lt;slug&gt;.demonstrations.json</c>, <c>demonstrations/setup.json</c>).
/// Sets, setups and answers stay JSON as the agent wrote them, so both CLIs keep the same bytes.
/// </summary>
public static class Demonstrations
{
    public static readonly string[] Kinds = ["screenshot", "recording", "flowchart", "sequence", "statechart", "data", "examples", "terminal", "api"];
    public static readonly string[] Statuses = ["built", "failed", "skipped"];

    /// <summary>The folder the agent writes a proposal's demonstration files to, relative to the repository root.</summary>
    public static string Folder(Proposal p) => $".lastro/demonstrations/{p.Slug}";

    /// <summary>A proposal with no demonstrations yet.</summary>
    public static JsonObject EmptySet(Proposal p) => new() { ["proposal"] = p.Slug, ["demonstrations"] = new JsonArray() };

    /// <summary>A repository with no demonstration tools yet.</summary>
    public static JsonObject EmptySetup() => new() { ["tools"] = new JsonArray() };

    /// <summary>
    /// What still needs demonstrating: each live intent with no demonstration yet (or those named in <paramref name="only"/>,
    /// to try them again), then each feature's global demonstration once every intent of the feature has a built one and the
    /// global is missing or stale.
    /// </summary>
    public static List<DemonstrateTarget> Targets(Proposal p, JsonObject set, IReadOnlyList<string>? only = null) =>
        EngineProcess.Call<List<DemonstrateTarget>>("demonstrateTargets", p, set, only);

    /// <summary>
    /// The repository's guides for the demonstrations the targets require, one per type in <see cref="Kinds"/> order:
    /// <c>&lt;folder&gt;/&lt;kind&gt;.md</c>, read through <paramref name="read"/> (null when the file does not exist, which marks the guide missing).
    /// </summary>
    public static List<DemonstrationGuide> Guides(IReadOnlyList<DemonstrateTarget> targets, string folder, Func<string, string?> read)
    {
        var asked = EngineProcess.Call<List<DemonstrationGuide>>("demonstrationGuides", targets, folder);
        var texts = asked.Select(g => g.Path).Distinct().ToDictionary(path => path, read);
        return EngineProcess.Call<List<DemonstrationGuide>>("demonstrationGuides", targets, folder, texts);
    }

    /// <summary>The user prompt: <c>JSON.stringify(…, null, 2)</c> of the TS SDK, key for key.</summary>
    public static string UserPrompt(Proposal p, IReadOnlyList<DemonstrateTarget> targets, JsonObject setup, string task = "build", IReadOnlyList<DemonstrationGuide>? guides = null) =>
        Request(p, targets, setup, task, guides).User;

    public static LlmRequest Request(Proposal p, IReadOnlyList<DemonstrateTarget> targets, JsonObject setup, string task = "build", IReadOnlyList<DemonstrationGuide>? guides = null) =>
        EngineProcess.Call<LlmRequest>("demonstrateAsk", p, targets, setup["tools"], task, guides);

    /// <summary>Checks the agent's answer and returns it with full intent ids and forward slashes. Throws with every problem found.</summary>
    public static JsonObject Check(Proposal p, IReadOnlyList<DemonstrateTarget> targets, JsonNode? answer) =>
        EngineProcess.Call<JsonObject>("checkDemonstrations", p, targets, answer);

    /// <summary>Merges a checked answer: it replaces the targets' demonstrations; a feature whose intents changed gets its global marked stale.</summary>
    public static (JsonObject Set, JsonObject Setup) Merge(JsonObject set, JsonObject setup, IReadOnlyList<DemonstrateTarget> targets, JsonObject answer)
    {
        var r = EngineProcess.Call<JsonObject>("mergeDemonstrations", set, setup, targets, answer);
        return (LastroJson.FromNode<JsonObject>(r["set"]), LastroJson.FromNode<JsonObject>(r["setup"]));
    }

    /// <summary>Marks the failed demonstrations of these intents as skipped: the reviewer reviews them without one.</summary>
    public static JsonObject Skip(Proposal p, JsonObject set, IReadOnlyList<string> intents) =>
        EngineProcess.Call<JsonObject>("skipDemonstrations", p, set, intents);

    /// <summary>
    /// One round of <c>demonstrate</c>: asks the agent for the targets and merges its answer. The repository's guides are
    /// read from <paramref name="guidesFolder"/> (default <c>docs/demonstrations</c>) through <paramref name="readGuide"/>.
    /// </summary>
    public static async Task<(List<DemonstrateTarget> Targets, JsonObject Set, JsonObject Setup)> DemonstrateAsync(AskJson ask, Proposal p, JsonObject set, JsonObject setup,
        IReadOnlyList<string>? only = null, string task = "build", CancellationToken cancellationToken = default,
        string? guidesFolder = null, Func<string, string?>? readGuide = null)
    {
        var targets = Targets(p, set, only);
        if (targets.Count == 0 && task != "setup") return (targets, set, setup);
        var guides = Guides(targets, guidesFolder ?? IntentKinds.DefaultGuidesFolder, readGuide ?? (_ => null));
        var answer = await ask(Request(p, targets, setup, task, guides), cancellationToken).ConfigureAwait(false);
        var (s, su) = Merge(set, setup, targets, Check(p, targets, answer));
        return (targets, s, su);
    }
}
