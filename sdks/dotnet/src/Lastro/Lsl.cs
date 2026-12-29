using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Lastro;

/// <summary>
/// An LSL (Lastro Spec Language) expression: a JSON AST that is interpreted, never <c>eval</c>ed.
/// <c>{"var":"in.x"}</c> | <c>{"const":1}</c> | <c>{"op":"and","args":[...]}</c> | <c>{"call":"def","args":[...]}</c> |
/// <c>{"forall":"item","in":list,"body":...}</c> (or <c>exists</c>), whose body reads the item by its bare name.
/// Variables are namespaced: <c>in.&lt;input&gt;</c> and <c>out.&lt;output&gt;</c>; def parameters are bare names.
/// </summary>
[JsonConverter(typeof(ExprConverter))]
public abstract record Expr;

public sealed record VarExpr(string Var) : Expr;

public sealed record ConstExpr(Value Const) : Expr;

public sealed record OpExpr(string Op, IReadOnlyList<Expr> Args) : Expr;

public sealed record CallExpr(string Call, IReadOnlyList<Expr> Args) : Expr;

/// <summary>The body holds for every item of the list (<c>forall</c>), or for some (<c>exists</c>).</summary>
public sealed record QuantifierExpr(string Quantifier, string Item, Expr List, Expr Body) : Expr;

public sealed class ExprConverter : JsonConverter<Expr>
{
    public override bool CanConvert(Type type) => typeof(Expr).IsAssignableFrom(type);

    public override Expr Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        return Lsl.FromElement(doc.RootElement);
    }

    public override void Write(Utf8JsonWriter writer, Expr value, JsonSerializerOptions options)
    {
        writer.WriteStartObject();
        switch (value)
        {
            case VarExpr v:
                writer.WriteString("var", v.Var);
                break;
            case ConstExpr c:
                writer.WritePropertyName("const");
                JsonSerializer.Serialize(writer, c.Const, options);
                break;
            case OpExpr o:
                writer.WriteString("op", o.Op);
                writer.WritePropertyName("args");
                JsonSerializer.Serialize(writer, o.Args, options);
                break;
            case CallExpr c:
                writer.WriteString("call", c.Call);
                writer.WritePropertyName("args");
                JsonSerializer.Serialize(writer, c.Args, options);
                break;
            case QuantifierExpr q:
                writer.WriteString(q.Quantifier, q.Item);
                writer.WritePropertyName("in");
                JsonSerializer.Serialize(writer, q.List, options);
                writer.WritePropertyName("body");
                JsonSerializer.Serialize(writer, q.Body, options);
                break;
        }
        writer.WriteEndObject();
    }
}

/// <summary>A named definition shared by clauses (referenced with <c>{"call": name}</c>).</summary>
public sealed class Def
{
    public List<string> Params { get; set; } = [];
    public string? Description { get; set; }
    public Expr Body { get; set; } = L.C(true);
}

/// <summary>Ergonomic LSL builders, as in the TypeScript SDK's <c>L</c>.</summary>
public static class L
{
    public static Expr In(string name) => new VarExpr($"in.{name}");
    public static Expr Out(string name) => new VarExpr($"out.{name}");
    public static Expr V(string name) => new VarExpr(name);
    public static Expr C(Value value) => new ConstExpr(value);
    public static Expr And(params Expr[] args) => new OpExpr("and", args);
    public static Expr Or(params Expr[] args) => new OpExpr("or", args);
    public static Expr Not(Expr a) => new OpExpr("not", [a]);
    public static Expr Implies(Expr a, Expr b) => new OpExpr("implies", [a, b]);
    public static Expr Iff(Expr a, Expr b) => new OpExpr("iff", [a, b]);
    public static Expr Eq(Expr a, Value b) => new OpExpr("eq", [a, C(b)]);
    public static Expr Eq(Expr a, Expr b) => new OpExpr("eq", [a, b]);
    public static Expr Neq(Expr a, Value b) => new OpExpr("neq", [a, C(b)]);
    public static Expr Neq(Expr a, Expr b) => new OpExpr("neq", [a, b]);
    public static Expr Lt(Expr a, Value b) => new OpExpr("lt", [a, C(b)]);
    public static Expr Lt(Expr a, Expr b) => new OpExpr("lt", [a, b]);
    public static Expr Le(Expr a, Value b) => new OpExpr("le", [a, C(b)]);
    public static Expr Le(Expr a, Expr b) => new OpExpr("le", [a, b]);
    public static Expr Gt(Expr a, Value b) => new OpExpr("gt", [a, C(b)]);
    public static Expr Gt(Expr a, Expr b) => new OpExpr("gt", [a, b]);
    public static Expr Ge(Expr a, Value b) => new OpExpr("ge", [a, C(b)]);
    public static Expr Ge(Expr a, Expr b) => new OpExpr("ge", [a, b]);
    public static Expr Add(params Expr[] args) => new OpExpr("add", args);
    public static Expr Sub(Expr a, Expr b) => new OpExpr("sub", [a, b]);
    public static Expr Mul(params Expr[] args) => new OpExpr("mul", args);
    /// <summary>Whole division: the rest (<see cref="Mod"/>) is never negative, and dividing by zero is an error.</summary>
    public static Expr Div(Expr a, Expr b) => new OpExpr("div", [a, b]);
    public static Expr Mod(Expr a, Expr b) => new OpExpr("mod", [a, b]);
    /// <summary>Of a text, in characters, or of a list.</summary>
    public static Expr Length(Expr a) => new OpExpr("length", [a]);
    /// <summary>Joins texts, or lists.</summary>
    public static Expr Concat(params Expr[] args) => new OpExpr("concat", args);
    /// <summary>What lies inside the text from <paramref name="start"/>, <paramref name="length"/> characters long.</summary>
    public static Expr Substring(Expr text, Expr start, Expr length) => new OpExpr("substring", [text, start, length]);
    public static Expr StartsWith(Expr text, Expr prefix) => new OpExpr("startsWith", [text, prefix]);
    public static Expr EndsWith(Expr text, Expr suffix) => new OpExpr("endsWith", [text, suffix]);
    /// <summary>A text inside a text, or an item inside a list.</summary>
    public static Expr Contains(Expr within, Expr what) => new OpExpr("contains", [within, what]);
    /// <summary>The item at a position, from 0; a position outside the list is an error.</summary>
    public static Expr Item(Expr list, Expr position) => new OpExpr("item", [list, position]);
    public static Expr ForAll(string item, Expr list, Expr body) => new QuantifierExpr("forall", item, list, body);
    public static Expr Exists(string item, Expr list, Expr body) => new QuantifierExpr("exists", item, list, body);
    public static Expr Ite(Expr c, Expr a, Expr b) => new OpExpr("ite", [c, a, b]);
    public static Expr OneOf(Expr a, params Value[] values) => new OpExpr("in", [a, .. values.Select(C)]);
    public static Expr Call(string name, params Expr[] args) => new CallExpr(name, args);
}

