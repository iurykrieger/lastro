using System.Text.Json.Nodes;
using Xunit;
using static Lastro.Tests.Support;

namespace Lastro.Tests;

public class CoreTests
{
    [Fact]
    public void Sha256MatchesTheStandardVectors()
    {
        Assert.Equal("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", Canonical.Sha256Hex("abc"));
        Assert.Equal("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", Canonical.Sha256Hex(""));
    }

    [Fact]
    public void JsJsonFormatsLikeJavaScript()
    {
        Assert.Equal("200", JsJson.Number(200));
        Assert.Equal("0.001", JsJson.Number(0.001));
        Assert.Equal("0.014084507042253521", JsJson.Number(3.0 / 213));
        Assert.Equal("1e-7", JsJson.Number(1e-7));
        Assert.Equal("1e+21", JsJson.Number(1e21));
        Assert.Equal("-5", JsJson.Number(-5));
        Assert.Equal("\"a\\\"b\\n\\u0001é\"", JsJson.Quote("a\"b\n\u0001é"));
        Assert.Equal("{\"a\":1,\"b\":[true,\"x\"]}", JsJson.Canonical(JsonNode.Parse("{\"b\":[true,\"x\"],\"a\":1,\"c\":null}")));
    }

    [Fact]
    public void QuotesMustAnchorToTheProse()
    {
        Assert.Throws<ArtifactException>(() => Artifacts.Create("only the right password", [new("x", IntentKind.Behavior, Provability.Formal, "something not in the prose")]));
        var a = LoginExample.Extract();
        var i1 = a.Intents[0];
        Assert.Equal(i1.Source.Quote, a.Prose[i1.Source.Start..i1.Source.End]);
    }

    [Fact]
    public void ApproveRequiresEveryIntentReviewedAndEveryDecisionAnswered()
    {
        Assert.Throws<ArtifactException>(() => Artifacts.Approve(LoginExample.Extract()));
        var e = Assert.Throws<ArtifactException>(() => Artifacts.Approve(Artifacts.Review(LoginExample.Extract()).ApproveAll().Done()));
        Assert.Contains(e.Problems, p => p.StartsWith("D1 unanswered", StringComparison.Ordinal));
        var f = Reviewed();
        Assert.StartsWith("sha256:", f.Hash);
        Assert.True(Artifacts.IsApproved(f));
        var tampered = LastroJson.Clone(f);
        tampered.Intents[0].Statement = "something else";
        Assert.False(Artifacts.IsApproved(tampered));
    }

    [Fact]
    public async Task TheCorrectLoginIsProvedAndBeyondProofIntentsAreReported()
    {
        var a = Reviewed();
        var plan = LoginExample.Derive(a);
        Assert.Empty(Plans.Validate(a, plan));
        var report = await Engine.VerifyAsync(a, plan, new VerifyOptions { Subject = LoginExample.Subject() });
        Assert.True(report.Ok);
        Assert.All(report.Clauses, c => Assert.Equal((ClauseVerdict.Proved, CheckMethod.Exhaustive), (c.Verdict, c.Method)));
        Assert.Equal(2, report.Summary[IntentVerdict.BeyondProof]);
        Assert.Equal(IntentVerdict.ProvedUnderAssumptions, report.Intents.First(i => i.IntentId == "I1").Verdict);
        Assert.All(report.Scenarios, s => Assert.Equal(ScenarioStatus.Passed, s.Status));
    }

    [Fact]
    public async Task EveryPlantedBugIsRejectedWithACounterexample()
    {
        var a = Reviewed();
        var plan = LoginExample.Derive(a);
        foreach (var bug in LoginExample.Bugs)
        {
            var report = await Engine.VerifyAsync(a, plan, new VerifyOptions { Subject = LoginExample.Subject(bug) });
            Assert.False(report.Ok, bug);
            var failed = report.Clauses.Where(c => c.Verdict == ClauseVerdict.Violated).ToList();
            Assert.NotEmpty(failed);
            Assert.All(failed, c => Assert.NotNull(c.Counterexample));
        }
    }

    [Fact]
    public async Task OneWaySpecLetsRefuseEveryonePassFormallyButVacuityExposesIt()
    {
        var oneWay = Reviewed(d1: 1);
        var r1 = await Engine.VerifyAsync(oneWay, LoginExample.Derive(oneWay), new VerifyOptions { Subject = LoginExample.Subject("refuse-everyone") });
        Assert.DoesNotContain(r1.Clauses, c => c.Verdict == ClauseVerdict.Violated);
        Assert.Contains(r1.Clauses, c => c.Verdict == ClauseVerdict.Vacuous);
        Assert.False(r1.Ok);
        var bothWays = Reviewed(d1: 0);
        var r2 = await Engine.VerifyAsync(bothWays, LoginExample.Derive(bothWays), new VerifyOptions { Subject = LoginExample.Subject("refuse-everyone") });
        Assert.Contains(r2.Clauses, c => c.Verdict == ClauseVerdict.Violated);
    }

