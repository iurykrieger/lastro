using System.Text.Json.Nodes;
using Xunit;
using static Lastro.Tests.Support;

namespace Lastro.Tests;

/// <summary>The engine reads what this SDK's types write: a file of the framework that goes through them loses nothing.</summary>
public class RoundTripTests
{
    [Fact]
    public void TypesKeepEverythingTheFilesHold()
    {
        static void Same<T>(string path)
        {
            var node = JsonNode.Parse(File.ReadAllText(path))!.AsObject();
            var back = LastroJson.ToNode(LastroJson.FromNode<T>(node))!.AsObject();
            if (!node.ContainsKey("feature")) back.Remove("feature"); // a proof's file leaves the feature to its folder
            Assert.True(JsonNode.DeepEquals(node, back), $"{path}:\nin  {node.ToJsonString()}\nout {back.ToJsonString()}");
        }
        var docs = Path.Combine(RepoRoot, "docs");
        var proofs = Directory.GetDirectories(Path.Combine(docs, "features")).Select(d => Path.Combine(d, "proofs")).Where(Directory.Exists).SelectMany(Directory.GetFiles).ToArray();
        var models = Directory.GetFiles(Path.Combine(docs, "models"), "*.json");
        Assert.True(proofs.Length > 0 && models.Length > 0);
        foreach (var f in proofs) Same<ProofEntry>(f);
        foreach (var f in models)
            if ((string?)JsonNode.Parse(File.ReadAllText(f))!["kind"] == "machine") Same<MachineModel>(f); else Same<Model>(f);
    }

    [Fact]
    public void ListsDecimalsAndQuantifiersReachTheEngine()
    {
        const string m = """{"name":"m","inputs":{"xs":{"type":"list","max":2,"items":{"type":"decimal","min":0,"max":1,"places":1}}},"outputs":{"ok":{"type":"bool"}},"defines":{"ok":{"forall":"x","in":{"var":"in.xs"},"body":{"op":"ge","args":[{"var":"x"},{"const":0}]}}}}""";
        var model = LastroJson.Deserialize<Model>(m);
        Assert.Equal(m, LastroJson.Serialize(model));
        Assert.Equal(double.PositiveInfinity, Domains.SpaceSize(model.Inputs)); // decimals are sampled, never enumerated
        Assert.Equal(1 + 3 + 9, Domains.Size(D.List(D.Int(0, 2), 2)));
        var e = L.Exists("x", L.In("xs"), L.Eq(L.Mod(L.V("x"), L.C(2)), L.Length(L.C("ab"))));
        Assert.Empty(Lsl.Validate(e, model));
        Assert.False(Lsl.Holds(e, new EvalContext(new Env { ["xs"] = new Value[] { 0, 2 } }, new Env(), null)));
        Assert.Equal(Value.Of([1, "a"]), Lsl.Evaluate(L.Concat(L.C(new Value[] { 1 }), L.C(new Value[] { "a" })), new EvalContext(new Env(), new Env(), null)));
    }

    /// <summary>A comment's type, the wording it was made on and what the agent's answer changed survive the types.</summary>
    [Fact]
    public void ThreadsKeepTheirTypeAndChanges()
    {
        const string thread = """{"id":"T1","on":"P-x.I-01","by":"ana","comments":[{"by":"ana","text":"?"},{"by":"claude","text":"Done.","change":[{"before":"over 100","after":"over 150"}]}],"resolved":false,"type":"change","wording":["Orders over 100 ship free."]}""";
        Assert.Equal(thread, LastroJson.Serialize(LastroJson.Deserialize<ReviewThread>(thread)));
    }
}
