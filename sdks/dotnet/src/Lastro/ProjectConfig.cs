using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>A <c>.lastro.yaml</c> that is not YAML or has a value Lastro does not accept.</summary>
public sealed class ConfigException(string message) : Exception(message);

/// <summary>
/// The project's configuration: <c>.lastro.yaml</c> at the repository root, next to <c>.lastro/</c>, versioned in git.
/// The engine reads, checks and writes it.
/// </summary>
public static class ProjectConfig
{
    /// <summary>The project's configuration file, at the repository root.</summary>
    public const string File = ".lastro.yaml";

    /// <summary>The values of <c>proofs.enforcement</c>, the first the default.</summary>
    public static readonly IReadOnlyList<string> EnforcementLevels = ["required", "warn", "none"];

    /// <summary>
    /// Validates a <c>.lastro.yaml</c>. Unknown keys are ignored with a warning naming them; a value a known key does not
    /// accept is a <see cref="ConfigException"/> naming the key and what it accepts, never replaced by the default.
    /// </summary>
    public static (JsonObject Config, List<string> Warnings) Read(string text)
    {
        var r = EngineProcess.Call<JsonObject>("readConfig", text);
        return (LastroJson.FromNode<JsonObject>(r["config"]), LastroJson.FromNode<List<string>>(r["warnings"]));
    }

    /// <summary>
    /// Sets one key (<c>language</c>, <c>review.approvals</c>) and keeps everything else: other lines, comments, blank lines
    /// and the comment after the value. A missing key is added at the end of its section (or the file).
    /// </summary>
    public static string Set(string text, string key, object value) => EngineProcess.Call<string>("setConfig", text, key, value);

    /// <summary>The <c>.lastro.yaml</c> that <c>lastro init</c> writes in a new project.</summary>
    public static string Initial(string language, int approvals = 1, bool submitterCanApprove = true) =>
        EngineProcess.Call<string>("initialConfig", new { language, approvals, submitterCanApprove });
}
