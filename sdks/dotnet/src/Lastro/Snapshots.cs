using System.Text.Json.Nodes;

namespace Lastro;

// Before and after snapshots, and what a reviewer must still do before a proposal is proved.
//
// Every intent gets a before snapshot of each feature it touches, taken when the proposal is extracted, and the same
// snapshot on the new code at the proof run (the after). The engine takes them.

/// <summary>One snapshot file, as the proposal records it.</summary>
public sealed class SnapshotRecord
{
    /// <summary>The intent that changed the feature, or <c>repository</c> for a whole-repository snapshot.</summary>
    public string Intent { get; set; } = "";
    public string? Feature { get; set; }
    /// <summary><c>screen</c>, <c>contract</c>, <c>data</c> or <c>examples</c>.</summary>
    public string Kind { get; set; } = "";
    /// <summary><c>before</c> or <c>after</c>.</summary>
    public string Side { get; set; } = "";
    /// <summary>Relative to the workspace folder: docs/&lt;proposal&gt;/&lt;feature&gt;/&lt;intent&gt;/&lt;side&gt;/&lt;file&gt;.</summary>
    public string Path { get; set; } = "";
    public string Sha256 { get; set; } = "";
}

/// <summary>A field or column added, removed or changed in type; a removal or a type change is breaking.</summary>
public sealed class FieldChange
{
    public string Path { get; set; } = "";
    /// <summary><c>added</c>, <c>removed</c> or <c>type</c>.</summary>
    public string Change { get; set; } = "";
    public string? Before { get; set; }
    public string? After { get; set; }
    public bool Breaking { get; set; }
}

/// <summary>One example input with its before and after outputs (an output object or <c>{"error": ...}</c>), as written.</summary>
public sealed class ExampleRow
{
    public JsonNode? Input { get; set; }
    public JsonNode? Before { get; set; }
    public JsonNode? After { get; set; }
}

/// <summary>An after snapshot compared with its before.</summary>
public sealed class Comparison
{
    public string Intent { get; set; } = "";
    public string? Feature { get; set; }
    public string Kind { get; set; } = "";
    /// <summary>The file name both sides share.</summary>
    public string Name { get; set; } = "";
    public double? PixelShare { get; set; }
    public List<FieldChange>? Diff { get; set; }
    public bool? Breaking { get; set; }
    public List<ExampleRow>? ChangedRows { get; set; }
}

/// <summary>An example whose output changed although no approved clause applies to its input.</summary>
public sealed class UnexpectedChange
{
    public string Id { get; set; } = "";
    public string Intent { get; set; } = "";
    public string? Feature { get; set; }
    public JsonNode? Input { get; set; }
    public JsonNode? Before { get; set; }
    public JsonNode? After { get; set; }
    public List<string> AcceptedBy { get; set; } = [];
}

/// <summary>A reviewer's look at an intent beyond proof for human judgment, after the proof run.</summary>
public sealed class SignOff
{
    public string Intent { get; set; } = "";
    public string By { get; set; } = "";
    /// <summary><c>signed-off</c> or <c>changes-requested</c>.</summary>
    public string Verdict { get; set; } = "";
    public string? Note { get; set; }
    /// <summary>Screenshots the sign-off makes the reference of their scenario step.</summary>
    public List<string>? References { get; set; }
}

/// <summary>What still blocks "proved" after a run.</summary>
public sealed record Due(List<string> Signoffs, List<string> Unexpected, List<string> ChangesRequested);

public static class Snapshots
{
    /// <summary>The kinds of snapshot a feature gets, from its surfaces, its model and its data.</summary>
    public static List<string> Kinds(IReadOnlyList<Surface>? surfaces, bool hasModel, bool hasData) =>
        EngineProcess.Call<List<string>>("snapshotKinds", new { surfaces, hasModel, hasData });

    /// <summary>Where a snapshot file lives, relative to the workspace folder; no feature means a repository snapshot.</summary>
    public static string PathOf(string proposal, string side, string file, string? feature = null, string? intent = null) =>
        EngineProcess.Call<string>("snapshotPath", proposal, side, file, feature is null ? null : new { feature, intent });

    /// <summary>Every field added, removed or changed in type, in path order.</summary>
    public static List<FieldChange> StructuralDiff(IReadOnlyDictionary<string, string> before, IReadOnlyDictionary<string, string> after) =>
        EngineProcess.Call<List<FieldChange>>("structuralDiff", before, after);

    /// <summary>A model's inputs and outputs with their domains, as a contract.</summary>
    public static JsonObject ModelContract(Model m) =>
        EngineProcess.Call<JsonObject>("modelContract", m);

    /// <summary>The scenarios' inputs (as written), then the model's whole space (up to 1,000 points) or a fixed-seed sample.</summary>
    public static (List<JsonNode> Inputs, bool WholeSpace) ExampleInputs(Model m, IEnumerable<JsonNode> scenarioInputs)
    {
        var r = EngineProcess.Call<JsonObject>("exampleInputs", m, scenarioInputs);
        return (LastroJson.FromNode<List<JsonNode>>(r["inputs"]), (bool)r["wholeSpace"]!);
    }

    /// <summary>The rows whose output changed between the before and the after code.</summary>
    public static List<ExampleRow> ChangedRows(IEnumerable<ExampleRow> rows) =>
        EngineProcess.Call<List<ExampleRow>>("changedRows", rows);

    /// <summary>
    /// The changed rows no clause explains: none of the clauses has an if-part that holds for the input (a clause with
    /// no if-part applies to every input). Ids start at U<paramref name="start"/>.
    /// </summary>
    public static List<UnexpectedChange> UnexpectedChanges(IEnumerable<ExampleRow> rows, IReadOnlyList<Expr?> requires, string intent, string? feature, int start = 1) =>
        EngineProcess.Call<List<UnexpectedChange>>("unexpectedChanges", rows, requires.Select(r => new { requires = r }), intent, feature, start);

    /// <summary>Sign-offs due, unexpected changes not accepted and intents with changes requested; each needs the policy's reviewers.</summary>
    public static Due ReviewDue(IReadOnlyList<string> judgment, IReadOnlyList<SignOff> signoffs, IReadOnlyList<UnexpectedChange> unexpected, int required) =>
        EngineProcess.Call<Due>("reviewDue", judgment, signoffs, unexpected, required);

    /// <summary>Takes one side's snapshots for every forward intent (at extraction: every intent), writes and records them.</summary>
    public static Task<Proposal> TakeAsync(Proposal p, string side, string dir) =>
        Task.Run(() => EngineProcess.Call<Proposal>("takeSnapshots", dir, p, side));
}

public static partial class Proposals
{
    /// <summary>Intents beyond proof for human judgment, which wait for a sign-off after the proof run.</summary>
    public static List<string> JudgmentIntents(Proposal p) =>
        EngineProcess.Call<List<string>>("judgmentIntents", p);

    /// <summary>Sign-offs due, unexpected changes not accepted and intents with changes requested (empty before a run).</summary>
    public static Due DueOf(Proposal p) =>
        EngineProcess.Call<Due>("dueOf", p);
}
