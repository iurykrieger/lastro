using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>A proof in the readable notation, with each condition line's quote.</summary>
public sealed class RenderedProof
{
    public string Text { get; set; } = "";
    public List<QuotedLine> Lines { get; set; } = [];
}

/// <summary>One condition line (1-based, in the text) and the words it comes from.</summary>
public sealed class QuotedLine
{
    public int Line { get; set; }
    public string Quote { get; set; } = "";
}

/// <summary>
/// The readable notation (P-010): a deterministic, multi-line view of one proof for people, generated
/// from LSL and never parsed back. Byte for byte the TypeScript SDK's <c>renderProof</c>.
/// </summary>
public static class Notation
{
    private static readonly Dictionary<string, double> Prec = new(StringComparer.Ordinal)
    {
        ["implies"] = 1, ["iff"] = 1, ["or"] = 2, ["and"] = 3, ["not"] = 4,
        ["eq"] = 5, ["neq"] = 5, ["lt"] = 5, ["le"] = 5, ["gt"] = 5, ["ge"] = 5, ["in"] = 5,
        ["add"] = 6, ["sub"] = 6, ["mul"] = 7,
    };

    private static readonly Dictionary<string, string> Word = new(StringComparer.Ordinal)
    {
        ["implies"] = "implies", ["iff"] = "exactly when", ["or"] = "or", ["and"] = "and",
        ["eq"] = "=", ["neq"] = "!=", ["lt"] = "<", ["le"] = "<=", ["gt"] = ">", ["ge"] = ">=",
        ["add"] = "+", ["sub"] = "-", ["mul"] = "*",
    };

    private static readonly HashSet<string> Associative = new(StringComparer.Ordinal) { "and", "or", "add", "mul" };

    private static string Str(string s) => "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";

    /// <summary>A constant: strings quoted, numbers and booleans as written.</summary>
    public static string ValueText(Value v) => v.Kind switch
    {
        ValueKind.String => Str(v.AsString),
        ValueKind.Number => JsJson.Number(v.AsNumber),
        ValueKind.Bool => v.AsBool ? "true" : "false",
        _ => "null",
    };

    /// <summary>An input or output by its label, when the model gives one, else by its name.</summary>
    public static string Var(string name, Model? model)
    {
        string ns, rest;
        if (name.StartsWith("in.", StringComparison.Ordinal)) (ns, rest) = ("input", name[3..]);
        else if (name.StartsWith("out.", StringComparison.Ordinal)) (ns, rest) = ("output", name[4..]);
        else return name;
        var table = ns == "input" ? model?.Inputs : model?.Outputs;
        if (table is not null && table.TryGetValue(rest, out var d) && !string.IsNullOrEmpty(d.Label)) return $"{ns} {Str(d.Label)}";
        return $"{ns}.{rest}";
    }

    private static double PrecOf(Expr e) => e is OpExpr o ? (o.Op == "ite" ? 0 : Prec[o.Op]) : 9;

    /// <summary>One expression on one line.</summary>
    public static string ExprText(Expr e, Model? model) => ExprText(e, model, 0, null);

    private static string ExprText(Expr e, Model? model, double parent, string? parentOp)
    {
        var text = Bare(e, model);
        if (e is not OpExpr o) return text;
        var p = PrecOf(e);
        var mixed = o.Op == "and" && parentOp == "or";
        var wrap = parent > 0 && (p < parent || (p == parent && !(o.Op == parentOp && Associative.Contains(o.Op))) || o.Op == "ite" || mixed);
        return wrap ? $"({text})" : text;
    }

