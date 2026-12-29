using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Lastro;

public enum ValueKind
{
    /// <summary>No value (a missing output field, or JSON null). Never in a valid domain.</summary>
    Missing = 0,
    Bool,
    Number,
    String,
    List,
}

/// <summary>
/// A runtime value: boolean, number, string or a list of values, equal when their contents are.
/// Numbers are doubles, as in JSON, the TypeScript SDK and the engine.
/// </summary>
[JsonConverter(typeof(ValueConverter))]
public readonly struct Value : IEquatable<Value>
{
    // A bool, a double, a string or a Value[]; null when missing.
    private readonly object? _v;

    private Value(object v) => _v = v;

    public ValueKind Kind => _v switch { null => ValueKind.Missing, bool => ValueKind.Bool, double => ValueKind.Number, string => ValueKind.String, _ => ValueKind.List };

    public static readonly Value Missing = default;

    public static Value Of(bool b) => new(b);
    public static Value Of(double n) => new(n);
    public static Value Of(string s) => new(s);
    public static Value Of(IEnumerable<Value> items) => new(items.ToArray());

    /// <summary>Converts a CLR primitive (bool, any integer or floating type, string, JsonElement, Value).</summary>
    public static Value From(object? o) => o switch
    {
        null => Missing,
        Value v => v,
        bool b => Of(b),
        string s => Of(s),
        double d => Of(d),
        float f => Of(f),
        decimal m => Of((double)m),
        int i => Of(i),
        long l => Of(l),
        short s => Of(s),
        byte b => Of(b),
        uint u => Of(u),
        ulong u => Of(u),
        JsonElement e => FromElement(e),
        JsonNode n => FromElement(JsonSerializer.SerializeToElement(n)),
        System.Collections.IEnumerable items => Of(items.Cast<object?>().Select(From)),
        _ => throw new ArgumentException($"not a Lastro value: {o.GetType().Name}"),
    };

    private static Value FromElement(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.True => Of(true),
        JsonValueKind.False => Of(false),
        JsonValueKind.Number => Of(e.GetDouble()),
        JsonValueKind.String => Of(e.GetString()!),
        JsonValueKind.Array => Of(e.EnumerateArray().Select(FromElement)),
        JsonValueKind.Null or JsonValueKind.Undefined => Missing,
        _ => throw new JsonException($"not a Lastro value: {e.GetRawText()}"),
    };

    public static implicit operator Value(bool b) => Of(b);
    public static implicit operator Value(int n) => Of(n);
    public static implicit operator Value(long n) => Of(n);
    public static implicit operator Value(double n) => Of(n);
    public static implicit operator Value(string s) => Of(s);
    public static implicit operator Value(Value[] items) => Of(items);

    public bool IsBool => _v is bool;
    public bool IsNumber => _v is double;
    public bool IsString => _v is string;
    public bool IsList => _v is Value[];

    private T As<T>(string what) => _v is T v ? v : throw new InvalidOperationException($"expected {what}, got {this}");

    public bool AsBool => As<bool>("boolean");
    public double AsNumber => As<double>("number");
    public long AsLong => (long)AsNumber;
    public int AsInt => (int)AsNumber;
    public string AsString => As<string>("string");
    public IReadOnlyList<Value> AsList => As<Value[]>("list");

    /// <summary>The CLR value: bool, string, a number (long when integral, double otherwise) or a list of them.</summary>
    public object? ToObject() => _v switch
    {
        double n when Math.Floor(n) == n && Math.Abs(n) < 9e15 => (long)n,
        Value[] items => items.Select(v => v.ToObject()).ToList(),
        _ => _v,
    };

    public JsonNode? ToNode() => LastroJson.ToNode(this);

    public bool Equals(Value other) => _v is Value[] a && other._v is Value[] b ? a.SequenceEqual(b) : Equals(_v, other._v);

    public override bool Equals(object? obj) => obj is Value v && Equals(v);

    public override int GetHashCode() => _v is Value[] items ? items.Aggregate(items.Length, HashCode.Combine) : _v?.GetHashCode() ?? 0;

    public static bool operator ==(Value a, Value b) => a.Equals(b);
    public static bool operator !=(Value a, Value b) => !a.Equals(b);

    /// <summary>As JSON writes it.</summary>
    public override string ToString() => _v is null ? "undefined" : LastroJson.Serialize(this);
}

public sealed class ValueConverter : JsonConverter<Value>
{
    public override bool HandleNull => true;

    public override Value Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        return Value.From(doc.RootElement);
    }

    public override void Write(Utf8JsonWriter writer, Value value, JsonSerializerOptions options)
    {
        if (value.IsList)
        {
            writer.WriteStartArray();
            foreach (var v in value.AsList) Write(writer, v, options);
            writer.WriteEndArray();
        }
        else JsonSerializer.Serialize(writer, value.ToObject(), options);
    }
}

/// <summary>Named values: a program's input or output.</summary>
public sealed class Env : Dictionary<string, Value>
{
    public Env() : base(StringComparer.Ordinal) { }

    public Env(IEnumerable<KeyValuePair<string, Value>> items) : base(StringComparer.Ordinal)
    {
        foreach (var kv in items) this[kv.Key] = kv.Value;
    }

    /// <summary>Builds an Env from CLR primitives, e.g. <c>Env.From(new() { ["sends"] = "email" })</c>.</summary>
    public static Env From(IEnumerable<KeyValuePair<string, object?>> items) =>
        new(items.Select(kv => new KeyValuePair<string, Value>(kv.Key, Value.From(kv.Value))));

    public Value Get(string key) => TryGetValue(key, out var v) ? v : Value.Missing;

    public Env Copy() => new(this);

    /// <summary>As JSON writes it (insertion order).</summary>
    public override string ToString() => LastroJson.Serialize(this);

    public Dictionary<string, object?> ToObjects() => this.ToDictionary(kv => kv.Key, kv => kv.Value.ToObject(), StringComparer.Ordinal);
}
