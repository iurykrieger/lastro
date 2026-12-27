using System.Diagnostics;
using System.Text.Json.Nodes;
using Xunit;
using static Lastro.Tests.Support;

namespace Lastro.Tests;

/// <summary>Who reviews (P-014): the GitHub CLI's account, else git's user.name, LASTRO_REVIEWER over both; no email or
/// token; agents found as they are; and the TS CLI's answer on the same machine.</summary>
public class ReviewerTests
{
    private static FoundReviewer Find(string login, string name, Dictionary<string, string>? env = null) =>
        Reviewer.Find(new ReviewerContext { GetEnv = k => env is not null && env.TryGetValue(k, out var v) ? v : null, GithubLogin = () => login, GitName = () => name });

    [Fact]
    public void TheReviewerIsTheGitHubAccountElseGitsUserName()
    {
        Assert.Equal(new FoundReviewer("iurykrieger", "https://github.com/iurykrieger.png", "github"), Find("iurykrieger", "Iury K"));
        Assert.Equal(new FoundReviewer("Iury K", "", "git"), Find("", "Iury K"));
        Assert.Equal(new FoundReviewer("ana", "", "env"), Find("iurykrieger", "Iury K", new() { ["LASTRO_REVIEWER"] = "ana" }));
        // Set but empty, it overrides nothing.
        Assert.Equal(new FoundReviewer("iurykrieger", Reviewer.GithubAvatar("iurykrieger"), "github"), Find("iurykrieger", "Iury K", new() { ["LASTRO_REVIEWER"] = " " }));
        Assert.Equal(new FoundReviewer("", "", "none"), Find("", ""));
    }

    [Fact]
    public void AnEmailAddressIsNeverTheReviewer() => Assert.Equal(new FoundReviewer("", "", "none"), Find("", "iury@example.com"));

    [Fact]
    public void AnAgentsNameIsFoundAsItIs()
    {
        Assert.Equal("claude", Find("", "claude").Reviewer);
        Assert.Equal("bot", Find("bot", "Iury").Reviewer);
    }

    [Fact]
    public void GHLoginReadsTheActiveAccountWithoutAToken()
    {
        var asked = new List<string[]>();
        string Gh(string[] args)
        {
            asked.Add(args);
            if (args.Contains("--show-token") || args is ["auth", "token", ..]) return "ghp_SECRET";
            return args.Contains("--json") ? "{\"hosts\":{\"github.com\":[{\"login\":\"other\",\"active\":false},{\"login\":\"iurykrieger\",\"active\":true}]}}" : "";
        }
        Assert.Equal("iurykrieger", Reviewer.GHLogin(Gh));
        Assert.DoesNotContain(asked, a => a.Contains("--show-token") || a is ["auth", "token", ..]);
    }

    [Fact]
    public void GHLoginFallsBackToTheTextOfOlderClisAndGivesNothingWhenNoOneIsSignedIn()
    {
        Assert.Equal("iurykrieger", Reviewer.GHLogin(a => a.Contains("--json") ? "" : "github.com\n  ✓ Logged in to github.com account iurykrieger (keyring)\n"));
        Assert.Equal("", Reviewer.GHLogin(_ => ""));
    }

