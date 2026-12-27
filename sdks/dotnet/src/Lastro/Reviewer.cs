using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>
/// The reviewer's name ("" when none was found), its picture (the GitHub avatar's address, or "" for the name's
/// initials) and where the name came from: env, github, git or none.
/// </summary>
public sealed record FoundReviewer(string Reviewer, string Avatar, string Source);

/// <summary>What <see cref="Reviewer.Find"/> looks at. Nulls read this machine.</summary>
public sealed class ReviewerContext
{
    /// <summary>Reads an environment variable; null when it is not set.</summary>
    public Func<string, string?>? GetEnv { get; init; }
    /// <summary>The GitHub CLI's active github.com login, "" when none; <see cref="Reviewer.GHLogin"/> by default.</summary>
    public Func<string>? GithubLogin { get; init; }
    /// <summary>git's user.name; <c>git config user.name</c> by default.</summary>
    public Func<string>? GitName { get; init; }
}

/// <summary>
/// Who reviews: the name that records each approval, amendment, rejection and answer (P-014). A port of the TS SDK's
/// reviewer.ts. The GitHub CLI is a required dependency of Lastro, so the reviewer is the GitHub account signed in to
/// it on this machine (the active github.com account in <c>gh auth status</c>): its login is the name, and its avatar
/// on GitHub the picture. Without one, the reviewer is git's user.name, and the picture is the name's initials (drawn
/// by the review app). LASTRO_REVIEWER, when set, overrides both, only for tests and CI. No email address and no
/// token is ever asked for, shown or recorded. An agent's name is not skipped here: the review server refuses every
/// action under it.
/// </summary>
public static class Reviewer
{
    /// <summary>Names an agent would use. Intents are reviewed by people.</summary>
    public static readonly Regex AgentNames = new("^(claude|codex|agent|assistant|ai|bot)$", RegexOptions.IgnoreCase);

    private static readonly Regex LoginPattern = new("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$");
    private static readonly Regex LoginText = new(@"Logged in to github\.com (?:account|as) ([A-Za-z0-9-]+)");

    public static bool IsAgentName(string name) => AgentNames.IsMatch(name.Trim());

    /// <summary>The avatar of a GitHub login: GitHub serves it at github.com/&lt;login&gt;.png.</summary>
    public static string GithubAvatar(string login) => $"https://github.com/{Uri.EscapeDataString(login)}.png";

    /// <summary>
    /// The file Windows' shell runs for <paramref name="cmd"/>: the first PATH folder, in order, holding cmd plus a
    /// PATHEXT extension, tried in order (.COM;.EXE;.BAT;.CMD without PATHEXT). Empty and quoted entries are fine;
    /// only files count. "" when none. A port of the TS SDK's findOnWindowsPath.
    /// </summary>
    public static string FindOnWindowsPath(string cmd, Func<string, string?> env)
    {
        var pathext = env("PATHEXT");
        var exts = (string.IsNullOrEmpty(pathext) ? ".COM;.EXE;.BAT;.CMD" : pathext).Split(';', StringSplitOptions.RemoveEmptyEntries);
        foreach (var dir in (env("PATH") ?? "").Split(';').Select(d => d.Replace("\"", "").Trim()).Where(d => d.Length > 0))
            foreach (var ext in exts)
            {
                var file = Path.Combine(dir, cmd + ext.ToLowerInvariant());
                if (File.Exists(file)) return file;
            }
        return "";
    }

    /// <summary>Runs a program and returns its standard output, even when it exits with an error
    /// (<c>gh auth status</c> exits 1 when a token fails to validate, but still prints the account).</summary>
    private static string Run(string exe, params string[] args)
    {
        try
        {
            ProcessStartInfo psi;
            if (!OperatingSystem.IsWindows())
            {
                psi = new ProcessStartInfo(exe);
                foreach (var a in args) psi.ArgumentList.Add(a);
            }
            else
            {
                // .NET only appends .exe: run the file Windows' shell would, as the TS SDK does (#92).
                var file = FindOnWindowsPath(exe, Environment.GetEnvironmentVariable);
                if (file.Length == 0) return "";
                if (Regex.IsMatch(file, @"\.(cmd|bat)$", RegexOptions.IgnoreCase))
                    // ponytail: args joined unescaped: only GHLogin's fixed literals may reach here, never user input.
                    psi = new ProcessStartInfo(Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe") { Arguments = $"/d /s /c \"\"{file}\" {string.Join(' ', args)}\"" };
                else
                {
                    psi = new ProcessStartInfo(file);
                    foreach (var a in args) psi.ArgumentList.Add(a);
                }
            }
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            using var p = Process.Start(psi);
            if (p is null) return "";
            var stderr = p.StandardError.ReadToEndAsync();
            var output = p.StandardOutput.ReadToEnd();
            if (!p.WaitForExit(15_000)) { try { p.Kill(true); } catch (Exception) { } return ""; }
            _ = stderr.Result;
            return output;
        }
        catch (Exception)
        {
            return "";
        }
    }

    /// <summary>
    /// The GitHub CLI's active github.com account, from <c>gh auth status --json hosts</c> (no token is asked for:
    /// without --show-token the JSON carries none). Older GitHub CLIs without --json print "account &lt;login&gt;".
    /// <paramref name="gh"/> runs gh with arguments and returns its standard output; tests pass their own.
    /// </summary>
    public static string GHLogin(Func<string[], string>? gh = null)
    {
        gh ??= args => Run("gh", args);
        try
        {
            var accounts = JsonNode.Parse(gh(["auth", "status", "--hostname", "github.com", "--json", "hosts"]))?["hosts"]?["github.com"] as JsonArray;
            if (accounts is not null)
            {
                var account = accounts.FirstOrDefault(a => a?["active"] is JsonValue v && v.TryGetValue<bool>(out var b) && b) ?? accounts.FirstOrDefault();
                var login = account?["login"] is JsonValue l && l.TryGetValue<string>(out var s) ? s : "";
                if (LoginPattern.IsMatch(login)) return login;
            }
        }
        catch (Exception)
        {
            // Not JSON: an older GitHub CLI.
        }
        var m = LoginText.Match(gh(["auth", "status", "--hostname", "github.com"]));
        return m.Success && LoginPattern.IsMatch(m.Groups[1].Value) ? m.Groups[1].Value : "";
    }

    private static string GitUserName() => Run("git", "config", "user.name").Trim();

    /// <summary>The reviewer Lastro would use on this machine, its picture, and where the name came from.</summary>
    public static FoundReviewer Find(ReviewerContext? ctx = null)
    {
        ctx ??= new ReviewerContext();
        var env = ctx.GetEnv ?? Environment.GetEnvironmentVariable;
        var set = env("LASTRO_REVIEWER")?.Trim();
        if (!string.IsNullOrEmpty(set)) return new FoundReviewer(set, "", "env");
        var login = (ctx.GithubLogin ?? (() => GHLogin()))().Trim();
        if (login.Length > 0) return new FoundReviewer(login, GithubAvatar(login), "github");
        var name = (ctx.GitName ?? GitUserName)().Trim();
        // A name is never an email address: an identity that holds one is not shown.
        if (name.Length > 0 && !name.Contains('@')) return new FoundReviewer(name, "", "git");
        return new FoundReviewer("", "", "none");
    }
}
