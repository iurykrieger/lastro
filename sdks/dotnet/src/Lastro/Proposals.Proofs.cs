using System.Text.Json.Nodes;

namespace Lastro;

// Derivation, proving, applying, and feedback of proposal/v1 (see Proposals.cs).
/// <summary>A result a run took from an earlier one, with the date of that run.</summary>
public sealed record Reused(string Proof, string At);

public static partial class Proposals
{
    /// <summary>The results a run reused from earlier runs.</summary>
    public static List<Reused> ReusedOf(IEnumerable<ProofOutcome> outcomes) => EngineProcess.Call<List<Reused>>("reusedOf", outcomes);

    /// <summary>
    /// Checks the derive step's answer and attaches the pending proofs. When derivation returns decisions
    /// (or the new clauses contradict each other), the proposal goes back to review with no proof kept.
    /// </summary>
    public static async Task<Proposal> FromDerivationAsync(Proposal p, IReadOnlyList<Feature> features, ProofSetup setup, JsonNode? answer, VerifyOptions? opts = null) =>
        await Task.Run(() => EngineProcess.Call<Proposal>("proofsFromDerivation", p, features, Setup(setup), answer, Engine.OptionsOf(opts))).ConfigureAwait(false);

    /// <summary>
    /// Runs proofs, grouped in pairs of model and subject, on the engine. The code runs once per distinct input, and that
    /// table serves every clause and every scenario. The order of the outcomes is the order of the proofs, wherever and whenever each pair ran.
    /// </summary>
    public static async Task<List<ProofOutcome>> RunProofsAsync(IReadOnlyList<(ProofEntry Proof, string Role)> proofs, RunOptions o) =>
        (await RunWorkAsync(o, false, "listedRun", proofs.Select(x => new RoleProof(x.Proof, x.Role))).ConfigureAwait(false)).Outcomes;

    /// <summary>
    /// Runs the proposal's proofs and every feature's proofs except the superseded ones (a failing one is
    /// a regression). Superseded proofs run too, only to note the ones that still pass.
    /// </summary>
    public static async Task<(Proposal Proposal, ProposalRun Run)> ProveAsync(Proposal p, IReadOnlyList<Feature> features, RunOptions o)
    {
        var (outcomes, charts) = await RunWorkAsync(o, true, "proposalRun", p, features).ConfigureAwait(false);
        var next = EngineProcess.Call<Proposal>("afterProposalRun", p, features, outcomes, charts);
        return (next, next.LastRun!);
    }

    /// <summary>Runs every feature's passed proofs alone (<c>regress</c>).</summary>
    public static async Task<ProposalRun> RegressAsync(IReadOnlyList<Feature> features, RunOptions o)
    {
        var (outcomes, _) = await RunWorkAsync(o, false, "regressRun", features).ConfigureAwait(false);
        return EngineProcess.Call<ProposalRun>("afterRegressRun", features, outcomes);
    }

    // -----------------------------------------------------------------------
    // Apply
    // -----------------------------------------------------------------------

    /// <summary>The last run's failures that block apply: every failing proposal proof or regression, except a waived not-run regression.</summary>
    public static List<ProofOutcome> BlockingOf(Proposal p) =>
        EngineProcess.Call<List<ProofOutcome>>("blockingOf", p);

    /// <summary>The regressions of the last run that could not run here: the ones a reviewer can waive, each with its waiver if given.</summary>
    public static List<(ProofOutcome Outcome, Waiver? Waiver)> WaivableOf(Proposal p) =>
        [.. EngineProcess.Call<List<Waivable>>("waivableOf", p).Select(w => (w.Outcome, w.Waiver))];

    /// <summary>
    /// Corrects the problem the proposal solves, at any stage after the draft. It is outside what approval binds: the hash,
    /// the status and every approval stay as they are.
    /// </summary>
    public static Proposal CorrectProblem(Proposal p, string by, string text) =>
        EngineProcess.Call<Proposal>("correctProblem", p, by, text);

    /// <summary>
    /// Waive a regression that could not run on this machine: a reviewer records why it may be applied anyway. Only a
    /// regression whose verdict in the last run is not-run can be waived; the submitter only when the policy lets the
    /// submitter approve; never an agent. A waived proof stays not-run: it is never proved or evidenced.
    /// </summary>
    public static Proposal WaiveNotRun(Proposal p, string proof, string by, string reason, string? at = null) =>
        EngineProcess.Call<Proposal>("waiveNotRun", p, proof, by, reason, at);