public sealed class LslException(string message) : Exception(message);

/// <summary>Context of one evaluation: the run's input and output, and the model's defs.</summary>
public sealed record EvalContext(Env Input, Env Output, IReadOnlyDictionary<string, Def>? Defs);

/// <summary>Evaluation, validation, printing and SMT-LIB export of LSL expressions: the engine's.</summary>
public static class Lsl
{
    public static readonly IReadOnlyList<string> Ops =
    [
        "and", "or", "not", "implies", "iff", "eq", "neq", "lt", "le", "gt", "ge", "add", "sub", "mul", "ite", "in",
        "div", "mod", "length", "concat", "substring", "startsWith", "endsWith", "contains", "item",
    ];

    public static Expr Parse(string json) => LastroJson.Deserialize<Expr>(json);

    internal static Expr FromElement(JsonElement e)
    {
        if (e.ValueKind != JsonValueKind.Object) throw new JsonException("LSL: an expression must be a JSON object");
        string Name(JsonElement x) => x.ValueKind == JsonValueKind.String ? x.GetString()! : throw new JsonException("LSL: a name must be a string");
        if (e.TryGetProperty("const", out var c))
            return Value.From(c) is { Kind: not ValueKind.Missing } v ? new ConstExpr(v) : throw new JsonException("LSL: bad const");
        if (e.TryGetProperty("var", out var name)) return new VarExpr(Name(name));
        foreach (var q in new[] { "forall", "exists" })
            if (e.TryGetProperty(q, out var item)) return new QuantifierExpr(q, Name(item), FromElement(e.GetProperty("in")), FromElement(e.GetProperty("body")));
        var args = e.TryGetProperty("args", out var a) && a.ValueKind == JsonValueKind.Array ? a.EnumerateArray().Select(FromElement).ToList() : [];
        if (e.TryGetProperty("call", out var call)) return new CallExpr(Name(call), args);
        if (e.TryGetProperty("op", out var op)) return new OpExpr(Name(op), args);
        throw new JsonException("LSL: expected one of var/const/op/call/forall/exists");
    }

    public static Value Evaluate(Expr e, EvalContext ctx) => EngineProcess.Call<Value>("evaluate", e, ctx);

    public static bool Holds(Expr e, EvalContext ctx) => EngineProcess.Call<bool>("holds", e, ctx);

    /// <summary>What is wrong with an expression for a model; empty when it is well formed.</summary>
    public static List<string> Validate(JsonNode? e, Model model, IReadOnlyList<string>? locals = null, string path = "expr") =>
        EngineProcess.Call<List<string>>("validateExpr", e, model, locals, path);

    public static List<string> Validate(Expr e, Model model, IReadOnlyList<string>? locals = null, string path = "expr") => Validate(LastroJson.ToNode(e), model, locals, path);

    public static HashSet<string> FreeVars(Expr e) => EngineProcess.Call<HashSet<string>>("freeVars", e);

    public static string Show(Expr e) => EngineProcess.Call<string>("show", e);

    /// <summary><c>requires => ensures</c> as an SMT-LIB 2 script that asserts its negation: <c>unsat</c> means that the clause holds for every input and output the domains allow.</summary>
    public static string ToSmtLib(Model model, Expr? requires, Expr ensures) => EngineProcess.Call<string>("toSmtLib", model, new { requires, ensures });

    public static string ToSmtLib(Model model, Clause clause) => ToSmtLib(model, clause.Requires, clause.Ensures);
}
