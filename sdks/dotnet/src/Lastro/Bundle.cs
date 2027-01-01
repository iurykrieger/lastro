using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>One file of a proposal: its path inside the workspace folder (with <c>/</c>) and its bytes.</summary>
public sealed record LocalFile(string Path, byte[] Bytes);

/// <summary>
/// A proposal's bundle (P-carry-proposal-between-machines), as the TS <c>bundle.ts</c>: every local file of one open
/// proposal in one canonical JSON file that checks itself, so it can be proved and applied on another machine.
/// </summary>
public static class Bundles
{
    public const string Format = "bundle/1";

    public static string FileName(string slug) => $"{slug}.lastro-bundle.json";

    /// <summary>sha256 over the canonical JSON of every field but <c>sha256</c>.</summary>
    public static string Hash(JsonObject b) =>
        EngineProcess.Call<string>("bundleHash", b);

    /// <summary>The bundle as written to disk: canonical JSON and a newline, the same bytes in every SDK.</summary>
    public static string Text(JsonObject b) =>
        EngineProcess.Call<string>("bundleText", b);

    /// <summary>Bundles a proposal's files; refuses a recorded snapshot that is missing or does not match its sha256.</summary>
    public static JsonObject Build(Proposal p, IEnumerable<LocalFile> files) =>
        EngineProcess.Call<JsonObject>("buildBundle", p, files.Select(f => new { f.Path, base64 = f.Bytes }));

    /// <summary>
    /// Checks a bundle before anything is written (its hash and every file's, the paths, the approval, the baseline
    /// against the local features, a different local copy unless <paramref name="force"/>), reporting every problem.
    /// <paramref name="local"/> is the local record's JSON text, if there is one.
    /// </summary>
    public static (Proposal Proposal, List<LocalFile> Files) Check(JsonObject b, IEnumerable<Feature> features, string? local = null, bool force = false)
    {
        var r = EngineProcess.Call<JsonObject>("checkBundle", b, features, local is null ? null : JsonNode.Parse(local), force);
        return (LastroJson.FromNode<Proposal>(r["proposal"]), [.. r["files"]!.AsArray().Select(f => new LocalFile((string)f!["path"]!, Convert.FromBase64String((string)f["base64"]!)))]);
    }
}
