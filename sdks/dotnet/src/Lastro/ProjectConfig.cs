using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>A <c>.lastro.yaml</c> that is not YAML or has a value Lastro does not accept: the command stops with exit 2.</summary>
public sealed class ConfigException(string message) : Exception(message);

/// <summary>
/// The project's configuration: <c>.lastro.yaml</c> at the repository root, next to <c>.lastro/</c>, versioned in git
/// (P-essential-config-in-lastro-yaml). A line-for-line port of sdks/typescript/src/config.ts: the same plain-YAML
/// reader, the same validation, warnings and errors, and the same one-key writer that keeps comments. The validated
/// configuration is a <see cref="JsonObject"/> with the TS <c>ProjectConfig</c>'s keys, in the order the TS SDK builds them.
/// </summary>
public static class ProjectConfig
{
    public const string File = ".lastro.yaml";
    /// <summary>What a number of jobs accepts, in <c>proofs.jobs</c> and <c>--jobs</c>.</summary>
    public const string JobsAccepts = "a whole number of 1 or more";

    public static readonly IReadOnlyList<string> EnforcementLevels = ["required", "warn", "none"];

    private sealed record Line(int N, int Indent, string Text);

    /// <summary>The text before a comment: <c>#</c> at the start or after a space, outside quotes.</summary>
    private static string StripComment(string s)
    {
        var q = '\0';
        for (var i = 0; i < s.Length; i++)
        {
            var c = s[i];
            if (q != '\0')
            {
                if (c == '\\' && q == '"') i++;
                else if (c == q) q = '\0';
            }
            else if (c is '"' or '\'') q = c;
            else if (c == '#' && (i == 0 || s[i - 1] is ' ' or '\t')) return s[..i];
        }
        return s;
    }

    private static ConfigException Bad(int n, string why) => new($"{File} is not valid YAML (line {n}): {why}");

    private static readonly Regex IntRe = new(@"^-?\d+$"), FloatRe = new(@"^-?\d+\.\d+$"), NotPlain = new(@"^[&*!|>{]"),
        EntryRe = new(@"^([^:#]+?):(?:\s|$)"), PlainHead = new("^[\\s\"'\\[\\]{}&*!|>%@`#,?:-]"), PlainBody = new(@"[:#]\s|\s$|:$");

    private static JsonNode? Scalar(string raw, int n)
    {
        var s = raw.Trim();
        if (s is "" or "~" or "null") return null;
        if (s.StartsWith('"'))
        {
            if (!s.EndsWith('"') || s.Length < 2) throw Bad(n, "unterminated string");
            try { return JsonValue.Create(JsonSerializer.Deserialize<string>(s)); }
            catch (JsonException) { throw Bad(n, "bad escape in a double-quoted string"); }
        }
        if (s.StartsWith('\''))
        {
            if (!s.EndsWith('\'') || s.Length < 2) throw Bad(n, "unterminated string");
            return JsonValue.Create(s[1..^1].Replace("''", "'"));
        }
        if (s.StartsWith('['))
        {
            if (!s.EndsWith(']')) throw Bad(n, "unterminated list");
            var inner = s[1..^1].Trim();
            var list = new JsonArray();
            if (inner.Length > 0) foreach (var x in SplitFlow(inner, n)) list.Add(Scalar(x, n));
            return list;
        }
        if (s == "{}") return new JsonObject();
        if (NotPlain.IsMatch(s) || s is "---" or "...") throw Bad(n, "Lastro reads plain YAML, without anchors, aliases, tags, block scalars or flow mappings");
        if (s == "true") return JsonValue.Create(true);
        if (s == "false") return JsonValue.Create(false);
        if (IntRe.IsMatch(s))
            return long.TryParse(s, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var l) ? JsonValue.Create(l) : JsonValue.Create(double.Parse(s, CultureInfo.InvariantCulture));
        if (FloatRe.IsMatch(s)) return JsonValue.Create(double.Parse(s, CultureInfo.InvariantCulture));
        return JsonValue.Create(s);
    }

    /// <summary>Splits <c>a, "b, c", d</c> on top-level commas.</summary>
    private static List<string> SplitFlow(string s, int n)
    {
        var out_ = new List<string>();
        var q = '\0';
        var start = 0;
        for (var i = 0; i < s.Length; i++)
        {
            var c = s[i];
            if (q != '\0')
            {
                if (c == '\\' && q == '"') i++;
                else if (c == q) q = '\0';
            }
            else if (c is '"' or '\'') q = c;
            else if (c is '[' or '{') throw Bad(n, "nested lists are not supported");
            else if (c == ',')
            {
                out_.Add(s[start..i]);
                start = i + 1;
            }
        }
        out_.Add(s[start..]);
        return out_;
    }