    /// <summary>
    /// Applies p under an enforcement level: required needs every proof passed; warn needs a run but lets failures through;
    /// none needs no proofs. A proof that had not passed joins its feature as pending.
    /// </summary>
    public static Applied Apply(Proposal p, IReadOnlyList<Feature> features, string enforcement = "required") =>
        EngineProcess.Call<Applied>("applyProposal", p, features, enforcement);

    /// <summary>The last run's failures as a brief for whoever writes the code.</summary>
    public static string Feedback(Proposal p, IReadOnlyList<Feature> features) =>
        EngineProcess.Call<string>("proposalFeedback", p, features);

    /// <summary>The user turn of the propose step: the features and the prose.</summary>
    public static string ProposeUserPrompt(string prose, IReadOnlyList<Feature> features, Proposal? previous = null, IReadOnlyDictionary<string, Model>? models = null) =>
        ProposeRequest(prose, features, previous, models).User;

    /// <summary>The reviewed (not merely proposed) intents of a proposal, as a re-extraction request shows them.</summary>
    public static JsonArray PreviousReviewedIntents(Proposal p) =>
        EngineProcess.Call<JsonArray>("previousReviewedIntents", p);

    public static LlmRequest ProposeRequest(string prose, IReadOnlyList<Feature> features, Proposal? previous = null, IReadOnlyDictionary<string, Model>? models = null) =>
        EngineProcess.Call<LlmRequest>("proposeAsk", prose, features, previous, models);

    /// <summary>Asks the LLM for a proposal and checks its answer.</summary>
    public static async Task<Proposal> ExtractAsync(AskJson ask, ProposeInput input, CancellationToken cancellationToken = default) =>
        FromExtraction(input, await ask(ProposeRequest(input.Prose, input.Features, input.Previous, input.Models), cancellationToken).ConfigureAwait(false));

    /// <summary>The user turn of a recombination: the feature, its remaining intents and the reviewer's instructions.</summary>
    public static string RecombineUserPrompt(Proposal p, string feature, string? instructions = null) =>
        RecombineRequest(p, feature, instructions).User;

    public static LlmRequest RecombineRequest(Proposal p, string feature, string? instructions = null) =>
        EngineProcess.Call<LlmRequest>("recombineAsk", p, feature, instructions);

    /// <summary>Asks the LLM to rewrite a feature's description from its remaining intents.</summary>
    public static async Task<(string Name, string After)> RecombineAsync(AskJson ask, Proposal p, string feature, string? instructions = null, CancellationToken cancellationToken = default)
    {
        var answer = await ask(RecombineRequest(p, feature, instructions), cancellationToken).ConfigureAwait(false);
        return ((string?)answer?["name"] ?? "", (string?)answer?["after"] ?? "");
    }

    /// <summary>
    /// The user turn of the derive step: models, subjects, the approved intents, the features they touch with
    /// their proofs, the decisions and what is not promised.
    /// </summary>
    public static string DeriveProofsUserPrompt(Proposal p, IReadOnlyList<Feature> features, ProofSetup setup) =>
        DeriveProofsRequest(p, features, setup).User;

    public static LlmRequest DeriveProofsRequest(Proposal p, IReadOnlyList<Feature> features, ProofSetup setup) =>
        EngineProcess.Call<LlmRequest>("deriveProofsAsk", p, features, ModelsOf(setup), setup.Subjects);

    /// <summary>Asks the LLM for the proofs of the approved intents and checks its answer.</summary>
    public static async Task<Proposal> DeriveAsync(AskJson ask, Proposal p, IReadOnlyList<Feature> features, ProofSetup setup, VerifyOptions? opts = null, CancellationToken cancellationToken = default) =>
        await FromDerivationAsync(p, features, setup, await ask(DeriveProofsRequest(p, features, setup), cancellationToken).ConfigureAwait(false), opts).ConfigureAwait(false);

