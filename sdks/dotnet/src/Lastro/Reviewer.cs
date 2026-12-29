using System.Text.RegularExpressions;

namespace Lastro;

/// <summary>The reviewer's name ("" when none was found), its picture (the GitHub avatar's address, or "" for the name's
/// initials) and where the name came from: "env", "github", "git" or "none".</summary>
public sealed record FoundReviewer(string Reviewer, string Avatar, string Source);

/// <summary>Who reviews: intents are reviewed by people.</summary>
public static class Reviewer
{
    /// <summary>The names an agent would use.</summary>
    public static readonly Regex AgentNames = new("^(claude|codex|agent|assistant|ai|bot)$", RegexOptions.IgnoreCase);

    public static bool IsAgentName(string name) => EngineProcess.Call<bool>("isAgentName", name);

    /// <summary>LASTRO_REVIEWER, else the GitHub CLI's account, else git's user.name.</summary>
    public static FoundReviewer Find() => EngineProcess.Call<FoundReviewer>("findReviewer");
}
