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
/// Behavior views: pictures extracted with an intent (P-009, UC-073). A port of the TS SDK's views.ts:
/// the same catalog, checks, warnings and stored shape. A view is a JSON document naming one picture from a
/// fixed catalog and the fields it shows; never code and never an expression to evaluate. Views decide no
/// verdict and change no proof.
/// </summary>
public static class Views
{
    public static readonly string[] Kinds = ["layout", "table", "heatmap", "line", "bar", "statechart", "flow", "graph"];
    public static readonly string[] LayoutBlocks = ["page", "sidebar", "header", "card", "table", "form", "button", "chart", "graph", "text"];
    public static readonly string[] BlockMarks = ["add", "change", "remove", "same"];
    private static readonly string[] Tabular = ["table", "heatmap", "line", "bar"];
    private static readonly string[] Nodal = ["statechart", "flow", "graph"];

    private static string S(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    private static List<JsonNode?> A(JsonNode? n) => n is JsonArray a ? [.. a] : [];

    /// <summary>Checks one extracted view against the catalog and the models: the view as stored, or the problems that make the SDK drop it.</summary>
    public static (IntentView? View, List<string> Problems) Check(JsonNode? v, IReadOnlyDictionary<string, Model>? models = null)
    {
        var problems = new List<string>();
        var kind = S(v?["kind"]);
        if (!Kinds.Contains(kind)) return (null, [$"unknown kind \"{kind}\""]);
        var title = S(v?["title"]).Trim();
        if (title.Length == 0) problems.Add("a view needs a title");
        var view = new IntentView { Kind = kind, Title = title };
        var modelName = S(v?["model"]).Trim();
        Model? model = null;
        if (modelName.Length > 0 && !(models?.TryGetValue(modelName, out model) ?? false)) problems.Add($"unknown model \"{modelName}\"");

        if (kind == "layout")
        {
            var blocks = A(v?["blocks"]).Select(b => new LayoutBlock { Id = S(b?["id"]), Block = S(b?["block"]), Label = S(b?["label"]), Mark = S(b?["mark"]), Parent = S(b?["parent"]) }).ToList();
            if (blocks.Count == 0) problems.Add("a layout needs blocks");
            var ids = new HashSet<string>(StringComparer.Ordinal);
            foreach (var b in blocks)
            {
                if (b.Id.Length == 0) problems.Add("a block needs an id");
                else if (ids.Contains(b.Id)) problems.Add($"duplicate block id \"{b.Id}\"");
                ids.Add(b.Id);
                if (!LayoutBlocks.Contains(b.Block)) problems.Add($"unknown block \"{b.Block}\"");
                if (!BlockMarks.Contains(b.Mark)) problems.Add($"unknown mark \"{b.Mark}\"");
            }
            foreach (var b in blocks)
                if (b.Parent.Length > 0 && (!ids.Contains(b.Parent) || b.Parent == b.Id)) problems.Add($"block \"{b.Id}\" names unknown parent \"{b.Parent}\"");
            view.Blocks = blocks;
        }
        else if (Tabular.Contains(kind))
        {
            var fields = A(v?["fields"]).Select(S).ToList();
            var need = kind == "table" ? 1 : kind == "heatmap" ? 3 : 2;
            if (kind == "heatmap" ? fields.Count != 3 : fields.Count < need)
                problems.Add($"a {kind} needs {(kind == "heatmap" ? "exactly" : "at least")} {need} field{(need > 1 ? "s" : "")}");
            if (fields.Distinct(StringComparer.Ordinal).Count() != fields.Count) problems.Add("duplicate field");
            foreach (var f in fields)
            {
                if (f.Trim().Length == 0) problems.Add("a field needs a name");
                else if (model is not null && !model.Inputs.ContainsKey(f) && !model.Outputs.ContainsKey(f)) problems.Add($"unknown field \"{f}\" in model \"{modelName}\"");
            }
            var rows = A(v?["rows"]).Select(r => A(r).Select(S).ToList()).ToList();
            for (var k = 0; k < rows.Count; k++)
                if (rows[k].Count != fields.Count) problems.Add($"row {k + 1} has {rows[k].Count} values for {fields.Count} fields");
            if (model is not null) view.Model = modelName;
            view.Fields = fields;
            view.Rows = rows;
        }
        else if (Nodal.Contains(kind))
        {
            var nodes = A(v?["nodes"]).Select(n => new ViewNode { Id = S(n?["id"]), Label = S(n?["label"]) }).ToList();
            if (nodes.Count == 0) problems.Add($"a {kind} needs nodes");
            var ids = new HashSet<string>(StringComparer.Ordinal);
            foreach (var n in nodes)
            {
                if (n.Id.Length == 0) problems.Add("a node needs an id");
                else if (ids.Contains(n.Id)) problems.Add($"duplicate node id \"{n.Id}\"");
                ids.Add(n.Id);
            }
            var edges = A(v?["edges"]).Select(e => new ViewEdge { From = S(e?["from"]), To = S(e?["to"]), Label = S(e?["label"]) }).ToList();
            foreach (var e in edges)
                foreach (var end in new[] { e.From, e.To })
                    if (!ids.Contains(end)) problems.Add($"edge {e.From} -> {e.To} names unknown node \"{end}\"");
            if (model is not null) view.Model = modelName;
            view.Nodes = nodes;
            view.Edges = edges;
        }
        return problems.Count > 0 ? (null, problems) : (view, problems);
    }

    /// <summary>Checks an intent's extracted views: keeps the valid ones, and says why each other one was dropped.</summary>
    public static (List<IntentView> Views, List<string> Warnings) CheckAll(string where, JsonNode? views, IReadOnlyDictionary<string, Model>? models = null)
    {
        var kept = new List<IntentView>();
        var warnings = new List<string>();
        var k = 0;
        foreach (var v in A(views))
        {
            k++;
            var (view, problems) = Check(v, models);
            if (view is not null) kept.Add(view);
            else
            {
                var title = S(v?["title"]);
                warnings.Add($"{where}: dropped view {k}{(title.Length > 0 ? $" (\"{title}\")" : "")}: {string.Join("; ", problems)}");
            }
        }
        return (kept, warnings);
    }

    /// <summary>The models a view may name, with their input and output fields, sorted by name.</summary>
    public static JsonArray ModelFields(IReadOnlyDictionary<string, Model>? models) =>
        new([.. (models ?? new Dictionary<string, Model>()).Keys.OrderBy(n => n, StringComparer.Ordinal).Select(n => (JsonNode)new JsonObject
        {
            ["name"] = n,
            ["inputs"] = new JsonArray([.. models![n].Inputs.Keys.Select(x => (JsonNode)x)]),
            ["outputs"] = new JsonArray([.. models[n].Outputs.Keys.Select(x => (JsonNode)x)]),
        })]);
}
