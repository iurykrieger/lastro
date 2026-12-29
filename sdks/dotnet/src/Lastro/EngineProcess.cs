using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>There is no engine, or it stopped: nothing was proved.</summary>
public sealed class EngineException(string message) : Exception(message);

/// <summary>
/// This SDK is a thin shell over the engine (<c>crates/lastro-core</c>): the rules, the prompts, the hashes and every
/// verdict are in Rust. The engine runs as a process, <c>lastro engine</c>, that reads and writes one JSON message per
/// line. A call (<c>{"call": name, "args": [...]}</c>) gets its answer at once; a run asks what the code answers for an
/// input, and this class answers it until the engine reports. It runs Z3, cvc5 and Lean itself.
/// </summary>
public static class EngineProcess
{
    /// <summary>What everything that needs the engine says when it is not there (same sentence as the Go SDK).</summary>
    public const string Missing =
        "the Lastro engine is missing (lastro): nothing was proved. Build it with `cargo build --release -p lastro-core`, or set LASTRO_PROGRAM to its path.";

    /// <summary>The platforms the package has the program for.</summary>
    public static readonly string[] Platforms = ["win-x64", "linux-x64", "linux-arm64", "osx-x64", "osx-arm64"];

    private static readonly string Platform =
        $"{(OperatingSystem.IsWindows() ? "win" : OperatingSystem.IsMacOS() ? "osx" : OperatingSystem.IsLinux() ? "linux" : RuntimeInformation.OSDescription)}-{RuntimeInformation.OSArchitecture.ToString().ToLowerInvariant()}";

    private static readonly object Gate = new();
    private static Process? _process;
    private static int _sessions;

    /// <summary>
    /// Finds the <c>lastro</c> program: the <c>LASTRO_PROGRAM</c> environment variable, then the one this package brings for
    /// the platform (<c>runtimes/&lt;rid&gt;/native</c>), then <c>target/release</c> or <c>target/debug</c> of an enclosing
    /// Cargo workspace. Null when none is found.
    /// </summary>
    public static string? Locate()
    {
        var exe = OperatingSystem.IsWindows() ? "lastro.exe" : "lastro";
        if (Environment.GetEnvironmentVariable("LASTRO_PROGRAM") is { Length: > 0 } env) return File.Exists(env) ? env : null;
        List<string> places = [Path.Combine(AppContext.BaseDirectory, "runtimes", Platform, "native", exe), Path.Combine(AppContext.BaseDirectory, exe)];
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
            if (File.Exists(Path.Combine(d.FullName, "Cargo.toml")))
                places.AddRange([Path.Combine(d.FullName, "target", "release", exe), Path.Combine(d.FullName, "target", "debug", exe)]);
        if (places.Find(File.Exists) is not { } found) return null;
        // A package does not keep the permission to run a file.
        if (!OperatingSystem.IsWindows() && (File.GetUnixFileMode(found) & UnixFileMode.UserExecute) == 0) File.SetUnixFileMode(found, File.GetUnixFileMode(found) | UnixFileMode.UserExecute);
        return found;
    }

    /// <summary>The path of the program; an <see cref="EngineException"/> says why there is none.</summary>
    public static string Require() =>
        Locate() ?? throw new EngineException(WhyMissing(Platform));

    /// <summary>Why a machine of this platform has no program: the package has none for it, or it was not installed whole.</summary>
    public static string WhyMissing(string platform) =>
        Platforms.Contains(platform) ? Missing : $"Lastro has no engine for {platform}: it runs on {string.Join(", ", Platforms)}.";

    private static ProcessStartInfo Command(params string[] args)
    {
        var utf8 = new UTF8Encoding(false);
        return new ProcessStartInfo(Require(), ["engine", .. args])
        {
            RedirectStandardOutput = true, UseShellExecute = false, StandardOutputEncoding = utf8,
        };
    }

    private static Process Start()
    {
        var psi = Command();
        psi.RedirectStandardInput = true;
        psi.StandardInputEncoding = new UTF8Encoding(false);
        return Process.Start(psi) ?? throw new EngineException(Missing);
    }

    /// <summary>One message to the engine, and its answer. Sessions are independent, so several runs share the process, which ends when this one does.</summary>
    private static JsonObject Send(JsonObject message)
    {
        lock (Gate)
        {
            var p = _process ??= Start();
            string? line = null;
            try
            {
                p.StandardInput.Write(message.ToJsonString(LastroJson.Options) + "\n");
                p.StandardInput.Flush();
                line = p.StandardOutput.ReadLine();
            }
            catch (IOException) { }
            if (line is null)
            {
                _process = null; // it died: the next message starts another
                throw new EngineException("the Lastro engine stopped");
            }
            var answer = JsonNode.Parse(line)!.AsObject();
            return answer["error"] is { } e ? throw ErrorOf((string)e!) : answer;
        }
    }