    private static string Bare(Expr e, Model? model)
    {
        switch (e)
        {
            case ConstExpr c:
                return ValueText(c.Const);
            case VarExpr v:
                return Var(v.Var, model);
            case CallExpr call:
                return $"{call.Call}({string.Join(", ", call.Args.Select(a => ExprText(a, model, 0, null)))})";
            case OpExpr o:
                var a = o.Args;
                var p = PrecOf(e);
                switch (o.Op)
                {
                    case "not":
                        return "not " + ExprText(a[0], model, p, o.Op);
                    case "ite":
                        return $"if {ExprText(a[0], model, 0, null)} then {ExprText(a[1], model, 0, null)} else {ExprText(a[2], model, 0, null)}";
                    case "in":
                        return $"{ExprText(a[0], model, p + 0.5, o.Op)} is one of {{{string.Join(", ", a.Skip(1).Select(x => ExprText(x, model, 0, null)))}}}";
                }
                var tight = Associative.Contains(o.Op) ? p : p + 0.5;
                return string.Join($" {Word[o.Op]} ", a.Select((x, i) => ExprText(x, model, i == 0 && o.Op == "sub" ? p - 0.5 : tight, o.Op)));
            default:
                return "?";
        }
    }

    /// <summary>The condition lines of one block: each top-level <c>and</c> on its own line.</summary>
    public static IReadOnlyList<Expr> ConditionsOf(Expr e) => e is OpExpr { Op: "and" } o ? o.Args : [e];

    /// <summary>How many condition lines a proof has: the number of quotes its <c>Because</c> holds.</summary>
    public static int ConditionCount(ProofCheck c) => c.Kind switch
    {
        "scenario" => 1,
        "driven" => DrivenSteps(c).Count,
        "property" => c.Invariant is null ? 0 : ConditionsOf(c.Invariant).Count,
        _ => (c.Requires is null ? 0 : ConditionsOf(c.Requires).Count) + (c.Ensures is null ? 0 : ConditionsOf(c.Ensures).Count),
    };

    internal static List<JsonObject> DrivenSteps(ProofCheck c) =>
        c.Steps is JsonArray a ? a.OfType<JsonObject>().ToList() : new List<JsonObject>();

    /// <summary>A value in a driven step: a constant as the notation prints it, anything else as canonical JSON.</summary>
    private static string AnyText(JsonNode? v) => v switch
    {
        null => "null",
        JsonValue x when x.GetValueKind() is JsonValueKind.String or JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False => ValueText(Value.From(x)),
        _ => JsJson.Canonical(v),
    };

    /// <summary>The fields of a driven step's input or expectation, sorted by name ("nothing" when empty).</summary>
    internal static string Fields(JsonNode? o)
    {
        if (o is not JsonObject obj || obj.Count == 0) return "nothing";
        var keys = obj.Select(kv => kv.Key).ToList();
        keys.Sort(StringComparer.Ordinal);
        return string.Join(", ", keys.Select(k => $"{k} = {AnyText(obj[k])}"));
    }

    private static (string Kind, string Locator) SurfaceOf(ProofCheck c) =>
        (c.Surface?["kind"]?.GetValue<string>() ?? "", c.Surface?["locator"]?.GetValue<string>() ?? "");

    private static readonly Regex Space = new(@"\s+");

    private static string QuoteLine(string q) => $"-- \"{Space.Replace(q, " ").Trim()}\"";

    internal static List<string> SortedKeys(Env input)
    {
        var keys = input.Keys.ToList();
        keys.Sort(StringComparer.Ordinal);
        return keys;
    }

    /// <summary>A scenario on one line: its input, then its expectation.</summary>
    public static string ScenarioLine(ProofCheck c, Model? model)
    {
        var input = c.Input ?? new Env();
        return $"given {string.Join(", ", SortedKeys(input).Select(k => $"{Var("in." + k, model)} = {ValueText(input[k])}"))} expect {ExprText(c.Expect!, model)}";
    }

