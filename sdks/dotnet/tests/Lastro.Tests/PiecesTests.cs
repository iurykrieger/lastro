using System.Text.Json.Nodes;
using Xunit;

namespace Lastro.Tests;

/// <summary>Every piece this SDK takes from the engine comes out as in the TypeScript SDK (its subjects/pieces.mjs).</summary>
public class PiecesTests
{
    /// <summary>Leaves out when each thing was made.</summary>
    private static void DropTimes(JsonNode? node)
    {
        if (node is JsonObject o)
        {
            o.Remove("at");
            foreach (var (_, x) in o) DropTimes(x);
        }
        else if (node is JsonArray a) foreach (var x in a) DropTimes(x);
    }

    [Fact]
    public void EveryPieceIsTheEngines()
    {
        var f = JsonNode.Parse(File.ReadAllText(Path.Combine(Support.RepoRoot, "sdks/typescript/test/pieces.fixture.json")))!;
        JsonObject pieces = [], notation = [];
        static void Attempt(JsonObject into, string name, Func<object> run)
        {
            try { into[name] = LastroJson.ToNode(run()); }
            catch (Exception e) { into[name] = new JsonObject { ["error"] = (e.InnerException ?? e).Message }; }
        }
        var model = LastroJson.FromNode<Model>(f["model"]);
        Proposal? extracted = null, approved = null;
        Attempt(pieces, "proposals", () => extracted = Proposals.FromExtraction(new ProposeInput("", (string)f["prose"]!, "ana", [], LastroJson.FromNode<ProposalPolicy>(f["policy"])), f["extraction"]));
        Attempt(pieces, "review", () => approved = Proposals.Review(extracted!, "bruno").ApproveAll().Done());
        Attempt(pieces, "derivation", () => Proposals.FromDerivationAsync(Proposals.Approve(approved!, []), [], new ProofSetup(new Dictionary<string, Model> { ["echo"] = model }, ["echo"]), f["derivation"]).GetAwaiter().GetResult());
        Attempt(pieces, "hashes", () => Canonical.HashOf(f["extraction"]));
        Attempt(pieces, "receipts", () => Receipt.Render(LastroJson.FromNode<VerificationReport>(f["report"])));
        Attempt(pieces, "config", () => { var (config, warnings) = ProjectConfig.Read((string)f["yaml"]!); return new { config, warnings }; });
        Attempt(pieces, "notation", () => Notation.Render(LastroJson.FromNode<ProofEntry>(f["proof"]), model).Text);
        Attempt(pieces, "instructions", () => LlmPrompts.Instructions("derive"));
        foreach (var (name, c) in f["constructs"]!.AsObject())
            Attempt(notation, name, () => Notation.Render("P-" + name, "lsl", LastroJson.FromNode<ProofCheck>(c!["check"]), null, LastroJson.FromNode<Model>(c["model"])).Text);

        if (Environment.GetEnvironmentVariable("LASTRO_OBSERVE") is { Length: > 0 } to)
        {
            File.WriteAllText(to, new JsonObject { ["pieces"] = pieces, ["notation"] = notation }.ToJsonString());
            return; // whoever asked compares
        }
        foreach (var (part, got) in new[] { ("pieces", pieces), ("notation", notation) })
            foreach (var (name, want) in f["expected"]![part]!.AsObject())
            {
                DropTimes(want);
                DropTimes(got[name]);
                Assert.True(JsonNode.DeepEquals(want, got[name]), $"{name}:\n want {want?.ToJsonString()}\n got  {got[name]?.ToJsonString()}");
            }
    }

    [Fact]
    public void APlatformWithoutEngineIsNamed()
    {
        Assert.Contains("no engine for freebsd-x64: it runs on win-x64", EngineProcess.WhyMissing("freebsd-x64"));
        Assert.Equal(EngineProcess.Missing, EngineProcess.WhyMissing("osx-arm64"));
    }
}
