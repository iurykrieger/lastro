namespace Lastro;

/// <summary>
/// Intent kinds (P-025), as the TS SDK's kinds.ts: a fixed list Lastro defines, the same in every SDK. Each kind
/// requires one type of demonstration; an intent's required demonstrations are the union of what its kinds require.
/// How each demonstration is built is the repository's own business, written in its guides folder
/// (<c>docs/demonstrations/</c> by default, <c>.lastro.yaml</c> <c>demonstrations.guides</c> otherwise).
/// </summary>
public static class IntentKinds
{
    public static readonly string[] All = ["ui", "flow", "data", "logic", "lifecycle", "integration", "api", "command", "tests"];

    /// <summary>The type of demonstration each intent kind requires.</summary>
    public static readonly IReadOnlyDictionary<string, string> Requires = new Dictionary<string, string>
    {
        ["ui"] = "screenshot",
        ["flow"] = "recording",
        ["data"] = "data",
        ["logic"] = "examples",
        ["lifecycle"] = "statechart",
        ["integration"] = "sequence",
        ["api"] = "api",
        ["command"] = "terminal",
        ["tests"] = "terminal",
    };

    /// <summary>The folder of the repository's demonstration guides, relative to its root, when the config names none.</summary>
    public const string DefaultGuidesFolder = "docs/demonstrations";

    public static bool IsKind(string? k) =>
        All.Contains(k);

    /// <summary>The demonstrations an intent's kinds require: their union, without repeats, in <see cref="Demonstrations.Kinds"/> order.</summary>
    public static List<string> RequiredDemonstrations(IEnumerable<string>? kinds) =>
        EngineProcess.Call<List<string>>("requiredDemonstrations", kinds);
}