    [Fact]
    public async Task AnIntentTheAiMisreadAndNobodyFixedShowsUpAsViolated()
    {
        var a = Reviewed(fixI5: false);
        var report = await Engine.VerifyAsync(a, LoginExample.Derive(a), new VerifyOptions { Subject = LoginExample.Subject() });
        Assert.Equal(IntentVerdict.Violated, report.Intents.First(i => i.IntentId == "I5").Verdict);
    }

    [Fact]
    public void RejectedIntentsCannotBeBuiltAndThePlanIsBoundToTheArtifactHash()
    {
        var a = Artifacts.Approve(Artifacts.Review(LoginExample.Extract()).ApproveAll().Reject("I5", "out of scope").Answer("D1", 0).Answer("D2", 0).Done());
        var plan = LoginExample.Derive(Reviewed());
        Assert.Throws<PlanException>(() => Plans.Validate(a, plan));
        Assert.Empty(Plans.Validate(a, LoginExample.Derive(a)));
    }

    private static (IntentArtifact A, ProofPlan Plan) TinyPlan(List<Clause> clauses, Dictionary<string, Domain>? inputs = null)
    {
        var a = Artifacts.Approve(Artifacts.Review(Artifacts.Create("x doubles", [new("y = 2x", IntentKind.Behavior, Provability.Formal, "x doubles")])).ApproveAll().Done());
        return (a, new ProofPlan
        {
            ArtifactHash = a.Hash!,
            Model = new Model { Name = "double", Inputs = inputs ?? new() { ["x"] = D.Int(0, 9) }, Outputs = new() { ["y"] = D.Int(-1000, 10_000_000) } },
            Clauses = clauses,
        });
    }

    private static Env Double(Env i) => new() { ["y"] = 2 * i["x"].AsNumber };

    [Fact]
    public async Task WeakAndVacuousClausesAreFlagged()
    {
        var (a, plan) = TinyPlan([
            new() { Id = "C1", IntentIds = ["I1"], Description = "tautology", Ensures = L.Or(L.Ge(L.Out("y"), 0), L.Lt(L.Out("y"), 0)) },
            new() { Id = "C2", IntentIds = ["I1"], Description = "never applies", Requires = L.Gt(L.In("x"), 100), Ensures = L.Eq(L.Out("y"), 0) },
            new() { Id = "C3", IntentIds = ["I1"], Description = "y = 2x", Ensures = L.Eq(L.Out("y"), L.Mul(L.C(2), L.In("x"))) },
        ]);
        var r = await Engine.VerifyAsync(a, plan, new VerifyOptions { Subject = Subjects.From(Double) });
        Assert.Equal(ClauseVerdict.Weak, r.Clauses[0].Verdict);
        Assert.Equal(ClauseVerdict.Vacuous, r.Clauses[1].Verdict);
        Assert.Equal(ClauseVerdict.Proved, r.Clauses[2].Verdict);
    }

    [Fact]
    public async Task LargeDomainsFallBackToSeededSamplingWithAQuantifiedBound()
    {
        var (a, plan) = TinyPlan([new() { Id = "C1", IntentIds = ["I1"], Description = "y = 2x", Ensures = L.Eq(L.Out("y"), L.Mul(L.C(2), L.In("x"))) }], new() { ["x"] = D.Int(0, 1_000_000) });
        var r = await Engine.VerifyAsync(a, plan, new VerifyOptions { Subject = Subjects.From(Double), Samples = 3000 });
        Assert.Equal(ClauseVerdict.Evidenced, r.Clauses[0].Verdict);
        Assert.Equal(0.001, r.Clauses[0].FailureRateUpperBound95);
        var again = await Engine.VerifyAsync(a, plan, new VerifyOptions { Subject = Subjects.From(Double), Samples = 3000 });
        Assert.Equal(Canonical.HashOf(r.Clauses), Canonical.HashOf(again.Clauses));
    }

