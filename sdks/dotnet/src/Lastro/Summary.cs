using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>
/// One proof of the summary. <c>Mark</c> is <c>proved</c> (every case), <c>sampled</c> (examples or samples),
/// <c>beyond</c>, <c>failed</c> or <c>not-run</c>; <c>Reason</c> is why it failed, did not run or was waived.
/// </summary>
public sealed record SummaryProof(string Id, string Name, string Mark, ProofCounterexample? Counterexample = null, string? Reason = null, string? WaivedBy = null);

/// <summary>Why an intent has no proof, and who signed it off.</summary>
public sealed record SummaryBeyond(string Reason, IReadOnlyList<string> SignedBy);

/// <summary>
/// An intent with its proofs. <c>Mark</c> is the worst of theirs (null before the first run); <c>Shown</c> holds the
/// first three and every one that is not proved, and <c>More</c> counts the rest.
/// </summary>
public sealed record SummaryIntent(string Id, string Name, string? Mark, IReadOnlyList<SummaryProof> Proofs, IReadOnlyList<SummaryProof> Shown, int More, SummaryBeyond? Beyond = null);

/// <summary>
/// The summary as data. <c>Status</c> is <c>proved</c>, <c>partial</c>, <c>failed</c> or <c>unproved</c>;
/// <c>Regressions</c> are other changes' proofs that broke, did not run here or were waived.
/// </summary>
public sealed record ProposalSummary(string Name, string? Problem, bool Ran, string Status, IReadOnlyList<SummaryIntent> Intents, IReadOnlyList<SummaryProof> Regressions, bool EnginesDisagree);

/// <summary>
/// The summary of a proposal: the problem it solves, what changed (its intents, each with the proofs that hold it) and
/// whether it was proved. A port of the TS SDK's <c>summary.ts</c>: test/summary.fixture.json holds the same text for both.
/// </summary>
public static partial class Summaries
{
    /// <summary>How many proofs of an intent a list shows before "and n more".</summary>
    private const int ShownProofs = 3;
    /// <summary>The longest note or counterexample value the text carries, in characters.</summary>
    private const int Longest = 160;
    /// <summary>From worst to best.</summary>
    private static readonly string[] Worst = ["failed", "not-run", "sampled", "beyond", "proved"];

    private static string MarkOf(ProofOutcome? o) => o?.Verdict switch
    {
        null or "not-run" => "not-run",
        "proved" => "proved",
        "evidenced" => "sampled",
        _ => "failed",
    };

    private static string? NotBlank(string? s) => string.IsNullOrEmpty(s) ? null : s;

    private static SummaryProof ProofOf(string id, string name, ProofOutcome? o, Proposal p)
    {
        var mark = MarkOf(o);
        var waiver = mark == "not-run" ? p.Waivers?.FirstOrDefault(w => w.Proof == id) : null;
        var counterexample = mark == "failed" ? o!.Counterexample : null;
        var reason = waiver is not null ? waiver.Reason : mark == "not-run" || (mark == "failed" && counterexample is null) ? o?.Note : null;
        return new SummaryProof(id, name, mark, counterexample, NotBlank(reason), waiver?.By);
    }

    private static string StatusOf(List<string> marks, List<SummaryProof> others, Proposal p)
    {
        if (p.LastRun is not { } run) return "unproved";
        if (marks.Contains("failed") || others.Any(x => x.Mark == "failed") || run.EnginesAgree == false) return "failed";
        if (marks.Count > 0 && marks.All(m => m == "proved") && others.Count == 0) return "proved";
        return marks.Contains("proved") || marks.Contains("sampled") ? "partial" : "unproved";
    }

