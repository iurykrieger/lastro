using System.Security.Cryptography;
using System.Text;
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

    private static readonly string[] RecordFiles = [".json", ".runs.jsonl", ".stages.jsonl", ".summary.md"];

    public static string FileName(string id) => $"{id}.lastro-bundle.json";

    public static bool IsProposalFile(string id, string path) =>
        RecordFiles.Any(ext => path == $"proposals/{id}{ext}") || path.StartsWith($"docs/{id}/", StringComparison.Ordinal);

    /// <summary>The receipt that bundles exported before the summary existed carry: accepted, and not written.</summary>
    private static bool IsOldReceipt(string id, string path) => path == $"proposals/{id}.receipt.md";

    private static string Hex(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

    /// <summary>sha256 over the canonical JSON of every field but <c>sha256</c>.</summary>
    public static string Hash(JsonObject b) =>
        Canonical.Sha256Hex(JsJson.Canonical(new JsonObject { ["lastro"] = b["lastro"]?.DeepClone(), ["proposal"] = b["proposal"]?.DeepClone(), ["baseline"] = b["baseline"]?.DeepClone(), ["files"] = b["files"]?.DeepClone() }));

    /// <summary>The bundle as written to disk: canonical JSON and a newline, the same bytes in every SDK.</summary>
    public static string Text(JsonObject b) => JsJson.Canonical(b) + "\n";

    /// <summary>Bundles a proposal's files; refuses a recorded snapshot that is missing or does not match its sha256.</summary>
    public static JsonObject Build(Proposal p, IEnumerable<LocalFile> files)
    {
        var byPath = files.ToDictionary(f => f.Path, StringComparer.Ordinal);
        var problems = new List<string>();
        foreach (var s in p.Snapshots ?? [])
        {
            if (!byPath.TryGetValue(s.Path, out var f)) problems.Add($"snapshot {s.Path} is missing");
            else if (Hex(f.Bytes) != s.Sha256) problems.Add($"snapshot {s.Path} does not match its recorded sha256");
        }
        if (problems.Count > 0) throw new ProposalException(problems);
        var list = new JsonArray();
        foreach (var f in byPath.Values.OrderBy(f => f.Path, StringComparer.Ordinal))
            list.Add(new JsonObject { ["path"] = f.Path, ["sha256"] = Hex(f.Bytes), ["base64"] = Convert.ToBase64String(f.Bytes) });
        var b = new JsonObject { ["lastro"] = Format, ["proposal"] = p.Id, ["baseline"] = p.Baseline, ["files"] = list };
        b["sha256"] = Hash(b);
        return b;
    }

    private static string? PathProblem(string id, string path)
    {
        if (path.Contains('\\')) return $"{path}: a bundle path uses / only";
        if (path.StartsWith('/') || (path.Length > 1 && char.IsAsciiLetter(path[0]) && path[1] == ':')) return $"{path}: a bundle path is relative to the workspace";
        if (path.Split('/').Any(s => s is ".." or "." or "")) return $"{path}: a bundle path cannot leave the workspace";
        if (!IsProposalFile(id, path) && !IsOldReceipt(id, path)) return $"{path} is not one of {id}'s files";
        return null;
    }

    /// <summary>
    /// Checks a bundle before anything is written (its hash and every file's, the paths, the approval, the baseline
    /// against the local features, a different local copy unless <paramref name="force"/>), reporting every problem.
    /// <paramref name="local"/> is the local record's JSON text, if there is one.
    /// </summary>
    public static (Proposal Proposal, List<LocalFile> Files) Check(JsonObject b, IEnumerable<Feature> features, string? local = null, bool force = false)
    {
        if (b["lastro"]?.GetValue<string>() != Format) throw new ProposalException([$"not a Lastro bundle ({b["lastro"]})"]);
        var id = b["proposal"]?.GetValue<string>() ?? "";
        var baseline = b["baseline"]?.GetValue<string>() ?? "";
        var problems = new List<string>();
        if (Hash(b) != b["sha256"]?.GetValue<string>()) problems.Add("the bundle's sha256 does not match its content");
        var files = new List<LocalFile>();
        foreach (var f in b["files"]?.AsArray() ?? [])
        {
            var path = f!["path"]!.GetValue<string>();
            var bad = PathProblem(id, path);
            if (bad is not null) problems.Add(bad);
            byte[] bytes;
            try { bytes = Convert.FromBase64String(f["base64"]!.GetValue<string>()); } catch (FormatException) { bytes = []; }
            if (Hex(bytes) != f["sha256"]?.GetValue<string>()) problems.Add($"{path} does not match its sha256");
            else if (bad is null && !IsOldReceipt(id, path)) files.Add(new LocalFile(path, bytes));
        }
        var record = files.FirstOrDefault(f => f.Path == $"proposals/{id}.json");
        Proposal? proposal = null;
        string? text = null;
        if (record is null) problems.Add($"the bundle has no proposals/{id}.json");
        else
        {
            text = Encoding.UTF8.GetString(record.Bytes);
            try { proposal = LastroJson.Deserialize<Proposal>(text); } catch (System.Text.Json.JsonException) { problems.Add($"proposals/{id}.json is not JSON"); }
        }
        if (proposal is not null)
        {
            if (proposal.Id != id) problems.Add($"the bundle names {id} but holds {proposal.Id}");
            if (proposal.Hash is not null && !Proposals.IsApproved(proposal)) problems.Add($"{id}'s approval does not match its review");
            if (proposal.Baseline != baseline || Proposals.BaselineOf(features) != baseline) problems.Add($"the features changed since {id} was extracted: check out the commit it was reviewed on");
            if (local is not null && !force && JsJson.Canonical(JsonNode.Parse(local)) != JsJson.Canonical(JsonNode.Parse(text!))) problems.Add($"{id} already exists here with other content: import with --force to replace it");
        }
        if (problems.Count > 0 || proposal is null) throw new ProposalException(problems);
        return (proposal, files);
    }
}