    [Fact]
    public async Task AProductionTraceCanContradictAModelProof()
    {
        var a = Reviewed();
        var plan = LoginExample.Derive(a);
        var report = await Engine.VerifyAsync(a, plan, new VerifyOptions
        {
            Subject = LoginExample.Subject(),
            Traces = [new Trace { Ref = "req-123", Input = new() { ["sends"] = "email", ["accountFound"] = true, ["password"] = "wrong", ["infra"] = "ok" }, Output = new() { ["status"] = 200, ["token"] = true, ["role"] = "customer" } }],
        });
        var c = report.Clauses.First(x => x.TraceViolation is not null);
        Assert.Contains("trusted piece", c.Note);
    }

    [Fact]
    public void ContradictoryClausesComeBackAsADecisionCard()
    {
        var (_, plan) = TinyPlan([
            new() { Id = "C1", IntentIds = ["I1"], Description = "y is 1 when x=3", Requires = L.Eq(L.In("x"), 3), Ensures = L.Eq(L.Out("y"), 1) },
            new() { Id = "C2", IntentIds = ["I1"], Description = "y is 2 when x=3", Requires = L.Eq(L.In("x"), 3), Ensures = L.Eq(L.Out("y"), 2) },
        ]);
        plan.Model.Outputs = new() { ["y"] = D.Int(0, 5) };
        var cards = Engine.CheckConsistency(plan);
        Assert.Single(cards);
        Assert.Equal(["Relax C1", "Relax C2"], cards[0].Options.Select(o => o.Label));
        Assert.Equal("Clauses C1,C2 cannot all hold for input {\"x\":3}. Which one should give way?", cards[0].Question);
    }

    [Fact]
    public void AClauseWithNoIfPartAppliesToEveryInputInTheConsistencyCheck()
    {
        var (_, plan) = TinyPlan([
            new() { Id = "C1", IntentIds = ["I1"], Description = "y is always 1", Ensures = L.Eq(L.Out("y"), 1) },
            new() { Id = "C2", IntentIds = ["I1"], Description = "y is 2 when x=3", Requires = L.Eq(L.In("x"), 3), Ensures = L.Eq(L.Out("y"), 2) },
        ]);
        plan.Model.Outputs = new() { ["y"] = D.Int(0, 5) };
        var cards = Engine.CheckConsistency(plan);
        Assert.Single(cards);
        Assert.StartsWith("Clauses C1,C2 cannot all hold for input {\"x\":3}", cards[0].Question);
    }

    [Fact]
    public void ExplainRunClassifiesEachClauseForASingleRun()
    {
        var plan = LoginExample.Derive(Reviewed());
        var input = new Env { ["sends"] = "email", ["accountFound"] = true, ["password"] = "right", ["infra"] = "ok" };
        var ex = Engine.ExplainRun(plan, input, LoginExample.Decide(input));
        Assert.DoesNotContain(ex, e => e.Status == ClauseStatus.Fails);
        Assert.Contains(ex, e => e.Status == ClauseStatus.Holds);
        Assert.Contains(ex, e => e.Status == ClauseStatus.IfPartFalse);
    }

    [Fact]
    public void LslValidationRejectsUnknownVariablesAndSmtLibExportIsWellFormed()
    {
        Assert.NotEmpty(Lsl.Validate(L.Eq(L.In("nope"), 1), LoginExample.Model));
        Assert.Empty(Lsl.Validate(L.Eq(L.In("sends"), "email"), LoginExample.Model));
        Assert.NotEmpty(Lsl.Validate(JsonNode.Parse("{\"op\":\"pow\",\"args\":[]}"), LoginExample.Model));
        var plan = LoginExample.Derive(Reviewed());
        var smt = Lsl.ToSmtLib(plan.Model, plan.Clauses[0]);
        Assert.Contains("(assert (not ", smt);
        Assert.Contains("(check-sat)", smt);
        Assert.Equal(smt.Count(c => c == '('), smt.Count(c => c == ')'));
        Assert.Equal("in.sends = \"neither\" ⇒ (out.status = 400) ∧ ¬out.token ∧ (out.role = \"none\")", Lsl.Formal(plan.Clauses[0].Requires, plan.Clauses[0].Ensures, " ⇒ "));
    }

    [Fact]
    public void LslRoundTripsThroughJson()
    {
        var e = L.And(L.OneOf(L.In("sends"), "email", "both"), L.Call("named"), L.Ge(L.Out("n"), -3.5));
        var json = LastroJson.Serialize(e);
        Assert.Equal("{\"op\":\"and\",\"args\":[{\"op\":\"in\",\"args\":[{\"var\":\"in.sends\"},{\"const\":\"email\"},{\"const\":\"both\"}]},{\"call\":\"named\",\"args\":[]},{\"op\":\"ge\",\"args\":[{\"var\":\"out.n\"},{\"const\":-3.5}]}]}", json);
        Assert.Equal(json, LastroJson.Serialize(Lsl.Parse(json)));
    }

