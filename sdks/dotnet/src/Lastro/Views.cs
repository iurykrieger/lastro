using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>One block of a layout wireframe.</summary>
public sealed class LayoutBlock
{
    public string Id { get; set; } = "";
    public string Block { get; set; } = "";
    public string Label { get; set; } = "";
    public string Mark { get; set; } = "";
    /// <summary>The id of the enclosing block; empty for a top-level block.</summary>
    public string Parent { get; set; } = "";
}

/// <summary>A state or a node.</summary>
public sealed class ViewNode
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
}

/// <summary>A transition or an edge.</summary>
public sealed class ViewEdge
{
    public string From { get; set; } = "";
    public string To { get; set; } = "";
    public string Label { get; set; } = "";
}

/// <summary>
/// A view as stored on its intent: only the parts its kind uses (the others stay null and are not written),
/// in the TS SDK's key order, so hashes match.
/// </summary>
public sealed class IntentView
{
    public string Kind { get; set; } = "";
    public string Title { get; set; } = "";
    /// <summary>The model whose fields the view shows; null when it shows values the intent names.</summary>
    public string? Model { get; set; }
    public List<string>? Fields { get; set; }
    public List<List<string>>? Rows { get; set; }
    public List<LayoutBlock>? Blocks { get; set; }
    public List<ViewNode>? Nodes { get; set; }
    public List<ViewEdge>? Edges { get; set; }
}

/// <summary>
/// Behavior views: pictures extracted with an intent (P-009, F-073). A port of the TS SDK's views.ts:
/// the same catalog, checks, warnings and stored shape. A view is a JSON document naming one picture from a
/// fixed catalog and the fields it shows; never code and never an expression to evaluate. Views decide no
/// verdict and change no proof.
/// </summary>
public static class Views
{
    public static readonly string[] Kinds = ["layout", "table", "heatmap", "line", "bar", "statechart", "flow", "graph"];
    public static readonly string[] LayoutBlocks = ["page", "sidebar", "header", "card", "table", "form", "button", "chart", "graph", "text"];
    public static readonly string[] BlockMarks = ["add", "change", "remove", "same"];

    /// <summary>Checks one extracted view against the catalog and the models: the view as stored, or the problems that make the SDK drop it.</summary>
    public static (IntentView? View, List<string> Problems) Check(JsonNode? v, IReadOnlyDictionary<string, Model>? models = null)
    {
        var r = EngineProcess.Call<JsonObject>("checkView", v, models);
        return (r["view"] is { } view ? LastroJson.FromNode<IntentView>(view) : null, LastroJson.FromNode<List<string>>(r["problems"]));
    }

    /// <summary>Checks an intent's extracted views: keeps the valid ones, and says why each other one was dropped.</summary>
    public static (List<IntentView> Views, List<string> Warnings) CheckAll(string where, JsonNode? views, IReadOnlyDictionary<string, Model>? models = null)
    {
        var r = EngineProcess.Call<JsonObject>("checkViews", where, views, models);
        return (LastroJson.FromNode<List<IntentView>>(r["views"]), LastroJson.FromNode<List<string>>(r["warnings"]));
    }
}