    /// <summary><c>key: rest</c> as (key, rest); null when the line is not a mapping entry.</summary>
    private static (string Key, string Value)? Entry(string text, int n)
    {
        string key, rest;
        if (text.StartsWith('"') || text.StartsWith('\''))
        {
            var end = text.IndexOf(text[0], 1);
            if (end < 0) throw Bad(n, "unterminated key");
            key = text[1..end];
            rest = text[(end + 1)..];
            if (!rest.StartsWith(':')) return null;
            rest = rest[1..];
        }
        else
        {
            var m = EntryRe.Match(text + " ");
            if (!m.Success) return null;
            key = m.Groups[1].Value.Trim();
            rest = text[(m.Length - 1)..];
        }
        if (rest.Length > 0 && !char.IsWhiteSpace(rest[0])) return null;
        return (key, rest.Trim());
    }

    private static bool IsItem(string text) => text == "-" || text.StartsWith("- ", StringComparison.Ordinal);

    /// <summary>Parses the subset of YAML Lastro reads. An empty file (or only comments) is an empty mapping.</summary>
    public static JsonNode? ParseYaml(string text)
    {
        var lines = new List<Line>();
        if (text.StartsWith('\uFEFF')) text = text[1..];
        var raw = text.Replace("\r\n", "\n").Split('\n');
        for (var k = 0; k < raw.Length; k++)
        {
            var n = k + 1;
            var body = StripComment(raw[k]).TrimEnd();
            if (body.Trim().Length == 0) continue;
            var lead = body[..(body.Length - body.TrimStart(' ', '\t').Length)];
            if (lead.Contains('\t')) throw Bad(n, "tabs are not allowed in indentation");
            if (body.Trim() == "---" && lines.Count == 0) continue;
            lines.Add(new Line(n, lead.Length, body[lead.Length..]));
        }
        if (lines.Count == 0) return new JsonObject();
        var i = 0;
        JsonNode? Block(int indent)
        {
            if (IsItem(lines[i].Text))
            {
                var list = new JsonArray();
                while (i < lines.Count && lines[i].Indent == indent && IsItem(lines[i].Text))
                {
                    var l = lines[i];
                    var item = l.Text[1..].Trim();
                    i++;
                    if (item.Length == 0) list.Add(i < lines.Count && lines[i].Indent > indent ? Block(lines[i].Indent) : null);
                    else if (Entry(item, l.N) is not null)
                    {
                        // `- key: value` starts a mapping whose other keys line up after the dash.
                        lines[--i] = new Line(l.N, indent + 2, item);
                        list.Add(Block(indent + 2));
                    }
                    else list.Add(Scalar(item, l.N));
                }
                if (i < lines.Count && lines[i].Indent > indent) throw Bad(lines[i].N, "bad indentation");
                return list;
            }
            var map = new JsonObject();
            while (i < lines.Count && lines[i].Indent == indent)
            {
                var l = lines[i];
                var e = Entry(l.Text, l.N) ?? throw Bad(l.N, l.Text.StartsWith("- ", StringComparison.Ordinal) ? "a list item where a key was expected" : "expected `key: value`");
                if (map.ContainsKey(e.Key)) throw Bad(l.N, $"duplicate key {e.Key}");
                i++;
                if (e.Value.Length > 0) map[e.Key] = Scalar(e.Value, l.N);
                else if (i < lines.Count && lines[i].Indent > indent) map[e.Key] = Block(lines[i].Indent);
                else if (i < lines.Count && lines[i].Indent == indent && IsItem(lines[i].Text)) map[e.Key] = Block(indent);
                else map[e.Key] = null;
            }
            if (i < lines.Count && lines[i].Indent > indent) throw Bad(lines[i].N, "bad indentation");
            return map;
        }
        var root = Block(lines[0].Indent);
        if (i < lines.Count) throw Bad(lines[i].N, "bad indentation");
        return root;
    }

    // -----------------------------------------------------------------------
    // Validating
    // -----------------------------------------------------------------------

    private static string Kind(JsonNode? v) => v switch
    {
        null => "nothing",
        JsonArray => "a list",
        JsonObject => "a mapping",
        JsonValue x when x.TryGetValue<string>(out var s) => $"\"{s}\"",
        JsonValue x when x.TryGetValue<bool>(out var b) => b ? "true" : "false",
        JsonValue x when x.TryGetValue<long>(out var l) => l.ToString(CultureInfo.InvariantCulture),
        JsonValue x when x.TryGetValue<double>(out var d) => d.ToString("R", CultureInfo.InvariantCulture),
        _ => v.ToJsonString(),
    };

    private static ConfigException Invalid(string key, string accepts, JsonNode? v) => new($"{File}: {key} accepts {accepts}, not {Kind(v)}");