    /// <summary>P-011: the same extraction keeps the review, and an approved intent whose text changed comes back with
    /// the approved wording as Previous, cleared by the next review. P-026: ids are the type prefix and the slug.</summary>
    [Fact]
    public void CarriedReviewMatchesBySlugAndKeepsThePreviousWording()
    {
        var shipping = Path.Combine(RepoRoot, "apps", "docs", "examples", "shipping");
        var answer = JsonNode.Parse(File.ReadAllText(Path.Combine(shipping, "answers", "propose.json")))!;
        var input = new ProposeInput("P-001", File.ReadAllText(Path.Combine(shipping, "prose.md")), "ana", [], new ProposalPolicy());
        var reviewed = Proposals.Review(Proposals.FromExtraction(input, answer), "ana").ApproveAll().Done();

        var same = Proposals.CarryReview(reviewed, Proposals.FromExtraction(input, answer));
        Assert.Equal("F-charge-shipping", same.Features[0].Feature);
        Assert.All(same.Intents, i => { Assert.Equal("approved", i.Status); Assert.Null(i.Previous); });
        var bySlug = Proposals.FromExtraction(input with { Id = "" }, answer);
        Assert.Equal("P-shipping-fee", bySlug.Id);
        Assert.Equal("P-shipping-fee.I-01", bySlug.Intents[0].Id);

        var edited = answer.DeepClone();
        var old = edited["intents"]![0]!["description"]!.GetValue<string>();
        edited["intents"]![0]!["description"] = old + " Always.";
        var back = Proposals.CarryReview(reviewed, Proposals.FromExtraction(input, edited));
        Assert.Equal("proposed", back.Intents[0].Status);
        Assert.Equal(old, back.Intents[0].Previous!.Description);
        Assert.Equal(reviewed.Features[0].Slug, back.Intents[0].Previous!.Feature);
        Assert.Equal(["ana"], back.Intents[0].Previous!.Approvals);
        Assert.Null(back.Intents[1].Previous);
        Assert.Null(Proposals.Review(back, "ana").Approve(back.Intents[0].Id).Done().Intents[0].Previous);

        Assert.StartsWith(LlmPrompts.ReviewedIntentsRule, Proposals.ProposeUserPrompt("x", [], reviewed));
        Assert.Equal(Proposals.ProposeUserPrompt("x", []), Proposals.ProposeUserPrompt("x", [], null));
    }

    /// <summary>P-024 (D5): each intent records its feature's sentence before and after, verbatim, under the proposal's hash.</summary>
    [Fact]
    public void IntentsRecordTheirSentenceUnderTheHash()
    {
        const string before = "Orders of 100 or more and members ship free; every other order pays 15.";
        const string after = "Orders of 150 or more and members ship free; every other order pays 15.";
        List<Feature> features = [new() { Id = "F-001", Slug = "charge-shipping", Name = "Charge shipping", Description = before, History = ["P-001"] }];
        var input = new ProposeInput("P-002", "Orders of 150 or more ship free.", "ana", features, new ProposalPolicy());
        JsonNode Out(JsonObject extra)
        {
            var intent = new JsonObject
            {
                ["slug"] = "x", ["name"] = "x", ["description"] = "x", ["change"] = "modify", ["feature"] = "charge-shipping", ["provability"] = "formal",
                ["beyondProofReason"] = "none", ["quote"] = "Orders of 150 or more ship free.", ["replaces"] = new JsonArray(),
            };
            foreach (var (k, v) in extra) intent[k] = v?.DeepClone();
            return new JsonObject
            {
                ["name"] = "n", ["slug"] = "n", ["description"] = "", ["intents"] = new JsonArray(intent),
                ["features"] = new JsonArray(new JsonObject { ["slug"] = "charge-shipping", ["change"] = "modify", ["name"] = "Charge shipping", ["after"] = after }),
                ["decisions"] = new JsonArray(), ["notPromised"] = new JsonArray(),
            };
        }
        JsonObject Sentence(string b, string a) => new() { ["sentenceBefore"] = b, ["sentenceAfter"] = a };
        var p = Proposals.FromExtraction(input, Out(Sentence(before, after)));
        Assert.Equal((before, after), (p.Intents[0].Sentence!.Before, p.Intents[0].Sentence!.After));
        var older = Proposals.FromExtraction(input, Out([]));
        Assert.Null(older.Intents[0].Sentence); // an answer without sentences reads as before
        string? Approved(Proposal x) => Proposals.Approve(Proposals.Review(x, "ana").ApproveAll().Done(), features).Hash;
        Assert.NotEqual(Approved(p), Approved(older)); // the hash covers the sentences
        string Problems(JsonObject extra)
        {
            try
            {
                Proposals.FromExtraction(input, Out(extra));
                return "";
            }
            catch (ProposalException e)
            {
                return string.Join(",", e.Problems);
            }
        }
        Assert.Contains("sentenceBefore is not in F-001's description", Problems(Sentence("Members pay double.", after)));
        Assert.Contains("sentenceAfter is not in F-001's after", Problems(Sentence("", "Gold ships free.")));
        Assert.Contains("both empty", Problems(Sentence("", "")));
    }

