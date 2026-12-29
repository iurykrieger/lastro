namespace Lastro;

/// <summary>
/// A value domain for a model input or output: <c>bool</c>, <c>enum</c>, <c>int</c> (optionally bounded),
/// <c>string</c>, <c>decimal</c> or <c>list</c>. A model whose inputs are all finite can be verified by exhaustive enumeration,
/// which is a complete proof over the declared domain.
/// </summary>
public sealed class Domain
{
    /// <summary>"bool", "enum", "int", "string", "decimal" or "list".</summary>
    public string Type { get; set; } = "bool";
    public List<Value>? Values { get; set; }
    public double? Min { get; set; }
    public double? Max { get; set; }
    public List<string>? Examples { get; set; }
    /// <summary>Digits after the point of a decimal (2 when absent).</summary>
    public int? Places { get; set; }
    /// <summary>What a list holds; <see cref="Max"/> is how many items it can have.</summary>
    public Domain? Items { get; set; }
    /// <summary>Display-only name for the readable notation; never part of a domain, a verdict or a hash.</summary>
    public string? Label { get; set; }
}

/// <summary>Domain builders, as in the TypeScript SDK (<c>D.bool()</c>, <c>D.enum(...)</c>...).</summary>
public static class D
{
    public static Domain Bool() => new() { Type = "bool" };
    public static Domain Enum(params Value[] values) => new() { Type = "enum", Values = [.. values] };
    public static Domain Int(double? min = null, double? max = null) => new() { Type = "int", Min = min, Max = max };
    public static Domain String(params string[] examples) => new() { Type = "string", Examples = [.. examples] };
    /// <summary>Exact decimals with up to <paramref name="places"/> digits after the point (2 when absent).</summary>
    public static Domain Decimal(double? min = null, double? max = null, int? places = null) => new() { Type = "decimal", Min = min, Max = max, Places = places };
    /// <summary>Lists of up to <paramref name="max"/> items.</summary>
    public static Domain List(Domain items, int? max = null) => new() { Type = "list", Items = items, Max = max };
}

/// <summary>The values of a domain and of a table of domains, as the engine enumerates them.</summary>
public static class Domains
{
    /// <summary>How many values the domain has; infinity when it has no limit.</summary>
    public static double Size(Domain d) => EngineProcess.Call<double?>("domainSize", d) ?? double.PositiveInfinity;

    public static double SpaceSize(IReadOnlyDictionary<string, Domain> table) => EngineProcess.Call<double?>("spaceSize", table) ?? double.PositiveInfinity;

    public static IEnumerable<Value> Enumerate(Domain d) => EnumerateSpace(new Dictionary<string, Domain> { ["v"] = d }).Select(e => e["v"]);

    /// <summary>Cartesian product of finite domains, keys in ordinal order, last key varying fastest.</summary>
    public static IEnumerable<Env> EnumerateSpace(IReadOnlyDictionary<string, Domain> table) => EngineProcess.Call<List<Env>>("enumerateSpace", table);

    public static bool Contains(Domain d, Value v) => EngineProcess.Call<bool>("inDomain", v, d);
}
