using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Lastro;

// Derivation, proving, applying, feedback and the receipt of proposal/v1 (see Proposals.cs).
public static partial class Proposals
{
    private static string Declared(IEnumerable<string> names) => names.Any() ? string.Join(", ", names) : "none";

    /// <summary>The JSON an expression field holds: the LLM writes expressions as JSON strings.</summary>
    private static (string Text, JsonNode? Node) ExprText(JsonNode? n)
    {
        if (n is JsonValue v && v.GetValueKind() == JsonValueKind.String)
        {
            var text = v.GetValue<string>();
            try { return (text, JsonNode.Parse(text)); }
            catch (JsonException) { return (text, null); }
        }
        return (n?.ToJsonString() ?? "", n);
    }

    private static bool Blank(JsonNode? n) => n is null || (n is JsonValue v && v.GetValueKind() == JsonValueKind.String && string.IsNullOrWhiteSpace(v.GetValue<string>()))
        || (n is JsonValue nv && nv.GetValueKind() == JsonValueKind.Null) || (n is JsonValue sv && sv.GetValueKind() == JsonValueKind.String && sv.GetValue<string>() == "null");

    private sealed record Raised(ProposalDecision Card, string? Breaks);

    /// <summary>The check of one derived proof (clause or scenario), parsed and validated against its model; problems are added.</summary>
    /// <summary>
    /// Checks the derive step's quotes for one proof: one per condition line, each found in <paramref name="text"/>
    /// (verbatim, or ignoring case and runs of whitespace). Returns the quotes as found in the text, or null (with
    /// problems) when they do not fit. An answer with no quotes gives null and no problem.
    /// </summary>
    public static List<string>? BecauseFromAnswer(string pid, IReadOnlyList<string>? because, ProofCheck check, string text, List<string> problems)
    {
        if (because is null || because.Count == 0) return null;
        var want = Notation.ConditionCount(check);
        if (because.Count != want)
        {
            problems.Add($"{pid}.because: needs {want} quote{(want == 1 ? "" : "s")} (one per condition), got {because.Count}");
            return null;
        }
        var output = new List<string>();
        for (var i = 0; i < because.Count; i++)
        {
            var q = because[i];
            var found = Anchor(text, q);
            if (found is null || string.IsNullOrWhiteSpace(q)) problems.Add($"{pid}.because[{i}]: \"{q}\" is not in the text it should quote");
            else output.Add(found.Quote);
        }
        return output.Count == want ? output : null;
    }

    internal static ProofCheck? CheckFromAnswer(string pid, JsonNode? d, Model model, List<string> problems, MachineModel? machine = null)
    {
        var kind = S(d?["kind"]);
        JsonNode? Json(string where, JsonNode? raw)
        {
            var (text, node) = ExprText(raw);
            if (node is null) problems.Add($"{pid}.{where}: not valid JSON: {text}");
            return node;
        }
        if (kind == "machine")
        {
            if (machine is null)
            {
                problems.Add($"{pid}: a machine proof needs a state-machine model");
                return null;
            }
            var clause = S(d?["clauseKind"]);
            if (clause is not ("invariant" or "step" or "reach"))
            {
                problems.Add($"{pid}: clauseKind must be invariant, step or reach");
                return null;
            }
            var req = clause == "step" && !Blank(d?["requires"]) && Json("requires", d?["requires"]) is { } rq ? Lsl.Parse(rq.ToJsonString()) : null;
            if (Json("ensures", d?["ensures"]) is not { } en) return null;
            var mc = new ProofCheck { Kind = "machine", Clause = clause, Requires = req, Ensures = Lsl.Parse(en.ToJsonString()) };
            var errs = Machines.ClauseProblems(machine, Machines.ClauseOf(new ProofEntry { Id = pid, Check = mc })).Select(e => $"{pid}: {e}").ToList();
            if (errs.Count > 0)
            {
                problems.AddRange(errs);
                return null;
            }
            return mc;
        }
        if (kind is "driven" or "property")
        {
            var surface = Json("surface", d?["surfaceJson"]) as JsonObject;
            if (surface is null || S(surface["kind"]) is not ("screen" or "route" or "command" or "api") || string.IsNullOrEmpty(S(surface["locator"])))
            {
                problems.Add($"{pid}.surface: needs a kind (screen, route, command or api) and a locator");
                return null;
            }
            if (kind == "driven")
            {
                var steps = Json("steps", d?["stepsJson"]) as JsonArray;
                if (steps is null || steps.Count == 0 || steps.Any(x => x?["input"] is not JsonObject || x["expect"] is not JsonObject))
                {
                    problems.Add($"{pid}.steps: a list of {{input, expect}} objects");
                    return null;
                }
                var tol = d?["tolerance"] is JsonValue tv && tv.TryGetValue<double>(out var t) ? t : 0;
                if (!(tol >= 0 && tol <= 1)) problems.Add($"{pid}.tolerance: a share between 0 and 1");
                return new ProofCheck { Kind = "driven", Surface = surface.DeepClone(), Steps = steps.DeepClone(), Tolerance = tol != 0 ? tol : null };
            }
            var actions = Json("actions", d?["actionsJson"]) as JsonArray;
            if (actions is null || actions.Count == 0) problems.Add($"{pid}.actions: a non-empty list of actions");
            var invariant = Json("ensures", d?["ensures"]);
            if (actions is null || actions.Count == 0 || invariant is null) return null;
            return new ProofCheck { Kind = "property", Surface = surface.DeepClone(), Actions = actions.DeepClone(), Invariant = Lsl.Parse(invariant.ToJsonString()) };
        }
        if (machine is not null)
        {
            problems.Add($"{pid}: a {kind} proof needs an input/output model");
            return null;
        }
        Expr? Parse(string where, JsonNode? raw)
        {
            var (text, node) = ExprText(raw);
            if (node is null)
            {
                problems.Add($"{pid}.{where}: not valid JSON: {text}");
                return null;
            }
            var errs = Lsl.Validate(node, model, null, $"{pid}.{where}");
            if (errs.Count > 0)
            {
                problems.AddRange(errs);
                return null;
            }
            return Lsl.Parse(node.ToJsonString());
        }
        ProofCheck? check = null;
        switch (kind)
        {
            case "clause":
                var requires = Blank(d?["requires"]) ? null : Parse("requires", d?["requires"]);
                if (Parse("ensures", d?["ensures"]) is { } ensures)
                    check = new ProofCheck { Kind = "clause", Requires = requires, Ensures = ensures, Assumptions = A(d?["assumptions"]).Select(S).ToList() };
                break;
            case "scenario":
                var (_, inputNode) = ExprText(d?["inputJson"]);
                Env? input = null;
                if (inputNode is not JsonObject inputObj) problems.Add($"{pid}.input: not valid JSON");
                else
                {
                    input = LastroJson.FromNode<Env>(inputObj);
                    foreach (var k in model.Inputs.Keys)
                        if (!inputObj.ContainsKey(k)) problems.Add($"{pid}.input: missing model input {k}");
                }
                if (Parse("expect", d?["expect"]) is { } expect && input is not null) check = new ProofCheck { Kind = "scenario", Input = input, Expect = expect };
                break;
            default:
                problems.Add($"{pid}: unknown kind \"{kind}\"");
                break;
        }
        return check;
    }

