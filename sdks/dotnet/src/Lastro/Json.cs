using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Lastro;

/// <summary>
/// JSON plumbing shared by every Lastro artifact. The wire format is the one the
/// TypeScript SDK and the <c>lastro</c> CLI use (camelCase, kebab-case enums, absent
/// instead of null), so a <c>.lastro/</c> workspace written by one SDK is read by the other.
/// </summary>
public static class LastroJson
{
    /// <summary>Serializer options for every Lastro type.</summary>
    public static readonly JsonSerializerOptions Options = Create(indented: false);

    /// <summary>Same as <see cref="Options"/>, indented with two spaces (the CLI's file format).</summary>
    public static readonly JsonSerializerOptions Indented = Create(indented: true);

    private static JsonSerializerOptions Create(bool indented)
    {
        var o = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            DictionaryKeyPolicy = null,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
            WriteIndented = indented,
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            NumberHandling = JsonNumberHandling.Strict,
            // An expression held as one of its kinds, whose own type does not inherit the attribute of Expr.
            Converters = { new ExprConverter() },
        };
        o.MakeReadOnly(populateMissingResolver: true);
        return o;
    }

    public static string Serialize<T>(T value, bool indented = false) =>
        JsonSerializer.Serialize(value, indented ? Indented : Options);

    public static T Deserialize<T>(string json) =>
        JsonSerializer.Deserialize<T>(json, Options) ?? throw new JsonException($"null {typeof(T).Name}");

    public static JsonNode? ToNode<T>(T value) => JsonSerializer.SerializeToNode(value, Options);

    public static T FromNode<T>(JsonNode? node) =>
        node is null ? throw new JsonException($"null {typeof(T).Name}") : node.Deserialize<T>(Options) ?? throw new JsonException($"null {typeof(T).Name}");

    /// <summary>Deep copy through JSON (the equivalent of <c>structuredClone</c>).</summary>
    public static T Clone<T>(T value) => Deserialize<T>(Serialize(value));
}

/// <summary>Content hashes over canonical JSON (the TS <c>hashOf</c>): the engine's, so every SDK agrees.</summary>
public static class Canonical
{
    public static string Json<T>(T value) => EngineProcess.Call<string>("canonicalJson", value);

    public static string HashOf<T>(T value) => EngineProcess.Call<string>("hashOf", value);

    public static string Sha256Hex(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();
}

/// <summary>Maps PascalCase enum members to the kebab-case strings of the wire format.</summary>
public sealed class KebabEnumConverter<T> : JsonConverter<T> where T : struct, Enum
{
    private static readonly Dictionary<T, string> ToWire = Enum.GetValues<T>().ToDictionary(v => v, v => Kebab(v.ToString()));
    private static readonly Dictionary<string, T> FromWire = ToWire.ToDictionary(kv => kv.Value, kv => kv.Key);

    public static string Kebab(string name)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < name.Length; i++)
        {
            if (char.IsUpper(name[i]) && i > 0) sb.Append('-');
            sb.Append(char.ToLowerInvariant(name[i]));
        }
        return sb.ToString();
    }

    public static string Wire(T value) => ToWire[value];

    public static T Parse(string s) =>
        FromWire.TryGetValue(s, out var v) ? v : throw new JsonException($"unknown {typeof(T).Name} '{s}' (expected one of {string.Join(", ", FromWire.Keys)})");

    public static bool TryParse(string s, out T value) => FromWire.TryGetValue(s, out value);

    public override T Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => Parse(reader.GetString() ?? "");

    public override void Write(Utf8JsonWriter writer, T value, JsonSerializerOptions options) => writer.WriteStringValue(ToWire[value]);

    public override T ReadAsPropertyName(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => Parse(reader.GetString() ?? "");

    public override void WriteAsPropertyName(Utf8JsonWriter writer, T value, JsonSerializerOptions options) => writer.WritePropertyName(ToWire[value]);
}

/// <summary>Wire names of enum values ("proved-under-assumptions", "not-run", ...).</summary>
public static class Wire
{
    public static string Of<T>(T value) where T : struct, Enum => KebabEnumConverter<T>.Wire(value);
}
