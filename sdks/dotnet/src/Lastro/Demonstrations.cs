using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>
/// A target of <c>lastro demonstrate</c>: an intent, or a feature's global demonstration (intent ""). An intent with
/// kinds (P-025) carries them and the demonstrations they require.
/// </summary>
public sealed record DemonstrateTarget(string Intent, string Feature, IReadOnlyList<string>? Kinds = null, IReadOnlyList<string>? Required = null)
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

    private static string S(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    private static IEnumerable<JsonObject> Objs(JsonNode? n) => n is JsonArray a ? a.OfType<JsonObject>() : [];
    private static IEnumerable<string> Strs(JsonNode? n) => n is JsonArray a ? a.Select(S) : [];
    private static bool Truthy(JsonNode? n) => n is JsonValue v && v.GetValueKind() switch
    {
        System.Text.Json.JsonValueKind.True => true,
        System.Text.Json.JsonValueKind.String => v.GetValue<string>() != "",
        System.Text.Json.JsonValueKind.Number => v.GetValue<double>() != 0,
        _ => false,
    };
    private static JsonArray Strings(IEnumerable<string> xs) => new([.. xs.Select(x => (JsonNode)JsonValue.Create(x)!)]);

    /// <summary>The folder the agent writes a proposal's demonstration files to, relative to the repository root.</summary>
    public static string Folder(Proposal p) => $".lastro/demonstrations/{p.Id}";

    /// <summary>A proposal with no demonstrations yet.</summary>
    public static JsonObject EmptySet(Proposal p) => new() { ["proposal"] = p.Id, ["demonstrations"] = new JsonArray() };

    /// <summary>A repository with no demonstration tools yet.</summary>
    public static JsonObject EmptySetup() => new() { ["tools"] = new JsonArray() };

    private static string FullId(Proposal p, string x) => x.Contains('.', StringComparison.Ordinal) ? x : $"{p.Id}.{x}";

    /// <summary>
    /// What still needs demonstrating: each live intent with no demonstration yet (or those named in <paramref name="only"/>,
    /// to try them again), then each feature's global demonstration once every intent of the feature has a built one and the
    /// global is missing or stale.
    /// </summary>
    public static List<DemonstrateTarget> Targets(Proposal p, JsonObject set, IReadOnlyList<string>? only = null)
    {
        var demos = Objs(set["demonstrations"]).ToList();
        bool Built(string id) => demos.Any(d => S(d["intent"]) == id && S(d["status"]) == "built");
        bool Ready(ProposalIntent i) => Built(i.Id) && IntentKinds.RequiredDemonstrations(i.Kinds)
            .All(k => demos.Any(d => S(d["intent"]) == i.Id && S(d["kind"]) == k && S(d["status"]) == "built"));
        bool Settled(string id) => demos.Any(d => S(d["intent"]) == id);
        var live = p.Intents.Where(i => i.Status != "rejected").ToList();
        var ids = only?.Select(x => FullId(p, x)).ToList();
        var intents = live.Where(i => ids is not null ? ids.Contains(i.Id) : !Settled(i.Id)).Select(TargetOf).ToList();
        if (ids is not null) return intents;
        var globals = p.Features.Where(c => c.Change != "remove").Where(c =>
        {
            var mine = live.Where(i => i.AffectOf(c.Feature) is not null).ToList();
            if (mine.Count == 0 || !mine.All(Ready)) return false;
            var g = demos.Where(d => S(d["intent"]) == "" && S(d["feature"]) == c.Feature).ToList();
            return g.Count == 0 || g.Any(d => Truthy(d["stale"]));
        }).Select(c => new DemonstrateTarget("", c.Feature));
        return [.. intents, .. globals];
    }

    private static DemonstrateTarget TargetOf(ProposalIntent i) =>
        (i.Kinds is { Count: > 0 } ? new DemonstrateTarget(i.Id, i.Feature, [.. i.Kinds], IntentKinds.RequiredDemonstrations(i.Kinds)) : new(i.Id, i.Feature))
            with { Also = AlsoOf(i) };

    private static List<string>? AlsoOf(ProposalIntent i) => i.Also?.Select(a => a.Feature).ToList();

    /// <summary>
    /// The repository's guides for the demonstrations the targets require, one per type in <see cref="Kinds"/> order:
    /// <c>&lt;folder&gt;/&lt;kind&gt;.md</c>, read through <paramref name="read"/> (null when the file does not exist, which marks the guide missing).
    /// </summary>
    public static List<DemonstrationGuide> Guides(IReadOnlyList<DemonstrateTarget> targets, string folder, Func<string, string?> read)
    {
        var want = targets.SelectMany(t => t.Required ?? []).ToHashSet(StringComparer.Ordinal);
        var dir = folder.Replace('\\', '/').TrimEnd('/');
        return [.. Kinds.Where(want.Contains).Select(kind =>
        {
            var path = $"{dir}/D-{kind}.md";
            return read(path) is { } content ? new DemonstrationGuide(kind, path, content) : new DemonstrationGuide(kind, path, "", true);
        })];
    }


    private static JsonObject TargetNode(DemonstrateTarget t)
    {
        var o = new JsonObject { ["intent"] = t.Intent, ["feature"] = t.Feature };
        if (t.Also is not null) o["also"] = Strings(t.Also);
        if (t.Kinds is not null) o["kinds"] = Strings(t.Kinds);
        if (t.Required is not null) o["required"] = Strings(t.Required);
        return o;
    }

    /// <summary>The user prompt: <c>JSON.stringify(…, null, 2)</c> of the TS SDK, key for key.</summary>
    public static string UserPrompt(Proposal p, IReadOnlyList<DemonstrateTarget> targets, JsonObject setup, string task = "build", IReadOnlyList<DemonstrationGuide>? guides = null)
    {
        guides ??= [];
        var missing = guides.Where(g => g.Missing).ToList();
        var setupTask = missing.Count > 0
            ? $"Set up the repository's demonstration tools that are missing, write each guide marked missing in \"guides\" ({string.Join(", ", missing.Select(g => g.Path))}) with how this repository builds that type of demonstration, check each one, then build the targets."
            : "Set up the repository's demonstration tools that are missing, check each one, then build the targets.";
        var features = new JsonArray();
        foreach (var c in p.Features.Where(c => targets.Any(t => t.Feature == c.Feature || t.Also?.Contains(c.Feature) == true)))
        {
            var f = new JsonObject { ["feature"] = c.Feature, ["name"] = c.Name, ["before"] = c.Before ?? "" };
            if (c.After is not null) f["after"] = c.After;
            features.Add(f);
        }
        var intents = new JsonArray();
        foreach (var i in p.Intents.Where(i => targets.Any(t => t.Intent == i.Id || (t.Intent == "" && i.AffectOf(t.Feature) is not null))))
        {
            var o = new JsonObject { ["id"] = i.Id, ["feature"] = i.Feature };
            if (AlsoOf(i) is { } also) o["also"] = Strings(also);
            (o["change"], o["name"], o["description"]) = (i.Change, i.Name, i.Description);
            intents.Add(o);
        }
        var body = new JsonObject
        {
            ["task"] = task == "setup" ? setupTask : "Build the targets.",
            ["proposal"] = new JsonObject { ["id"] = p.Id, ["name"] = p.Name },
            ["folder"] = Folder(p),
            ["targets"] = new JsonArray([.. targets.Select(t => (JsonNode)TargetNode(t))]),
            ["features"] = features,
            ["intents"] = intents,
            ["tools"] = (setup["tools"] ?? new JsonArray()).DeepClone(),
        };
        if (guides.Count > 0)
            body["guides"] = new JsonArray([.. guides.Select(g =>
            {
                var o = new JsonObject { ["kind"] = g.Kind, ["path"] = g.Path, ["content"] = g.Content };
                if (g.Missing) o["missing"] = true;
                return (JsonNode)o;
            })]);
        return JsJson.Stringify(body, 2);
    }

    public static LlmRequest Request(Proposal p, IReadOnlyList<DemonstrateTarget> targets, JsonObject setup, string task = "build", IReadOnlyList<DemonstrationGuide>? guides = null) =>
        new("demonstrate", LlmPrompts.DemonstrateSystem, UserPrompt(p, targets, setup, task, guides), (JsonObject)JsonNode.Parse(LlmPrompts.DemonstrateSchemaJson)!);

    /// <summary>Checks the agent's answer and returns it with full intent ids and forward slashes. Throws with every problem found.</summary>
    public static JsonObject Check(Proposal p, IReadOnlyList<DemonstrateTarget> targets, JsonNode? answer)
    {
        var problems = new List<string>();
        var folder = Folder(p) + "/";
        var demos = Objs(answer?["demonstrations"]).Select(x =>
        {
            var d = (JsonObject)x.DeepClone();
            var intent = S(d["intent"]);
            d["intent"] = intent == "" ? "" : FullId(p, intent);
            foreach (var k in new[] { "rows", "tools", "before", "after" }) d[k] ??= new JsonArray();
            return d;
        }).ToList();
        for (var n = 0; n < demos.Count; n++)
        {
            var d = demos[n];
            var at = $"demonstrations[{n}]";
            var (intent, feature, kind, status) = (S(d["intent"]), S(d["feature"]), d["kind"]?.ToString() ?? "undefined", d["status"]?.ToString() ?? "undefined");
            var files = Strs(d["before"]).Concat(Strs(d["after"])).ToList();
            if (!targets.Any(t => t.Intent == intent && t.Feature == feature)) problems.Add($"{at}: {(intent == "" ? "global" : intent)} on {feature} is not a target");
            if (!Kinds.Contains(kind)) problems.Add($"{at}: unknown kind \"{kind}\"");
            if (!Statuses.Contains(status)) problems.Add($"{at}: unknown status \"{status}\"");
            foreach (var f in files)
                if (!f.Replace('\\', '/').StartsWith(folder, StringComparison.Ordinal) || f.Split('\\', '/').Contains("..")) problems.Add($"{at}: {f} is not under {folder}");
            if (status == "built" && files.Count == 0 && d["rows"] is not JsonArray { Count: > 0 }) problems.Add($"{at}: built with no files and no rows");
            if (status == "failed" && files.Count > 0) problems.Add($"{at}: failed with files");
            if (status == "failed" && !Objs(d["steps"]).Any(s => !Truthy(s["ok"]))) problems.Add($"{at}: failed with no failing step");
        }
        foreach (var t in targets)
            if (!demos.Any(d => S(d["intent"]) == t.Intent && S(d["feature"]) == t.Feature))
                problems.Add($"no demonstration for {(t.Intent == "" ? $"the global demonstration of {t.Feature}" : t.Intent)}");
        foreach (var t in targets)
            foreach (var kind in t.Required ?? [])
                if (!demos.Any(d => S(d["intent"]) == t.Intent && S(d["feature"]) == t.Feature && S(d["kind"]) == kind && S(d["status"]) is "built" or "failed"))
                    problems.Add($"{t.Intent}: no {kind} demonstration, which its kinds require");
        if (problems.Count > 0) throw new InvalidOperationException($"Invalid demonstrations:\n - {string.Join("\n - ", problems)}");
        foreach (var d in demos)
            foreach (var k in new[] { "before", "after" })
                d[k] = Strings(Strs(d[k]).Select(f => f.Replace('\\', '/')));
        return new JsonObject
        {
            ["demonstrations"] = new JsonArray([.. demos]),
            ["tools"] = (answer?["tools"] ?? new JsonArray()).DeepClone(),
        };
    }

    /// <summary>Merges a checked answer: it replaces the targets' demonstrations; a feature whose intents changed gets its global marked stale.</summary>
    public static (JsonObject Set, JsonObject Setup) Merge(JsonObject set, JsonObject setup, IReadOnlyList<DemonstrateTarget> targets, JsonObject answer)
    {
        bool IsTarget(JsonObject d) => targets.Any(t => t.Intent == S(d["intent"]) && t.Feature == S(d["feature"]));
        var changed = targets.Where(t => t.Intent != "").SelectMany(t => (string[])[t.Feature, .. t.Also ?? []]).ToHashSet(StringComparer.Ordinal);
        var kept = Objs(set["demonstrations"]).Where(d => !IsTarget(d)).Select(d =>
        {
            var c = (JsonObject)d.DeepClone();
            if (S(d["intent"]) == "" && changed.Contains(S(d["feature"]))) c["stale"] = true;
            return (JsonNode)c;
        });
        var outTools = Objs(answer["tools"]).ToList();
        var tools = Objs(setup["tools"]).Where(x => !outTools.Any(y => S(y["id"]) == S(x["id"]))).Concat(outTools)
            .OrderBy(x => S(x["id"]), StringComparer.InvariantCulture) // localeCompare
            .Select(x => x.DeepClone());
        var demos = Objs(answer["demonstrations"]).Select(d => d.DeepClone());
        return (new JsonObject { ["proposal"] = set["proposal"]?.DeepClone(), ["demonstrations"] = new JsonArray([.. kept, .. demos]) },
            new JsonObject { ["tools"] = new JsonArray([.. tools]) });
    }

    /// <summary>Marks the failed demonstrations of these intents as skipped: the reviewer reviews them without one.</summary>
    public static JsonObject Skip(Proposal p, JsonObject set, IReadOnlyList<string> intents)
    {
        var ids = intents.Select(x => FullId(p, x)).ToList();
        var next = (JsonObject)set.DeepClone();
        foreach (var d in Objs(next["demonstrations"]))
            if (ids.Contains(S(d["intent"])) && S(d["status"]) == "failed") d["status"] = "skipped";
        return next;
    }

    /// <summary>A proposal's demonstrations as the CLI prints them (the global one's intent is null).</summary>
    public static JsonObject Summary(JsonObject set) => new()
    {
        ["demonstrations"] = new JsonArray([.. Objs(set["demonstrations"]).Select(d =>
        {
            var o = new JsonObject { ["intent"] = S(d["intent"]) is { Length: > 0 } i ? i : null, ["feature"] = d["feature"]?.DeepClone(), ["kind"] = d["kind"]?.DeepClone(), ["status"] = d["status"]?.DeepClone() };
            if (Truthy(d["stale"])) o["stale"] = true;
            return (JsonNode)o;
        })]),
    };

    /// <summary>True when a demonstration of the set failed: the repository's tools need setting up.</summary>
    public static bool Failed(JsonObject set) => Objs(set["demonstrations"]).Any(d => S(d["status"]) == "failed");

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
