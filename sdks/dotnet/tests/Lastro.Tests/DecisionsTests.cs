using System.Text.Json.Nodes;
using Xunit;
using static Lastro.Tests.Support;

namespace Lastro.Tests;

/// <summary>
/// one-intent-per-decision: an intent lists every feature the decision affects. The .NET SDK must build, refuse, review
/// and carry the same proposals as the TS SDK, with the same texts and hashes, the legacy hash included: the approval of an intent
/// on one feature recorded before the list existed.
/// </summary>
public class DecisionsTests
{
    [SkippableFact]
    public async Task DecisionsMatchTs()
    {
        Require(TsBuilt, TsMissing);
        var subjects = new Uri(Path.Combine(RepoRoot, "sdks/typescript/subjects/decisions.mjs")).AbsoluteUri;
        var (code, stdout, stderr) = Run("node", ["--input-type=module", "-e", $"import {{ parityCase }} from '{subjects}'; process.stdout.write(JSON.stringify(parityCase()));"]);
        Assert.True(code == 0, stderr);
        var c = JsonNode.Parse(stdout)!;
        static string Canon(JsonNode? n) => Canonical.Json(n);
        static List<string> Strings(JsonNode? n) => [.. n!.AsArray().Select(x => (string)x!)];

        var features = LastroJson.FromNode<List<Feature>>(c["input"]!["features"])!;
        var input = new ProposeInput("", (string)c["input"]!["prose"]!, (string)c["input"]!["submittedBy"]!, features, LastroJson.FromNode<ProposalPolicy>(c["input"]!["policy"])!);
        Proposal Extract(JsonNode? o) => Proposals.FromExtraction(input, o!);
        void Same(Proposal got, string want) => Assert.Equal(Canon(c[want]), Canon(LastroJson.ToNode(got)));

        var open = Extract(c["out"]);
        Same(open, "open");
        var dropped = Proposals.Review(open, "bia").Amend("I1", "Prices show two decimals.", drop: ["receipt"]).Approve("I2").Done();
        Same(dropped, "dropped");
        Same(Proposals.CarryReview(dropped, Extract(c["out"])), "carried");
        Same(Proposals.CarryReview(LastroJson.FromNode<Proposal>(c["moreFrom"])!, Extract(c["moreOut"])), "more");
        foreach (var r in c["refused"]!.AsArray())
            Assert.Equal(Strings(r!["problems"]), Assert.Throws<ProposalException>(() => Extract(r["out"])).Problems);

        Proposal Approve(Proposal p) => Proposals.Approve(Proposals.Review(p, "bia").ApproveAll().Done(), features);
        var frozen = Approve(open);
        Assert.Equal((string?)c["approvedHash"], frozen.Hash);
        var legacy = Proposals.Modern(c["legacy"]!);
        Assert.Equal((string?)c["legacyHash"], legacy.Hash);
        Assert.True(Proposals.IsApproved(legacy));

        var setup = new ProofSetup(new Dictionary<string, Model> { ["toy"] = LastroJson.FromNode<Model>(c["model"])! }, ["toy"]);
        Assert.Equal(Strings(c["partial"]!["problems"]), (await Assert.ThrowsAsync<ProposalException>(() => Proposals.FromDerivationAsync(frozen, features, setup, c["partial"]!["out"]!))).Problems);
        var texts = c["texts"]!;
        Assert.Equal((string?)texts["markdown"], ProposalDoc.Markdown(dropped));
        Assert.Equal((string?)texts["derive"], Proposals.DeriveProofsUserPrompt(frozen, features, setup));
        Assert.Equal((string?)texts["previous"], LastroJson.Serialize(Proposals.PreviousReviewedIntents(dropped)));
        var targets = Demonstrations.Targets(open, Demonstrations.EmptySet(open));
        var prompt = JsonNode.Parse(Demonstrations.UserPrompt(open, targets, Demonstrations.EmptySetup()))!;
        Assert.Equal((string?)texts["targets"], LastroJson.Serialize(prompt["targets"]));
    }
}
