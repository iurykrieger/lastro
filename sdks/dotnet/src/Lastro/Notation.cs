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
    /// <summary>A constant: strings quoted, numbers and booleans as written.</summary>
    public static string ValueText(Value v) =>
        EngineProcess.Call<string>("notationValue", v);

    /// <summary>An input or output by its label, when the model gives one, else by its name.</summary>
    public static string Var(string name, Model? model) =>
        EngineProcess.Call<string>("notationVar", name, model);

    /// <summary>One expression on one line.</summary>
    public static string ExprText(Expr e, Model? model) =>
        EngineProcess.Call<string>("notationExpr", e, model);

    /// <summary>The condition lines of one block: each top-level <c>and</c> on its own line.</summary>
    public static IReadOnlyList<Expr> ConditionsOf(Expr e) =>
        EngineProcess.Call<List<Expr>>("conditionsOf", e);

    /// <summary>How many condition lines a proof has: the number of quotes its <c>Because</c> holds.</summary>
    public static int ConditionCount(ProofCheck c) =>
        EngineProcess.Call<int>("conditionCount", c);

    /// <summary>A scenario on one line: its input, then its expectation.</summary>
    public static string ScenarioLine(ProofCheck c, Model? model) =>
        EngineProcess.Call<string>("scenarioLine", c.Input, c.Expect, model);

    /// <summary>Render one proof in the readable notation.</summary>
    public static RenderedProof Render(string slug, string modelName, ProofCheck check, IReadOnlyList<string>? because, Model? model) =>
        EngineProcess.Call<RenderedProof>("renderProof", new { slug, model = modelName, check, because }, model);

    /// <summary>Render a proof entry in the readable notation.</summary>
    public static RenderedProof Render(ProofEntry p, Model? model) =>
        EngineProcess.Call<RenderedProof>("renderProof", p, model);
}
