using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>An established proof with no quotes, and the text its quotes must come from.</summary>
public sealed record QuoteTarget(ProofEntry Proof, string Text);

/// <summary>The use cases whose proofs gained quotes, and the proofs quoted.</summary>
public sealed class QuoteBackfill
{
    public List<UseCase> UseCases { get; set; } = [];
    public List<string> Quoted { get; set; } = [];
}

// Quotes for established proofs (lastro derive --quotes, P-010), ported from the TS SDK's usecase-proofs.ts:
// link every proof with no quotes to the words it checks. Only Because changes; checks and verdicts stay.
public static partial class Proposals
{
    /// <summary>A proof's condition lines in the readable notation, in the order its quotes follow.</summary>
    public static List<string> ConditionLines(ProofEntry p, Model? model)
    {
        var c = p.Check;
        // A prompt, so the one-line symbol notation (Show) the other prompts use, not the readable notation.
        if (c.Kind == "scenario")
        {
            var input = c.Input ?? new Env();
            return [$"given {string.Join(", ", Notation.SortedKeys(input).Select(k => $"in.{k} = {Notation.ValueText(input[k])}"))}; expect {Lsl.Show(c.Expect!)}"];
        }
        if (c.Kind == "driven")
        {
            var steps = Notation.DrivenSteps(c);
            return [.. steps.Select((s, i) => $"step {i + 1}: given {JsJson.Canonical(s["input"] ?? new JsonObject())}; expect {JsJson.Canonical(s["expect"] ?? new JsonObject())}")];
        }
        var conds = new List<Expr>();
        if (c.Kind == "property" && c.Invariant is not null) conds.AddRange(Notation.ConditionsOf(c.Invariant));
        if (c.Requires is not null) conds.AddRange(Notation.ConditionsOf(c.Requires));
        if (c.Ensures is not null) conds.AddRange(Notation.ConditionsOf(c.Ensures));
        return [.. conds.Select(Lsl.Show)];
    }

    /// <summary>
    /// Every proof of the use cases with no quotes, with its text: the description of the intent it checks (from the
    /// proposal that derived it), or else its use case's.
    /// </summary>
    public static List<QuoteTarget> QuoteTargets(IReadOnlyList<UseCase> useCases, IReadOnlyList<Proposal> proposals)
    {
        var intents = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var p in proposals) foreach (var i in p.Intents) intents[i.Id] = i.Description;
        return [.. useCases.SelectMany(u => u.Proofs.Where(x => x.Because is not { Count: > 0 })
            .Select(x => new QuoteTarget(x, x.Intent is { } id && intents.TryGetValue(id, out var d) && d != "" ? d : u.Description)))];
    }

    /// <summary>Checks the quotes and attaches them. The checks themselves never change.</summary>
    public static QuoteBackfill FromQuotes(IReadOnlyList<UseCase> useCases, IReadOnlyList<QuoteTarget> targets, JsonNode? answer)
    {
        var problems = new List<string>();
        var byId = targets.ToDictionary(t => t.Proof.Id, StringComparer.Ordinal);
        var got = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        var answered = new HashSet<string>(StringComparer.Ordinal);
        foreach (var x in A(answer?["proofs"]))
        {
            var id = S(x?["proof"]);
            answered.Add(id);
            if (!byId.TryGetValue(id, out var t))
            {
                problems.Add($"{id}: not one of the proofs to quote");
                continue;
            }
            var because = A(x?["because"]).Select(S).ToList();
            if (because.Count == 0)
            {
                problems.Add($"{id}.because: needs {Notation.ConditionCount(t.Proof.Check)} quote(s), got 0");
                continue;
            }
            if (BecauseFromAnswer(id, because, t.Proof.Check, t.Text, problems) is { } b) got[id] = b;
        }
        foreach (var t in targets)
            if (!answered.Contains(t.Proof.Id)) problems.Add($"{t.Proof.Id}: no quotes returned");
        if (problems.Count > 0) throw new ProposalException(problems);
        var changed = new List<UseCase>();
        foreach (var u in useCases)
        {
            if (!u.Proofs.Any(x => got.ContainsKey(x.Id))) continue;
            var v = LastroJson.Clone(u);
            foreach (var pr in v.Proofs) if (got.TryGetValue(pr.Id, out var b)) pr.Because = b;
            changed.Add(v);
        }
        return new QuoteBackfill { UseCases = changed, Quoted = [.. targets.Where(t => got.ContainsKey(t.Proof.Id)).Select(t => t.Proof.Id)] };
    }

    /// <summary>The user turn of the quotes step, built like the TS SDK's.</summary>
    public static string QuoteProofsUserPrompt(IReadOnlyList<QuoteTarget> targets, IReadOnlyDictionary<string, Model> models) =>
        JsJson.Stringify(new JsonObject
        {
            ["proofs"] = new JsonArray([.. targets.Select(t => (JsonNode)new JsonObject
            {
                ["proof"] = t.Proof.Id,
                ["text"] = t.Text,
                ["conditions"] = new JsonArray([.. ConditionLines(t.Proof, models.TryGetValue(t.Proof.Model, out var m) ? m : null).Select(s => (JsonNode)JsonValue.Create(s)!)]),
            })]),
        }, 2);

    public static LlmRequest QuoteProofsRequest(IReadOnlyList<QuoteTarget> targets, IReadOnlyDictionary<string, Model> models) =>
        new("derive", LlmPrompts.QuoteProofsSystem, QuoteProofsUserPrompt(targets, models), (JsonObject)JsonNode.Parse(LlmPrompts.QuoteProofsSchemaJson)!);

    /// <summary>Asks the LLM (step "derive") for the quotes of every established proof with none.</summary>
    public static async Task<QuoteBackfill> QuoteProofsAsync(AskJson ask, IReadOnlyList<UseCase> useCases, IReadOnlyList<Proposal> proposals, IReadOnlyDictionary<string, Model> models, CancellationToken cancellationToken = default)
    {
        var targets = QuoteTargets(useCases, proposals);
        if (targets.Count == 0) return new QuoteBackfill();
        var answer = await ask(QuoteProofsRequest(targets, models), cancellationToken).ConfigureAwait(false);
        return FromQuotes(useCases, targets, answer);
    }
}