    /// <summary>What the summary says, as data. <paramref name="features"/> gives other changes' proofs their names.</summary>
    public static ProposalSummary Summarize(Proposal p, IReadOnlyList<Feature> features)
    {
        var run = p.LastRun;
        var outcomes = new Dictionary<string, ProofOutcome>(StringComparer.Ordinal);
        foreach (var o in run?.Outcomes ?? []) outcomes[o.Proof] = o;
        var marks = new List<string>();
        var intents = new List<SummaryIntent>();
        foreach (var i in p.Intents.Where(i => i.Status != "rejected"))
        {
            if (run is null)
            {
                intents.Add(new SummaryIntent(i.Id, i.Name, null, [], [], 0));
                continue;
            }
            var proofs = p.Proofs.Where(x => x.Intent == i.Id).Select(x => ProofOf(x.Id, x.Name, outcomes.GetValueOrDefault(x.Id), p)).ToList();
            if (proofs.Count == 0)
            {
                marks.Add("beyond");
                var signedBy = (p.Signoffs ?? []).Where(s => s.Intent == i.Id && s.Verdict == "signed-off").Select(s => s.By).ToList();
                intents.Add(new SummaryIntent(i.Id, i.Name, "beyond", proofs, [], 0, new SummaryBeyond(i.BeyondProofReason ?? (i.Provability == "beyond-proof" ? "unstated" : "no-proof"), signedBy)));
                continue;
            }
            marks.AddRange(proofs.Select(x => x.Mark));
            var shown = proofs.Where((x, k) => k < ShownProofs || x.Mark != "proved").ToList();
            intents.Add(new SummaryIntent(i.Id, i.Name, Worst.First(m => proofs.Any(x => x.Mark == m)), proofs, shown, proofs.Count - shown.Count));
        }
        var names = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var x in features.SelectMany(f => f.Proofs)) names[x.Id] = x.Name;
        var others = (run?.Outcomes ?? []).Where(o => o.Role == "regression" && !o.Passed).Select(o => ProofOf(o.Proof, names.GetValueOrDefault(o.Proof, o.Proof), o, p)).ToList();
        return new ProposalSummary(p.Name, p.Problem?.Text, run is not null, StatusOf(marks, others, p), intents, others, run?.EnginesAgree == false);
    }

    private static readonly Dictionary<string, string> Marks = new(StringComparer.Ordinal) { ["proved"] = "✅", ["sampled"] = "🟡", ["beyond"] = "⚪", ["failed"] = "❌", ["not-run"] = "⏳" };

    private sealed record Texts(string Problem, string Changed, string Changes, string Others, string More, string Waived, string SignedOff, string EnginesDisagree, Dictionary<string, string> Status, Dictionary<string, string> Beyond);

    /// <summary>The summary's fixed texts in the shipped languages, as the TS SDK's <c>SUMMARY_TEXTS</c>.</summary>
    private static readonly Dictionary<string, Texts> Table = new(StringComparer.Ordinal)
    {
        ["en-US"] = new("Problem", "What changed", "What changes", "Other changes' proofs", "and {n} more", "waived by {who}", "signed off by {who}", "The two provers disagree",
            new() { ["proved"] = "✅ Proved", ["partial"] = "🟡 Partly proved", ["failed"] = "❌ Failed", ["unproved"] = "⏳ Not proved" },
            new()
            {
                ["external-code"] = "cannot be proved: it depends on external code",
                ["world-facts"] = "cannot be proved: it depends on facts outside the program",
                ["termination-timing"] = "cannot be proved: it is about termination or timing",
                ["human-judgment"] = "cannot be proved: it needs a person's judgment",
                ["unstated"] = "cannot be proved",
                ["no-proof"] = "has no proof yet",
            }),
        ["pt-BR"] = new("Problema", "O que mudou", "O que muda", "Provas de outras mudanças", "e mais {n}", "dispensada por {who}", "aceito por {who}", "Os dois provadores discordam",
            new() { ["proved"] = "✅ Provado", ["partial"] = "🟡 Provado em parte", ["failed"] = "❌ Falhou", ["unproved"] = "⏳ Não provado" },
            new()
            {
                ["external-code"] = "não dá para provar: depende de código externo",
                ["world-facts"] = "não dá para provar: depende de fatos fora do programa",
                ["termination-timing"] = "não dá para provar: trata de término ou de tempo",
                ["human-judgment"] = "não dá para provar: depende do julgamento de uma pessoa",
                ["unstated"] = "não dá para provar",
                ["no-proof"] = "ainda não tem prova",
            }),
    };

    [GeneratedRegex("[ \t\r\n]+")]
    private static partial Regex Spaces();

    /// <summary>One line of Markdown: spaces joined, and <c>*</c> and <c>&lt;</c> escaped outside code spans.</summary>
    private static string Line(string s)
    {
        var text = Spaces().Replace(s, " ").Trim(' ');
        var o = new StringBuilder();
        var code = false;
        for (var k = 0; k < text.Length; k++)
        {
            var ch = text[k];
            if (ch == '`' && (code || text.IndexOf('`', k + 1) >= 0)) code = !code;
            if (!code && (ch is '*' or '<')) o.Append('\\');
            o.Append(ch);
        }
        return o.ToString();
    }

    private static string Cut(string s)
    {
        var runes = s.EnumerateRunes().ToList();
        return runes.Count > Longest ? string.Concat(runes.Take(Longest).Select(r => r.ToString())) + "…" : s;
    }

    private static string Js(JsonNode? n) => n is null ? "null" : JsJson.Stringify(n);

    /// <summary>A code span that holds any text: its fence is longer than every run of backticks inside.</summary>
    private static string Code(string s)
    {
        var (longest, run) = (0, 0);
        foreach (var ch in s) longest = Math.Max(longest, run = ch == '`' ? run + 1 : 0);
        var fence = new string('`', longest + 1);
        return longest > 0 ? $"{fence} {s} {fence}" : $"`{s}`";
    }

    private static string ProofLine(SummaryProof x, Texts t)
    {
        var parts = new List<string> { Line(x.Name) };
        if (x.Counterexample is { } c) parts.Add($"{Code(Cut(Js(c.Input)))} → {Code(Cut(Js(c.Output)))}");
        if (x.WaivedBy is { } by) parts.Add(t.Waived.Replace("{who}", Line(by), StringComparison.Ordinal));
        if (x.Reason is { } why) parts.Add(Line(Cut(why)));
        return $"- {Marks[x.Mark]} {string.Join(": ", parts)}";
    }

    /// <summary>The summary as Markdown, in the project's language (en-US for a language Lastro does not ship).</summary>
    public static string Render(Proposal p, IReadOnlyList<Feature> features, string? language = null)
    {
        var s = Summarize(p, features);
        var t = Table[Languages.Resolve(language).Texts];
        var L = new List<string> { $"# {Line(s.Name)}", t.Status[s.Status], "" };
        if (!string.IsNullOrEmpty(s.Problem)) L.AddRange([$"## {t.Problem}", Line(s.Problem), ""]);
        L.Add($"## {(s.Ran ? t.Changed : t.Changes)}");
        foreach (var i in s.Intents)
        {
            L.Add($"**{Line(i.Name)}**");
            if (i.Beyond is { } b)
                L.Add($"- {Marks["beyond"]} {t.Beyond[b.Reason]}{(b.SignedBy.Count > 0 ? "; " + t.SignedOff.Replace("{who}", string.Join(", ", b.SignedBy.Select(Line)), StringComparison.Ordinal) : "")}");
            L.AddRange(i.Shown.Select(x => ProofLine(x, t)));
            if (i.More > 0) L.Add($"- {t.More.Replace("{n}", i.More.ToString(System.Globalization.CultureInfo.InvariantCulture), StringComparison.Ordinal)}");
            L.Add("");
        }
        if (s.Regressions.Count > 0) L.AddRange([$"**{t.Others}**", .. s.Regressions.Select(x => ProofLine(x, t)), ""]);
        if (s.EnginesDisagree) L.AddRange([$"{Marks["failed"]} {t.EnginesDisagree}", ""]);
        return string.Join("\n", L);
    }
}