    private static readonly string[] Keys = ["language", "review", "proofs", "docs", "demonstrations", "drivers", "smt", "plugin"];
    private static readonly string[] PluginKeys = ["enabled", "cli", "dir", "build", "prove", "allow", "maxIterations", "ui", "browser"];

    /// <summary>
    /// Validates a parsed <c>.lastro.yaml</c>. Unknown keys are ignored with a warning naming them; a value a known key
    /// does not accept is an error naming the key and what it accepts, never replaced by the default.
    /// </summary>
    public static (JsonObject Config, List<string> Warnings) Read(string text)
    {
        var doc = ParseYaml(text);
        var warnings = new List<string>();
        var c = new JsonObject();
        if (doc is null) return (c, warnings);
        if (doc is not JsonObject top) throw new ConfigException($"{File}: the file must be a mapping of keys, not {Kind(doc)}");
        void Unknown(string key) => warnings.Add($"unknown key {key} in {File}: ignored");
        string Str(string key, JsonNode? v) => v is JsonValue x && x.TryGetValue<string>(out var s) && s.Length > 0 ? s : throw Invalid(key, "a text", v);
        bool Bool(string key, JsonNode? v) => v is JsonValue x && x.TryGetValue<bool>(out var b) ? b : throw Invalid(key, "true or false", v);
        long Int(string key, JsonNode? v) =>
            v is JsonValue x && x.TryGetValue<long>(out var l) ? l
            : v is JsonValue y && y.TryGetValue<double>(out var d) && d == Math.Floor(d) && !double.IsInfinity(d) ? (long)d
            : throw Invalid(key, "a whole number", v);
        JsonObject Section(string key, JsonNode? v, string[] keys)
        {
            if (v is null) return [];
            if (v is not JsonObject o) throw Invalid(key, $"a mapping of {string.Join(", ", keys)}", v);
            foreach (var (k, _) in o) if (!keys.Contains(k)) Unknown($"{key}.{k}");
            return o;
        }
        foreach (var (key, v) in top)
        {
            if (!Keys.Contains(key))
            {
                Unknown(key);
                continue;
            }
            if (v is null) continue;
            switch (key)
            {
                case "language":
                    if (v is not JsonValue lv || !lv.TryGetValue<string>(out var tag) || !Languages.IsTag(tag)) throw Invalid("language", "a BCP 47 tag, such as en-US or pt-BR", v);
                    c["language"] = Languages.Normalize(tag);
                    break;
                case "review":
                {
                    var r = Section("review", v, ["approvals", "submitterCanApprove"]);
                    var o = new JsonObject();
                    if (r["approvals"] is { } a) o["approvals"] = Int("review.approvals", a);
                    if (r["submitterCanApprove"] is { } s) o["submitterCanApprove"] = Bool("review.submitterCanApprove", s);
                    c["review"] = o;
                    break;
                }
                case "proofs":
                {
                    var p = Section("proofs", v, ["enforcement", "jobs"]);
                    var o = new JsonObject();
                    if (p["enforcement"] is { } e)
                    {
                        if (e is not JsonValue ev || !ev.TryGetValue<string>(out var level) || !EnforcementLevels.Contains(level)) throw Invalid("proofs.enforcement", string.Join(", ", EnforcementLevels), e);
                        o["enforcement"] = level;
                    }
                    if (p["jobs"] is { } j)
                    {
                        long n;
                        try { n = Int("proofs.jobs", j); }
                        catch (ConfigException) { n = 0; }
                        if (n < 1) throw Invalid("proofs.jobs", JobsAccepts, j);
                        o["jobs"] = n;
                    }
                    c["proofs"] = o;
                    break;
                }
                case "docs":
                    c["docs"] = Str("docs", v);
                    break;
                case "demonstrations":
                {
                    var d = Section("demonstrations", v, ["guides"]);
                    if (d["guides"] is { } g) c["demonstrations"] = new JsonObject { ["guides"] = Str("demonstrations.guides", g) };
                    break;
                }
                case "drivers":
                    if (v is not JsonObject) throw Invalid("drivers", "a mapping of surface kinds", v);
                    c["drivers"] = v.DeepClone();
                    break;
                case "smt":
                {
                    var s = Section("smt", v, ["command", "timeoutMs"]);
                    var o = new JsonObject();
                    if (s["command"] is { } cmd) o["command"] = Str("smt.command", cmd);
                    if (s["timeoutMs"] is { } t) o["timeoutMs"] = Int("smt.timeoutMs", t);
                    c["smt"] = o;
                    break;
                }
                case "plugin":
                {
                    var p = Section("plugin", v, PluginKeys);
                    var o = new JsonObject();
                    foreach (var k in new[] { "cli", "dir", "build", "prove", "browser" }) if (p[k] is { } x) o[k] = Str($"plugin.{k}", x);
                    foreach (var k in new[] { "enabled", "ui" }) if (p[k] is { } x) o[k] = Bool($"plugin.{k}", x);
                    if (p["maxIterations"] is { } m) o["maxIterations"] = Int("plugin.maxIterations", m);
                    if (p["allow"] is { } allow)
                    {
                        if (allow is not JsonArray list || list.Any(x => x is not JsonValue xv || !xv.TryGetValue<string>(out _))) throw Invalid("plugin.allow", "a list of paths", allow);
                        o["allow"] = list.DeepClone();
                    }
                    c["plugin"] = o;
                    break;
                }
            }
        }
        return (c, warnings);
    }

