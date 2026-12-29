using System.Text.Json.Nodes;

namespace Lastro;

// The feature map: how a user or client reaches each feature (its surfaces) and which features it needs (dependsOn).
// A port of the TS SDK's features.ts: same checks, same order, same messages.

/// <summary>One way to reach a feature: its kind, a name in the user's words and a locator a driver understands.</summary>
public sealed class Surface
{
    /// <summary><c>screen</c>, <c>route</c>, <c>command</c> or <c>api</c>.</summary>
    public string Kind { get; set; } = "";
    public string Name { get; set; } = "";
    public string Locator { get; set; } = "";
}

/// <summary>A malformed surface, a dependency on a missing or removed feature, or a dependency cycle.</summary>
public sealed class FeatureMapException(string message, IReadOnlyList<string>? cycle = null) : Exception(message)
{
    /// <summary>The features of the dependency cycle, from the smallest slug; empty when there is none.</summary>
    public IReadOnlyList<string> Cycle { get; } = cycle ?? [];
}

/// <summary>What the map needs of a feature.</summary>
public sealed record Linked(string? Id, string Slug, string Name, List<Surface>? Surfaces = null, List<string>? DependsOn = null);

/// <summary>One feature in the map.</summary>
public sealed class MapEntry
{
    public string? Id { get; set; }
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public List<Surface> Surfaces { get; set; } = [];
    /// <summary>False when the feature has no surface: the driver cannot reach it.</summary>
    public bool Reachable { get; set; }
    public List<string> DependsOn { get; set; } = [];
    /// <summary>The features that depend on this one directly.</summary>
    public List<string> Dependents { get; set; } = [];
}

/// <summary>Every feature in slug order.</summary>
public sealed class FeatureMap
{
    public List<MapEntry> Features { get; set; } = [];
}

/// <summary>What a modify does to a feature's surfaces and dependencies.</summary>
public sealed class LinksChange
{
    public List<Surface> AddSurfaces { get; set; } = [];
    public List<string> RemoveSurfaces { get; set; } = [];
    public List<string> AddDependsOn { get; set; } = [];
    public List<string> RemoveDependsOn { get; set; } = [];
}

public static class FeatureMaps
{
    public static readonly string[] SurfaceKinds = ["screen", "route", "command", "api"];

    /// <summary>A call whose refusal is about the map.</summary>
    private static T Map<T>(string name, params object?[] args)
    {
        try { return EngineProcess.Call<T>(name, args); }
        catch (InvalidOperationException e) { throw new FeatureMapException(e.Message); }
    }

    public static List<Linked> LinkedOf(IEnumerable<Feature> features) =>
        features.Select(u => new Linked(u.Id, u.Slug, u.Name, u.Surfaces, u.DependsOn)).ToList();

    /// <summary>The problems with one feature's surfaces.</summary>
    public static List<string> SurfaceProblems(string slug, IReadOnlyList<Surface>? surfaces) =>
        EngineProcess.Call<List<string>>("surfaceProblems", new { slug, surfaces });

    /// <summary>Checks the features and builds the map; every problem is reported at once.</summary>
    public static FeatureMap Build(IReadOnlyList<Linked> features, IReadOnlyList<string>? removed = null) =>
        Map<FeatureMap>("featureMap", features, removed);

    /// <summary>Every feature that depends, directly or not, on one of <paramref name="changed"/>; those are left out.</summary>
    public static List<string> AffectedBy(FeatureMap map, IReadOnlyList<string> changed) =>
        EngineProcess.Call<List<string>>("affectedBy", map, changed);

    /// <summary>The map as text, the output of <c>lastro map</c>.</summary>
    public static string Render(FeatureMap map, IReadOnlyList<string>? affected = null) =>
        EngineProcess.Call<string>("renderFeatureMap", map, affected);

    /// <summary>Applies a change to existing links; removing what the feature does not have is refused.</summary>
    public static (List<Surface> Surfaces, List<string> DependsOn) MergeLinks(IReadOnlyList<Surface>? surfaces, IReadOnlyList<string>? dependsOn, LinksChange c)
    {
        var r = Map<JsonObject>("mergeLinks", new { surfaces = surfaces ?? [], dependsOn = dependsOn ?? [] }, c);
        return (LastroJson.FromNode<List<Surface>>(r["surfaces"]), LastroJson.FromNode<List<string>>(r["dependsOn"]));
    }
}
