using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>What a configured language tag gives (P-013, UC-079).</summary>
/// <param name="Language">The project's language, as configured (en-US when unset).</param>
/// <param name="Texts">The language Lastro's own texts are shown in: the configured one when shipped, en-US otherwise.</param>
/// <param name="Ai">The language the AI steps write in: always the configured one.</param>
/// <param name="Warning">Set when the configured language is not shipped and Lastro's texts fell back to en-US.</param>
public sealed record LanguageChoice(string Language, string Texts, string Ai, string? Warning = null);

/// <summary>
/// The project's language: <c>.lastro/config.json</c> holds a BCP 47 tag under <c>language</c>; without it the language
/// is en-US. Lastro's own texts ship in en-US and pt-BR; any other tag falls back to en-US for them, with a warning, while
/// the AI steps still write in the tag asked for. The language never reaches ids, slugs, statuses, verdicts, JSON keys,
/// commands, flags, LSL or hashes. A port of sdks/typescript/src/language.ts; <see cref="LlmPrompts.LanguageRule"/> and
/// <see cref="LlmPrompts.CliMessages"/> are generated from it.
/// </summary>
public static class Languages
{
    public const string Default = "en-US";

    /// <summary>The languages Lastro's own texts are written in.</summary>
    public static readonly IReadOnlyList<string> Shipped = ["en-US", "pt-BR"];

    /// <summary>Each shipped language's name, in that language.</summary>
    public static readonly IReadOnlyDictionary<string, string> Names = new Dictionary<string, string> { ["en-US"] = "English (US)", ["pt-BR"] = "Português (Brasil)" };

    private static readonly Regex Tag = new("^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$", RegexOptions.CultureInvariant);
    private static readonly Regex Hole = new(@"\{([a-z]+)\}", RegexOptions.CultureInvariant);

    /// <summary>A BCP 47 tag as Lastro accepts it.</summary>
    public static bool IsTag(string tag) => Tag.IsMatch(tag);

    /// <summary>The usual casing: pt-br → pt-BR, zh-hant-tw → zh-Hant-TW.</summary>
    public static string Normalize(string tag) => string.Join("-", tag.Split('-').Select((p, i) =>
        i == 0 ? p.ToLowerInvariant()
        : p.Length == 2 && p.All(char.IsAsciiLetter) ? p.ToUpperInvariant()
        : p.Length == 4 && p.All(char.IsAsciiLetter) ? char.ToUpperInvariant(p[0]) + p[1..].ToLowerInvariant()
        : p.ToLowerInvariant()));

    /// <summary>Lastro's texts, the AI steps' language and the fallback warning for a configured tag.</summary>
    public static LanguageChoice Resolve(string? tag)
    {
        var language = string.IsNullOrEmpty(tag) ? Default : Normalize(tag);
        return Shipped.Contains(language)
            ? new LanguageChoice(language, language, language)
            : new LanguageChoice(language, Default, language, $"Lastro does not ship {language}: its own texts are in {Default}, and the AI steps still write in {language}.");
    }

    /// <summary>The system prompt an AI step sends for a language: en-US keeps the prompt as it is.</summary>
    public static string System(string system, string? language)
    {
        var tag = string.IsNullOrEmpty(language) ? Default : Normalize(language);
        return tag == Default ? system : $"{system}\n\n{LlmPrompts.LanguageRule.Replace("{language}", tag, StringComparison.Ordinal)}";
    }

    /// <summary>What a text was written in: its recorded language, or en-US when it has none (P-022).</summary>
    public static string Of(string? recorded) => string.IsNullOrEmpty(recorded) ? Default : Normalize(recorded);

    /// <summary>
    /// The value a file records for a text written in <paramref name="tag"/> (P-022): the tag, or null for en-US, so
    /// that everything written before (and every en-US workspace) stays byte for byte the same. Never part of a hash.
    /// </summary>
    public static string? Recorded(string? tag) => string.IsNullOrEmpty(tag) || Normalize(tag) == Default ? null : Normalize(tag);

    /// <summary>Notes that a reviewer read <paramref name="p"/> in translation, outside the reviewed core; each reviewer and pair once.</summary>
    public static Proposal RecordTranslatedRead(Proposal p, TranslatedRead read)
    {
        var r = new TranslatedRead(read.By, Normalize(read.From), Normalize(read.To));
        var all = p.ReadInTranslation ?? [];
        if (all.Contains(r)) return p;
        p.ReadInTranslation = [.. all, r];
        return p;
    }

    /// <summary>An AskJson that asks every AI step to write in <paramref name="language"/>.</summary>
    public static AskJson Ask(AskJson ask, string? language) => (request, ct) => ask(request with { System = System(request.System, language) }, ct);

    /// <summary>One CLI message in a shipped language; a message the table does not know stays as it is.</summary>
    public static string Localize(string language, string text)
    {
        var table = LlmPrompts.CliMessages.Where(m => m.Language == language).ToList();
        if (table.Count == 0) return text;
        foreach (var m in table) if (m.English == text) return m.Translation;
        foreach (var m in table)
        {
            if (!m.English.Contains('{')) continue;
            var names = new List<string>();
            var pattern = "^" + Hole.Replace(Regex.Escape(m.English).Replace(@"\{", "{", StringComparison.Ordinal), h =>
            {
                names.Add(h.Groups[1].Value);
                return @"([\s\S]+?)";
            }) + "$";
            var hit = Regex.Match(text, pattern, RegexOptions.CultureInvariant);
            if (!hit.Success) continue;
            var output = m.Translation;
            for (var i = 0; i < names.Count; i++) output = output.Replace("{" + names[i] + "}", hit.Groups[i + 1].Value, StringComparison.Ordinal);
            return output;
        }
        return text;
    }

    /// <summary>The human-readable fields of a CLI answer (error, note, warnings, pending) in the project's language.</summary>
    public static JsonObject LocalizeBody(LanguageChoice lang, JsonObject body)
    {
        if (lang.Warning is not null)
        {
            if (body["warnings"] is JsonArray ws) ws.Add(lang.Warning);
            else body["warnings"] = new JsonArray(lang.Warning);
        }
        if (lang.Texts == Default) return body;
        foreach (var k in new[] { "error", "note" })
            if (body[k] is JsonValue v && v.TryGetValue<string>(out var s)) body[k] = Localize(lang.Texts, s);
        foreach (var k in new[] { "warnings", "pending" })
            if (body[k] is JsonArray a)
                for (var i = 0; i < a.Count; i++)
                    if (a[i] is JsonValue x && x.TryGetValue<string>(out var s)) a[i] = Localize(lang.Texts, s);
        return body;
    }
}

/// <summary>A reviewer who read a proposal in translation, from one language into another (P-022).</summary>
public sealed record TranslatedRead(string By, string From, string To);