    /// <summary>The engine's error as the exception this SDK gives it, told by how its message starts.</summary>
    private static Exception ErrorOf(string message)
    {
        bool Starts(string with, out string[] list)
        {
            list = message.StartsWith(with + "\n - ", StringComparison.Ordinal) ? message[(with.Length + 4)..].Split("\n - ") : [];
            return list.Length > 0;
        }
        if (Starts("Invalid intent artifact:", out var problems)) return new ArtifactException(problems);
        if (Starts("Invalid proof plan:", out problems)) return new PlanException(problems);
        if (Starts("Invalid proposal:", out problems)) return new ProposalException(problems);
        if (message.StartsWith("LSL: ", StringComparison.Ordinal)) return new LslException(message);
        if (message.StartsWith(ProjectConfig.File, StringComparison.Ordinal)) return new ConfigException(message);
        if (message.IndexOf("dependency cycle: ", StringComparison.Ordinal) is >= 0 and var at) return new FeatureMapException(message, message[(at + 18)..].Split(" -> ")[..^1]);
        return new InvalidOperationException(message);
    }

    /// <summary>Asks the engine for a function of the framework, by its name in the TypeScript SDK.</summary>
    internal static T Call<T>(string name, params object?[] args)
    {
        var report = Send(new JsonObject { ["call"] = name, ["args"] = new JsonArray([.. args.Select(NodeOf)]) })["report"];
        return report is null ? default! : LastroJson.FromNode<T>(report);
    }

    private static JsonNode? NodeOf(object? x) => x is null ? null : JsonSerializer.SerializeToNode(x, x.GetType(), LastroJson.Options);

    /// <summary>Asks the LLM what the engine's request says.</summary>
    internal static Task<JsonNode?> AskAsync(AskJson ask, CancellationToken cancellationToken, string request, params object?[] args) =>
        ask(Call<LlmRequest>(request, args), cancellationToken);

    /// <summary>Runs the code on the inputs, in order, and says what happened on each; it stops when the code cannot run on this machine.</summary>
    private static async Task<JsonArray> RowsAsync(JsonArray inputs, Subject code)
    {
        var rows = new JsonArray();
        foreach (var input in inputs)
        {
            var row = new JsonObject { ["input"] = input!.DeepClone() };
            rows.Add(row);
            try { row["output"] = await code(LastroJson.FromNode<Env>(input)).ConfigureAwait(false) is { } o ? LastroJson.ToNode(o) : null; }
            catch (Exception e) when (SetupError.Is(e))
            {
                row["setup"] = e.Message;
                break;
            }
            catch (Exception e) { row["error"] = e.Message; }
        }
        return rows;
    }

    /// <summary>Sends a request and answers what the engine asks until it reports.</summary>
    internal static async Task<T> RunAsync<T>(string kind, object request, Subject? code = null)
    {
        var session = Interlocked.Increment(ref _sessions);
        // Off the caller's thread: a solver can take seconds.
        Task<JsonObject> Say(string what, JsonNode? content) => Task.Run(() => Send(new JsonObject { ["session"] = session, [what] = content }));
        var answer = await Say(kind, NodeOf(request)).ConfigureAwait(false);
        while (answer["report"] is null)
            answer = await Say("rows", await RowsAsync(answer["need"]!.AsArray(), code!).ConfigureAwait(false)).ConfigureAwait(false);
        return LastroJson.FromNode<T>(answer["report"]);
    }

    /// <summary>One command of <c>lastro engine</c> about the tools; each line it writes to stderr goes to <paramref name="say"/>.</summary>
    private static async Task<JsonObject> ToolsAsync(string command, Action<string>? say = null)
    {
        var psi = Command(command);
        psi.RedirectStandardError = true;
        psi.StandardErrorEncoding = psi.StandardOutputEncoding;
        using var p = Process.Start(psi) ?? throw new EngineException(Missing);
        var output = p.StandardOutput.ReadToEndAsync();
        var problems = new List<string>();
        while (await p.StandardError.ReadLineAsync().ConfigureAwait(false) is { } line)
        {
            problems.Add(line);
            say?.Invoke(line);
        }
        await p.WaitForExitAsync().ConfigureAwait(false);
        if (p.ExitCode != 0) throw new EngineException(string.Join("\n", problems).Trim() is { Length: > 0 } text ? text : $"lastro engine {command} ended with {p.ExitCode}");
        return JsonNode.Parse(await output.ConfigureAwait(false))!.AsObject();
    }

    /// <summary>Stops with what to do when Z3, cvc5 or Lean is not on this machine: nothing is proved without them.</summary>
    public static async Task RequireToolsAsync()
    {
        if ((await ToolsAsync("tools").ConfigureAwait(false))["message"] is { } message) throw new EngineException((string)message!);
    }

    /// <summary>Installs the ones this machine lacks, in the exact versions Lastro pins, and returns them ("z3 5.5.0").</summary>
    public static async Task<IReadOnlyList<string>> InstallToolsAsync(Action<string>? say = null) =>
        [.. (await ToolsAsync("install", say).ConfigureAwait(false))["installed"]!.AsArray().Select(t => $"{t!["tool"]} {t["version"]}")];
}