    /// <summary>P-009: the views fixture the TS SDK writes and checks: same kept views, same warnings, same hash;
    /// and changed views send an approved intent back to review with the approved views as Previous.</summary>
    [Fact]
    public void ViewsMatchTheSharedFixture()
    {
        var fx = JsonNode.Parse(File.ReadAllText(Path.Combine(RepoRoot, "sdks", "typescript", "test", "views.fixture.json")))!;
        var models = LastroJson.FromNode<Dictionary<string, Model>>(fx["models"]);
        var (views, warnings) = Views.CheckAll("P-001.I-01", fx["views"], models);
        Assert.Equal(fx["expected"]!["warnings"]!.AsArray().Select(w => w!.GetValue<string>()), warnings);
        Assert.Equal(JsJson.Canonical(fx["expected"]!["views"]), JsJson.Canonical(LastroJson.ToNode(views)));
        Assert.Equal(fx["expected"]!["hash"]!.GetValue<string>(), Canonical.HashOf(views));

        var shipping = Path.Combine(RepoRoot, "apps", "docs", "examples", "shipping");
        var answer = JsonNode.Parse(File.ReadAllText(Path.Combine(shipping, "answers", "propose.json")))!;
        answer["intents"]![0]!["views"] = new JsonArray(fx["views"]![0]!.DeepClone());
        var input = new ProposeInput("P-001", File.ReadAllText(Path.Combine(shipping, "prose.md")), "ana", [], new ProposalPolicy(), Models: models);
        var reviewed = Proposals.Review(Proposals.FromExtraction(input, answer), "ana").ApproveAll().Done();
        Assert.Single(reviewed.Intents[0].Views!);
        Assert.Equal("approved", Proposals.CarryReview(reviewed, Proposals.FromExtraction(input, answer)).Intents[0].Status);
        answer["intents"]![0]!["views"] = new JsonArray(fx["views"]![1]!.DeepClone());
        var back = Proposals.CarryReview(reviewed, Proposals.FromExtraction(input, answer));
        Assert.Equal("proposed", back.Intents[0].Status);
        Assert.Equal("table", back.Intents[0].Previous!.Views![0].Kind);
        Assert.Contains("<models>", Proposals.ProposeUserPrompt("x", [], null, models));
    }

    /// <summary>P-017: the stages fixture the TS SDK writes and checks: same stage, same line, same stage records,
    /// and the status itself unchanged.</summary>
    [Fact]
    public void StagesMatchTheSharedFixture()
    {
        var fx = JsonNode.Parse(File.ReadAllText(Path.Combine(RepoRoot, "sdks", "typescript", "test", "stages.fixture.json")))!;
        var cases = fx["cases"]!.AsArray().Select(c => (Name: c!["name"]!.GetValue<string>(), Proposal: LastroJson.FromNode<Proposal>(c["proposal"]), Stage: LastroJson.FromNode<ProposalStage>(c["stage"]), Line: c["line"]!.GetValue<string>())).ToList();
        foreach (var c in cases)
        {
            var status = c.Proposal.Status;
            Assert.Equal(c.Stage, ProposalStages.Of(c.Proposal));
            Assert.Equal(status, c.Proposal.Status);
            Assert.Equal(c.Line, ProposalStages.Line(c.Stage));
        }
        foreach (var s in fx["steps"]!.AsArray())
        {
            var before = s!["before"]!.GetValue<int>();
            var record = ProposalStages.RecordOf(before < 0 ? null : cases[before].Proposal, cases[s["after"]!.GetValue<int>()].Proposal, "T");
            Assert.Equal(JsJson.Canonical(s["record"]), JsJson.Canonical(record is null ? null : LastroJson.ToNode(record)));
        }
    }

