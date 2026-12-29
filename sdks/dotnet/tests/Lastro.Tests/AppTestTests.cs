using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;

namespace Lastro.Tests;

/// <summary>The same checks as the TS SDK's app-test.test.ts, on the same workspace.</summary>
public sealed class AppTestTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("lastro-app-").FullName;

    public void Dispose() => Directory.Delete(_root, true);

    private static Subject Code(string kind) => x =>
    {
        if (kind == "setup") throw new SetupError("no database");
        var n = x["x"].AsNumber;
        return Task.FromResult(new Env { ["y"] = 2 * n + (kind == "bug" && n == 3 ? 1 : 0) });
    };

    private string State() => string.Join("\n", Directory.GetFiles(_root, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal).Select(f => f + File.ReadAllText(f)));

    [Fact]
    public async Task AProofOrAFeatureIsCheckedInATest()
    {
        var fixture = JsonNode.Parse(File.ReadAllText(Path.Combine(Support.RepoRoot, "sdks/typescript/test/app-test.fixture.json")))!;
        foreach (var (f, text) in fixture["files"]!.AsObject())
        {
            var path = Path.Combine(_root, f);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, (string)text!);
        }
        var (before, dir, seen) = (State(), Path.Combine(_root, ".lastro"), new List<object>());
        foreach (var c in fixture["checks"]!.AsArray())
        {
            string asks = (string)c!["asks"]!, result = (string)c["result"]!, why = "";
            try { await Proposals.CheckProofAsync((string)c["id"]!, Code((string)c["code"]!), dir: dir); }
            catch (Exception e) { why = e.Message; }
            var passes = why.Length == 0;
            seen.Add(new { asks, result, passes, counterexample = why.Contains("counterexample: for {\"x\":3} the code returned {\"y\":7}"), reason = !passes, filesChanged = State() != before });
            Assert.True(passes == (asks != "unknown" && result is "proved" or "evidenced"), $"{c}: {why}");
        }
        if (Environment.GetEnvironmentVariable("LASTRO_OBSERVE") is { Length: > 0 } file) File.WriteAllText(file, JsonSerializer.Serialize(seen));

        var cases = await Proposals.CheckProofAsync("P-twice.F-wide", Code("right"), new VerifyOptions { Cases = [new Env { ["x"] = 1 }, new Env { ["x"] = 2 }], OnlyCases = true }, dir);
        Assert.Contains("checked only on the 2 test cases given", cases[0].Note);
        var failed = await Assert.ThrowsAsync<ProofException>(() => Proposals.CheckProofAsync("F-double", Code("setup"), dir: dir));
        Assert.Equal("not-run", failed.Outcomes[0].Verdict);
    }
}
