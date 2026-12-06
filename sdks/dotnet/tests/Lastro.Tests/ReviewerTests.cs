using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using Xunit;
using static Lastro.Tests.Support;

namespace Lastro.Tests;

/// <summary>Who reviews (P-014): the order of the sources, the email fallback, no leaks, agents refused, and the TS CLI's answer.</summary>
public class ReviewerTests
{
    private const string Secret = "sk-ant-oat01-SECRET";

    private static string Jwt(string claims) =>
        "e30." + Convert.ToBase64String(Encoding.UTF8.GetBytes(claims)).TrimEnd('=').Replace('+', '-').Replace('/', '_') + ".c2ln";

    private static string Home(Dictionary<string, string> files)
    {
        var dir = Path.Combine(Path.GetTempPath(), "lastro-home-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(dir);
        foreach (var (rel, body) in files)
        {
            var p = Path.Combine(dir, rel.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(p)!);
            File.WriteAllText(p, body);
        }
        return dir;
    }

    private static Dictionary<string, string> Claude(string account) => new() { [".claude.json"] = $"{{\"primaryApiKey\":\"{Secret}\",\"oauthAccount\":{account}}}" };
    private static Dictionary<string, string> Codex(string claims) => new() { [".codex/auth.json"] = $"{{\"OPENAI_API_KEY\":\"{Secret}\",\"tokens\":{{\"id_token\":\"{Jwt(claims)}\",\"access_token\":\"{Secret}\"}}}}" };

    private static Dictionary<string, string> Merge(params Dictionary<string, string>[] ds) => ds.SelectMany(d => d).ToDictionary(kv => kv.Key, kv => kv.Value);

    private static FoundReviewer Find(string home, Dictionary<string, string>? env = null, string email = "") =>
        Reviewer.Find(new ReviewerContext { Home = home, Platform = "linux", GetEnv = k => env is not null && env.TryGetValue(k, out var v) ? v : null, GitEmail = () => email });

    [Fact]
    public void TheFirstSourceThatGivesAPersonsNameWins()
    {
        var both = Home(Merge(Claude("{\"displayName\":\"Iury\"}"), Codex("{\"name\":\"Iury K\"}")));
        Assert.Equal(new FoundReviewer("Ana", "env"), Find(both, new() { ["LASTRO_REVIEWER"] = "Ana" }, "iury-k@example.com"));
        Assert.Equal(new FoundReviewer("", "env"), Find(both, new() { ["LASTRO_REVIEWER"] = "" }, "iury-k@example.com"));
        Assert.Equal(new FoundReviewer("Iury", "claude"), Find(both, null, "iury-k@example.com"));
        Assert.Equal(new FoundReviewer("Iury K", "codex"), Find(Home(Codex("{\"name\":\"Iury K\"}")), null, "iury-k@example.com"));
        Assert.Equal(new FoundReviewer("iury-k", "git"), Find(Home([]), null, "iury-k@example.com"));
        Assert.Equal(new FoundReviewer("", "none"), Find(Home([]), null, ""));
        Assert.Equal(new FoundReviewer("Desktop", "claude"), Find(Home(new() { [".config/Claude/config.json"] = "{\"oauthAccount\":{\"displayName\":\"Desktop\"}}" })));
    }

    [Fact]
    public void WithoutADisplayNameTheEmailsLocalPartNeverTheFullEmailNorAToken()
    {
        Assert.Equal(new FoundReviewer("iury.k", "claude"), Find(Home(Claude("{\"emailAddress\":\"iury.k@example.com\"}"))));
        Assert.Equal(new FoundReviewer("iury", "codex"), Find(Home(Codex("{\"email\":\"iury@example.com\"}"))));
        foreach (var h in new[] { Home(Claude("{\"displayName\":\"iury@example.com\",\"emailAddress\":\"iury@example.com\",\"organizationName\":\"Acme\"}")), Home(Codex("{\"name\":\"iury@example.com\"}")) })
        {
            var r = Find(h).ToString();
            foreach (var leak in new[] { Secret, "Acme", "example.com", "@" }) Assert.DoesNotContain(leak, r);
        }
    }

    [Fact]
    public void AnAgentsNameIsRefusedFromAnySource()
    {
        var h = Home(Merge(Claude("{\"displayName\":\"Claude\"}"), Codex("{\"name\":\"codex\"}")));
        Assert.Equal(new FoundReviewer("", "none"), Find(h, new() { ["LASTRO_REVIEWER"] = "assistant" }, "bot@example.com"));
        Assert.Equal(new FoundReviewer("iury", "git"), Find(h, new() { ["LASTRO_REVIEWER"] = "agent" }, "iury@example.com"));
        Assert.Equal(new FoundReviewer("ana", "git"), Find(Home(new() { [".claude.json"] = "{not json", [".codex/auth.json"] = "{\"tokens\":{\"id_token\":\"nope\"}}" }), null, "ana@example.com"));
    }

    [SkippableFact]
    public void TheTypeScriptCliFindsTheSameReviewer()
    {
        Require(File.Exists(Path.Combine(RepoRoot, "sdks/typescript/dist/src/cli.js")) && Which("node") is not null, TsMissing);
        var homes = new[]
        {
            Claude("{\"displayName\":\"Iury\",\"emailAddress\":\"iury@example.com\"}"),
            Claude("{\"emailAddress\":\"iury.k@example.com\"}"),
            Codex("{\"name\":\"Iury K\",\"email\":\"iury@example.com\"}"),
            Merge(Claude("{\"displayName\":\"Claude\"}"), Codex("{\"email\":\"codex@example.com\"}")),
            new() { [".gitconfig"] = "[user]\n\temail = ana.b@example.com\n" },
            new Dictionary<string, string>(),
        };
        foreach (var files in homes)
        {
            var home = Home(files);
            var env = new Dictionary<string, string>
            {
                ["HOME"] = home, ["USERPROFILE"] = home, ["APPDATA"] = Path.Combine(home, "AppData"), ["XDG_CONFIG_HOME"] = Path.Combine(home, ".config"),
                ["GIT_CONFIG_GLOBAL"] = Path.Combine(home, ".gitconfig"), ["GIT_CONFIG_NOSYSTEM"] = "1",
            };
            var ts = JsonNode.Parse(RunIn(home, env, "node", Path.Combine(RepoRoot, "sdks/typescript/dist/src/cli.js"), "whoami"))!;
            var dotnet = Reviewer.Find(new ReviewerContext
            {
                Home = home,
                GetEnv = k => env.TryGetValue(k, out var v) ? v : null,
                GitEmail = () => RunIn(home, env, "git", "config", "user.email").Trim(),
            });
            Assert.Equal(ts["reviewer"]!.GetValue<string>(), dotnet.Reviewer);
            Assert.Equal(ts["source"]!.GetValue<string>(), dotnet.Source);
        }
    }

    /// <summary>Runs a program in a folder with these variables (and without LASTRO_REVIEWER, CLAUDE_CONFIG_DIR or CODEX_HOME); its stdout.</summary>
    private static string RunIn(string cwd, Dictionary<string, string> env, string exe, params string[] args)
    {
        var psi = new ProcessStartInfo(exe) { WorkingDirectory = cwd, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in args) psi.ArgumentList.Add(a);
        foreach (var k in new[] { "LASTRO_REVIEWER", "CLAUDE_CONFIG_DIR", "CODEX_HOME" }) psi.Environment.Remove(k);
        foreach (var (k, v) in env) psi.Environment[k] = v;
        using var p = Process.Start(psi)!;
        var stdout = p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        return stdout;
    }
}