    [Fact]
    public void CarryReviewKeepsVerdictsForUnchangedIntentsAndReappliesAmendments()
    {
        var before = ReviewedLogin();
        var fresh = LoginExample.Extract();
        var next = Artifacts.CarryReview(before, fresh);
        Assert.All(next.Intents, i => Assert.NotEqual(IntentStatus.Proposed, i.Status));
        var i5 = next.Intents.First(i => i.Id == "I5");
        Assert.Equal(IntentStatus.Amended, i5.Status);
        Assert.Equal(LoginExample.FixedI5, i5.Statement);
        Assert.Equal([0, 0], next.Decisions.Select(d => d.Chosen ?? -1));

        fresh.Intents[6].Statement = "A database failure gets 503 and no token.";
        var changed = Artifacts.CarryReview(before, fresh);
        Assert.Equal(["I7"], changed.Intents.Where(i => i.Status == IntentStatus.Proposed).Select(i => i.Id));
    }

    private static JsonObject DeriveAnswer(ProofPlan plan) => new()
    {
        ["clauses"] = new JsonArray(plan.Clauses.Select(c => (JsonNode)new JsonObject
        {
            ["id"] = c.Id,
            ["intentIds"] = LastroJson.ToNode(c.IntentIds),
            ["description"] = c.Description,
            ["requires"] = c.Requires is null ? "" : LastroJson.Serialize(c.Requires),
            ["ensures"] = LastroJson.Serialize(c.Ensures),
            ["assumes"] = LastroJson.ToNode(c.Assumes ?? []),
        }).ToArray()),
        ["assumptions"] = LastroJson.ToNode(plan.Assumptions),
        ["scenarios"] = new JsonArray(plan.Scenarios.Select(s => (JsonNode)new JsonObject
        {
            ["id"] = s.Id,
            ["intentIds"] = LastroJson.ToNode(s.IntentIds),
            ["given"] = s.Given,
            ["when"] = s.When,
            ["then"] = s.Then,
            ["inputJson"] = LastroJson.Serialize(s.Input),
            ["expect"] = LastroJson.Serialize(s.Expect),
        }).ToArray()),
        ["beyondProof"] = LastroJson.ToNode(plan.BeyondProof),
    };

    internal static JsonObject ExtractAnswer(IntentArtifact ex) => new()
    {
        ["intents"] = new JsonArray(ex.Intents.Select(i => (JsonNode)new JsonObject
        {
            ["statement"] = i.Statement,
            ["kind"] = Wire.Of(i.Kind),
            ["provability"] = Wire.Of(i.Provability),
            ["beyondProofReason"] = i.BeyondProofReason is { } r ? Wire.Of(r) : "none",
            ["quote"] = i.Source.Quote,
        }).ToArray()),
        ["decisions"] = new JsonArray(ex.Decisions.Select(d => (JsonNode)new JsonObject
        {
            ["intentIndexes"] = new JsonArray(d.IntentIds.Select(x => (JsonNode)JsonValue.Create(int.Parse(x[1..]) - 1)).ToArray()),
            ["question"] = d.Question,
            ["options"] = LastroJson.ToNode(d.Options),
            ["recommended"] = d.Recommended,
        }).ToArray()),
        ["notPromised"] = LastroJson.ToNode(ex.NotPromised),
    };

    internal static JsonObject DeriveAnswerFor(IntentArtifact approved) => DeriveAnswer(LoginExample.Derive(approved));

    [Fact]
    public async Task LlmStepsTurnJsonAnswersIntoCheckedLastroObjects()
    {
        var approved = Artifacts.Approve(ReviewedLogin());
        var answers = new Dictionary<string, JsonNode?>
        {
            ["extract"] = JsonNode.Parse("""{"intents":[{"statement":"Only the right password gets a token.","kind":"invariant","provability":"formal","beyondProofReason":"none","quote":"only the right password gets a token"}],"decisions":[],"notPromised":[]}"""),
            ["derive"] = DeriveAnswerFor(approved),
        };
        AskJson ask = (req, _) => Task.FromResult(answers[req.Step]?.DeepClone());

        var extracted = await new LlmIntentExtractor(ask).ExtractAsync(approved.Prose);
        Assert.Equal("only the right password gets a token", extracted.Intents[0].Source.Quote);

        var plan = await new LlmProofDeriver(ask).DeriveAsync(approved, LoginExample.Model);
        Plans.Validate(approved, plan);
        Assert.Equal(Canonical.HashOf(LoginExample.Derive(approved)), Canonical.HashOf(plan));
        var report = await Engine.VerifyAsync(approved, plan, new VerifyOptions { Subject = LoginExample.Subject() });
        Assert.True(report.Ok);

        // A derivation that references a variable outside the model is refused.
        answers["derive"]!["clauses"]![0]!["ensures"] = "{\"var\":\"out.cookie\"}";
        var e = await Assert.ThrowsAsync<PlanException>(() => new LlmProofDeriver(ask).DeriveAsync(approved, LoginExample.Model));
        Assert.Contains("cookie", e.Message);
    }

