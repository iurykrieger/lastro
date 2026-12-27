using System.Text.Json.Nodes;
using Xunit;
using static Lastro.Tests.Support;

namespace Lastro.Tests;

/// <summary>
/// Proofs that cannot run on this machine (P-aplicar-com-regressoes-de-ambiente) as the TS SDK treats them: a setup
/// error makes its proofs not-run, the run lists them apart, a reviewer waives a not-run regression, and apply,
/// the feedback and the receipt read the same in both SDKs.
/// </summary>
public class NotRunTests
{
    private const string Toy = """{"name":"toy","inputs":{"x":{"type":"int","min":0,"max":3}},"outputs":{"y":{"type":"bool"}}}""";
    private const string Y = """{"op":"eq","args":[{"var":"out.y"},{"const":true}]}""";

    private static string Pf(string id, string subject, string check, string status = "pending", string role = "P-001.I-01", string feature = "F-checkout") =>
        $$"""{"id":"{{id}}","slug":"{{id.ToLowerInvariant()}}","name":"x","description":"x holds","intent":"{{role}}","feature":"{{feature}}","model":"toy","subject":"{{subject}}","check":{{check}},"status":"{{status}}"}""";

    private static readonly string Clause = $$"""{"kind":"clause","ensures":{{Y}},"assumptions":[]}""";
    private static readonly string Scenario = $$"""{"kind":"scenario","input":{"x":2},"expect":{{Y}},"assumptions":[]}""";
    private const string Driven = """{"kind":"driven","surface":{"kind":"command","locator":"x"},"steps":[{"input":{"x":2},"expect":{"y":true}}]}""";

    private const string RunScript = """
        const L = await import(process.argv[1]);
        const proofs = JSON.parse(process.argv[2]);
        const toy = JSON.parse(process.argv[3]);
        const setup = () => { throw new L.SetupError("go is not on PATH"); };
        const subjects = { setup: ({ x }) => (x === 2 && setup(), { y: true }), plain: ({ x }) => { if (x === 2) throw new Error("boom"); return { y: true }; }, ok: () => ({ y: true }) };
        const drive = { run: async (pr) => { if (pr.id.includes("SETUP")) setup(); throw new Error("boom"); } };
        const { outcomes } = await L.runProofs(proofs.map((proof) => ({ proof, role: "proposal" })), { models: { toy }, subjects, drive });
        process.stdout.write(JSON.stringify(outcomes));
        """;

    private sealed class Drive : IDriveRunner
    {
        public Task<DrivenOutcome> RunAsync(ProofEntry proof) =>
            proof.Id.Contains("SETUP", StringComparison.Ordinal) ? throw new SetupError("go is not on PATH") : throw new InvalidOperationException("boom");
    }

    [SkippableFact]
    public async Task ASetupErrorMakesItsProofsNotRunAsInTheTsSdk()
    {
        Require(TsBuilt, TsMissing);
        var proofs = "[" + string.Join(",",
            Pf("P-A.F-x", "setup", Clause), Pf("P-B.F-x", "setup", Scenario), Pf("P-C.F-x", "plain", Scenario), Pf("P-D.F-x", "ok", Clause),
            Pf("P-SETUP.F-x", "ok", Driven), Pf("P-PLAIN.F-x", "ok", Driven)) + "]";
        var dist = Path.Combine(RepoRoot, "sdks/typescript/dist/src");
        var (code, stdout, stderr) = Run("node", ["--input-type=module", "-e", RunScript, new Uri(Path.Combine(dist, "index.js")).AbsoluteUri, proofs, Toy]);
        Assert.True(code == 0, stderr);

        var entries = LastroJson.FromNode<List<ProofEntry>>(JsonNode.Parse(proofs))!;
        var subjects = new Dictionary<string, Subject>
        {
            ["setup"] = x => x["x"].AsNumber == 2 ? throw new SetupError("go is not on PATH") : Task.FromResult(new Env { ["y"] = true }),
            ["plain"] = x => x["x"].AsNumber == 2 ? throw new InvalidOperationException("boom") : Task.FromResult(new Env { ["y"] = true }),
            ["ok"] = _ => Task.FromResult(new Env { ["y"] = true }),
        };
        var (outcomes, _) = await Proposals.RunProofsAsync(entries.Select(e => (e, "proposal")).ToList(),
            new RunOptions(subjects, new Dictionary<string, Model> { ["toy"] = LastroJson.FromNode<Model>(JsonNode.Parse(Toy))! }, Drive: new Drive()));

        var ts = JsonNode.Parse(stdout)!.AsArray();
        Assert.Equal(ts.Count, outcomes.Count);
        for (var i = 0; i < ts.Count; i++)
        {
            var (want, got) = (JsJson.Canonical(ts[i]), JsJson.Canonical(LastroJson.ToNode(outcomes[i])));
            Assert.True(want == got, $"outcome {i}:\nTS   {want}\n.NET {got}");
        }
        Assert.Equal(["not-run", "not-run", "violated", "proved", "not-run", "violated"], outcomes.Select(x => x.Verdict));
        Assert.StartsWith("setup: go is not on PATH", outcomes[0].Note);
    }