    /// <summary>Render one proof in the readable notation.</summary>
    public static RenderedProof Render(string id, string modelName, ProofCheck check, IReadOnlyList<string>? because, Model? model)
    {
        var output = new List<string> { $"proof {id} on {modelName}" };
        var lines = new List<QuotedLine>();
        IReadOnlyList<string> b = because ?? Array.Empty<string>();
        var n = 0;
        string? At(int i) => i < b.Count && !string.IsNullOrWhiteSpace(b[i]) ? b[i] : null;
        void Cond(string text)
        {
            var q = At(n++);
            if (q is not null) output.Add("  " + QuoteLine(q));
            output.Add(text);
            if (q is not null) lines.Add(new QuotedLine { Line = output.Count, Quote = q });
        }
        void Block(string head, Expr e)
        {
            output.Add(head);
            var conds = ConditionsOf(e);
            // With several conditions, each one is an operand of the block's `and`: an `or`, an implication or an `if`
            // is parenthesized so the line cannot be misread. A single condition needs no parentheses.
            var many = conds.Count > 1;
            for (var i = 0; i < conds.Count; i++) Cond((i == 0 ? "  " : "  and ") + ExprText(conds[i], model, many ? Prec["and"] : 0, many ? "and" : null));
        }
        if (check.Kind == "clause")
        {
            if (check.Requires is not null) Block("when", check.Requires);
            if (check.Ensures is not null) Block("ensures", check.Ensures);
        }
        else if (check.Kind == "machine")
        {
            // A state-machine clause: an invariant holds in every reachable state, a step relates a state (input.*)
            // to the next one (output.*), a reach names a state some interleaving gets to.
            if (check.Clause == "invariant") Block("always", check.Ensures!);
            else if (check.Clause == "reach") Block("reachable", check.Ensures!);
            else
            {
                if (check.Requires is not null) Block("when", check.Requires);
                Block("after each step", check.Ensures!);
            }
        }
        else if (check.Kind == "driven")
        {
            var (kind, locator) = SurfaceOf(check);
            output.Add($"on {kind} {Str(locator)}");
            if (check.Tolerance is { } t && t != 0) output.Add($"within {ValueText(Value.Of(t))} of the reference screen");
            output.Add("steps");
            var steps = DrivenSteps(check);
            for (var i = 0; i < steps.Count; i++) Cond($"  {i + 1}. given {Fields(steps[i]["input"])} expect {Fields(steps[i]["expect"])}");
        }
        else if (check.Kind == "property")
        {
            var (kind, locator) = SurfaceOf(check);
            output.Add($"on {kind} {Str(locator)}");
            output.Add("actions");
            if (check.Actions is JsonArray actions) foreach (var a in actions) output.Add("  " + JsJson.Canonical(a));
            if (check.Invariant is not null) Block("always", check.Invariant);
        }
        else
        {
            var q = At(0);
            if (q is not null) output.Add(QuoteLine(q));
            output.Add("given");
            if (q is not null) lines.Add(new QuotedLine { Line = output.Count, Quote = q });
            var input = check.Input ?? new Env();
            foreach (var k in SortedKeys(input)) output.Add($"  {Var("in." + k, model)} = {ValueText(input[k])}");
            output.Add("expect");
            output.Add("  " + ExprText(check.Expect!, model));
        }
        return new RenderedProof { Text = string.Join("\n", output), Lines = lines };
    }

    /// <summary>Render a proof entry in the readable notation.</summary>
    public static RenderedProof Render(ProofEntry p, Model? model) => Render(p.Id, p.Model, p.Check, p.Because, model);

    /// <summary>The plan as it is hashed: model labels are display-only and never part of a hash.</summary>
    public static ProofPlan WithoutLabels(ProofPlan plan)
    {
        static Dictionary<string, Domain> Strip(Dictionary<string, Domain> t)
        {
            var o = new Dictionary<string, Domain>(StringComparer.Ordinal);
            foreach (var (k, d) in t) o[k] = new Domain { Type = d.Type, Values = d.Values, Min = d.Min, Max = d.Max, Examples = d.Examples };
            return o;
        }
        var m = new Model { Name = plan.Model.Name, Inputs = Strip(plan.Model.Inputs), Outputs = Strip(plan.Model.Outputs), Defs = plan.Model.Defs };
        return new ProofPlan { Lastro = plan.Lastro, ArtifactHash = plan.ArtifactHash, Model = m, Clauses = plan.Clauses, Assumptions = plan.Assumptions, Scenarios = plan.Scenarios, BeyondProof = plan.BeyondProof };
    }
}