    [SkippableFact]
    public void TheTypeScriptCliFindsTheSameReviewer()
    {
        Require(File.Exists(Path.Combine(RepoRoot, "sdks/typescript/dist/src/cli.js")) && Which("node") is not null, TsMissing);
        Require(!OperatingSystem.IsWindows(), "the fake gh is a shell script");
        const string signedIn = "for a in \"$@\"; do [ \"$a\" = \"--show-token\" ] && { echo ghp_SECRET; exit 0; }; done\necho '{\"hosts\":{\"github.com\":[{\"login\":\"iurykrieger\",\"active\":true}]}}'\n";
        const string signedOut = "echo 'You are not logged into any GitHub hosts.' >&2; exit 1\n";
        var machines = new (string Gh, string GitConfig, string Env)[]
        {
            (signedIn, "[user]\n\tname = Iury K\n\temail = iury@example.com\n", ""),
            (signedOut, "[user]\n\tname = Iury K\n\temail = iury@example.com\n", ""),
            (signedOut, "[user]\n\tname = iury@example.com\n", ""),
            (signedIn, "", "ana"),
            (signedOut, "", ""),
        };
        foreach (var m in machines)
        {
            var home = Path.Combine(Path.GetTempPath(), "lastro-home-" + Guid.NewGuid().ToString("N")[..8]);
            var bin = Path.Combine(home, "bin");
            Directory.CreateDirectory(bin);
            File.WriteAllText(Path.Combine(bin, "gh"), "#!/bin/sh\n" + m.Gh);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(Path.Combine(bin, "gh"), UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
            File.WriteAllText(Path.Combine(home, ".gitconfig"), m.GitConfig);
            var env = new Dictionary<string, string>
            {
                ["HOME"] = home, ["PATH"] = bin + Path.PathSeparator + Environment.GetEnvironmentVariable("PATH"),
                ["GIT_CONFIG_GLOBAL"] = Path.Combine(home, ".gitconfig"), ["GIT_CONFIG_NOSYSTEM"] = "1", ["LASTRO_REVIEWER"] = m.Env,
            };
            var output = RunIn(home, env, "node", Path.Combine(RepoRoot, "sdks/typescript/dist/src/cli.js"), "whoami");
            Assert.DoesNotContain("ghp_SECRET", output);
            Assert.DoesNotContain("@", output);
            var ts = JsonNode.Parse(output)!;
            var dotnet = Reviewer.Find(new ReviewerContext
            {
                GetEnv = k => env.TryGetValue(k, out var v) ? v : null,
                GithubLogin = () => Reviewer.GHLogin(args => RunIn(home, env, Path.Combine(bin, "gh"), args)),
                GitName = () => RunIn(home, env, "git", "config", "user.name").Trim(),
            });
            Assert.Equal(ts["reviewer"]!.GetValue<string>(), dotnet.Reviewer);
            Assert.Equal(ts["avatar"]!.GetValue<string>(), dotnet.Avatar);
            Assert.Equal(ts["source"]!.GetValue<string>(), dotnet.Source);
        }
    }

    /// <summary>Two folders A and B with these files (a name ending in / is a folder).</summary>
    private static (string A, string B) Layout(string[] a, string[] b)
    {
        var root = Path.Combine(Path.GetTempPath(), "lastro-which-" + Guid.NewGuid().ToString("N")[..8]);
        var (A, B) = (Path.Combine(root, "A"), Path.Combine(root, "B"));
        foreach (var (dir, names) in new[] { (A, a), (B, b) })
        {
            Directory.CreateDirectory(dir);
            foreach (var n in names)
                if (n.EndsWith('/')) Directory.CreateDirectory(Path.Combine(dir, n[..^1])); else File.WriteAllText(Path.Combine(dir, n), "");
        }
        return (A, B);
    }

    [Fact]
    public void FindOnWindowsPathTakesTheFirstFileAcrossPathFoldersThenPathextExtensions()
    {
        const string pathext = ".COM;.EXE;.BAT;.CMD";
        Func<string, string?> Env(string path, string? ext, string key = "PATH") => k => k == key ? path : k == "PATHEXT" ? ext : null;
        var (A, B) = Layout(["gh.cmd"], ["gh.exe"]);
        Assert.Equal(Path.Combine(A, "gh.cmd"), Reviewer.FindOnWindowsPath("gh", Env($"{A};{B}", pathext)));
        (A, B) = Layout(["gh.exe", "gh.cmd"], []);
        Assert.Equal(Path.Combine(A, "gh.cmd"), Reviewer.FindOnWindowsPath("gh", Env($"{A};{B}", ".CMD;.EXE")));
        // Without PATHEXT: .COM, .EXE, .BAT, .CMD.
        Assert.Equal(Path.Combine(A, "gh.exe"), Reviewer.FindOnWindowsPath("gh", Env($"{A};{B}", null)));
        // Empty and quoted entries.
        (A, B) = Layout(["gh.cmd"], []);
        Assert.Equal(Path.Combine(A, "gh.cmd"), Reviewer.FindOnWindowsPath("gh", Env($";\"{A}\";;", pathext)));
        // Only files count.
        (A, B) = Layout(["gh.exe/"], ["gh.exe"]);
        Assert.Equal(Path.Combine(B, "gh.exe"), Reviewer.FindOnWindowsPath("gh", Env($"{A};{B}", pathext)));
        (A, B) = Layout([], []);
        Assert.Equal("", Reviewer.FindOnWindowsPath("gh", Env($"{A};{B}", pathext)));
    }

    [SkippableFact]
    public void OnWindowsGHLoginRunsAGhCmdFirstOnPathNotAGhExeLaterOnIt()
    {
        Skip.IfNot(OperatingSystem.IsWindows(), "a gh.cmd shim is a Windows thing");
        var node = Which("node.exe") ?? Which("node");
        Require(node is not null, "node is not on PATH");
        var (A, B) = Layout([], []);
        var js = Path.Combine(A, "gh.js");
        File.WriteAllText(js, "if (process.argv.includes('--json')) { console.log(JSON.stringify({hosts:{'github.com':[{login:'fixture-login',active:true}]}})); process.exit(0); } process.exit(1);");
        File.WriteAllText(Path.Combine(A, "gh.cmd"), $"@\"{node}\" \"{js}\" %*\r\n");
        File.Copy(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "whoami.exe"), Path.Combine(B, "gh.exe"));
        var saved = Environment.GetEnvironmentVariable("PATH");
        Environment.SetEnvironmentVariable("PATH", $"{A};{B};{saved}");
        try { Assert.Equal("fixture-login", Reviewer.GHLogin()); }
        finally { Environment.SetEnvironmentVariable("PATH", saved); }
    }

    /// <summary>Runs a program in a folder with these variables; its stdout.</summary>
    private static string RunIn(string cwd, Dictionary<string, string> env, string exe, params string[] args)
    {
        var psi = new ProcessStartInfo(exe) { WorkingDirectory = cwd, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in args) psi.ArgumentList.Add(a);
        foreach (var (k, v) in env) psi.Environment[k] = v;
        using var p = Process.Start(psi)!;
        var stderr = p.StandardError.ReadToEndAsync();
        var stdout = p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        _ = stderr.Result;
        return stdout;
    }
}
