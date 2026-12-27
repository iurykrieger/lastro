using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using Xunit;

namespace Lastro.Tests;

/// <summary>P-review-from-the-chat: the phrases of the TypeScript SDK's fixture read the same way, and an accepted one stays with its action.</summary>
public class ChatTests
{
    private static readonly Proposal P = new()
    {
        Id = "P-shipping",
        Intents =
        [
            new ProposalIntent { Id = "P-shipping.I-01", Slug = "free-over-100", Name = "Free over 100", Status = "approved" },
            new ProposalIntent { Id = "P-shipping.I-02", Slug = "members-free", Name = "Members ship free", Status = "proposed" },
        ],
    };

    private static JsonNode Fixture([CallerFilePath] string here = "") =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(Path.GetDirectoryName(here)!, "..", "..", "..", "typescript", "test", "phrases.fixture.json")))!;

    [Theory]
    [InlineData("everything", true)]
    [InlineData("notEverything", false)]
    public void ApprovesEverything(string list, bool expected) =>
        Assert.All(Fixture()[list]!.AsArray(), x => Assert.Equal(expected, Chat.ApprovesEverything(x!.GetValue<string>())));

    [Theory]
    [InlineData("citesI01", true)]
    [InlineData("doesNotCiteI01", false)]
    public void Cites(string list, bool expected) =>
        Assert.All(Fixture()[list]!.AsArray(), x => Assert.Equal(expected, Chat.Cites(P, x!.GetValue<string>(), "I-01")));

    [Fact]
    public void RecordsTheExactPhraseAndRefusesOneThatDoesNotCite()
    {
        var a = Assert.Single(Chat.Record(P, "ana", "approve", ["I-01"], "aprovo a I-01", "now").ChatAnswers!);
        Assert.Equal(("ana", "approve", "P-shipping.I-01", "aprovo a I-01", "now"), (a.By, a.Action, Assert.Single(a.On), a.Phrase, a.At));
        Assert.Contains("does not cite P-shipping.I-02", Assert.Throws<ProposalException>(() => Chat.Record(P, "ana", "approve", ["I-01", "I-02"], "aprovo a I-01", "now")).Message);
        Assert.Throws<ProposalException>(() => Chat.Record(P, "ana", "approve-all", [], "ok", "now"));
        Assert.Equal("P-shipping.I-02", Chat.Carry([a], new Dictionary<string, string> { ["P-shipping.I-01"] = "P-shipping.I-02" })![0].On[0]);
        Assert.Null(Chat.Carry([a], new Dictionary<string, string>()));
    }
}
