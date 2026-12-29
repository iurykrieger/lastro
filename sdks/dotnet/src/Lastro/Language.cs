using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>What a configured language tag gives (P-013, F-079).</summary>
/// <param name="Language">The project's language, as configured (en-US when unset).</param>
/// <param name="Texts">The language Lastro's own texts are shown in: the configured one when shipped, en-US otherwise.</param>
/// <param name="Ai">The language the AI steps write in: always the configured one.</param>
/// <param name="Warning">Set when the configured language is not shipped and Lastro's texts fell back to en-US.</param>
public sealed record LanguageChoice(string Language, string Texts, string Ai, string? Warning = null);

/// <summary>
/// The project's language: <c>.lastro.yaml</c> holds a BCP 47 tag under <c>language</c>; without it the language
/// is en-US. Lastro's own texts ship in en-US and pt-BR; any other tag falls back to en-US for them, with a warning, while
/// the AI steps still write in the tag asked for. The language never reaches ids, slugs, statuses, verdicts, JSON keys,
/// commands, flags, LSL or hashes.
/// </summary>
public static class Languages
{
    public const string Default = "en-US";

    /// <summary>The languages Lastro's own texts are written in.</summary>
    public static readonly IReadOnlyList<string> Shipped = ["en-US", "pt-BR"];

    /// <summary>Each shipped language's name, in that language.</summary>
    public static readonly IReadOnlyDictionary<string, string> Names = new Dictionary<string, string> { ["en-US"] = "English (US)", ["pt-BR"] = "Português (Brasil)" };

    /// <summary>A BCP 47 tag as Lastro accepts it.</summary>
    public static bool IsTag(string tag) =>
        EngineProcess.Call<bool>("isLanguageTag", tag);

    /// <summary>The usual casing: pt-br → pt-BR, zh-hant-tw → zh-Hant-TW.</summary>
    public static string Normalize(string tag) =>
        EngineProcess.Call<string>("normalizeLanguage", tag);

    /// <summary>Lastro's texts, the AI steps' language and the fallback warning for a configured tag.</summary>
    public static LanguageChoice Resolve(string? tag) =>
        EngineProcess.Call<LanguageChoice>("resolveLanguage", tag);

    /// <summary>The system prompt an AI step sends for a language: en-US keeps the prompt as it is.</summary>
    public static string System(string system, string? language) =>
        EngineProcess.Call<string>("languageSystem", system, language);

    /// <summary>What a text was written in: its recorded language, or en-US when it has none (P-022).</summary>
    public static string Of(string? recorded) =>
        EngineProcess.Call<string>("languageOf", new { language = recorded });

    /// <summary>
    /// The value a file records for a text written in <paramref name="tag"/> (P-022): the tag, or null for en-US, so
    /// that everything written before (and every en-US workspace) stays byte for byte the same. Never part of a hash.
    /// </summary>
    public static string? Recorded(string? tag) =>
        (string?)EngineProcess.Call<JsonObject>("withLanguage", new { }, tag)["language"];

    /// <summary>Notes that a reviewer read <paramref name="p"/> in translation, outside the reviewed core; each reviewer and pair once.</summary>
    public static Proposal RecordTranslatedRead(Proposal p, TranslatedRead read) =>
        EngineProcess.Call<Proposal>("recordTranslatedRead", p, read);

    /// <summary>An AskJson that asks every AI step to write in <paramref name="language"/>.</summary>
    public static AskJson Ask(AskJson ask, string? language) => (request, ct) => ask(request with { System = System(request.System, language) }, ct);

    /// <summary>One CLI message in a shipped language; a message the table does not know stays as it is.</summary>
    public static string Localize(string language, string text) =>
        EngineProcess.Call<string>("localizeMessage", language, text);
}

/// <summary>A reviewer who read a proposal in translation, from one language into another (P-022).</summary>
public sealed record TranslatedRead(string By, string From, string To);