    // -----------------------------------------------------------------------
    // Writing one key
    // -----------------------------------------------------------------------

    /// <summary>A scalar as YAML writes it: plain when it reads back the same, else double-quoted.</summary>
    public static string YamlScalar(object v)
    {
        if (v is bool b) return b ? "true" : "false";
        if (v is not string s) return Convert.ToString(v, CultureInfo.InvariantCulture)!;
        var plain = s.Length > 0 && !PlainHead.IsMatch(s) && !PlainBody.IsMatch(s);
        if (plain)
        {
            try { plain = Scalar(s, 0) is JsonValue x && x.TryGetValue<string>(out var back) && back == s; }
            catch (ConfigException) { plain = false; }
        }
        return plain ? s : JsonSerializer.Serialize(s, new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
    }

    /// <summary>
    /// Sets one key (<c>["language"]</c> or <c>["review", "approvals"]</c>) and keeps everything else: other lines, comments,
    /// blank lines and the comment after the value. A missing key is added at the end of its section (or the file).
    /// </summary>
    public static string SetYamlKey(string text, IReadOnlyList<string> path, object value)
    {
        var eol = text.Contains("\r\n") ? "\r\n" : "\n";
        var lines = text.Length == 0 ? [] : text.Replace("\r\n", "\n").Split('\n').ToList();
        if (lines.Count > 0 && lines[^1].Length == 0) lines.RemoveAt(lines.Count - 1);
        var v = YamlScalar(value);
        (int Indent, string? Key, string Value)? KeyAt(int i)
        {
            var body = StripComment(lines[i]);
            if (body.Trim().Length == 0) return null;
            var indent = body.Length - body.TrimStart(' ').Length;
            var e = Entry(body.Trim(), i + 1);
            return e is { } x ? (indent, x.Key, x.Value) : (indent, null, "");
        }
        void Set(int i, int indent, string key)
        {
            var comment = lines[i][StripComment(lines[i]).TrimEnd().Length..];
            lines[i] = $"{new string(' ', indent)}{key}: {v}{comment}";
        }
        string Done() => string.Join(eol, lines) + eol;
        var topKey = path[0];
        var sub = path.Count > 1 ? path[1] : null;
        for (var i = 0; i < lines.Count; i++)
        {
            var k = KeyAt(i);
            if (k is not { } kk || kk.Indent != 0 || kk.Key != topKey) continue;
            if (sub is null)
            {
                Set(i, 0, topKey);
                return Done();
            }
            // Inside the section: its children are the lines indented under it.
            var last = i;
            var childIndent = 2;
            for (var j = i + 1; j < lines.Count; j++)
            {
                if (KeyAt(j) is not { } c) continue;
                if (c.Indent == 0) break;
                last = j;
                childIndent = c.Indent;
                if (c.Key == sub)
                {
                    Set(j, c.Indent, sub);
                    return Done();
                }
            }
            if (kk.Value.Length > 0) lines[i] = $"{topKey}:"; // `review: {}` or a scalar becomes a section
            lines.Insert(last + 1, $"{new string(' ', childIndent)}{sub}: {v}");
            return Done();
        }
        if (sub is not null) lines.AddRange([$"{topKey}:", $"  {sub}: {v}"]);
        else lines.Add($"{topKey}: {v}");
        return Done();
    }

    /// <summary>The <c>.lastro.yaml</c> that <c>lastro init</c> writes in a new project.</summary>
    public static string InitialYaml(string language, int approvals, bool submitterCanApprove) => string.Join("\n",
        "# Lastro's configuration for this project: only what people decide. Every key is optional.",
        "# https://github.com/iurykrieger/lastro: language, review, proofs, docs, demonstrations, drivers, smt, plugin",
        $"language: {YamlScalar(language)}",
        "",
        "review:",
        $"  approvals: {approvals.ToString(CultureInfo.InvariantCulture)}",
        $"  submitterCanApprove: {(submitterCanApprove ? "true" : "false")}",
        "",
        "proofs:",
        "  enforcement: required # required | warn | none",
        "");
}
