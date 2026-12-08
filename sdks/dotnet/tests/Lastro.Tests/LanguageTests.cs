using System.Text.Json.Nodes;
using Xunit;

namespace Lastro.Tests;

/// <summary>P-013: the project's language, the same as in the TS and Go SDKs.</summary>
public class LanguageTests
{
    [Fact]
    public void ResolvesDefaultShippedAndFallback()
    {
        Assert.Equal(new LanguageChoice("en-US", "en-US", "en-US"), Languages.Resolve(null));
        Assert.Equal(new LanguageChoice("pt-BR", "pt-BR", "pt-BR"), Languages.Resolve("pt-br"));
        var es = Languages.Resolve("es-ES");
        Assert.Equal(("en-US", "es-ES"), (es.Texts, es.Ai));
        Assert.Contains("does not ship es-ES", es.Warning);
        Assert.Equal("zh-Hant-TW", Languages.Normalize("ZH-hant-tw"));
        Assert.True(Languages.IsTag("de-CH-1996"));
        Assert.False(Languages.IsTag("pt_BR"));
    }

    [Fact]
    public async Task PromptsNameTheLanguageAndEnUsStaysTheSame()
    {
        Assert.Equal("S", Languages.System("S", "en-US"));
        Assert.Equal("S", Languages.System("S", null));
        string? seen = null;
        AskJson ask = (r, _) => { seen = r.System; return Task.FromResult<JsonNode?>(null); };
        await Languages.Ask(ask, "pt-BR")(new LlmRequest("extract", "S", "U", []));
        Assert.Equal("S\n\n" + LlmPrompts.LanguageRule.Replace("{language}", "pt-BR", StringComparison.Ordinal), seen);
    }

    [Fact]
    public void LocalizesCliMessages()
    {
        Assert.Equal("a proposta P-099 não existe", Languages.Localize("pt-BR", "no proposal P-099"));
        Assert.Equal("P-013.I-01 precisa de mais 1 aprovação(ões) de alguém que não seja o autor",
            Languages.Localize("pt-BR", "P-013.I-01 needs 1 more approval(s) from someone other than the submitter"));
        Assert.Equal("something new", Languages.Localize("pt-BR", "something new"));
        Assert.Equal("no proposal P-099", Languages.Localize("en-US", "no proposal P-099"));
    }

    [Fact]
    public async Task InitAndConfigWriteTheLanguageAndTheCliAnswersInIt()
    {
        var dir = Path.Combine(Path.GetTempPath(), "lastro-lang-" + Guid.NewGuid().ToString("N"), ".lastro");
        var (code, init) = await Cli.Cli.RunAsync(["init", "--language", "pt-br", "--dir", dir]);
        Assert.Equal(0, code);
        Assert.Equal("pt-BR", init["language"]?.GetValue<string>());
        Assert.Equal("pt-BR", JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "config.json")))!["language"]!.GetValue<string>());
        var (_, missing) = await Cli.Cli.RunAsync(["status", "P-404", "--dir", dir]);
        Assert.Equal("a proposta P-404 não existe", missing["error"]!.GetValue<string>());
        var (_, set) = await Cli.Cli.RunAsync(["config", "language", "en-US", "--dir", dir]);
        Assert.Equal("""{"status":"configured","language":"en-US","texts":"en-US","shipped":["en-US","pt-BR"]}""", set.ToJsonString());
        var (bad, _) = await Cli.Cli.RunAsync(["config", "language", "pt_BR", "--dir", dir]);
        Assert.Equal(2, bad);
        var (_, es) = await Cli.Cli.RunAsync(["config", "language", "es-ES", "--dir", dir]);
        Assert.Contains("does not ship es-ES", es["warnings"]![0]!.GetValue<string>());
    }
    /// <summary>P-022: a text's language is recorded only when it is not en-US, and the language and the reads in
    /// translation stay outside the proposal's hash.</summary>
    [Fact]
    public void RecordsLanguageAndReadsInTranslationOutsideTheHash()
    {
        Assert.Equal("pt-BR", Languages.Recorded("pt-br"));
        Assert.Null(Languages.Recorded("en-US"));
        Assert.Null(Languages.Recorded(null));
        Assert.Equal("en-US", Languages.Of(null));

        var shipping = Path.Combine(Support.RepoRoot, "apps", "docs", "examples", "shipping");
        var answer = JsonNode.Parse(File.ReadAllText(Path.Combine(shipping, "answers", "propose.json")))!;
        var input = new ProposeInput("P-001", File.ReadAllText(Path.Combine(shipping, "prose.md")), "ana", [], new ProposalPolicy());
        var p = Proposals.FromExtraction(input, answer);
        p.Language = Languages.Recorded("pt-BR");
        var review = Proposals.Review(p, "ana").ApproveAll();
        foreach (var d in p.Decisions) review = review.Answer(d.Id, 0);
        p = Proposals.Approve(review.Done(), []);
        var hash = p.Hash;
        p = Languages.RecordTranslatedRead(p, new TranslatedRead("ana", "pt-br", "en-us"));
        p = Languages.RecordTranslatedRead(p, new TranslatedRead("ana", "pt-BR", "en-US"));
        p = Languages.RecordTranslatedRead(p, new TranslatedRead("carla", "pt-BR", "en-US"));
        Assert.Equal([new TranslatedRead("ana", "pt-BR", "en-US"), new TranslatedRead("carla", "pt-BR", "en-US")], p.ReadInTranslation!);
        p.Language = null;
        Assert.Equal(hash, p.Hash);
        Assert.True(Proposals.IsApproved(p));
    }
}