    /// <summary>
    /// Checks the derive step's answer and attaches the pending proofs. When derivation returns decisions
    /// (or the new clauses contradict each other), the proposal goes back to review with no proof kept.
    /// </summary>
    public static Proposal FromDerivation(Proposal p, IReadOnlyList<Feature> features, ProofSetup setup, JsonNode? answer, VerifyOptions? opts = null)
    {
        if (!IsApproved(p)) throw new ProposalException([$"{p.Id} is not approved"]);
        var problems = new List<string>();
        var forward = ForwardIntents(p);
        var byId = forward.ToDictionary(i => i.Id, StringComparer.Ordinal);
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var proofs = new List<ProofEntry>();
        var n = 0;
        foreach (var d in A(answer?["proofs"]))
        {
            ++n;
            var (intentId, slug, modelName, subject) = (S(d?["intent"]), S(d?["slug"]), S(d?["model"]), S(d?["subject"]));
            var hasIt = byId.TryGetValue(intentId, out var it);
            var named = S(d?["feature"]);
            var at = !hasIt ? null : named != "" ? it!.Affects().FirstOrDefault(a => a.Feature == named || FeatureSlugOf(p, a.Feature) == named) : it!.Also is null ? it : null;
            var pid = at is not null ? ProofIdOf(slug, at.Feature) : $"{p.Id}.proof-{n}";
            if (!hasIt) problems.Add($"{pid}: intent {intentId} is not an approved or amended intent of {p.Id}");
            else if (at is null)
                problems.Add($"{pid}: {(named != "" ? $"{it!.Id} does not affect {named}" : $"name the feature it proves; {it!.Id} affects {string.Join(", ", it.Affects().Select(a => a.Feature))}")}");
            if (!Slug.IsMatch(slug)) problems.Add($"{pid}: slug \"{slug}\" is not kebab-case");
            if (!ids.Add(pid)) problems.Add($"{pid}: duplicate proof slug \"{slug}\" on {at?.Feature}");
            // A proof's slug is unique inside its feature: it may only take the slug of a proof this proposal replaces.
            var owner = at is not null ? features.FirstOrDefault(u => u.Id == at.Feature) : null;
            if (owner is not null && owner.Proofs.Any(x => x.Id == pid) && !at!.Replaces.Any(r => r.Proof == pid) && !A(d?["replaces"]).Select(S).Contains(pid))
                problems.Add($"{pid}: {owner.Id} already has a proof with slug \"{slug}\"");
            var hasModel = setup.Models.TryGetValue(modelName, out var model);
            MachineModel? machine = null;
            if (setup.Machines?.TryGetValue(modelName, out machine) == true) (hasModel, model) = (true, model ?? new Model { Name = modelName });
            if (!hasModel) problems.Add($"{pid}: unknown model \"{modelName}\" (declared: {Declared(setup.Models.Keys)})");
            if (!setup.Subjects.Contains(subject)) problems.Add($"{pid}: unknown subject \"{subject}\" (declared: {Declared(setup.Subjects)})");
            var replaces = A(d?["replaces"]).Select(S).ToList();
            foreach (var r in replaces)
                if (!(hasIt && it!.Affects().Any(a => a.Replaces.Any(x => x.Proof == r)))) problems.Add($"{pid}: replaces {r}, which its intent does not list");
            if (!hasModel) continue;
            var check = CheckFromAnswer(pid, d, model!, problems, machine);
            if (check is null || at is null) continue;
            proofs.Add(new ProofEntry
            {
                Id = pid, Slug = slug, Name = S(d?["name"]), Description = S(d?["description"]), Intent = it!.Id, Feature = at.Feature, Model = modelName, Subject = subject,
                Check = check, Because = BecauseFromAnswer(pid, A(d?["because"]).Select(S).ToList(), check, it.Description, problems),
                Replaces = replaces.Count > 0 ? replaces : null, Status = "pending",
            });
        }

        var decided = new List<Raised>();
        foreach (var d in A(answer?["decisions"]))
        {
            var dslug = S(d?["slug"]);
            var kept = new List<string>();
            foreach (var x in A(d?["intents"]).Select(S))
            {
                if (byId.ContainsKey(x)) kept.Add(x);
                else problems.Add($"decision \"{dslug}\": unknown or rejected intent {x}");
            }
            var options = Options(d?["options"]);
            if (options.Count < 2) problems.Add($"decision \"{dslug}\" needs at least two options");
            var breaks = S(d?["breaks"]);
            if (breaks != "" && !features.Any(u => u.Proofs.Any(x => x.Id == breaks))) problems.Add($"decision \"{dslug}\": breaks unknown proof {breaks}");
            decided.Add(new Raised(new ProposalDecision
            {
                Slug = dslug, Name = S(d?["name"]), Origin = "derivation", Question = S(d?["question"]), Options = options, Recommended = I(d?["recommended"]), Intents = kept,
            }, breaks == "" ? null : breaks));
        }
        // Coverage: every forward intent has a proof in each feature it affects, unless it is beyond proof or a decision covers it.
        foreach (var it in forward)
        {
            if (decided.Any(d => d.Card.Intents.Contains(it.Id))) continue;
            foreach (var a in it.Affects().Where(a => !proofs.Any(x => x.Intent == it.Id && x.Feature == a.Feature)))
            {
                var on = it.Also is null ? "" : $" on {a.Feature}";
                if (a.Change == "remove") problems.Add($"{it.Id}: a remove needs a proof that the old behavior is gone{on}, or a decision");
                else if (it.Provability != "beyond-proof") problems.Add($"{it.Id}: no proof derived{on}");
            }
        }
        if (problems.Count > 0) throw new ProposalException(problems);

        // Contradictions between the new clauses of one model come back as decisions.
        var contradictions = new List<Raised>();
        foreach (var (key, plan) in PlansByGroup(proofs, setup.Models, x => x.Model))
            foreach (var c in Engine.CheckConsistency(plan, opts))
                contradictions.Add(new Raised(new ProposalDecision
                {
                    Slug = $"contradiction-{key}-{contradictions.Count + 1}", Name = $"Contradiction in {key}", Origin = "consistency-check",
                    Question = c.Question, Options = c.Options, Recommended = c.Recommended, Intents = [.. c.IntentIds],
                }, null));

        var next = LastroJson.Clone(p);
        var raised = decided.Concat(contradictions).ToList();
        if (raised.Count == 0)
        {
            next.Proofs = proofs;
            next.LastRun = null;
            return WithStatus(next);
        }
        // Back to review: the approval is withdrawn and no proof is kept.
        foreach (var r in raised)
        {
            if (next.Decisions.Any(x => x.Question == r.Card.Question)) continue;
            r.Card.Id = $"D{next.Decisions.Count + 1}";
            next.Decisions.Add(r.Card);
            if (r.Breaks is null) continue;
            foreach (var iid in r.Card.Intents)
            {
                var it = next.Intents.First(x => x.Id == iid);
                var a = it.AffectOf(features.First(u => u.Proofs.Any(x => x.Id == r.Breaks)).Id) ?? it;
                if (!a.Replaces.Any(x => x.Proof == r.Breaks)) a.Replaces.Add(new ProofReplacement { Proof = r.Breaks, Reason = r.Card.Question });
                it.Status = "proposed";
                it.Approvals = [];
            }
        }
        next.Hash = null;
        next.Proofs = [];
        next.LastRun = null;
        next.Supersedes = SupersedesOf(next);
        return WithStatus(next);
    }

    // -----------------------------------------------------------------------
    // Proving: the proposal's proofs plus every feature's (regression)
    // -----------------------------------------------------------------------

    private static List<(string Key, ProofPlan Plan)> PlansByGroup(IEnumerable<ProofEntry> proofs, IReadOnlyDictionary<string, Model> models, Func<ProofEntry, string> key)
    {
        var groups = new List<(string Key, ProofPlan Plan)>();
        foreach (var pr in proofs)
        {
            if (!models.TryGetValue(pr.Model, out var model)) continue;
            var k = key(pr);
            var i = groups.FindIndex(g => g.Key == k);
            if (i < 0)
            {
                groups.Add((k, new ProofPlan { Model = model }));
                i = groups.Count - 1;
            }
            var plan = groups[i].Plan;
            if (pr.Check.Kind == "clause")
                plan.Clauses.Add(new Clause { Id = pr.Id, IntentIds = [pr.Id], Description = pr.Description, Requires = pr.Check.Requires, Ensures = pr.Check.Ensures! });
            else
                plan.Scenarios.Add(new Scenario { Id = pr.Id, IntentIds = [pr.Id], Given = pr.Description, When = "the subject runs", Then = Lsl.Show(pr.Check.Expect!), Input = pr.Check.Input ?? new Env(), Expect = pr.Check.Expect! });
        }
        return groups;
    }