    /// <summary>The forward intents sorted by how their proofs came out in a run: formal, evidenced (with why), beyond proof.</summary>
    public static (List<string> Formal, List<(string Intent, string Reason)> Evidenced, List<(string Intent, string Reason)> Beyond) FormalCoverage(Proposal p, ProposalRun run)
    {
        var c = EngineProcess.Call<Coverage>("formalCoverage", p, run);
        return (c.Formal, [.. c.Evidenced.Select(x => (x.Intent, x.Reason))], [.. c.Beyond.Select(x => (x.Intent, x.Reason))]);
    }

    private sealed record RoleProof(ProofEntry Proof, string Role);

    private sealed record WorkPair(string Model, string Subject, List<int> Proofs);

    /// <summary>What a run needs: the proofs a driver runs, the ones the code answers, by model and subject, and what is known without running anything.</summary>
    private sealed record Work(List<RoleProof> Proofs, List<int> Driven, List<WorkPair> Pairs, List<JsonArray> Known);

    private sealed record PairRun(List<JsonObject> Outcomes, string? Chart = null);

    private sealed record Waivable(ProofOutcome Outcome, Waiver? Waiver = null);

    private sealed record Because(string Intent, string Reason);

    private sealed record Coverage(List<string> Formal, List<Because> Evidenced, List<Because> Beyond);

    private static Dictionary<string, object> ModelsOf(IReadOnlyDictionary<string, Model> models, IReadOnlyDictionary<string, MachineModel>? machines)
    {
        var all = new Dictionary<string, object>(StringComparer.Ordinal);
        foreach (var (name, m) in models) all[name] = m;
        foreach (var (name, m) in machines ?? new Dictionary<string, MachineModel>()) all.TryAdd(name, m);
        return all;
    }

    private static Dictionary<string, object> ModelsOf(ProofSetup s) => ModelsOf(s.Models, s.Machines);

    private static object Setup(ProofSetup s) => new { models = ModelsOf(s), s.Subjects };

    /// <summary>
    /// Asks the engine what a run needs (<paramref name="name"/> is the call that says it), runs it with the subjects of
    /// <paramref name="o"/> and returns the outcomes in the order of the proofs, and the diagrams of the machines when
    /// <paramref name="draw"/> asks for them.
    /// </summary>
    private static async Task<(List<ProofOutcome> Outcomes, Dictionary<string, string> Charts)> RunWorkAsync(RunOptions o, bool draw, string name, params object?[] args)
    {
        var models = ModelsOf(o.Models, o.Machines);
        var work = EngineProcess.Call<Work>(name, [.. args, models, o.Subjects.Keys]);
        var outcomes = new ProofOutcome[work.Proofs.Count];
        var charts = new Dictionary<string, string>(StringComparer.Ordinal);
        void Keep(int i, object? r) => outcomes[i] = EngineProcess.Call<ProofOutcome>("outcome", work.Proofs[i], r);
        foreach (var k in work.Known) Keep((int)k[0]!, k[1]);
        foreach (var i in work.Driven) Keep(i, await DriveAsync(o.Drive, work.Proofs[i].Proof).ConfigureAwait(false));
        foreach (var pair in work.Pairs)
        {
            var proofs = pair.Proofs.Select(i => work.Proofs[i]).ToList();
            var request = new
            {
                model = models[pair.Model], proofs = proofs.Select(x => x.Proof),
                drawn = proofs.Where(x => draw && x.Role == "proposal" && x.Proof.Check.Kind == "machine").Select(x => x.Proof.Slug), options = Engine.OptionsOf(o.Verify),
            };
            var r = await EngineProcess.RunAsync<PairRun>("pair", request, o.Subjects[pair.Subject]).ConfigureAwait(false);
            foreach (var x in r.Outcomes) Keep(pair.Proofs[proofs.FindIndex(p => p.Proof.Slug == (string)x["proof"]!)], x);
            if (r.Chart is not null) charts.TryAdd(pair.Model, r.Chart);
        }
        return ([.. outcomes], charts);
    }

    private static async Task<DrivenOutcome> DriveAsync(IDriveRunner? drive, ProofEntry proof)
    {
        if (drive is null) return new DrivenOutcome("not-run", false, Note: "no driver runner: driven scenarios and properties run with Drivers");
        try { return await drive.RunAsync(proof).ConfigureAwait(false); }
        catch (Exception e) when (e is not EngineException)
        {
            return SetupError.Is(e) ? new DrivenOutcome("not-run", false, Note: $"setup: {e.Message}") : new DrivenOutcome("violated", false, Note: e.Message);
        }
    }
}
