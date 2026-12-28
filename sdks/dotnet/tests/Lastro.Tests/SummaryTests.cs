using System.Text.Json.Nodes;
using Xunit;

namespace Lastro.Tests;

public class SummaryTests
{
    private static string Root()
    {
        var dir = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(dir, "sdks", "typescript", "test", "summary.fixture.json"))) dir = Path.GetDirectoryName(dir)!;
        return dir;
    }

    /// <summary>The summary's Markdown is the TS SDK's, byte for byte (sdks/typescript/test/summary.fixture.json).</summary>
    [Fact]
    public void SummaryMatchesTheTypeScriptFixture()
    {
        var fixture = JsonNode.Parse(File.ReadAllText(Path.Combine(Root(), "sdks", "typescript", "test", "summary.fixture.json")))!;
        var features = LastroJson.Deserialize<List<Feature>>(fixture["features"]!.ToJsonString());
        Assert.NotEmpty(fixture["cases"]!.AsArray());
        foreach (var c in fixture["cases"]!.AsArray())
            Assert.Equal(c!["markdown"]!.GetValue<string>(), Summaries.Render(LastroJson.Deserialize<Proposal>(c["proposal"]!.ToJsonString()), features, c["language"]?.GetValue<string>()));
    }

    [Fact]
    public void CorrectingTheProblemKeepsTheReview()
    {
        var p = new Proposal { Id = "P-x", Status = "applied", Hash = "h", Problem = new ProblemStatement { Text = "It was long." } };
        var next = Proposals.CorrectProblem(p, "ana", " Nobody read it. ");
        Assert.Equal(("Nobody read it.", "It was long.", "ana", "h", "applied"), (next.Problem!.Text, next.Problem.Original, next.Problem.By, next.Hash, next.Status));
        Assert.Contains($"{LlmPrompts.PreviousProblemRule}\n\n<previous-problem>\nIt was long.\n</previous-problem>", Proposals.ProposeUserPrompt("x", [], next));
        var again = Proposals.CorrectProblem(Proposals.CorrectProblem(new Proposal { Id = "P-x" }, "ana", "Mine."), "ana", "Mine again.");
        Assert.Null(again.Problem!.Original); // never a person's sentence
        foreach (var (text, want) in new[] { ("it  WAS long.", "Nobody read it."), ("", "Nobody read it."), ("Another.", "Another.") })
        {
            var fresh = new Proposal { Id = "P-x", Problem = text == "" ? null : new ProblemStatement { Text = text } };
            Assert.Equal(want, Proposals.CarryReview(next, fresh).Problem!.Text);
        }
        Assert.Throws<InvalidOperationException>(() => Proposals.CorrectProblem(p, "ana", " "));
    }
}