    /// <summary>A synthetic approved artifact, so the engine can run proofs that are not tied to a v0 artifact.</summary>
    private static IntentArtifact ArtifactFor(ProofPlan plan)
    {
        var a = new IntentArtifact();
        foreach (var id in plan.Clauses.Select(c => c.Id).Concat(plan.Scenarios.Select(s => s.Id)))
            a.Intents.Add(new Intent { Id = id, Statement = id, Kind = IntentKind.Behavior, Provability = Provability.Formal, Status = IntentStatus.Approved });
        a.Hash = Canonical.HashOf(a);
        return a;
    }

    /// <summary>An Env with the given keys first (in order), then the rest sorted.</summary>
    private static Env Ordered(Env e, IEnumerable<string> order)
    {
        var o = new Env();
        foreach (var k in order)
            if (e.TryGetValue(k, out var v)) o[k] = v;
        foreach (var k in e.Keys.Where(k => !o.ContainsKey(k)).OrderBy(k => k, StringComparer.Ordinal)) o[k] = e[k];
        return o;
    }

    private static string VerdictOf(ClauseVerdict v) => Wire.Of(v);

    private sealed class Guarded
    {
        public Subject Subject = null!;
        public Exception? Error;
    }

    /// <summary>The subject, and the first setup error it threw (a subject that cannot run on this machine).</summary>
    private static Guarded Guard(Subject f)
    {
        var g = new Guarded();
        g.Subject = async input =>
        {
            try { return await f(input).ConfigureAwait(false); }
            catch (Exception e) when (SetupError.Is(e))
            {
                g.Error ??= e;
                throw;
            }
        };
        return g;
    }

    /// <summary>The proofs, of any role, that could not run on this machine.</summary>
    private static List<string> NotRunOf(IEnumerable<ProofOutcome> outcomes) => outcomes.Where(x => x.Verdict == "not-run").Select(x => x.Proof).ToList();

