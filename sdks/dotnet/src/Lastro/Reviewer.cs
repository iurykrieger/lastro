using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>The reviewer's name ("" when the reviewer must type it) and where it came from: env, claude, codex, git or none.</summary>
public sealed record FoundReviewer(string Reviewer, string Source);

/// <summary>What <see cref="Reviewer.Find"/> looks at. Nulls read this machine; tests pass a fake home.</summary>
public sealed class ReviewerContext
{
    /// <summary>Reads an environment variable; null when it is not set.</summary>
    public Func<string, string?>? GetEnv { get; init; }
    public string? Home { get; init; }
    /// <summary>"windows", "darwin" or "linux".</summary>
    public string? Platform { get; init; }
    /// <summary>git's user.email; <c>git config user.email</c> by default.</summary>
    public Func<string>? GitEmail { get; init; }
}

/// <summary>
/// Who reviews: the name that records each approval, amendment, rejection and answer. A port of the TS SDK's
/// reviewer.ts: the first source that gives a person's name wins, among LASTRO_REVIEWER (set but empty, every reviewer
/// types their name), the Claude account signed in on this machine (Claude Code's .claude.json, else the Claude
/// desktop app's record), the Codex account signed in on this machine (Codex's auth.json), and the part before the @
/// of git's user.email. Only the name and email are taken from a record, never a token; nothing goes over the
/// network; the full email is never returned; an agent's name is skipped wherever it comes from.
/// </summary>
public static class Reviewer
{
    /// <summary>Names an agent would use. Intents are reviewed by people.</summary>
    public static readonly Regex AgentNames = new("^(claude|codex|agent|assistant|ai|bot)$", RegexOptions.IgnoreCase);

    public static bool IsAgentName(string name) => AgentNames.IsMatch(name.Trim());

    /// <summary>The part of an email address before the @; "" when it is not an email address.</summary>
    public static string EmailName(string? email)
    {
        if (email is null) return "";
        var at = email.IndexOf('@');
        return at > 0 ? email[..at].Trim() : "";
    }

    private static string PersonName(JsonNode? name, JsonNode? email)
    {
        var n = name is JsonValue nv && nv.TryGetValue<string>(out var ns) ? ns.Trim() : "";
        var e = email is JsonValue ev && ev.TryGetValue<string>(out var es) ? es : null;
        foreach (var c in new[] { n, EmailName(e) })
        {
            if (c.Length == 0 || c.Contains('@')) continue;
            return IsAgentName(c) ? "" : c;
        }
        return "";
    }

    private static JsonObject? ReadObject(string path)
    {
        try
        {
            return File.Exists(path) ? JsonNode.Parse(File.ReadAllText(path)) as JsonObject : null;
        }
        catch (Exception)
        {
            return null;
        }
    }

    /// <summary>Claude Code's account record, then the Claude desktop app's, in the order they are read.</summary>
    public static IReadOnlyList<string> ClaudeAccountFiles(string home, Func<string, string?> env, string platform)
    {
        var files = new List<string>();
        var configDir = env("CLAUDE_CONFIG_DIR");
        if (!string.IsNullOrEmpty(configDir)) files.Add(Path.Combine(configDir, ".claude.json"));
        files.Add(Path.Combine(home, ".claude.json"));
        files.Add(Path.Combine(home, ".claude", ".claude.json"));
        string desktop = platform switch
        {
            "windows" => Path.Combine(Or(env("APPDATA"), Path.Combine(home, "AppData", "Roaming")), "Claude"),
            "darwin" => Path.Combine(home, "Library", "Application Support", "Claude"),
            _ => Path.Combine(Or(env("XDG_CONFIG_HOME"), Path.Combine(home, ".config")), "Claude"),
        };
        files.Add(Path.Combine(desktop, ".claude.json"));
        files.Add(Path.Combine(desktop, "config.json"));
        return files;
    }

    private static string Or(string? v, string fallback) => string.IsNullOrEmpty(v) ? fallback : v;

    /// <summary>The signed-in Claude account's name, from the oauthAccount of the first record that has one.</summary>
    public static string ClaudeAccountName(IEnumerable<string> files)
    {
        foreach (var f in files)
        {
            if (ReadObject(f)?["oauthAccount"] is not JsonObject account || account.Count == 0) continue;
            return PersonName(account["displayName"], account["emailAddress"]);
        }
        return "";
    }

    /// <summary>
    /// The signed-in Codex account's name: the name and email claims of the identity statement (tokens.id_token)
    /// Codex keeps from sign-in, and nothing else of the file.
    /// </summary>
    public static string CodexAccountName(string file)
    {
        if (ReadObject(file)?["tokens"] is not JsonObject tokens || tokens["id_token"] is not JsonValue v || !v.TryGetValue<string>(out var idToken)) return "";
        var parts = idToken.Split('.');
        if (parts.Length < 2 || parts[1].Length == 0) return "";
        try
        {
            var b64 = parts[1].TrimEnd('=').Replace('-', '+').Replace('_', '/');
            b64 += new string('=', (4 - b64.Length % 4) % 4);
            var claims = JsonNode.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(b64))) as JsonObject;
            return claims is null ? "" : PersonName(claims["name"], claims["email"]);
        }
        catch (Exception)
        {
            return "";
        }
    }

    private static string GitUserEmail()
    {
        try
        {
            var psi = new ProcessStartInfo("git") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
            psi.ArgumentList.Add("config");
            psi.ArgumentList.Add("user.email");
            using var p = Process.Start(psi);
            if (p is null) return "";
            var output = p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            return p.ExitCode == 0 ? output.Trim() : "";
        }
        catch (Exception)
        {
            return "";
        }
    }

    /// <summary>The reviewer Lastro would use on this machine, and where the name came from.</summary>
    public static FoundReviewer Find(ReviewerContext? ctx = null)
    {
        ctx ??= new ReviewerContext();
        var env = ctx.GetEnv ?? Environment.GetEnvironmentVariable;
        var home = ctx.Home ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var platform = ctx.Platform ?? (OperatingSystem.IsWindows() ? "windows" : OperatingSystem.IsMacOS() ? "darwin" : "linux");
        var set = env("LASTRO_REVIEWER");
        if (set is not null && !IsAgentName(set)) return new FoundReviewer(set.Trim(), "env");
        var claude = ClaudeAccountName(ClaudeAccountFiles(home, env, platform));
        if (claude.Length > 0) return new FoundReviewer(claude, "claude");
        var codex = CodexAccountName(Path.Combine(Or(env("CODEX_HOME"), Path.Combine(home, ".codex")), "auth.json"));
        if (codex.Length > 0) return new FoundReviewer(codex, "codex");
        var git = PersonName(null, JsonValue.Create((ctx.GitEmail ?? GitUserEmail)()));
        if (git.Length > 0) return new FoundReviewer(git, "git");
        return new FoundReviewer("", "none");
    }
}
