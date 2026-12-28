using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Lastro.Cli;
using Xunit;
using static Lastro.Tests.Support;

namespace Lastro.Tests;

/// <summary>
/// The .NET SDK against the other two engines: the TypeScript SDK (hashes, verdicts, receipts, handoff ids,
/// sampling, the CLI workspace) and the Rust prover (verdict by verdict).
/// </summary>
public class InteropTests
{
    private static readonly Lazy<JsonObject> Ts = new(() =>
    {
        var (code, stdout, stderr) = Run("node", [Path.Combine(AppContext.BaseDirectory, "crosscheck.mjs"), RepoRoot]);
        if (code != 0) throw new InvalidOperationException($"crosscheck.mjs failed: {stderr}");
        return (JsonObject)JsonNode.Parse(stdout)!;
    });

    private static IntentArtifact CaseArtifact(string name) => name switch
    {
        "oneWay" => Reviewed(d1: 1),
        "misread" => Reviewed(fixI5: false),
        _ => Reviewed(),
    };

    [SkippableFact]
    public void TypeScriptAndDotNetRenderTheSameNotation()
    {
        Require(TsBuilt, TsMissing);
        var n = Ts.Value["notation"]!;
        var labeled = LastroJson.FromNode<Model>(n["labeled"]);
        var proofs = n["proofs"]!.AsArray();
        Assert.True(proofs.Count > 10);
        var extra = new List<ProofEntry>();
        foreach (var x in proofs)
        {
            var proof = LastroJson.FromNode<ProofEntry>(x!["proof"]);
            var isLabeled = x["labeled"]?.GetValue<bool>() == true;
            // Each repository proof comes with its model from docs/models (P-026).
            var model = isLabeled ? labeled : x["model"] is { } m ? LastroJson.FromNode<Model>(m) : null;
            var r = Notation.Render(proof, model);
            Assert.Equal(x["text"]!.GetValue<string>(), r.Text);
            Assert.Equal(x["lines"]!.ToJsonString(), new JsonArray([.. r.Lines.Select(l => (JsonNode)new JsonObject { ["line"] = l.Line, ["quote"] = l.Quote })]).ToJsonString());
            if (isLabeled) { proof.Because = null; extra.Add(proof); }
        }
        var uc = new Feature { Id = "F-1", Slug = "x", Name = "x", Description = "Gold members never pay.", Proofs = extra };
        Assert.Equal(n["quotes"]!.GetValue<string>(), Proposals.QuoteProofsUserPrompt(Proposals.QuoteTargets([uc], []), new Dictionary<string, Model> { ["shipping"] = labeled }));
        // Labels are display-only: the plan hash ignores them, and they survive a round trip.
        var plan = new ProofPlan { Model = labeled };
        var plain = LastroJson.FromNode<Model>(n["labeled"]);
        foreach (var d in plain.Inputs.Values.Concat(plain.Outputs.Values)) d.Label = null;
        Assert.Equal(Canonical.HashOf(new ProofPlan { Model = plain }), Canonical.HashOf(Notation.WithoutLabels(plan)));
        Assert.Equal("order \"subtotal\"", LastroJson.FromNode<Model>(LastroJson.ToNode(labeled)).Inputs["subtotal"].Label);
    }

    [SkippableFact]
    public async Task TypeScriptAndDotNetAgreeOnHashesVerdictsAndReceipts()
    {
        Require(TsBuilt, TsMissing);
        foreach (var (name, tsCase) in Ts.Value["cases"]!.AsObject())
        {
            var artifact = CaseArtifact(name);
            var plan = LoginExample.Derive(artifact);
            Assert.Equal(tsCase!["artifactHash"]!.GetValue<string>(), artifact.Hash);
            Assert.Equal(tsCase["planHash"]!.GetValue<string>(), Canonical.HashOf(plan));

            // An artifact approved by the TypeScript SDK is intact for the .NET SDK, and vice versa.
            var tsArtifact = LastroJson.FromNode<IntentArtifact>(tsCase["artifact"]);
            Assert.True(Artifacts.IsApproved(tsArtifact), name);

            foreach (var (bug, expected) in tsCase["bugs"]!.AsObject())
            {
                var report = await Engine.VerifyAsync(artifact, plan, new VerifyOptions { Subject = LoginExample.Subject(bug == "none" ? null : bug) });
                var where = $"{name}/{bug}";
                Assert.Equal(expected!["ok"]!.GetValue<bool>(), report.Ok);
                foreach (var c in report.Clauses) Assert.True(expected["clauses"]![c.ClauseId]!.GetValue<string>() == Wire.Of(c.Verdict), $"{where} {c.ClauseId}");
                foreach (var i in report.Intents) Assert.Equal(expected["intents"]![i.IntentId]!.GetValue<string>(), Wire.Of(i.Verdict));
                Assert.Equal(expected["receipt"]!.GetValue<string>(), Receipt.Render(report, plan));
            }
        }
    }

    [SkippableFact]
    public void BothSdksSendTheSameLlmRequests()
    {
        Require(TsBuilt, TsMissing);
        var extract = new LlmRequest("extract", LlmPrompts.ExtractSystem, LlmPrompts.ExtractUserPrompt(LoginExample.Prose), LlmPrompts.ExtractSchema);
        Assert.Equal(Ts.Value["extractId"]!.GetValue<string>(), extract.Id);
        var derive = new LlmRequest("derive", LlmPrompts.DeriveSystem, LlmPrompts.DeriveUserPrompt(Reviewed(), LoginExample.Model), LlmPrompts.DeriveSchema);
        Assert.Equal(Ts.Value["deriveId"]!.GetValue<string>(), derive.Id);
    }

    [SkippableFact]
    public async Task SamplingAndContradictionsAreBitIdentical()
    {
        Require(TsBuilt, TsMissing);
        var big = Artifacts.Approve(Artifacts.Review(Artifacts.Create("x doubles", [new("y = 2x", IntentKind.Behavior, Provability.Formal, "x doubles")])).ApproveAll().Done());
        var plan = new ProofPlan
        {
            ArtifactHash = big.Hash!,
            Model = new Model { Name = "double", Inputs = new() { ["x"] = D.Int(0, 1_000_000), ["s"] = D.String("a", "b") }, Outputs = new() { ["y"] = D.Int(-1000, 10_000_000) } },
            Clauses = [new() { Id = "C1", IntentIds = ["I1"], Description = "y = 2x", Requires = L.Gt(L.In("x"), 500_000), Ensures = L.Eq(L.Out("y"), L.Mul(L.C(2), L.In("x"))) }],
        };
        var expected = Ts.Value["sampling"]!;
        Assert.Equal(expected["artifactHash"]!.GetValue<string>(), big.Hash);
        Assert.Equal(expected["planHash"]!.GetValue<string>(), Canonical.HashOf(plan));
        var r = await Engine.VerifyAsync(big, plan, new VerifyOptions { Subject = Subjects.From(i => new Env { ["y"] = 2 * i["x"].AsNumber }), Samples = 500 });
        Assert.Equal(expected["checked"]!.GetValue<int>(), r.Clauses[0].Checked);
        Assert.Equal(expected["bound"]!.GetValue<double>(), r.Clauses[0].FailureRateUpperBound95);

        plan.Model = new Model { Name = "c", Inputs = new() { ["x"] = D.Int(0, 9) }, Outputs = new() { ["y"] = D.Int(0, 5) } };
        plan.Clauses =
        [
            new() { Id = "C1", IntentIds = ["I1"], Description = "y is 1 when x=3", Requires = L.Eq(L.In("x"), 3), Ensures = L.Eq(L.Out("y"), 1) },
            new() { Id = "C2", IntentIds = ["I1"], Description = "y is 2 when x=3", Requires = L.Eq(L.In("x"), 3), Ensures = L.Eq(L.Out("y"), 2) },
        ];
        Assert.Equal(JsJson.Stringify(Ts.Value["contradictions"]), JsJson.Stringify(LastroJson.ToNode(Engine.CheckConsistency(plan))));
    }