    /// <summary>
    /// Runs proofs, grouped in pairs of model and subject, on the engine, and on the Rust prover when given. The code runs
    /// once per distinct input, and that table serves every clause, every scenario and the Rust prover. The order of the
    /// outcomes is the order of the proofs, wherever and whenever each pair ran.
    /// </summary>
    public static async Task<(List<ProofOutcome> Outcomes, bool? EnginesAgree)> RunProofsAsync(IReadOnlyList<(ProofEntry Proof, string Role)> proofs, RunOptions o)
    {
        o = WithTables(o);
        var outcomes = new List<ProofOutcome>();
        bool? agree = null;
        var role = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (pr, r) in proofs) role[pr.Id] = r;
        var pairs = new List<ProofPair>();
        void Add(ProofEntry pr)
        {
            var pair = pairs.FirstOrDefault(x => x.Model == pr.Model && x.Subject == pr.Subject);
            if (pair is null) pairs.Add(pair = new ProofPair(pr.Model, pr.Subject, []));
            pair.Proofs.Add(pr);
        }
        ProofOutcome NotRun(ProofEntry pr, string note) => new() { Proof = pr.Id, Feature = pr.Feature, Intent = pr.Intent, Role = role[pr.Id], Verdict = "not-run", Note = note };
        foreach (var (pr, _) in proofs)
        {
            var isMachine = o.Machines?.ContainsKey(pr.Model) == true;
            var hasModel = o.Models.ContainsKey(pr.Model) || isMachine;
            if (pr.Check.Kind is "driven" or "property")
            {
                if (o.Drive is null) outcomes.Add(NotRun(pr, "no driver runner: driven scenarios and properties run from the CLI or with lastro/drive"));
                else
                {
                    try
                    {
                        var r = await o.Drive.RunAsync(pr).ConfigureAwait(false);
                        outcomes.Add(new ProofOutcome { Proof = pr.Id, Feature = pr.Feature, Intent = pr.Intent, Role = role[pr.Id], Verdict = r.Verdict, Passed = r.Passed, Counterexample = r.Counterexample, Note = r.Note });
                    }
                    catch (Exception e)
                    {
                        outcomes.Add(SetupError.Is(e) ? NotRun(pr, $"setup: {e.Message}") : new ProofOutcome { Proof = pr.Id, Feature = pr.Feature, Intent = pr.Intent, Role = role[pr.Id], Verdict = "violated", Note = e.Message });
                    }
                }
            }
            else if (!hasModel) outcomes.Add(NotRun(pr, $"model {pr.Model} is not declared"));
            else if (!o.Subjects.ContainsKey(pr.Subject)) outcomes.Add(NotRun(pr, $"subject {pr.Subject} is not available"));
            else if (pr.Check.Kind == "machine" && !isMachine) outcomes.Add(NotRun(pr, $"model {pr.Model} is not a state machine"));
            else if (isMachine && pr.Check.Kind != "machine") outcomes.Add(NotRun(pr, $"model {pr.Model} is a state machine: its proofs are machine clauses"));
            else Add(pr);
        }
        // State-machine clauses: every interleaving of the actors, breadth first.
        async Task<PairResult> MachinePair(ProofPair pair, MachineModel m)
        {
            var prs = pair.Proofs;
            var outcomes = new List<ProofOutcome>();
            var guarded = Guard(o.Subjects[pair.Subject]);
            var report = await Machines.ExploreAsync(m, StepOf(guarded.Subject), prs.Select(Machines.ClauseOf).ToList()).ConfigureAwait(false);
            if (guarded.Error is { } se) return new PairResult([.. prs.Select(pr => NotRun(pr, $"setup: {se.Message}"))]);
            foreach (var r in report.Clauses)
            {
                var pr = prs.Last(x => x.Id == r.ClauseId);
                var oc = new ProofOutcome { Proof = pr.Id, Feature = pr.Feature, Intent = pr.Intent, Role = role[pr.Id], Verdict = r.Verdict, Passed = r.Verdict is "proved" or "evidenced" };
                if (r.Path is not null && r.Verdict == "violated")
                    oc.Counterexample = new ProofCounterexample { Input = new JsonObject { ["path"] = Machines.PathText(r.Path) }, Output = ProofCounterexample.Of(r.State is null ? null : Ordered(r.State, Machines.StateOrder(m))) };
                var unit = r.Method == "random-walk" ? "steps" : r.Kind == "step" ? "steps checked" : "states";
                var notes = new List<string> { $"{r.Method}: {r.Checked} {unit}" };
                if (!string.IsNullOrEmpty(r.Note)) notes.Add(r.Note);
                if (report.Errors.Count > 0) notes.Add(report.Errors[0]);
                oc.Note = string.Join("; ", notes);
                outcomes.Add(oc);
            }
            return new PairResult(outcomes);
        }
        async Task<PairResult> ClausePair(ProofPair pair)
        {
            var runnable = pair.Proofs;
            var outcomes = new List<ProofOutcome>();
            bool? agree = null;
            var plan = PlansByGroup(runnable, o.Models, _ => "").Single().Plan;
            var guarded = Guard(o.Subjects[pair.Subject]);
            var subject = guarded.Subject;
            var artifact = ArtifactFor(plan);
            plan.ArtifactHash = artifact.Hash!;
            var report = await Engine.VerifyAsync(artifact, plan, (o.Verify ?? new VerifyOptions()).With(subject, null)).ConfigureAwait(false);
            if (guarded.Error is { } setup)
            {
                // The subject cannot run here: every clause and scenario of the group is not-run, none violated.
                foreach (var id in plan.Clauses.Select(c => c.Id).Concat(plan.Scenarios.Select(x => x.Id))) outcomes.Add(NotRun(runnable.First(x => x.Id == id), $"setup: {setup.Message}"));
                return new PairResult(outcomes);
            }
            if (o.Rust is { } rust && plan.Clauses.Count > 0)
            {
                var table = await RustProver.TabulateAsync(plan.Model, subject).ConfigureAwait(false);
                var rr = rust.Prove(plan, table);
                var same = report.Clauses.All(c => rr.Clauses.FirstOrDefault(r => r.ClauseId == c.ClauseId)?.Verdict == c.Verdict);
                agree = same;
            }
            var outputs = plan.Model.Outputs.Keys.ToList();
            foreach (var r in report.Clauses)
            {
                var pr = runnable.First(x => x.Id == r.ClauseId);
                outcomes.Add(new ProofOutcome
                {
                    Proof = pr.Id, Feature = pr.Feature, Intent = pr.Intent, Role = role[pr.Id], Verdict = VerdictOf(r.Verdict),
                    Passed = r.Verdict is ClauseVerdict.Proved or ClauseVerdict.Evidenced, Note = r.Note,
                    Counterexample = r.Counterexample is { } cx ? new ProofCounterexample { Input = ProofCounterexample.Of(Ordered(cx.Input, []))!, Output = ProofCounterexample.Of(Ordered(cx.Output, outputs)) } : null,
                });
            }
            foreach (var r in report.Scenarios)
            {
                var pr = runnable.First(x => x.Id == r.ScenarioId);
                var passed = r.Status == ScenarioStatus.Passed;
                outcomes.Add(new ProofOutcome
                {
                    Proof = pr.Id, Feature = pr.Feature, Intent = pr.Intent, Role = role[pr.Id], Verdict = passed ? "evidenced" : "violated", Passed = passed, Note = r.Error,
                    Counterexample = passed ? null : new ProofCounterexample { Input = ProofCounterexample.Of(pr.Check.Input ?? new Env())!, Output = r.Output is { } ro ? ProofCounterexample.Of(Ordered(ro, outputs)) : null },
                });
            }
            return new PairResult(outcomes, agree);
        }
        var results = await RunPairsAsync(pairs, o, pair => o.Machines?.TryGetValue(pair.Model, out var m) == true ? MachinePair(pair, m) : ClausePair(pair)).ConfigureAwait(false);
        foreach (var (pair, r) in pairs.Zip(results))
        {
            if (r.EnginesAgree is { } same) agree = (agree ?? true) && same;
            foreach (var x in r.Outcomes)
            {
                var pr = pair.Proofs.First(y => y.Id == x.Proof);
                (x.Feature, x.Intent, x.Role, x.ReusedFrom) = (pr.Feature, pr.Intent, role[pr.Id], r.ReusedFrom);
                outcomes.Add(x);
            }
        }
        var order = proofs.Select((x, i) => (x.Proof.Id, i)).GroupBy(x => x.Id).ToDictionary(g => g.Key, g => g.First().i, StringComparer.Ordinal);
        return (outcomes.OrderBy(x => order[x.Proof]).ToList(), agree);
    }

    private static List<(string Id, int Proofs)> ResultingFeatures(Proposal p, IReadOnlyList<Feature> features)
    {
        var sup = p.Supersedes.ToHashSet(StringComparer.Ordinal);
        var changes = LiveChanges(p);
        int Own(string id) => p.Proofs.Count(x => x.Feature == id);
        var o = new List<(string, int)>();
        foreach (var u in features)
        {
            if (changes.Any(c => c.Feature == u.Id && c.Change == "remove")) continue;
            o.Add((u.Id, Own(u.Id) + PassedProofs(u).Count(x => !sup.Contains(x.Id))));
        }
        foreach (var c in changes.Where(c => c.Change == "add")) o.Add((c.Feature, Own(c.Feature)));
        return o;
    }

    /// <summary>
    /// Runs the proposal's proofs and every feature's proofs except the superseded ones (a failing one is
    /// a regression). Superseded proofs run too, only to note the ones that still pass.
    /// </summary>
    public static async Task<(Proposal Proposal, ProposalRun Run)> ProveAsync(Proposal p, IReadOnlyList<Feature> features, RunOptions o)
    {
        if (!IsApproved(p)) throw new ProposalException([$"{p.Id} is not approved"]);
        if (p.Proofs.Count == 0 && ForwardIntents(p).Any(i => i.Provability != "beyond-proof")) throw new ProposalException([$"{p.Id} has no proofs: run derive first"]);
        var sup = p.Supersedes.ToHashSet(StringComparer.Ordinal);
        var removed = LiveChanges(p).Where(c => c.Change == "remove").Select(c => c.Feature).ToHashSet(StringComparer.Ordinal);
        var set = new List<(ProofEntry, string)>();
        set.AddRange(p.Proofs.Select(x => (x, "proposal")));
        set.AddRange(features.SelectMany(PassedProofs).Where(x => !sup.Contains(x.Id) && !removed.Contains(x.Feature)).Select(x => (x, "regression")));
        set.AddRange(features.SelectMany(PassedProofs).Where(x => sup.Contains(x.Id)).Select(x => (x, "superseded")));
        var (outcomes, agree) = await RunProofsAsync(set, o).ConfigureAwait(false);
        var run = new ProposalRun { Outcomes = outcomes, EnginesAgree = agree, NotRun = NotRunOf(outcomes) };
        var ok = true;
        foreach (var x in outcomes)
        {
            if (x.Role == "regression" && !x.Passed) run.Regressions.Add(x.Proof);
            else if (x.Role == "superseded" && x.Passed) run.ReplacedStillPass.Add(x.Proof);
            else if (x.Role == "proposal" && !x.Passed) ok = false;
        }
        run.Unproved = ResultingFeatures(p, features).Where(u => u.Proofs == 0).Select(u => u.Id).ToList();
        run.Ok = ok && run.Regressions.Count == 0 && agree != false;
        var next = LastroJson.Clone(p);
        foreach (var pr in next.Proofs)
        {
            var r = outcomes.FirstOrDefault(x => x.Role == "proposal" && x.Proof == pr.Id);
            if (r is null) continue;
            pr.Status = r.Passed ? "passed" : "failed";
            pr.Verdict = r.Verdict;
            pr.Evidence = r.Verdict switch { "proved" => "formal", "not-run" => "none", _ => "empirical" };
        }
        next.LastRun = run;
        // A waiver holds only while its regression still cannot run here.
        if (next.Waivers is { } ws)
        {
            var still = outcomes.Where(x => x.Role == "regression" && x.Verdict == "not-run").Select(x => x.Proof).ToHashSet(StringComparer.Ordinal);
            ws.RemoveAll(w => !still.Contains(w.Proof));
            if (ws.Count == 0) next.Waivers = null;
        }
        next.Statecharts = await StatechartsOfAsync(p, run, o).ConfigureAwait(false);
        return (WithStatus(next), run);
    }

    private static MachineStep StepOf(Subject subject) => async input => await subject(input).ConfigureAwait(false);

    /// <summary>Draws each state-machine model the proposal's proofs use, with the first counterexample path.</summary>
    private static async Task<Dictionary<string, string>?> StatechartsOfAsync(Proposal p, ProposalRun run, RunOptions o)
    {
        var charts = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var pr in p.Proofs)
        {
            if (pr.Check.Kind != "machine" || o.Machines?.TryGetValue(pr.Model, out var m) != true || m is null
                || !o.Subjects.TryGetValue(pr.Subject, out var step) || charts.ContainsKey(pr.Model)) continue;
            var clauses = p.Proofs.Where(x => x.Model == pr.Model && x.Check.Kind == "machine").Select(Machines.ClauseOf).ToList();
            var ids = clauses.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
            var path = new List<MachineEvent>();
            var cx = run.Outcomes.FirstOrDefault(oc => ids.Contains(oc.Proof) && oc.Verdict == "violated" && oc.Counterexample is not null);
            if (cx?.Counterexample?.Input?["path"] is JsonValue pv && pv.TryGetValue<string>(out var ps)) path = Machines.ParsePath(ps);
            charts[pr.Model] = Machines.Mermaid(await Machines.StatechartAsync(m, StepOf(step), clauses, path).ConfigureAwait(false));
        }
        return charts.Count == 0 ? null : charts;
    }

    /// <summary>Runs every feature's passed proofs alone (<c>regress</c>).</summary>
    public static async Task<ProposalRun> RegressAsync(IReadOnlyList<Feature> features, RunOptions o)
    {
        var (outcomes, agree) = await RunProofsAsync(features.SelectMany(PassedProofs).Select(x => (x, "regression")).ToList(), o).ConfigureAwait(false);
        var run = new ProposalRun
        {
            Outcomes = outcomes, EnginesAgree = agree,
            Regressions = outcomes.Where(x => !x.Passed).Select(x => x.Proof).ToList(),
            NotRun = NotRunOf(outcomes),
            Unproved = features.Where(u => PassedProofs(u).Count == 0).Select(u => u.Id).ToList(),
        };
        run.Ok = run.Regressions.Count == 0 && agree != false;
        return run;
    }

    // -----------------------------------------------------------------------
    // Apply
    // -----------------------------------------------------------------------

    /// <summary>
    /// Attaches the proofs and syncs the features. Refuses unless the proposal is approved, its baseline
    /// still matches and its last run passed every proof, new and regression.
    /// </summary>
    /// <summary>The last run's failures that block apply: every failing proposal proof or regression, except a waived not-run regression.</summary>
    public static List<ProofOutcome> BlockingOf(Proposal p)
    {
        var waived = (p.Waivers ?? []).Select(w => w.Proof).ToHashSet(StringComparer.Ordinal);
        return (p.LastRun?.Outcomes ?? []).Where(x => x.Role is "proposal" or "regression" && !x.Passed && !(x.Role == "regression" && x.Verdict == "not-run" && waived.Contains(x.Proof))).ToList();
    }

    /// <summary>Why the last run blocks apply: the violated proofs apart from the ones that did not run here, each with its note.</summary>
    private static string LastRunProblem(Proposal p, List<ProofOutcome> blocking)
    {
        var violated = blocking.Where(x => x.Verdict != "not-run").Select(x => x.Proof).ToList();
        var notRun = blocking.Where(x => x.Verdict == "not-run").Select(x => x.Proof + (string.IsNullOrEmpty(x.Note) ? "" : $" ({x.Note})")).ToList();
        var parts = new List<string>();
        if (violated.Count > 0) parts.Add($"violated: {string.Join(", ", violated)}");
        if (notRun.Count > 0) parts.Add($"not run here: {string.Join(", ", notRun)}; a reviewer can waive a regression that cannot run here (lastro waive)");
        if (p.LastRun?.EnginesAgree == false) parts.Add("the engines disagree");
        return $"{p.Id}'s last run failed: {string.Join("; ", parts)}";
    }

    /// <summary>The regressions of the last run that could not run here: the ones a reviewer can waive, each with its waiver if given.</summary>
    public static List<(ProofOutcome Outcome, Waiver? Waiver)> WaivableOf(Proposal p) =>
        (p.LastRun?.Outcomes ?? []).Where(x => x.Role == "regression" && x.Verdict == "not-run").Select(x => (x, p.Waivers?.FirstOrDefault(w => w.Proof == x.Proof))).ToList();

    /// <summary>
    /// Waive a regression that could not run on this machine: a reviewer records why it may be applied anyway. Only a
    /// regression whose verdict in the last run is not-run can be waived; the submitter only when the policy lets the
    /// submitter approve; never an agent. A waived proof stays not-run: it is never proved or evidenced.
    /// </summary>
    public static Proposal WaiveNotRun(Proposal p, string proof, string by, string reason, string? at = null)
    {
        var problems = new List<string>();
        var o = p.LastRun?.Outcomes.FirstOrDefault(x => x.Proof == proof);
        if (p.LastRun is null) problems.Add($"{p.Id} has not been proved: run prove first");
        else if (o is null) problems.Add($"{proof} is not in {p.Id}'s last run");
        else if (o.Role != "regression") problems.Add($"{proof} is one of {p.Id}'s own proofs: it must run here");
        else if (o.Verdict != "not-run") problems.Add($"{proof} {(o.Passed ? "passed" : $"is {o.Verdict}")}: only a regression that could not run here can be waived");
        if (string.IsNullOrWhiteSpace(by) || Reviewer.IsAgentName(by)) problems.Add($"a waiver needs a person's name, not \"{by}\"");
        else if (by == p.SubmittedBy && !p.Policy.SubmitterCanApprove) problems.Add($"{by} submitted {p.Id}, and the policy does not let the submitter approve");
        if (string.IsNullOrWhiteSpace(reason)) problems.Add("a waiver needs a reason");
        if (problems.Count > 0) throw new ProposalException(problems);
        var next = LastroJson.Clone(p);
        next.Waivers = [.. (p.Waivers ?? []).Where(w => w.Proof != proof), new Waiver { Proof = proof, By = by, Reason = reason.Trim(), At = at ?? DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", System.Globalization.CultureInfo.InvariantCulture) }];
        return next;
    }

    /// <summary>
    /// Applies p under an enforcement level: required needs every proof passed; warn needs a run but lets failures through;
    /// none needs no proofs. A proof that had not passed joins its feature as pending.
    /// </summary>
    public static Applied Apply(Proposal p, IReadOnlyList<Feature> features, string enforcement = "required")
    {
        var problems = new List<string>();
        if (!IsApproved(p)) problems.Add($"{p.Id} is not approved");
        if (BaselineOf(features) != p.Baseline) problems.Add($"the features changed since {p.Id} was extracted: run propose again");
        var unpassed = p.Proofs.Where(x => x.Status != "passed").Select(x => x.Id).Concat(p.LastRun?.Regressions ?? []).ToList();
        if (enforcement != "none" && p.LastRun is null) problems.Add($"{p.Id} has not been proved: run prove first");
        else if (enforcement == "required" && p.LastRun is not null)
        {
            var blocking = BlockingOf(p);
            if (blocking.Count > 0 || p.LastRun.EnginesAgree == false) problems.Add(LastRunProblem(p, blocking));
        }
        if (enforcement == "required")
            foreach (var pr in p.Proofs)
                if (pr.Status != "passed") problems.Add($"{pr.Id} is {pr.Status}");
        if (ReusedOf(p.LastRun?.Outcomes ?? []) is { Count: > 0 } reused) problems.Add($"{p.Id}'s last run reused {reused.Count} result(s) from earlier runs: run prove --fresh first");
        var due = DueOf(p);
        foreach (var i in due.ChangesRequested) problems.Add($"{i}: a reviewer requested changes after looking at its snapshots");
        foreach (var i in due.Signoffs) problems.Add($"{i} waits for its sign-off");
        foreach (var u in due.Unexpected) problems.Add($"unexpected change {u} is not accepted");
        if (problems.Count > 0) throw new ProposalException(problems);
        var sup = p.Supersedes.ToHashSet(StringComparer.Ordinal);
        var o = LastroJson.Clone(features.ToList());
        var written = new List<string>();
        var removed = new List<string>();
        // A proof that had not passed joins as pending: not proved and not a regression until `prove --features` passes it.
        ProofEntry Joined(ProofEntry x)
        {
            var c = LastroJson.Clone(x);
            if (c.Status == "passed") return c;
            c.Status = "pending";
            c.Verdict = null;
            c.Evidence = null;
            return c;
        }
        void Attach(Feature u)
        {
            u.Proofs = u.Proofs.Where(x => !sup.Contains(x.Id)).Concat(p.Proofs.Where(x => x.Feature == u.Id).Select(Joined)).ToList();
            if (!u.History.Contains(p.Id)) u.History.Add(p.Id);
            written.Add(u.Id);
        }
        foreach (var c in LiveChanges(p))
        {
            var u = o.FirstOrDefault(x => x.Id == c.Feature);
            switch (c.Change)
            {
                case "remove":
                    if (u is not null) o.Remove(u);
                    removed.Add(c.Feature);
                    break;
                case "add":
                    var nu = new Feature { Id = c.Feature, Slug = c.Slug, Name = c.Name, Description = c.After ?? "", Surfaces = LinksCopy(c.Surfaces), DependsOn = LinksCopy(c.DependsOn), Language = Languages.Recorded(p.Language) };
                    Attach(nu);
                    o.Add(nu);
                    break;
                default:
                    u!.Name = c.Name;
                    u.Description = c.After ?? "";
                    u.Surfaces = LinksCopy(c.Surfaces);
                    u.DependsOn = LinksCopy(c.DependsOn);
                    u.Language = Languages.Recorded(p.Language);
                    Attach(u);
                    break;
            }
        }
        // A superseded proof of a feature the proposal does not otherwise change is deleted too (F-050).
        foreach (var u in o)
        {
            if (written.Contains(u.Id) || !u.Proofs.Any(x => sup.Contains(x.Id))) continue;
            u.Proofs = u.Proofs.Where(x => !sup.Contains(x.Id)).ToList();
            if (!u.History.Contains(p.Id)) u.History.Add(p.Id);
            written.Add(u.Id);
        }
        o = o.OrderBy(x => x.Id, StringComparer.Ordinal).ToList();
        try
        {
            FeatureMaps.Build(FeatureMaps.LinkedOf(o));
        }
        catch (FeatureMapException e)
        {
            throw new ProposalException([$"the feature map after {p.Id} is invalid: {e.Message}"]);
        }
        var next = LastroJson.Clone(p);
        next.Status = "applied";
        if (unpassed.Count > 0) next.AppliedWith = new AppliedWith { Enforcement = enforcement, Unpassed = unpassed };
        next.AppliedFrom = Lifecycle.AppliedFromOf(features, written, removed);
        return new Applied(next, o, written, removed, BaselineOf(o), unpassed);
    }

    // -----------------------------------------------------------------------
    // Feedback and receipt
    // -----------------------------------------------------------------------

    private static List<T>? LinksCopy<T>(List<T>? xs) => xs is { Count: > 0 } ? LastroJson.Clone(xs) : null;

    private static string Js(Env? e) => e is null ? "null" : e.ToString();
    private static string Js(JsonNode? e) => e is null ? "null" : JsJson.Stringify(e);

    private static string FormalOf(ProofEntry pr) => pr.Check.Kind == "clause"
        ? (pr.Check.Requires is { } r ? $"requires {Lsl.Show(r)}; " : "") + $"ensures {Lsl.Show(pr.Check.Ensures!)}"
        : $"input {Js(pr.Check.Input)}; expect {Lsl.Show(pr.Check.Expect!)}";

    private static List<ProofEntry> AllProofs(Proposal p, IReadOnlyList<Feature> features) => [.. p.Proofs, .. features.SelectMany(u => u.Proofs)];

    /// <summary>The last run's failures as a brief for whoever writes the code.</summary>
    public static string Feedback(Proposal p, IReadOnlyList<Feature> features)
    {
        if (p.LastRun is not { } run) return $"{p.Id} has not been proved yet.";
        var all = AllProofs(p, features);
        var failing = run.Outcomes.Where(x => x.Role != "superseded" && !x.Passed && x.Verdict != "not-run").ToList();
        var notRun = run.Outcomes.Where(x => x.Role != "superseded" && x.Verdict == "not-run").ToList();
        var notRunSection = notRun.Count == 0 ? new List<string>()
            : ["", "These proofs did not run on this machine (not a failure of the code; a reviewer can waive a regression with lastro waive):", .. notRun.Select(x => $"- {x.Proof}{(string.IsNullOrEmpty(x.Note) ? "" : $": {x.Note}")}")];
        if (failing.Count == 0)
            return string.Join("\n", new[] { (notRun.Count > 0 ? "No proof is violated." : "Every proof passes.") + (run.Unproved.Count > 0 ? $" Features with no proofs yet: {string.Join(", ", run.Unproved)}." : "") }.Concat(notRunSection));
        var lines = new List<string> { "The implementation breaks these proofs. Fix the code so each holds, without breaking the others:" };
        foreach (var f in failing)
        {
            var pr = all.FirstOrDefault(x => x.Id == f.Proof);
            var what = f.Role == "regression" ? $"regression in {f.Feature}" : f.Intent;
            var line = $"- {f.Proof} ({what}): {pr?.Description ?? ""}\n  {(pr is null ? "" : FormalOf(pr))}";
            if (f.Counterexample is { } cx) line += $"\n  counterexample: {Js(cx.Input)} returned {Js(cx.Output)}";
            else if (!string.IsNullOrEmpty(f.Note)) line += $"\n  {f.Note}";
            lines.Add(line);
        }
        lines.AddRange(notRunSection);
        return string.Join("\n", lines);
    }

    private static readonly Dictionary<string, string> VerdictMark = new(StringComparer.Ordinal)
    {
        ["proved"] = "✅ proved", ["evidenced"] = "🟡 evidenced", ["violated"] = "❌ violated", ["vacuous"] = "⚠️ vacuous", ["weak"] = "⚠️ weak", ["not-run"] = "⏸ not run",
    };

    /// <summary>The Markdown receipt: the feature diff, proofs gained and replaced, regressions. Same text as the TS SDK's.</summary>
    public static string RenderReceipt(Proposal p, IReadOnlyList<Feature> features, IReadOnlyDictionary<string, Model>? models = null)
    {
        var L = new List<string>
        {
            $"# Receipt: {p.Id} {p.Name}", "",
            $"Status: **{p.Status}** · submitted by {p.SubmittedBy} · baseline `{p.Baseline}`{(p.Hash is not null ? $" · approval `{p.Hash}`" : "")}", "",
        };
        L.AddRange(Lifecycle.ReceiptLines(p));
        L.AddRange([p.Description, ""]);
        if (p.AppliedWith is not null) L.AddRange([.. p.AppliedWith.Lines(), ""]);
        var run = p.LastRun;
        var all = AllProofs(p, features);
        L.AddRange(["## Features", ""]);
        foreach (var c in p.Features)
        {
            var its = p.Intents.Where(i => c.Intents.Contains(i.Id)).ToList();
            var live = its.Count(i => i.Status != "rejected");
            var mark = c.Change == "add" ? "➕" : c.Change == "remove" ? "➖" : "✏️";
            L.AddRange([$"### {mark} {c.Feature} {c.Name} ({c.Change}{(live == 0 ? ", every intent rejected" : "")})", ""]);
            if (!string.IsNullOrEmpty(c.Before)) L.Add($"- Before: {c.Before}");
            if (!string.IsNullOrEmpty(c.After) && c.Change != "remove") L.Add($"- After: {c.After}");
            foreach (var i in its)
            {
                L.Add($"- **{i.Id}** `{i.Status}` {i.Description}");
                foreach (var r in i.AffectOf(c.Feature)?.Replaces ?? [])
                {
                    var old = all.FirstOrDefault(x => x.Id == r.Proof);
                    var by = p.Proofs.Where(x => x.Replaces?.Contains(r.Proof) == true).Select(x => x.Id).ToList();
                    L.Add($"  - replaces {r.Proof}{(old is not null ? $" ({old.Description})" : "")}: {r.Reason}{(by.Count > 0 ? $"; now guarded by {string.Join(", ", by)}" : "")}");
                }
            }
            var gained = p.Proofs.Where(x => x.Feature == c.Feature).Select(x => x.Id).ToList();
            if (gained.Count > 0) L.Add($"- Gains: {string.Join(", ", gained)}");
            L.Add("");
        }
        ProofOutcome? Outcome(string id) => run?.Outcomes.FirstOrDefault(x => x.Proof == id);
        if (p.Proofs.Count > 0)
        {
            L.AddRange(["## Proofs", ""]);
            foreach (var pr in p.Proofs)
            {
                var r = Outcome(pr.Id);
                L.Add($"- **{pr.Id}** {(r is not null ? VerdictMark[r.Verdict] : pr.Status)} — {pr.Description} ({pr.Intent}, {pr.Model}/{pr.Subject}){(r?.ReusedFrom is { } at ? $", reused from the run of {at}" : "")}");
                L.AddRange(["", "  ```"]);
                L.AddRange(Notation.Render(pr, models is not null && models.TryGetValue(pr.Model, out var m) ? m : null).Text.Split('\n').Select(x => "  " + x));
                L.AddRange(["  ```", ""]);
                if (r?.Counterexample is { } cx) L.Add($"  - Counterexample: `{Js(cx.Input)}` → `{Js(cx.Output)}`");
                if (!string.IsNullOrEmpty(r?.Note)) L.Add($"  - Note: {r.Note}");
            }
            L.Add("");
        }
        if (run is not null)
        {
            var engines = run.EnginesAgree is { } ea ? ea ? " Engines agree: yes." : " Engines agree: NO." : "";
            L.AddRange(["## Regression", "", $"{run.Outcomes.Count(x => x.Role == "regression")} feature proof(s) ran; {run.Regressions.Count} failed.{engines}", ""]);
            foreach (var id in run.Regressions)
            {
                var r = Outcome(id)!;
                if (r.Verdict == "not-run") continue;
                var detail = r.Counterexample is { } cx ? $": `{Js(cx.Input)}` → `{Js(cx.Output)}`" : !string.IsNullOrEmpty(r.Note) ? $": {r.Note}" : "";
                L.Add($"- ❌ **{id}** ({r.Feature}){detail}");
            }
            foreach (var id in run.ReplacedStillPass) L.Add($"- ⚠️ **{id}** is superseded but still passes: the behavior it guarded may not have changed.");
            foreach (var x in run.Outcomes.Where(x => x.Role == "regression" && x.ReusedFrom is not null)) L.Add($"- **{x.Proof}** reused from the run of {x.ReusedFrom}");
            if (run.Unproved.Count > 0) L.Add($"- Unproved features (no proofs yet): {string.Join(", ", run.Unproved)}");
            L.Add("");
            var notRun = run.Outcomes.Where(x => x.Role != "superseded" && x.Verdict == "not-run").ToList();
            if (notRun.Count > 0)
            {
                L.AddRange(["## Not run on this machine", "", "These proofs could not run here. They are neither proved nor evidenced.", ""]);
                foreach (var r in notRun)
                {
                    var w = p.Waivers?.FirstOrDefault(x => x.Proof == r.Proof);
                    L.Add($"- ⏸ **{r.Proof}** ({r.Feature}){(string.IsNullOrEmpty(r.Note) ? "" : $": {r.Note}")}{(w is null ? "" : $" · not run here, waived by {w.By}: {w.Reason}")}");
                }
                L.Add("");
            }
        }
        if (run is { Ok: true }) L.AddRange(CoverageSection(p, run)); // a failing run has no coverage to report yet
        L.AddRange(Snapshots.FeatureMapSection(p, features));
        L.AddRange(Snapshots.EvidenceSections(p));
        if (p.Decisions.Count > 0)
        {
            L.AddRange(["## Decisions", ""]);
            foreach (var d in p.Decisions)
            {
                var answer = d.Chosen is { } k ? d.Options[k].Label + (d.AnsweredBy is not null ? $" ({d.AnsweredBy})" : "") : "unanswered";
                L.Add($"- **{d.Id}** {d.Question} → {answer}");
            }
            L.Add("");
        }
        if (p.NotPromised.Count > 0)
        {
            L.AddRange(["## Not promised", ""]);
            L.AddRange(p.NotPromised.Select(x => $"- {x}"));
            L.Add("");
        }
        return string.Join("\n", L);
    }

    // -----------------------------------------------------------------------
    // LLM steps: extract (propose, recombine) and derive
    // -----------------------------------------------------------------------

    private static JsonArray ProofView(Feature? u) => new([.. (u?.Proofs ?? []).Select(p => (JsonNode)new JsonObject
    {
        ["id"] = p.Id, ["name"] = p.Name, ["description"] = p.Description,
        ["formal"] = p.Check.Kind == "clause"
            ? (p.Check.Requires is { } r ? Lsl.Show(r) + " => " : "") + Lsl.Show(p.Check.Ensures!)
            : Js(p.Check.Input) + " => " + Lsl.Show(p.Check.Expect!),
    })]);

    /// <summary>The user turn of the propose step: the features and the prose.</summary>
    public static string ProposeUserPrompt(string prose, IReadOnlyList<Feature> features, Proposal? previous = null, IReadOnlyDictionary<string, Model>? models = null)
    {
        var cases = new JsonArray();
        foreach (var u in features)
        {
            var o = new JsonObject { ["slug"] = u.Slug, ["name"] = u.Name, ["description"] = u.Description };
            if (u.Proofs.Count > 0) o["proofs"] = ProofView(u);
            cases.Add(o);
        }
        var reviewed = previous is null ? new JsonArray() : PreviousReviewedIntents(previous);
        var head = reviewed.Count > 0 ? $"{LlmPrompts.ReviewedIntentsRule}\n\n<reviewed-intents>\n{JsJson.Stringify(reviewed, 2)}\n</reviewed-intents>\n\n" : "";
        var fields = Views.ModelFields(models);
        var tail = fields.Count > 0 ? $"\n\n<models>\n{JsJson.Stringify(fields, 2)}\n</models>" : "";
        return $"{head}<features>\n{JsJson.Stringify(cases, 2)}\n</features>{tail}\n\n<prose>\n{prose}\n</prose>";
    }

    /// <summary>The reviewed (not merely proposed) intents of a proposal, as a re-extraction request shows them.</summary>
    public static JsonArray PreviousReviewedIntents(Proposal p) => new([.. p.Intents.Where(i => i.Status != "proposed").Select(i =>
    {
        var o = new JsonObject { ["slug"] = i.Slug, ["status"] = i.Status, ["description"] = i.Description };
        o["affects"] = new JsonArray([.. i.Affects().Select(a =>
        {
            var x = new JsonObject { ["change"] = a.Change, ["feature"] = FeatureSlugOf(p, a.Feature) };
            if (a.Sentence is { } st) { x["sentenceBefore"] = st.Before; x["sentenceAfter"] = st.After; }
            return (JsonNode)x;
        })]);
        o["quote"] = i.Source.Quote;
        if (i.Kinds is { Count: > 0 }) o["kinds"] = new JsonArray([.. i.Kinds.Select(k => (JsonNode)JsonValue.Create(k)!)]);
        if (i.Views is { Count: > 0 }) o["views"] = LastroJson.ToNode(i.Views);
        return (JsonNode)o;
    })]);

    public static LlmRequest ProposeRequest(string prose, IReadOnlyList<Feature> features, Proposal? previous = null, IReadOnlyDictionary<string, Model>? models = null) =>
        new("extract", LlmPrompts.ProposeSystem, ProposeUserPrompt(prose, features, previous, models), (JsonObject)JsonNode.Parse(LlmPrompts.ProposeSchemaJson)!);

    /// <summary>Asks the LLM for a proposal and checks its answer.</summary>
    public static async Task<Proposal> ExtractAsync(AskJson ask, ProposeInput input, CancellationToken cancellationToken = default) =>
        FromExtraction(input, await ask(ProposeRequest(input.Prose, input.Features, input.Previous, input.Models), cancellationToken).ConfigureAwait(false));

    /// <summary>The user turn of a recombination: the feature, its remaining intents and the reviewer's instructions.</summary>
    public static string RecombineUserPrompt(Proposal p, string feature, string? instructions = null)
    {
        var c = p.Features.FirstOrDefault(x => x.Feature == feature || x.Slug == feature) ?? throw new InvalidOperationException($"{feature} is not touched by {p.Id}");
        var intents = new JsonArray([.. p.Intents.Where(i => c.Intents.Contains(i.Id) && i.Status != "rejected")
            .Select(i => (JsonNode)new JsonObject { ["id"] = i.Id, ["change"] = i.AffectOf(c.Feature)?.Change ?? i.Change, ["description"] = i.Description })]);
        var o = new JsonObject { ["feature"] = c.Feature, ["name"] = c.Name, ["before"] = c.Before ?? "", ["intents"] = intents };
        if (!string.IsNullOrEmpty(instructions)) o["instructions"] = instructions;
        return JsJson.Stringify(o, 2);
    }

    public static LlmRequest RecombineRequest(Proposal p, string feature, string? instructions = null) =>
        new("extract", LlmPrompts.RecombineSystem, RecombineUserPrompt(p, feature, instructions), (JsonObject)JsonNode.Parse(LlmPrompts.RecombineSchemaJson)!);

    /// <summary>Asks the LLM to rewrite a feature's description from its remaining intents.</summary>
    public static async Task<(string Name, string After)> RecombineAsync(AskJson ask, Proposal p, string feature, string? instructions = null, CancellationToken cancellationToken = default)
    {
        var a = await ask(RecombineRequest(p, feature, instructions), cancellationToken).ConfigureAwait(false);
        return (S(a?["name"]), S(a?["after"]));
    }

    /// <summary>
    /// The user turn of the derive step: models, subjects, the approved intents, the features they touch with
    /// their proofs, the decisions and what is not promised.
    /// </summary>
    public static string DeriveProofsUserPrompt(Proposal p, IReadOnlyList<Feature> features, ProofSetup setup)
    {
        var forward = ForwardIntents(p);
        var touched = forward.SelectMany(i => i.Affects()).Select(a => a.Feature).ToHashSet(StringComparer.Ordinal);
        var approved = new JsonArray();
        foreach (var i in forward)
        {
            var o = new JsonObject { ["id"] = i.Id, ["description"] = i.Description, ["provability"] = i.Provability };
            if (i.BeyondProofReason is not null) o["beyondProofReason"] = i.BeyondProofReason;
            o["affects"] = new JsonArray([.. i.Affects().Select(a => (JsonNode)new JsonObject { ["change"] = a.Change, ["feature"] = a.Feature, ["replaces"] = LastroJson.ToNode(a.Replaces) })]);
            approved.Add(o);
        }
        var cases = new JsonArray([.. p.Features.Where(c => touched.Contains(c.Feature)).Select(c => (JsonNode)new JsonObject
        {
            ["id"] = c.Feature, ["change"] = c.Change, ["name"] = c.Name, ["before"] = c.Before ?? "", ["after"] = c.After ?? "",
            ["proofs"] = ProofView(features.FirstOrDefault(u => u.Id == c.Feature)),
        })]);
        var decisions = new JsonArray();
        foreach (var d in p.Decisions)
        {
            var o = new JsonObject { ["question"] = d.Question };
            var k = d.Chosen ?? d.Recommended;
            if (k >= 0 && k < d.Options.Count) o["answer"] = d.Options[k].Label;
            decisions.Add(o);
        }
        var models = new JsonObject();
        foreach (var (name, model) in setup.Models) models[name] = LastroJson.ToNode(model);
        return JsJson.Stringify(new JsonObject
        {
            ["models"] = models, ["subjects"] = new JsonArray([.. setup.Subjects.Select(s => (JsonNode)JsonValue.Create(s)!)]), ["approvedIntents"] = approved,
            ["features"] = cases, ["decisions"] = decisions, ["notPromised"] = new JsonArray([.. p.NotPromised.Select(s => (JsonNode)JsonValue.Create(s)!)]),
        }, 2);
    }

    public static LlmRequest DeriveProofsRequest(Proposal p, IReadOnlyList<Feature> features, ProofSetup setup) =>
        new("derive", LlmPrompts.DeriveProofsSystem, DeriveProofsUserPrompt(p, features, setup), (JsonObject)JsonNode.Parse(LlmPrompts.DeriveProofsSchemaJson)!);

    /// <summary>Asks the LLM for the proofs of the approved intents and checks its answer.</summary>
    public static async Task<Proposal> DeriveAsync(AskJson ask, Proposal p, IReadOnlyList<Feature> features, ProofSetup setup, VerifyOptions? opts = null, CancellationToken cancellationToken = default) =>
        FromDerivation(p, features, setup, await ask(DeriveProofsRequest(p, features, setup), cancellationToken).ConfigureAwait(false), opts);

    /// <summary>The forward intents sorted by how their proofs came out in a run: formal, evidenced (with why), beyond proof.</summary>
    public static (List<string> Formal, List<(string Intent, string Reason)> Evidenced, List<(string Intent, string Reason)> Beyond) FormalCoverage(Proposal p, ProposalRun run)
    {
        var formal = new List<string>();
        var evidenced = new List<(string, string)>();
        var beyond = new List<(string, string)>();
        foreach (var it in ForwardIntents(p))
        {
            var proofs = p.Proofs.Where(x => x.Intent == it.Id).ToList();
            if (proofs.Count == 0)
            {
                beyond.Add((it.Id, it.BeyondProofReason ?? (it.Provability == "beyond-proof" ? "unstated" : "no proof derived")));
                continue;
            }
            var outcomes = run.Outcomes.Where(x => x.Role == "proposal" && x.Intent == it.Id).ToList();
            var informal = outcomes.Where(x => x.Verdict != "proved").ToList();
            if (informal.Count == 0 && outcomes.Count == proofs.Count) { formal.Add(it.Id); continue; }
            var reason = string.Join("; ", informal.Select(x => $"{x.Proof}: {(string.IsNullOrEmpty(x.Note) ? InformalReason(proofs.FirstOrDefault(pr => pr.Id == x.Proof)?.Check.Kind, x.Verdict) : x.Note)}"));
            evidenced.Add((it.Id, reason.Length > 0 ? reason : "not every proof ran"));
        }
        return (formal, evidenced, beyond);
    }

    static string InformalReason(string? kind, string verdict) =>
        verdict != "evidenced" ? verdict
        : kind is "scenario" or "driven" ? "a scenario: empirical evidence"
        : kind == "property" ? "a property with no model: action sequences only"
        : "sampled: the domain is too large to enumerate";

    static List<string> CoverageSection(Proposal p, ProposalRun run)
    {
        var c = FormalCoverage(p, run);
        var L = new List<string> { "## Formal coverage", "", $"{c.Formal.Count} intent(s) proved formally, {c.Evidenced.Count} evidenced, {c.Beyond.Count} beyond proof.", "" };
        foreach (var e in c.Evidenced) L.Add($"- {e.Intent} evidenced: {e.Reason}");
        foreach (var b in c.Beyond) L.Add($"- {b.Intent} beyond proof: {b.Reason}");
        if (c.Evidenced.Count > 0 || c.Beyond.Count > 0) L.Add("");
        return L;
    }
}
