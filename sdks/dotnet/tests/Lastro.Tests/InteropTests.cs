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
        Assert.Contains("➕ F-charge-shipping", File.ReadAllText(Path.Combine(lastro, "proposals", "P-shipping-fee.receipt.md")));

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

        // The same intents come back: every review carries over and the proposal stays approved, in both CLIs.
        Answer(n.Body, "propose.json");
        n = Node(dir, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana");
        Assert.True(n.Code == 0 && n.Body["proposal"]!["approved"]!.GetValue<bool>(), n.Body.ToJsonString());
        var again = await DotNet(dir, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana");
        Assert.True(again.Code == 0 && again.Body["proposal"]!["approved"]!.GetValue<bool>(), again.Body.ToJsonString());
        Same("status after a re-extraction that carried every review", Node(dir, "status", "P-shipping-fee").Body, (await DotNet(dir, "status", "P-shipping-fee")).Body);

        // Both ask the same derive question; TypeScript derives, .NET proves.
        n = Node(dir, "derive", "P-shipping-fee");
        Same("the derive handoff", n.Body, (await DotNet(dir, "derive", "P-shipping-fee")).Body);
        Answer(n.Body, "proofs.json");
        Assert.Equal(0, Node(dir, "derive", "P-shipping-fee").Code);
        var file = Path.Combine(lastro, "proposals", "P-shipping-fee.json");
        Assert.Equal(File.ReadAllText(file), JsJson.Stringify(LastroJson.ToNode(LastroJson.Deserialize<Proposal>(File.ReadAllText(file))), 2) + "\n");

        var receipt = Path.Combine(lastro, "proposals", "P-shipping-fee.receipt.md");
        static string NoEngines(string s) => Regex.Replace(s, " Engines agree: \\w+\\.", "");
        static JsonObject Comparable(JsonObject body)
        {
            var c = (JsonObject)body.DeepClone();
            c.Remove("enginesAgree");
            c.Remove("receipt");
            return c;
        }
        n = Node(dir, "prove", "P-shipping-fee", Path.Combine(dir, "shipping-buggy.mjs"));
        Assert.Equal(1, n.Code);
        var tsReceipt = File.ReadAllText(receipt);
        var r = await DotNet(dir, "prove", "P-shipping-fee", Assembly, "--export", "Lastro.Tests.ShippingExample.BuggyFee");
        Assert.Equal(1, r.Code);
        Same("prove (failing)", Comparable(n.Body), Comparable(r.Body));
        Assert.Equal(NoEngines(tsReceipt), NoEngines(File.ReadAllText(receipt)));
        // Both took the same after snapshots: same files, same SHA-256.
        Assert.Contains("after examples `docs/P-shipping-fee/", File.ReadAllText(receipt));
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

    private static JsonObject With(JsonObject head, JsonObject tail)
    {
        foreach (var (k, v) in tail) head[k] = v?.DeepClone();
        return head;
    }
}
