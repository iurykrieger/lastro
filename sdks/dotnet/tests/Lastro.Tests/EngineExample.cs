using System.Text.Json.Nodes;

namespace Lastro.Tests;

/// <summary>
/// The code of sdks/typescript/subjects/engine.mjs as a .NET subject: it answers from the rows in the file ENGINE_ROWS
/// names, and throws on an input that has none.
/// </summary>
public static class EngineExample
{
    private static readonly Lazy<Dictionary<string, string>> Rows = new(() =>
        JsonNode.Parse(File.ReadAllText(Environment.GetEnvironmentVariable("ENGINE_ROWS")!))!.AsArray()
            .ToDictionary(r => Key(LastroJson.FromNode<Env>(r!["input"])), r => r!["output"]?.ToJsonString() ?? "null"));

    private static string Key(Env input) => LastroJson.Serialize(new SortedDictionary<string, Value>(input, StringComparer.Ordinal));

    public static Env? Answer(Env input) =>
        Rows.Value.TryGetValue(Key(input), out var output) ? output == "null" ? null : LastroJson.Deserialize<Env>(output) : throw new InvalidOperationException("no row");
}