    private static LastroClient LoginPipeline(int requiredApprovals = 1) => new(new LastroOptions
    {
        Model = LoginExample.Model,
        Extractor = new StaticExtractor(LoginExample.Extract),
        Deriver = new StaticDeriver((a, _) => LoginExample.Derive(a)),
        RequiredApprovals = requiredApprovals,
    });

    [Fact]
    public async Task PipelineNeedsOneApprovalByDefault()
    {
        var lastro = LoginPipeline();
        var a = lastro.Review(await lastro.PlanAsync(LoginExample.Prose), "ana").ApproveAll().Amend("I5", LoginExample.FixedI5).Answer("D1", 0).Answer("D2", 0).Done();
        Assert.Empty(lastro.Pending(a));
    }

    [Fact]
    public async Task APolicyOfTwoApprovalsNeedsTwoDistinctReviewers()
    {
        var lastro = LoginPipeline(2);
        var a = await lastro.PlanAsync(LoginExample.Prose);
        Assert.Equal(2, a.Policy!.RequiredApprovals);
        a = lastro.Review(a, "ana").ApproveAll().Amend("I5", LoginExample.FixedI5).Answer("D1", 0).Answer("D2", 0).Done();
        Assert.Contains(lastro.Pending(a), p => p.Contains("I1 needs 1 more approval"));
        await Assert.ThrowsAsync<ArtifactException>(() => lastro.SpecAsync(a));
        // Ana's amendment reset I5: Bruno must approve the new wording too.
        a = lastro.Review(a, "ana").ApproveAll().Done();
        Assert.Contains(lastro.Pending(a), p => p.Contains("I5 needs 1 more"));
        a = lastro.Review(a, "bruno").ApproveAll().Done();
        Assert.Empty(lastro.Pending(a));
        var spec = await lastro.SpecAsync(a);
        Assert.True(spec.Ok);
        var proof = await lastro.ProveAsync(spec, LoginExample.Subject());
        Assert.True(proof.Ok);
        Assert.Empty(proof.Failures);
        Assert.Contains("login_flow", proof.Receipt);
    }

    [Fact]
    public void ContradictionsGoBackToTheTeamAsUnansweredDecisions()
    {
        var a = Artifacts.Approve(ReviewedLogin());
        var raised = Artifacts.RaiseDecisions(a, [new DecisionCard
        {
            Id = "X1", IntentIds = ["I5", "I7"], Question = "C5 and C7 cannot both hold. Which gives way?",
            Options = [new() { Label = "Relax C5" }, new() { Label = "Relax C7" }], Recommended = 0, Origin = DecisionOrigin.ConsistencyCheck,
        }]);
        Assert.Null(raised.Hash);
        Assert.Equal("D3", raised.Decisions[^1].Id);
        var e = Assert.Throws<ArtifactException>(() => Artifacts.Approve(raised));
        Assert.Contains(e.Problems, p => p.StartsWith("D3 unanswered", StringComparison.Ordinal));
    }

    [Fact]
    public void AnsweringAContradictionAddsAnIntentTheTeamMustApprove()
    {
        var raised = Artifacts.RaiseDecisions(Artifacts.Approve(ReviewedLogin()), [new DecisionCard
        {
            Id = "X1", IntentIds = ["I5", "I7"], Question = "C5 and C7 cannot both hold for both+db-fails. Which gives way?",
            Options = [new() { Label = "Relax C5", Consequence = "the database error wins" }, new() { Label = "Relax C7", Consequence = "the 400 wins" }],
            Recommended = 0, Origin = DecisionOrigin.ConsistencyCheck,
        }]);
        var answered = Artifacts.Review(raised, "ana").Answer("D3", 0).Done();
        var it = answered.Intents[^1];
        Assert.Equal("D3", it.DecisionId);
        Assert.Equal(IntentStatus.Proposed, it.Status);
        Assert.Contains("Relax C5 (the database error wins)", it.Statement);
        var e = Assert.Throws<ArtifactException>(() => Artifacts.Approve(answered));
        Assert.Contains(e.Problems, p => p.StartsWith("I10 not reviewed", StringComparison.Ordinal));
        Assert.NotNull(Artifacts.Approve(Artifacts.Review(answered, "bruno").Approve(it.Id).Done()).Hash);
    }