    private static readonly Lazy<RustProver?> Prover = new(() => RustProver.Locate(RepoRoot));

    private const string RustMissing = "lastro-prove not found (run `cargo build --release -p lastro-core` or set LASTRO_PROVE)";

    [SkippableFact]
    public async Task RustProverAgreesWithTheDotNetEngineOnEveryBug()
    {
        Require(Prover.Value is not null, RustMissing);
        var a = Reviewed();
        var plan = LoginExample.Derive(a);
        foreach (var bug in new string?[] { null }.Concat(LoginExample.Bugs))
        {
            var subject = LoginExample.Subject(bug);
            var ts = await Engine.VerifyAsync(a, plan, new VerifyOptions { Subject = subject });
            var rs = Prover.Value!.Prove(plan, await RustProver.TabulateAsync(plan.Model, subject));
            Assert.True(rs.Coverage.Complete);
            Assert.Equal(72, rs.Coverage.Space);
            foreach (var c in ts.Clauses) Assert.Equal(c.Verdict, rs.Clauses.First(x => x.ClauseId == c.ClauseId).Verdict);
            Assert.Equal(ts.Clauses.All(c => c.Verdict == ClauseVerdict.Proved), rs.Ok);
        }
    }

    [SkippableFact]
    public async Task RustProverRefusesToCallAPartialTableAProof()
    {
        Require(Prover.Value is not null, RustMissing);
        var plan = LoginExample.Derive(Reviewed());
        var table = (await RustProver.TabulateAsync(plan.Model, LoginExample.Subject())).Take(50).ToList();
        var rs = Prover.Value!.Prove(plan, table);
        Assert.False(rs.Coverage.Complete);
        Assert.Equal(22, rs.Coverage.Missing);
        Assert.DoesNotContain(rs.Clauses, c => c.Verdict == ClauseVerdict.Proved);
    }

    [SkippableFact]
    public async Task ProofWithTheRustProverReportsAgreementInTheReceipt()
    {
        Require(Prover.Value is not null, RustMissing);
        var lastro = new LastroClient(new LastroOptions
        {
            Model = LoginExample.Model,
            Extractor = new StaticExtractor(LoginExample.Extract),
            Deriver = new StaticDeriver((a, _) => LoginExample.Derive(a)),
            Rust = Prover.Value,
        });
        var spec = await lastro.SpecAsync(lastro.Review(ReviewedLogin(), "ana").ApproveAll().Done());
        var proof = await lastro.ProveAsync(spec, LoginExample.Subject());
        Assert.True(proof.Ok);
        Assert.True(proof.EnginesAgree);
        Assert.Contains("coverage 72/72 inputs", proof.Receipt);
        Assert.Contains("verdicts agree", proof.Receipt);
    }

    // -----------------------------------------------------------------------
    // CLI
    // -----------------------------------------------------------------------

    // The shipping example of the docs: prose, model, and the answers an agent writes to the two handoffs.
    private static string Example => Path.Combine(RepoRoot, "apps", "docs", "examples", "shipping");

    private static readonly string Assembly = typeof(ShippingExample).Assembly.Location;

    [SkippableFact]
    public async Task UiStartsTheReviewUiThroughTheTypeScriptCli()
    {
        Require(TsBuilt, TsMissing);
        var dir = Workspace();
        Assert.Equal(0, (await DotNet(dir, "init")).Code);
        var app = Path.Combine(dir, "app");
        Directory.CreateDirectory(app);
        File.WriteAllText(Path.Combine(app, "index.html"), "<!doctype html>");
        Environment.SetEnvironmentVariable("LASTRO_NODE_CLI", $"node \"{Path.Combine(RepoRoot, "sdks/typescript/dist/src/cli.js")}\"");
        Environment.SetEnvironmentVariable("LASTRO_REVIEW_APP", app);
        Environment.SetEnvironmentVariable("LASTRO_UI_IDLE_MS", "5000");
        try
        {
            var (code, body) = await DotNet(dir, "ui");
            Assert.True(code == 0, body.ToJsonString());
            Assert.Equal("ui", Text(body, "status"));
            Assert.StartsWith("http://127.0.0.1:", Text(body, "url"), StringComparison.Ordinal);
            var pid = body["pid"]!.GetValue<int>();
            try
            {
                var (again, second) = await DotNet(dir, "ui");
                Assert.Equal(0, again);
                Assert.True(second["reused"]!.GetValue<bool>());
                Assert.Equal(pid, second["pid"]!.GetValue<int>());
            }
            finally
            {
                try { System.Diagnostics.Process.GetProcessById(pid).Kill(); } catch (ArgumentException) { }
            }
        }
        finally
        {
            Environment.SetEnvironmentVariable("LASTRO_NODE_CLI", null);
            Environment.SetEnvironmentVariable("LASTRO_REVIEW_APP", null);
            Environment.SetEnvironmentVariable("LASTRO_UI_IDLE_MS", null);
        }
    }

