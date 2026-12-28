using System.Globalization;
using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>Where the proposal's document was published.</summary>
public sealed class PublishedDocument
{
    public string Url { get; set; } = "";
}

/// <summary>One review action a reviewer gave in the chat, with their exact phrase. Outside the reviewed core.</summary>
public sealed class ChatAnswer
{
    public string By { get; set; } = "";
    public string Action { get; set; } = "";
    public List<string> On { get; set; } = [];
    public string Phrase { get; set; } = "";
    public string At { get; set; } = "";
}

/// <summary>
/// A review given in the chat (P-review-from-the-chat). A phrase counts only when it cites what the action is about, or
/// when it says it approves everything. Nothing here proves who wrote the phrase. The words and the rules are the
/// TypeScript SDK's (chat.ts).
/// </summary>
public static class Chat
{
    /// <summary>The words that may stand before a number to cite an intent, a decision, a thread or an unexpected change.</summary>
    private static readonly Dictionary<string, string[]> Labels = new(StringComparer.Ordinal)
    {
        ["I"] = ["i", "intent", "intents"], ["D"] = ["d", "decision", "decisão", "decisao"], ["T"] = ["t", "thread"], ["U"] = ["u"],
    };
    private static readonly string[] All = ["tudo", "todas", "todos", "all", "everything"];
    /// <summary>A phrase with one of these is not a plain "approve everything": the reviewer names what they approve.</summary>
    private static readonly string[] Limits = ["não", "nao", "not", "don", "dont", "nem", "sem", "menos", "exceto", "salvo", "mas", "except", "but", "unless", "without"];

    private static List<string> Words(string s) => [.. Regex.Matches(s.ToLowerInvariant(), @"[\p{L}\p{N}]+").Select(m => m.Value)];
    /// <summary>The words of a phrase, where "aprova a 2" cites I-02: only the number right after the verb.</summary>
    private static List<string> PhraseWords(string s) => Words(Regex.Replace(s, @"\b((?:aprov|approv|rejeit|reject)[a-z]* +a +)([0-9]+)\b", "${1}I-${2}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant));
    private static bool Digits(string? s) => s is not null && Regex.IsMatch(s, "^[0-9]+$");
    private static bool Is(string? s, int n) => Digits(s) && int.TryParse(s, NumberStyles.None, CultureInfo.InvariantCulture, out var k) && k == n;

    /// <summary>Whether the phrase says, with no reservation and naming no id, that it approves everything.</summary>
    public static bool ApprovesEverything(string phrase)
    {
        var w = PhraseWords(phrase);
        static bool Approve(string? x) => x is not null && (x.StartsWith("aprov", StringComparison.Ordinal) || x.StartsWith("approv", StringComparison.Ordinal));
        if (w.Where((x, k) => Limits.Contains(x) || Regex.IsMatch(x, "^[idtu][0-9]+$") || (Labels.Values.Any(l => l.Contains(x)) && Digits(w.ElementAtOrDefault(k + 1)))).Any()) return false;
        // "all intents approved", "aprovo tudo", or the plural alone: "intents aprovados".
        return w.Any(Approve) && w.Where((x, k) => All.Contains(x) || (x == "intents" && (Approve(w.ElementAtOrDefault(k + 1)) || Approve(w.ElementAtOrDefault(k - 1)) || Approve(w.ElementAtOrDefault(k - 2))))).Any();
    }

    private static ProposalIntent? IntentOf(Proposal p, string id) => p.Intents.FirstOrDefault(i => i.Id == id || i.Id == $"{p.Id}.{id}" || i.Slug == id);

    /// <summary>Whether the phrase cites this item of the proposal, by its id or by its whole name (two words or more).</summary>
    public static bool Cites(Proposal p, string phrase, string id)
    {
        var w = PhraseWords(phrase);
        var it = IntentOf(p, id);
        var d = p.Decisions.FirstOrDefault(x => x.Id == id || x.Slug == id);
        var m = Regex.Match(it?.Id ?? d?.Id ?? id, @"(?:^|\.)([IDTU])-?([0-9]+)$");
        if (m.Success && int.TryParse(m.Groups[2].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var n))
        {
            var letter = m.Groups[1].Value;
            if (w.Where((x, k) => (Labels[letter].Contains(x) && Is(w.ElementAtOrDefault(k + 1), n)) || (x.StartsWith(letter.ToLowerInvariant(), StringComparison.Ordinal) && Is(x[1..], n))).Any()) return true;
        }
        var name = Words(it?.Name ?? d?.Name ?? p.Features.FirstOrDefault(x => x.Feature == id || x.Slug == id)?.Name ?? "");
        return name.Count > 1 && w.Where((_, k) => w.Skip(k).Take(name.Count).SequenceEqual(name)).Any();
    }

    /// <summary>
    /// The proposal, just reviewed with <paramref name="action"/>, with the phrase that asked for it. The targets are the
    /// action's arguments naming what it reviews (approve: every intent; the others: the first one). A phrase that does
    /// not cite them is refused.
    /// </summary>
    public static Proposal Record(Proposal p, string by, string action, IEnumerable<string> targets, string phrase, string at)
    {
        var all = ApprovesEverything(phrase);
        List<string> on = action == "approve-all"
            ? [.. p.Intents.Where(i => i.Status != "rejected").Select(i => i.Id)]
            : [.. targets.Select(t => IntentOf(p, t)?.Id ?? p.Decisions.FirstOrDefault(d => d.Id == t || d.Slug == t)?.Id ?? t)];
        List<string> uncited = action == "approve-all" ? (all ? [] : ["every intent"]) : action == "approve" && all ? [] : [.. on.Where(x => !Cites(p, phrase, x))];
        if (on.Count == 0 || uncited.Count > 0)
            throw new ProposalException([$"the phrase does not cite {(uncited.Count > 0 ? string.Join(", ", uncited) : "anything")}: an answer in the chat counts only when it cites the intent or the decision, or says that it approves everything"]);
        var o = LastroJson.Clone(p);
        o.ChatAnswers = [.. o.ChatAnswers ?? [], new ChatAnswer { By = by, Action = action, On = on, Phrase = phrase, At = at }];
        return o;
    }

    /// <summary>The answers a re-extraction keeps: each on the items that kept their review, under their new ids.</summary>
    public static List<ChatAnswer>? Carry(List<ChatAnswer>? answers, IReadOnlyDictionary<string, string> moved)
    {
        var kept = new List<ChatAnswer>();
        foreach (var a in answers ?? [])
        {
            List<string> on = [.. a.On.Select(x => Regex.IsMatch(x, "^T[0-9]+$") ? x : moved.GetValueOrDefault(x)).OfType<string>()];
            if (on.Count > 0) kept.Add(new ChatAnswer { By = a.By, Action = a.Action, On = on, Phrase = a.Phrase, At = a.At });
        }
        return kept.Count > 0 ? kept : null;
    }
}