    private const string WaiveScript = """
        const L = await import(process.argv[1]);
        const toy = JSON.parse(process.argv[2]);
        const reg = JSON.parse(process.argv[3]);
        const own = JSON.parse(process.argv[4]);
        const features = [{ id: "F-checkout", slug: "checkout", name: "checkout", description: "What checkout does.", proofs: [reg], history: [] }];
        let p = L.proposalFromExtraction(
          { id: "P-001", prose: "Change the checkout.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: false } },
          { name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
            intents: [{ slug: "the-change", name: "The change", description: "The checkout changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] }],
            features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }] });
        p = L.approveProposal(L.reviewProposal(p, "bruno").approveAll().done(), features);
        p.proofs = [{ ...own, intent: p.intents[0].id }];
        const { proposal } = await L.proveProposal(p, features, { subjects: { ok: () => ({ y: true }) }, models: { toy } });
        const refused = (f) => { try { f(); return []; } catch (e) { return e.problems; } };
        const waived = L.waiveNotRun(proposal, reg.id, "bruno", "roda no CI", "2026-12-14T00:00:00.000Z");
        process.stdout.write(JSON.stringify({
          features, proposal,
          before: { feedback: L.proposalFeedback(proposal, features), receipt: L.renderProposalReceipt(proposal, features), apply: refused(() => L.applyProposal(proposal, features)) },
          after: { feedback: L.proposalFeedback(waived, features), receipt: L.renderProposalReceipt(waived, features), apply: refused(() => L.applyProposal(waived, features)) },
          refusals: [refused(() => L.waiveNotRun(proposal, reg.id, "claude", "x")), refused(() => L.waiveNotRun(proposal, reg.id, "ana", "x")), refused(() => L.waiveNotRun(proposal, own.id, "bruno", "x"))],
        }));
        """;

    [SkippableFact]
    public void AReviewerWaivesANotRunRegressionAndApplyGoesThroughAsInTheTsSdk()
    {
        Require(TsBuilt, TsMissing);
        var reg = Pf("P-old.F-checkout", "elsewhere", Clause, "passed", "P-000.I-01");
        var own = Pf("P-new.F-checkout", "ok", Clause);
        var dist = Path.Combine(RepoRoot, "sdks/typescript/dist/src");
        var (code, stdout, stderr) = Run("node", ["--input-type=module", "-e", WaiveScript, new Uri(Path.Combine(dist, "index.js")).AbsoluteUri, Toy, reg, own]);
        Assert.True(code == 0, stderr);
        var ts = JsonNode.Parse(stdout)!;
        var features = LastroJson.FromNode<List<Feature>>(ts["features"])!;
        var p = LastroJson.FromNode<Proposal>(ts["proposal"])!;
        Assert.Equal(["P-old.F-checkout"], p.LastRun!.NotRun!);

        List<string> Refused(Action f)
        {
            try { f(); return []; }
            catch (ProposalException e) { return [.. e.Problems]; }
        }
        void Same(JsonNode want, Proposal q)
        {
            Assert.Equal(want["feedback"]!.GetValue<string>(), Proposals.Feedback(q, features));
            Assert.Equal(want["receipt"]!.GetValue<string>(), Proposals.RenderReceipt(q, features));
            Assert.Equal(want["apply"]!.AsArray().Select(x => x!.GetValue<string>()), Refused(() => Proposals.Apply(q, features)));
        }
        Same(ts["before"]!, p);
        var waived = Proposals.WaiveNotRun(p, "P-old.F-checkout", "bruno", "roda no CI", "2026-12-14T00:00:00.000Z");
        Same(ts["after"]!, waived);
        Assert.Empty(Refused(() => Proposals.Apply(waived, features)));
        var refusals = ts["refusals"]!.AsArray();
        Assert.Equal(refusals[0]!.AsArray().Select(x => x!.GetValue<string>()), Refused(() => Proposals.WaiveNotRun(p, "P-old.F-checkout", "claude", "x")));
        Assert.Equal(refusals[1]!.AsArray().Select(x => x!.GetValue<string>()), Refused(() => Proposals.WaiveNotRun(p, "P-old.F-checkout", "ana", "x")));
        Assert.Equal(refusals[2]!.AsArray().Select(x => x!.GetValue<string>()), Refused(() => Proposals.WaiveNotRun(p, "P-new.F-checkout", "bruno", "x")));
    }
}