    [Fact]
    public async Task FailuresAreStructuredFeedbackForWhateverWritesTheCode()
    {
        var lastro = LoginPipeline();
        var spec = await lastro.SpecAsync(lastro.Review(ReviewedLogin(), "ana").ApproveAll().Done());
        var proof = await lastro.ProveAsync(spec, LoginExample.Subject("skip-password"));
        Assert.False(proof.Ok);
        var f = proof.Failures.First(x => x.Kind == FailureKind.Clause);
        Assert.Equal("wrong", f.Input["password"].AsString);
        Assert.Matches("counterexample: .*\"password\":\"wrong\"", Feedback.AgentFeedback(proof));
        Assert.Equal("Every proof passes.", Feedback.AgentFeedback(await lastro.ProveAsync(spec, LoginExample.Subject())));
    }

    [Fact]
    public async Task ArtifactsRoundTripThroughTheWireFormat()
    {
        var lastro = LoginPipeline();
        var spec = await lastro.SpecAsync(lastro.Review(ReviewedLogin(), "ana").ApproveAll().Done());
        var proof = await lastro.ProveAsync(spec, LoginExample.Subject("db-as-401"));
        var json = LastroJson.Serialize(proof);
        Assert.Contains("\"verdict\":\"proved-under-assumptions\"", json);
        Assert.Contains("\"proved-under-assumptions\":", json);
        var back = LastroJson.Deserialize<Proof>(json);
        Assert.Equal(json, LastroJson.Serialize(back));
        var specBack = LastroJson.Deserialize<Spec>(LastroJson.Serialize(spec));
        Assert.True(Artifacts.IsApproved(specBack.Artifact));
        Assert.Equal(Canonical.HashOf(spec.Plan), Canonical.HashOf(specBack.Plan));
    }

    /// <summary>P-show-feature-renames-in-review: a modify keeps the feature name unless it is renamed, and a rename is recorded.</summary>
    static FeatureChange RenameExtract(string change, string name) => RenameProposal(change, name).Features[0];

    static Proposal RenameProposal(string change, string name)
    {
        var feature = change == "add" ? "new-checkout" : "checkout";
        var answer = new JsonObject
        {
            ["name"] = "Change", ["slug"] = "change", ["description"] = "A change.", ["decisions"] = new JsonArray(), ["notPromised"] = new JsonArray(),
            ["intents"] = new JsonArray(new JsonObject { ["slug"] = "the-change", ["name"] = "The change", ["description"] = "It changes.", ["change"] = change, ["feature"] = feature,
                ["provability"] = "formal", ["beyondProofReason"] = "none", ["quote"] = "Change the checkout.", ["replaces"] = new JsonArray() }),
            ["features"] = new JsonArray(new JsonObject { ["slug"] = feature, ["change"] = change, ["name"] = name, ["after"] = change == "remove" ? "" : "What it does now." }),
        };
        var checkout = new Feature { Id = "F-checkout", Slug = "checkout", Name = "Check out", Description = "What checkout does." };
        return Proposals.FromExtraction(new ProposeInput("P-001", "Change the checkout.", "ana", [checkout], new ProposalPolicy()), answer);
    }

    [Fact]
    public void ModifyRecordsRenamedFrom()
    {
        foreach (var name in new[] { "Pay for the cart", "check out" })
        {
            var c = RenameExtract("modify", name);
            Assert.Equal((name, "Check out"), (c.Name, c.RenamedFrom));
        }
        foreach (var name in new[] { "Check out", " Check out ", "" })
        {
            var c = RenameExtract("modify", name);
            Assert.Equal("Check out", c.Name);
            Assert.Null(c.RenamedFrom);
            Assert.DoesNotContain("renamedFrom", LastroJson.Serialize(c));
        }
        Assert.Null(RenameExtract("add", "Pay for the cart").RenamedFrom);
        Assert.Null(RenameExtract("remove", "Pay for the cart").RenamedFrom);
    }

    [Fact]
    public void RewriteAfterRecordsRenamedFrom()
    {
        var p = RenameProposal("modify", "Check out");
        var renamed = Proposals.Review(p, "ana").RewriteAfter("F-checkout", "New.", "Pay for the cart").Done().Features[0];
        Assert.Equal(("Pay for the cart", "Check out"), (renamed.Name, renamed.RenamedFrom));
        var plain = Proposals.Review(p, "ana").RewriteAfter("F-checkout", "New.").Done().Features[0];
        Assert.Equal(("Check out", (string?)null), (plain.Name, plain.RenamedFrom));
        var back = Proposals.Review(p, "ana").RewriteAfter("F-checkout", "New.", "Pay for the cart").RewriteAfter("F-checkout", "Newer.", "Check out").Done().Features[0];
        Assert.Equal(("Check out", (string?)null), (back.Name, back.RenamedFrom));
    }
}