    private static string Workspace()
    {
        var dir = Path.Combine(Path.GetTempPath(), "lastro-dotnet-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(dir);
        foreach (var f in new[] { "model.json", "prose.md", "shipping.mjs", "shipping-buggy.mjs" }) File.Copy(Path.Combine(Example, f), Path.Combine(dir, f));
        return dir;
    }

    private static async Task<(int Code, JsonObject Body)> DotNet(string dir, params string[] args) =>
        await Cli.Cli.RunAsync([.. args, "--dir", Path.Combine(dir, ".lastro"), "--llm", "handoff"]);

    private static (int Code, JsonObject Body) Node(string dir, params string[] args)
    {
        var (code, stdout, stderr) = Run("node", [Path.Combine(RepoRoot, "sdks/typescript/dist/src/cli.js"), .. args, "--dir", Path.Combine(dir, ".lastro"), "--llm", "handoff"], dir);
        return (code, JsonNode.Parse(stdout) as JsonObject ?? throw new InvalidOperationException(stderr));
    }

    private static void Answer(JsonObject body, string answer) => File.Copy(Path.Combine(Example, "answers", answer), body["answer"]!.GetValue<string>(), overwrite: true);

    private static void Same(string what, JsonNode? ts, JsonNode? dotnet) =>
        Assert.True(JsonNode.DeepEquals(ts, dotnet), $"{what} differs:\nTS     {ts?.ToJsonString()}\n.NET   {dotnet?.ToJsonString()}");

    private static string Text(JsonObject body, string key) => body[key]!.GetValue<string>();

    private static JsonNode BundleFixture => JsonNode.Parse(File.ReadAllText(Path.Combine(RepoRoot, "sdks", "typescript", "test", "bundle.fixture.json")))!;

    private static List<LocalFile> BundleFiles() =>
        [.. BundleFixture["files"]!.AsArray().Select(f => new LocalFile(f!["path"]!.GetValue<string>(), Convert.FromBase64String(f["base64"]!.GetValue<string>())))];

    [Fact]
    public void BundleIsTheTypeScriptFixtureByteForByte()
    {
        var files = BundleFiles();
        var p = LastroJson.Deserialize<Proposal>(System.Text.Encoding.UTF8.GetString(files.First(f => f.Path.EndsWith("P-ship.json", StringComparison.Ordinal)).Bytes));
        Assert.Equal(BundleFixture["bundle"]!.GetValue<string>(), Bundles.Text(Bundles.Build(p, files)));
        Assert.Equal(BundleFixture["bundle"]!.GetValue<string>(), Bundles.Text(Bundles.Build(p, Enumerable.Reverse(files))));
        var checkedOut = Bundles.Check(JsonNode.Parse(BundleFixture["bundle"]!.GetValue<string>())!.AsObject(), []);
        Assert.Equal(3, checkedOut.Files.Count);
    }

    /// <summary>A review action writes the summary again when there is one, and an import removes what an older version left behind.</summary>
    [Fact]
    public async Task ImportAndReviewKeepTheSummaryTrue()
    {
        var dir = Workspace();
        var file = Path.Combine(dir, "ship.lastro-bundle.json");
        File.WriteAllText(file, BundleFixture["bundle"]!.GetValue<string>());
        await DotNet(dir, "init");
        Assert.Equal(0, (await DotNet(dir, "import", file)).Code);
        var summary = Path.Combine(dir, ".lastro", "proposals", "P-ship.summary.md");
        var receipt = Path.Combine(dir, ".lastro", "proposals", "P-ship.receipt.md");
        async Task Comment() => Assert.Equal("reviewed", Text((await DotNet(dir, "review", "P-ship", "--as", "ana", "comment", "I-01", "Why?")).Body, "status"));
        await Comment();
        Assert.False(File.Exists(summary));
        File.WriteAllText(summary, "old");
        File.WriteAllText(receipt, "old");
        await Comment();
        Assert.Contains("## What changes", File.ReadAllText(summary));
        Assert.Equal(0, (await DotNet(dir, "import", file, "--force")).Code);
        Assert.False(File.Exists(summary) || File.Exists(receipt));
    }

    [SkippableFact]
    public async Task BundleCrossesBetweenTypeScriptAndDotNet()
    {
        Require(TsBuilt, TsMissing);
        foreach (var dotnetExports in new[] { true, false })
        {
            var from = Workspace();
            var to = Workspace();
            Assert.Equal(0, (await DotNet(from, "init")).Code);
            Assert.Equal(0, (await DotNet(to, "init")).Code);
            foreach (var f in BundleFiles())
            {
                var path = Path.Combine([from, ".lastro", .. f.Path.Split('/')]);
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                File.WriteAllBytes(path, f.Bytes);
            }
            var file = Path.Combine(from, "ship.lastro-bundle.json");
            var exported = dotnetExports ? await DotNet(from, "export", "P-ship", "--out", file) : Node(from, "export", "P-ship", "--out", file);
            Assert.True(exported.Code == 0, exported.Body.ToJsonString());
            Assert.Equal(BundleFixture["bundle"]!.GetValue<string>(), File.ReadAllText(file));
            var imported = dotnetExports ? Node(to, "import", file) : await DotNet(to, "import", file);
            Assert.True(imported.Code == 0, imported.Body.ToJsonString());
            foreach (var f in BundleFiles()) Assert.Equal(f.Bytes, File.ReadAllBytes(Path.Combine([to, ".lastro", .. f.Path.Split('/')])));
        }
    }

    [Fact]
    public async Task CliRunsProposeReviewDeriveProveApplyAnsweringLlmStepsByHandoff()
    {
        var dir = Workspace();
        var lastro = Path.Combine(dir, ".lastro");
        var r = await DotNet(dir, "init", "--model", Path.Combine(dir, "model.json"), "--subject", $"{Assembly}#Lastro.Tests.ShippingExample.Fee", "--approvals", "2");
        Assert.True(r.Code == 0, r.Body.ToJsonString());

        r = await DotNet(dir, "propose", Path.Combine(dir, "prose.md"), "--as", "ana");
        Assert.Equal(3, r.Code);
        Assert.Equal("extract", Text(r.Body, "step"));
        Answer(r.Body, "propose.json");
        r = await DotNet(dir, "propose", Path.Combine(dir, "prose.md"), "--as", "ana");
        Assert.True(r.Code == 1, r.Body.ToJsonString());
        Assert.Equal("P-shipping-fee", Text(r.Body["proposal"]!.AsObject(), "id"));
        Assert.True(File.Exists(Path.Combine(dir, "docs", "proposals", "P-shipping-fee.md")));

        Assert.Equal("review-pending", Text((await DotNet(dir, "derive", "P-shipping-fee")).Body, "status"));
        await DotNet(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
        await DotNet(dir, "review", "P-shipping-fee", "--as", "ana", "comment", "I-01", "Is 100 included?");
        r = await DotNet(dir, "review", "P-shipping-fee", "--as", "ana", "approve-all");
        Assert.False(r.Body["proposal"]!["approved"]!.GetValue<bool>());
        Assert.Contains(r.Body["pending"]!.AsArray(), x => x!.GetValue<string>().StartsWith("T1 open thread", StringComparison.Ordinal));
        await DotNet(dir, "review", "P-shipping-fee", "--as", "bruno", "reply", "T1", "Yes: 100 or more.");
        await DotNet(dir, "review", "P-shipping-fee", "--as", "ana", "resolve", "T1");
        r = await DotNet(dir, "review", "P-shipping-fee", "--as", "bruno", "approve-all");
        Assert.True(r.Body["proposal"]!["approved"]!.GetValue<bool>(), r.Body.ToJsonString());
        Assert.Equal("approved", Text(r.Body["proposal"]!.AsObject(), "status"));

        r = await DotNet(dir, "derive", "P-shipping-fee");
        Assert.Equal(3, r.Code);
        Assert.Equal("derive", Text(r.Body, "step"));
        Answer(r.Body, "proofs.json");
        r = await DotNet(dir, "derive", "P-shipping-fee");
        Assert.True(r.Code == 0, r.Body.ToJsonString());
        Assert.Equal("proving", Text(r.Body["proposal"]!.AsObject(), "status"));

        r = await DotNet(dir, "prove", "P-shipping-fee", Assembly, "--export", "Lastro.Tests.ShippingExample.BuggyFee");
        Assert.True(r.Code == 1, r.Body.ToJsonString());
        Assert.Contains("counterexample", Text(r.Body, "feedback"));
        Assert.Equal(1, (await DotNet(dir, "feedback", "P-shipping-fee")).Code);
        Assert.Equal(1, (await DotNet(dir, "apply", "P-shipping-fee")).Code);

        // The subject declared at init.
        r = await DotNet(dir, "prove", "P-shipping-fee");
        Assert.True(r.Code == 0, r.Body.ToJsonString());
        var runs = File.ReadAllLines(Path.Combine(lastro, "proposals", "P-shipping-fee.runs.jsonl")).Select(l => JsonNode.Parse(l)!).ToList();
        Assert.Equal([1, 2], runs.Select(x => x["run"]!.GetValue<int>()));
        Assert.Equal([false, true], runs.Select(x => x["ok"]!.GetValue<bool>()));
        Assert.Contains("Every proof passes", Text((await DotNet(dir, "feedback", "P-shipping-fee")).Body, "feedback"));

        r = await DotNet(dir, "apply", "P-shipping-fee");
        Assert.True(r.Code == 0, r.Body.ToJsonString());
        var folder = Path.Combine(dir, "docs", "features", "charge-shipping");
        var feature = LastroJson.Deserialize<Feature>(File.ReadAllText(Path.Combine(folder, "F-charge-shipping.json")));
        Assert.Equal(["P-shipping-fee"], feature.History);
        Assert.Empty(feature.Proofs); // each proof has its own file in the feature's proofs/ folder
        var proofFiles = Directory.GetFiles(Path.Combine(folder, "proofs"), "P-*.F-charge-shipping.json");
        Assert.NotEmpty(proofFiles);
        Assert.Null(JsonNode.Parse(File.ReadAllText(proofFiles[0]))!["feature"]); // the folder names the feature
        Assert.Contains("## What changed", File.ReadAllText(Path.Combine(lastro, "proposals", "P-shipping-fee.summary.md")));

        Assert.Equal(0, (await DotNet(dir, "regress")).Code);
        r = await DotNet(dir, "regress", Assembly, "--export", "Lastro.Tests.ShippingExample.BuggyFee");
        Assert.Equal(1, r.Code);
        Assert.Equal("regressions", Text(r.Body, "status"));
        r = await DotNet(dir, "status");
        Assert.Equal(0, r.Code);
        Assert.Equal(1, r.Body["features"]!.GetValue<int>());
    }

    [Fact]
    public async Task OldWorkspacesAndCommandsAreRefused()
    {
        var dir = Workspace();
        Assert.Equal(2, (await DotNet(dir, "plan", Path.Combine(dir, "prose.md"))).Code);
        await DotNet(dir, "init", "--model", Path.Combine(dir, "model.json"));
        File.WriteAllText(Path.Combine(dir, ".lastro", "intents.json"), "{}");
        var r = await DotNet(dir, "status");
        Assert.Equal(2, r.Code);
        Assert.Equal(["intents.json"], r.Body["legacy"]!.AsArray().Select(x => x!.GetValue<string>()));
    }

    [SkippableFact]
    public async Task OneWorkspaceSharedByTheDotNetAndTypeScriptClis()
    {
        Require(TsBuilt, TsMissing);
        var dir = Workspace();
        var lastro = Path.Combine(dir, ".lastro");

        Assert.Equal(0, Node(dir, "init", "--model", Path.Combine(dir, "model.json"), "--subject", "./shipping.mjs").Code);
        Same("init", Node(dir, "init", "--model", Path.Combine(dir, "model.json")).Body, (await DotNet(dir, "init", "--model", Path.Combine(dir, "model.json"))).Body);

        // Both CLIs ask the very same extract question (same request id, so one answer serves both).
        var n = Node(dir, "propose", Path.Combine(dir, "prose.md"), "--as", "ana");
        Assert.Equal(3, n.Code);
        Same("the propose handoff", n.Body, (await DotNet(dir, "propose", Path.Combine(dir, "prose.md"), "--as", "ana")).Body);
        Answer(n.Body, "propose.json");
        Assert.Equal(1, Node(dir, "propose", Path.Combine(dir, "prose.md"), "--as", "ana").Code);
        Same("status of a TS proposal", Node(dir, "status", "P-shipping-fee").Body, (await DotNet(dir, "status", "P-shipping-fee")).Body);
        Same("the feature map", Node(dir, "map", "P-shipping-fee").Body, (await DotNet(dir, "map", "P-shipping-fee")).Body);

        // P-iterate-on-drafts-and-amend-until-merged: a draft and its linked pull requests read the same in both CLIs.
        File.WriteAllText(Path.Combine(dir, "idea.md"), "# Gift wrapping\n\nMaybe it is free for members.\n");
        Node(dir, "draft", Path.Combine(dir, "idea.md"), "--as", "ana");
        Node(dir, "link", "P-gift-wrapping", "https://example.com/pr/1", "https://example.com/pr/2");
        await DotNet(dir, "link", "P-gift-wrapping", "https://example.com/pr/1", "--state", "merged");
        Same("status of a draft with pull requests", Node(dir, "status", "P-gift-wrapping").Body, (await DotNet(dir, "status", "P-gift-wrapping")).Body);
        Assert.Equal(2, (await DotNet(dir, "review", "P-gift-wrapping", "--as", "ana", "approve-all")).Code);

        // .NET reviews what TypeScript proposed; TypeScript sees the approval as valid (same hash).
        await DotNet(dir, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
        Assert.True((await DotNet(dir, "review", "P-shipping-fee", "--as", "ana", "approve-all")).Body["proposal"]!["approved"]!.GetValue<bool>());
        var ts = Node(dir, "status", "P-shipping-fee").Body;
        Same("status of a .NET-approved proposal", ts, (await DotNet(dir, "status", "P-shipping-fee")).Body);
        Assert.Equal("approved", Text(ts["proposal"]!.AsObject(), "status"));

        // P-011: re-extracting a reviewed proposal asks the same question in both CLIs, with the reviewed intents in it.
        var edited = Path.Combine(dir, "prose-edited.md");
        File.WriteAllText(edited, File.ReadAllText(Path.Combine(dir, "prose.md")) + "\nThe fee is shown before payment.\n");
        n = Node(dir, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana");
        Assert.Equal(3, n.Code);
        Same("the re-extraction handoff", n.Body, (await DotNet(dir, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana")).Body);
        Assert.Contains("<reviewed-intents>", File.ReadAllText(Text(n.Body, "request")));

        // The document published for it (lastro share --at) stays its document through a re-extraction in either CLI.
        Assert.Equal(0, Node(dir, "share", "P-shipping-fee", "--at", "https://docs.example.test/d/1").Code);
        // The same intents come back: every review carries over and the proposal stays approved, in both CLIs.
        Answer(n.Body, "propose.json");
        n = Node(dir, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana");
        Assert.True(n.Code == 0 && n.Body["proposal"]!["approved"]!.GetValue<bool>(), n.Body.ToJsonString());
        var again = await DotNet(dir, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana");
        Assert.True(again.Code == 0 && again.Body["proposal"]!["approved"]!.GetValue<bool>(), again.Body.ToJsonString());
        Assert.Contains("https://docs.example.test/d/1", File.ReadAllText(Path.Combine(lastro, "proposals", "P-shipping-fee.json")));
        Same("status after a re-extraction that carried every review", Node(dir, "status", "P-shipping-fee").Body, (await DotNet(dir, "status", "P-shipping-fee")).Body);

        // Both ask the same derive question; TypeScript derives, .NET proves.
        n = Node(dir, "derive", "P-shipping-fee");
        Same("the derive handoff", n.Body, (await DotNet(dir, "derive", "P-shipping-fee")).Body);
        Answer(n.Body, "proofs.json");
        Assert.Equal(0, Node(dir, "derive", "P-shipping-fee").Code);
        var file = Path.Combine(lastro, "proposals", "P-shipping-fee.json");
        Assert.Equal(File.ReadAllText(file), JsJson.Stringify(LastroJson.ToNode(LastroJson.Deserialize<Proposal>(File.ReadAllText(file))), 2) + "\n");

        var summaryFile = Path.Combine(lastro, "proposals", "P-shipping-fee.summary.md");
        static JsonObject Comparable(JsonObject body)
        {
            var c = (JsonObject)body.DeepClone();
            c.Remove("enginesAgree");
            c.Remove("summary");
            return c;
        }
        n = Node(dir, "prove", "P-shipping-fee", Path.Combine(dir, "shipping-buggy.mjs"));
        Assert.Equal(1, n.Code);
        var tsSummary = File.ReadAllText(summaryFile);
        var r = await DotNet(dir, "prove", "P-shipping-fee", Assembly, "--export", "Lastro.Tests.ShippingExample.BuggyFee");
        Assert.Equal(1, r.Code);
        Same("prove (failing)", Comparable(n.Body), Comparable(r.Body));
        Assert.Equal(tsSummary, File.ReadAllText(summaryFile));
        Same("feedback", Node(dir, "feedback", "P-shipping-fee").Body, (await DotNet(dir, "feedback", "P-shipping-fee")).Body);

        // prove --stream: the same events (progress and crosscheck aside: they depend on the subject and the provers found).
        var events = new List<JsonObject>();
        var streamed = await Cli.Cli.RunAsync(["prove", "P-shipping-fee", Assembly, "--export", "Lastro.Tests.ShippingExample.BuggyFee", "--stream", "--dir", lastro], events.Add);
        Assert.Equal(1, streamed.Code);
        events.Add(With(new JsonObject { ["event"] = "result" }, streamed.Body));
        var (code, stdout, stderr) = Run("node", [Path.Combine(RepoRoot, "sdks/typescript/dist/src/cli.js"), "prove", "P-shipping-fee", Path.Combine(dir, "shipping-buggy.mjs"), "--stream", "--dir", lastro], dir);
        Assert.True(code == 1, stderr);
        static List<string> Events(IEnumerable<JsonObject> evs) => evs
            .Where(e => e["event"]!.GetValue<string>() is not ("progress" or "crosscheck"))
            .Select(e => JsJson.Stringify(Comparable(e)))
            .ToList();
        var tsEvents = Events(stdout.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => (JsonObject)JsonNode.Parse(l)!));
        Assert.StartsWith("{\"event\":\"start\",\"proposal\":\"P-shipping-fee\"", tsEvents[0]);
        Assert.Equal(tsEvents, Events(events));

        // .NET proves the fixed code; TypeScript applies what .NET proved.
        r = await DotNet(dir, "prove", "P-shipping-fee", Assembly, "--export", "Lastro.Tests.ShippingExample.Fee");
        Assert.True(r.Code == 0, r.Body.ToJsonString());
        n = Node(dir, "apply", "P-shipping-fee");
        Assert.True(n.Code == 0, n.Body.ToJsonString());
        var uc = Path.Combine(dir, "docs", "features", "charge-shipping", "F-charge-shipping.json");
        Assert.Equal(["id", "slug", "name", "description", "history"], ((JsonObject)JsonNode.Parse(File.ReadAllText(uc))!).Select(kv => kv.Key));
        // The .NET workspace writes the feature folders the TS CLI wrote, byte for byte.
        string[] AllFiles() => Directory.GetFiles(Path.Combine(dir, "docs", "features"), "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal).ToArray();
        var tsFiles = AllFiles().Select(f => (f, File.ReadAllText(f))).ToList();
        var ws = new global::Lastro.Cli.Cli.Workspace(lastro);
        foreach (var f in ws.Features()) ws.WriteFeature(f);
        Assert.Equal(tsFiles, AllFiles().Select(f => (f, File.ReadAllText(f))).ToList());
        Same("status after apply", Node(dir, "status").Body, (await DotNet(dir, "status")).Body);
        Same("regress", Comparable(Node(dir, "regress", Path.Combine(dir, "shipping.mjs")).Body), Comparable((await DotNet(dir, "regress", Assembly, "--export", "Lastro.Tests.ShippingExample.Fee")).Body));

        // Proofs straight from an established feature: both CLIs ask the same derive question, the .NET CLI writes the
        // pending proof into the feature's proofs/ folder and proves it, and the TS CLI reads the same status.
        Directory.CreateDirectory(Path.Combine(dir, "docs", "features", "members-ship-free"));
        File.WriteAllText(Path.Combine(dir, "docs", "features", "members-ship-free", "F-members-ship-free.json"),
            """{"id":"F-members-ship-free","slug":"members-ship-free","name":"Members ship free","description":"A member never pays shipping.","history":[]}""");
        n = Node(dir, "derive", "--features");
        Assert.Equal(3, n.Code);
        Same("the derive --features handoff", n.Body, (await DotNet(dir, "derive", "--features")).Body);
        File.WriteAllText(Text(n.Body, "answer"), """
            {"proofs":[{"feature":"F-members-ship-free","slug":"members-free","name":"Members free","description":"A member never pays shipping.","model":"shipping_fee","subject":"shipping_fee",
            "kind":"clause","requires":"{\"var\":\"in.member\"}","ensures":"{\"op\":\"eq\",\"args\":[{\"var\":\"out.fee\"},{\"const\":0}]}","assumptions":[],"inputJson":"","expect":""}],"unprovable":[]}
            """);
        r = await DotNet(dir, "derive", "--features");
        Assert.True(r.Code == 0, r.Body.ToJsonString());
        var st = (await DotNet(dir, "status")).Body;
        Same("status with a pending feature proof", Node(dir, "status").Body, st);
        Assert.Equal("[\"P-members-free.F-members-ship-free\"]", st["pendingProofs"]!.ToJsonString());
        r = await DotNet(dir, "prove", "--features", Assembly, "--export", "Lastro.Tests.ShippingExample.Fee");
        Assert.True(r.Code == 0, r.Body.ToJsonString());
        Assert.Equal("[\"P-members-free.F-members-ship-free\"]", r.Body["passed"]!.ToJsonString());
        Same("status after prove --features", Node(dir, "status").Body, (await DotNet(dir, "status")).Body);
        r = await DotNet(dir, "derive", "--features", "F-members-ship-free");
        Assert.Equal(1, r.Code);
        Assert.Contains("F-members-ship-free already has proofs", r.Body.ToJsonString());
    }

    private const string Prose1 = "Orders of 100 or more ship free. Members always ship free. Every other order pays a flat shipping fee of 15.";

    private const string Extract1 = """
        {"name":"Shipping fee","slug":"shipping-fee","description":"Charge shipping at checkout.","intents":[
        {"slug":"free-over-100","name":"Free over 100","description":"Orders of 100 or more ship free.","change":"add","feature":"charge-shipping","provability":"formal","beyondProofReason":"none","quote":"Orders of 100 or more ship free.","replaces":[]},
        {"slug":"members-free","name":"Members ship free","description":"Members always ship free.","change":"add","feature":"charge-shipping","provability":"formal","beyondProofReason":"none","quote":"Members always ship free.","replaces":[]},
        {"slug":"flat-fee","name":"Flat fee","description":"Every other order pays 15.","change":"add","feature":"charge-shipping","provability":"formal","beyondProofReason":"none","quote":"Every other order pays a flat shipping fee of 15.","replaces":[]}],
        "features":[{"slug":"charge-shipping","change":"add","name":"Charge shipping","after":"Orders of 100 or more and members ship free; every other order pays 15."}],
        "decisions":[],"notPromised":["How fast the fee renders."]}
        """;

    private static string Demo(string intent, string status, params string[] files)
    {
        var built = status == "built";
        return JsJson.Stringify(new JsonObject
        {
            ["intent"] = intent, ["feature"] = "F-charge-shipping", ["kind"] = "examples", ["title"] = "Fee by subtotal", ["status"] = status, ["before"] = new JsonArray(),
            ["after"] = new JsonArray([.. files.Select(f => (JsonNode)f)]),
            ["rows"] = built ? new JsonArray(new JsonObject { ["input"] = "subtotal 100", ["before"] = "15", ["after"] = "0", ["changed"] = true }) : new JsonArray(),
            ["tools"] = new JsonArray("code"),
            ["steps"] = new JsonArray(new JsonObject { ["step"] = "read the fee rule", ["ok"] = built, ["missing"] = built ? "" : "a running app" }),
        });
    }

    private static string DemoAnswer(string tools, params string[] demos) => $"{{\"demonstrations\":[{string.Join(",", demos)}],\"tools\":[{tools}]}}";

    private const string CodeTool = """{"id":"code","name":"Reading the code","status":"ready","note":""}""";

    /// <summary>P-024 (D1): the same rounds as the TS CLI test: each intent's demonstrations by handoff, then the feature's global one.</summary>
    [Fact]
    public async Task CliDemonstrateHandsEachIntentsDemonstrationsToTheAgentAndKeepsThemInLastro()
    {
        var dir = Path.Combine(Path.GetTempPath(), "lastro-dotnet-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(dir);
        var lastro = Path.Combine(dir, ".lastro");
        File.WriteAllText(Path.Combine(dir, "prose.md"), $"# Shipping\n\n{Prose1}\n");
        await DotNet(dir, "init");
        var r = await DotNet(dir, "propose", Path.Combine(dir, "prose.md"), "--section", "Shipping", "--as", "ana");
        File.WriteAllText(Text(r.Body, "answer"), Extract1);
        await DotNet(dir, "propose", Path.Combine(dir, "prose.md"), "--section", "Shipping", "--as", "ana");

        // --llm anthropic is ignored: building evidence is always the calling agent's work.
        r = await Cli.Cli.RunAsync(["demonstrate", "P-shipping-fee", "--dir", lastro, "--llm", "anthropic"]);
        Assert.Equal(3, r.Code);
        Assert.Equal("demonstrate", Text(r.Body, "step"));
        var user = JsonNode.Parse(JsonNode.Parse(File.ReadAllText(Text(r.Body, "request")))!["user"]!.GetValue<string>())!;
        Assert.Equal(".lastro/demonstrations/P-shipping-fee", user["folder"]!.GetValue<string>());
        Assert.Equal(["P-shipping-fee.I-01", "P-shipping-fee.I-02", "P-shipping-fee.I-03"], user["targets"]!.AsArray().Select(t => t!["intent"]!.GetValue<string>()));

        File.WriteAllText(Text(r.Body, "answer"), DemoAnswer(CodeTool, Demo("I-01", "built"), Demo("P-shipping-fee.I-02", "built"), Demo("P-shipping-fee.I-03", "failed")));
        r = await DotNet(dir, "demonstrate", "P-shipping-fee");
        Assert.True(r.Code == 1, r.Body.ToJsonString());
        Assert.Equal("needs-setup", Text(r.Body, "status"));
        var saved = JsonNode.Parse(File.ReadAllText(Path.Combine(lastro, "proposals", "P-shipping-fee.demonstrations.json")))!;
        Assert.Equal(["P-shipping-fee.I-01:built", "P-shipping-fee.I-02:built", "P-shipping-fee.I-03:failed"], saved["demonstrations"]!.AsArray().Select(d => $"{d!["intent"]}:{d["status"]}"));
        Assert.Equal(["code"], JsonNode.Parse(File.ReadAllText(Path.Combine(lastro, "demonstrations", "setup.json")))!["tools"]!.AsArray().Select(t => t!["id"]!.GetValue<string>()));

        // A failed demonstration waits for "Try again": the global one waits for every intent to have one.
        Assert.Equal(1, (await DotNet(dir, "demonstrate", "P-shipping-fee")).Code);
        // The demonstrations file sits next to the proposal and is not read as one.
        r = await DotNet(dir, "status");
        Assert.True(r.Code is 0 or 1, r.Body.ToJsonString());
        Assert.Equal(["P-shipping-fee"], r.Body["proposals"]!.AsArray().Select(p => p!["id"]!.GetValue<string>()));
        r = await DotNet(dir, "demonstrate", "P-shipping-fee", "--intents", "I-03");
        Assert.Equal(3, r.Code);
        // Files must live under the proposal's folder.
        var answer = Text(r.Body, "answer");
        File.WriteAllText(answer, DemoAnswer("", Demo("P-shipping-fee.I-03", "built", "docs/fee.png")));
        r = await DotNet(dir, "demonstrate", "P-shipping-fee", "--intents", "I-03");
        Assert.Equal(2, r.Code);
        Assert.Contains("docs/fee.png is not under .lastro/demonstrations/P-shipping-fee/", Text(r.Body, "error"));
        File.WriteAllText(answer, DemoAnswer("", Demo("P-shipping-fee.I-03", "built", ".lastro/demonstrations/P-shipping-fee/fee.png")));
        r = await DotNet(dir, "demonstrate", "P-shipping-fee", "--intents", "I-03");
        Assert.True(r.Code == 0, r.Body.ToJsonString());

        r = await DotNet(dir, "demonstrate", "P-shipping-fee");
        Assert.Equal(3, r.Code); // now the global demonstration
        Assert.Equal("""[{"intent":"","feature":"F-charge-shipping"}]""",
            JsonNode.Parse(JsonNode.Parse(File.ReadAllText(Text(r.Body, "request")))!["user"]!.GetValue<string>())!["targets"]!.ToJsonString());
        var global = JsonNode.Parse(Demo("", "built"))!.AsObject();
        global["kind"] = "flowchart";
        global["after"] = new JsonArray(".lastro/demonstrations/P-shipping-fee/flow.mmd");
        global["rows"] = new JsonArray();
        File.WriteAllText(Text(r.Body, "answer"), DemoAnswer("", JsJson.Stringify(global)));
        r = await DotNet(dir, "demonstrate", "P-shipping-fee");
        Assert.Equal(0, r.Code);
        Assert.Equal("demonstrated", Text(r.Body, "status"));

        // Trying an intent again marks the global one stale, and the next round rebuilds it.
        r = await DotNet(dir, "demonstrate", "P-shipping-fee", "--intents", "I-01");
        File.WriteAllText(Text(r.Body, "answer"), DemoAnswer("", Demo("P-shipping-fee.I-01", "built")));
        r = await DotNet(dir, "demonstrate", "P-shipping-fee", "--intents", "I-01");
        Assert.True(r.Body["demonstrations"]!.AsArray().First(d => d!["intent"] is null)!["stale"]!.GetValue<bool>());
    }

    /// <summary>P-024: a proposal whose intents carry sentences hashes the same in both SDKs (D5), and both ask the
    /// same demonstrate question (D1).</summary>
    [SkippableFact]
    public void BothSdksHashSentencesAndAskTheSameDemonstrateQuestion()
    {
        Require(TsBuilt, TsMissing);
        var x = Ts.Value["p024"]!;
        var input = x["input"]!;
        var features = LastroJson.FromNode<List<Feature>>(input["features"]);
        var prose = input["prose"]!.GetValue<string>();
        var approved = Proposals.Approve(Proposals.Review(Proposals.FromExtraction(new ProposeInput("P-002", prose, "ana", features, new ProposalPolicy()), x["answer"]), "ana").ApproveAll().Done(), features);
        Assert.Equal(JsJson.Stringify(x["approved"]), JsJson.Stringify(LastroJson.ToNode(approved)));
        Assert.Equal(x["approved"]!["hash"]!.GetValue<string>(), approved.Hash);
        Assert.Equal(x["reextract"]!.GetValue<string>(), Proposals.ProposeUserPrompt(prose, features, approved));
        foreach (var d in x["demonstrate"]!.AsArray())
        {
            var req = Demonstrations.Request(approved, Demonstrations.Targets(approved, d!["set"]!.AsObject()), d["setup"]!.AsObject(), d["task"]!.GetValue<string>());
            Assert.Equal(d["user"]!.GetValue<string>(), req.User);
            Assert.Equal(d["id"]!.GetValue<string>(), req.Id);
        }
    }

    /// <summary>P-025: intent kinds hash the same in both SDKs, Amend edits them the same way, wrong kinds are refused with
    /// the same words, and both ask the same demonstrate question (kinds, required types, guides) and refuse the same answer.</summary>
    [SkippableFact]
    public void BothSdksAgreeOnIntentKindsAndRequiredDemonstrations()
    {
        Require(TsBuilt, TsMissing);
        var x = Ts.Value["p025"]!;
        var input = x["input"]!;
        var features = LastroJson.FromNode<List<Feature>>(input["features"]);
        var prose = input["prose"]!.GetValue<string>();
        var pin = new ProposeInput("P-003", prose, "ana", features, new ProposalPolicy());
        var approved = Proposals.Approve(Proposals.Review(Proposals.FromExtraction(pin, x["answer"]), "ana").ApproveAll().Done(), features);
        Assert.Equal(JsJson.Stringify(x["approved"]), JsJson.Stringify(LastroJson.ToNode(approved)));
        Assert.Equal(x["approved"]!["hash"]!.GetValue<string>(), approved.Hash);
        var amended = Proposals.Review(approved, "bia").Amend("I-01", "Orders of 150 or more ship free.", ["flow", "logic"]).Done();
        // Key order of an amended intent differs between the SDKs (as before P-025); its content does not.
        Assert.Equal(JsJson.Canonical(x["amended"]), JsJson.Canonical(LastroJson.ToNode(amended)));
        Assert.Equal(x["reextract"]!.GetValue<string>(), Proposals.ProposeUserPrompt(prose, features, approved));
        var n = 0;
        foreach (var bad in new[] { new JsonArray(), new JsonArray("ui", "pixels") })
        {
            var answer = x["answer"]!.DeepClone();
            answer["intents"]![0]!["kinds"] = bad;
            var e = Assert.Throws<ProposalException>(() => Proposals.FromExtraction(pin, answer));
            Assert.Equal(x["refusals"]![n++]!.GetValue<string>(), e.Message);
        }
        var guides = x["guides"]!.AsObject();
        string? Read(string path) => guides[path]?.GetValue<string>();
        foreach (var d in x["demonstrate"]!.AsArray())
        {
            var targets = Demonstrations.Targets(approved, d!["set"]!.AsObject());
            Assert.Equal(d["targets"]!.GetValue<int>(), targets.Count);
            var req = Demonstrations.Request(approved, targets, new JsonObject { ["tools"] = new JsonArray() }, d["task"]!.GetValue<string>(),
                Demonstrations.Guides(targets, "docs/demonstrations/", Read));
            Assert.Equal(d["user"]!.GetValue<string>(), req.User);
            Assert.Equal(d["id"]!.GetValue<string>(), req.Id);
        }
        static JsonObject Shot(string intent, string kind, string status = "built") => new()
        {
            ["intent"] = intent, ["feature"] = "F-001", ["kind"] = kind, ["title"] = "t", ["status"] = status, ["before"] = new JsonArray(), ["after"] = new JsonArray(),
            ["rows"] = new JsonArray(new JsonObject { ["input"] = "a", ["before"] = "b", ["after"] = "c", ["changed"] = true }), ["tools"] = new JsonArray(),
            ["steps"] = status == "failed" ? new JsonArray(new JsonObject { ["step"] = "s", ["ok"] = false }) : new JsonArray(),
        };
        var empty = new JsonObject { ["proposal"] = "P-003", ["demonstrations"] = new JsonArray() };
        var refused = Assert.Throws<InvalidOperationException>(() => Demonstrations.Check(approved, Demonstrations.Targets(approved, empty), new JsonObject
        {
            ["demonstrations"] = new JsonArray(Shot("I-01", "examples"), Shot("I-02", "data"), Shot("I-02", "terminal", "failed")), ["tools"] = new JsonArray(),
        }));
        Assert.Equal(x["refused"]!.GetValue<string>(), refused.Message);
        Assert.Equal(["screenshot", "data", "examples", "terminal"], IntentKinds.RequiredDemonstrations(["tests", "logic", "ui", "data", "command"]));
    }

    /// <summary>P-024: the TS and .NET CLIs run the same demonstrate rounds on copies of one workspace: same handoffs,
    /// same bodies, same .demonstrations.json and setup.json, byte for byte.</summary>
    [SkippableFact]
    public async Task BothClisDemonstrateTheSameWay()
    {
        Require(TsBuilt, TsMissing);
        var a = Workspace();
        Assert.Equal(0, Node(a, "init", "--model", Path.Combine(a, "model.json")).Code);
        var n = Node(a, "propose", Path.Combine(a, "prose.md"), "--as", "ana");
        var answer = JsonNode.Parse(File.ReadAllText(Path.Combine(Example, "answers", "propose.json")))!;
        var after = answer["features"]![0]!["after"]!.GetValue<string>();
        answer["intents"]![0]!["sentenceBefore"] = "";
        answer["intents"]![0]!["sentenceAfter"] = after[..after.IndexOf(',', StringComparison.Ordinal)];
        File.WriteAllText(Text(n.Body, "answer"), answer.ToJsonString());
        Assert.Equal(1, Node(a, "propose", Path.Combine(a, "prose.md"), "--as", "ana").Code);
        // .NET approves what TypeScript extracted with a sentence: TypeScript sees the same hash.
        await DotNet(a, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
        Assert.True((await DotNet(a, "review", "P-shipping-fee", "--as", "ana", "approve-all")).Body["proposal"]!["approved"]!.GetValue<bool>());
        Same("status of a proposal with sentences", Node(a, "status", "P-shipping-fee").Body, (await DotNet(a, "status", "P-shipping-fee")).Body);
        Assert.Equal("approved", Text(Node(a, "status", "P-shipping-fee").Body["proposal"]!.AsObject(), "status"));

        var b = Workspace();
        File.Copy(Path.Combine(a, ".lastro.yaml"), Path.Combine(b, ".lastro.yaml"), true);
        foreach (var f in new[] { ".lastro", "docs" }.Where(d => Directory.Exists(Path.Combine(a, d))).SelectMany(d => Directory.GetFiles(Path.Combine(a, d), "*", SearchOption.AllDirectories)))
        {
            var to = Path.Combine(b, Path.GetRelativePath(a, f));
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            File.Copy(f, to, true);
        }
        string Esc(string s) => JsonValue.Create(s)!.ToJsonString()[1..^1];
        var files = new[] { Path.Combine(".lastro", "proposals", "P-shipping-fee.demonstrations.json"), Path.Combine(".lastro", "demonstrations", "setup.json") };
        var answers = new List<string>();
        async Task<(int Code, JsonObject Body)> Both(string? reply, params string[] args)
        {
            var ts = Node(a, ["demonstrate", "P-shipping-fee", .. args]);
            var net = await DotNet(b, ["demonstrate", "P-shipping-fee", .. args]);
            Assert.Equal(ts.Code, net.Code);
            Same($"demonstrate {string.Join(" ", args)}", JsonNode.Parse(ts.Body.ToJsonString().Replace(Esc(a), Esc(b), StringComparison.Ordinal)), net.Body);
            foreach (var f in files)
                Assert.Equal(File.Exists(Path.Combine(a, f)) ? File.ReadAllText(Path.Combine(a, f)) : null, File.Exists(Path.Combine(b, f)) ? File.ReadAllText(Path.Combine(b, f)) : null);
            if (ts.Code == 3)
            {
                Assert.Equal(File.ReadAllText(Text(ts.Body, "request")).Replace(Esc(a), Esc(b), StringComparison.Ordinal), File.ReadAllText(Text(net.Body, "request")));
                answers = [Text(ts.Body, "answer"), Text(net.Body, "answer")];
                if (reply is not null) Reply(reply);
            }
            return net;
        }
        void Reply(string reply) => answers.ForEach(f => File.WriteAllText(f, reply));

        Assert.Equal(3, (await Both(DemoAnswer(CodeTool + """,{"id":"app","name":"The app","status":"missing","note":"no browser"}""",
            Demo("I-01", "built"), Demo("P-shipping-fee.I-02", "built", ".lastro\\demonstrations\\P-shipping-fee\\fee.png"), Demo("P-shipping-fee.I-03", "built"), Demo("P-shipping-fee.I-04", "failed")))).Code);
        Assert.Equal("needs-setup", Text((await Both(null)).Body, "status"));
        Same("status next to a demonstrations file", Node(a, "status").Body, (await DotNet(b, "status")).Body);
        Assert.Equal(3, (await Both(DemoAnswer("", Demo("P-shipping-fee.I-04", "built", "docs/fee.png")), "--intents", "I-04")).Code);
        Assert.Contains("is not under", Text((await Both(null, "--intents", "I-04")).Body, "error"));
        Assert.Equal("skipped", Text((await Both(null, "--skip", "I-04")).Body, "status"));
        Reply(DemoAnswer("", Demo("P-shipping-fee.I-04", "built", ".lastro/demonstrations/P-shipping-fee/x.txt")));
        Assert.Equal(0, (await Both(null, "--intents", "I-04")).Code);
        var global = JsonNode.Parse(Demo("", "built", ".lastro/demonstrations/P-shipping-fee/flow.mmd"))!.AsObject();
        global["kind"] = "flowchart";
        Assert.Equal(3, (await Both(DemoAnswer("", JsJson.Stringify(global)))).Code);
        Assert.Equal("demonstrated", Text((await Both(null)).Body, "status"));
        Assert.Equal(3, (await Both(DemoAnswer("""{"id":"app","name":"The app","status":"ready","note":"started"}""", Demo("P-shipping-fee.I-01", "built")), "--intents", "I-01", "--setup")).Code);
        var last = await Both(null, "--intents", "I-01", "--setup");
        Assert.Equal(0, last.Code);
        Assert.True(last.Body["demonstrations"]!.AsArray().First(d => d!["intent"] is null)!["stale"]!.GetValue<bool>());
    }

    /// <summary>P-025: the .NET CLI amends an intent's kinds (D1), and both CLIs hand the agent the same kinds, required
    /// demonstrations and guides, read from the folder .lastro.yaml names.</summary>
    [SkippableFact]
    public async Task BothClisHandOverKindsAndGuides()
    {
        Require(TsBuilt, TsMissing);
        var a = Workspace();
        Assert.Equal(0, Node(a, "init", "--model", Path.Combine(a, "model.json")).Code);
        var n = Node(a, "propose", Path.Combine(a, "prose.md"), "--as", "ana");
        var answer = JsonNode.Parse(File.ReadAllText(Path.Combine(Example, "answers", "propose.json")))!;
        foreach (var i in answer["intents"]!.AsArray()) i!["kinds"] = new JsonArray("logic");
        File.WriteAllText(Text(n.Body, "answer"), answer.ToJsonString());
        Assert.Equal(1, Node(a, "propose", Path.Combine(a, "prose.md"), "--as", "ana").Code);
        await DotNet(a, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1");
        var desc = JsonNode.Parse(File.ReadAllText(Path.Combine(a, ".lastro", "proposals", "P-shipping-fee.json")))!["intents"]![0]!["description"]!.GetValue<string>();
        Assert.NotEqual(0, (await DotNet(a, "review", "P-shipping-fee", "--as", "ana", "amend", "I-01", desc, "--kinds", "ui,pixels")).Code);
        await DotNet(a, "review", "P-shipping-fee", "--as", "ana", "amend", "I-01", desc, "--kinds", "logic,ui");
        var uc = JsonNode.Parse(File.ReadAllText(Path.Combine(a, ".lastro", "proposals", "P-shipping-fee.json")))!["features"]![0]!;
        await DotNet(a, "review", "P-shipping-fee", "--as", "ana", "rewrite", uc["feature"]!.GetValue<string>(), uc["after"]!.GetValue<string>());
        Assert.True((await DotNet(a, "review", "P-shipping-fee", "--as", "ana", "approve-all")).Body["proposal"]!["approved"]!.GetValue<bool>());
        var saved = JsonNode.Parse(File.ReadAllText(Path.Combine(a, ".lastro", "proposals", "P-shipping-fee.json")))!;
        Assert.Equal("""["ui","logic"]""", saved["intents"]![0]!["kinds"]!.ToJsonString());
        Assert.Equal("approved", Text(Node(a, "status", "P-shipping-fee").Body["proposal"]!.AsObject(), "status"));
        File.AppendAllText(Path.Combine(a, ".lastro.yaml"), "demonstrations:\n  guides: guides\n");
        Directory.CreateDirectory(Path.Combine(a, "guides"));
        File.WriteAllText(Path.Combine(a, "guides", "D-examples.md"), "# Examples\nA table of inputs.");
        var b = Workspace();
        foreach (var f in Directory.GetFiles(a, "*", SearchOption.AllDirectories).Where(f => f.Contains(".lastro") || f.Contains("guides") || f.Contains("docs")))
        {
            var to = Path.Combine(b, Path.GetRelativePath(a, f));
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            File.Copy(f, to, true);
        }
        string Esc(string s) => JsonValue.Create(s)!.ToJsonString()[1..^1];
        var ts = Node(a, "demonstrate", "P-shipping-fee", "--setup");
        var net = await DotNet(b, "demonstrate", "P-shipping-fee", "--setup");
        Assert.Equal(3, ts.Code);
        Assert.Equal(3, net.Code);
        var request = File.ReadAllText(Text(net.Body, "request"));
        Assert.Equal(File.ReadAllText(Text(ts.Body, "request")).Replace(Esc(a), Esc(b), StringComparison.Ordinal), request);
        Assert.Contains("guides/D-screenshot.md", request, StringComparison.Ordinal);
        Assert.Contains("# Examples", request, StringComparison.Ordinal);
        // Every intent answered with examples, but no screenshot for I-01, whose kinds now include ui: refused.
        File.WriteAllText(Text(net.Body, "answer"), DemoAnswer(CodeTool, Demo("P-shipping-fee.I-01", "built"), Demo("P-shipping-fee.I-02", "built"), Demo("P-shipping-fee.I-03", "built"), Demo("P-shipping-fee.I-04", "built")));
        Assert.Contains("P-shipping-fee.I-01: no screenshot demonstration, which its kinds require", Text((await DotNet(b, "demonstrate", "P-shipping-fee", "--setup")).Body, "error"), StringComparison.Ordinal);
    }

    private static JsonObject With(JsonObject head, JsonObject tail)
    {
        foreach (var (k, v) in tail) head[k] = v?.DeepClone();
        return head;
    }
}
