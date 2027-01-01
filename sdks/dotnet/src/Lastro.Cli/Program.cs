using System.Diagnostics;
using System.Reflection;
using System.Text;
using System.Text.Json.Nodes;

namespace Lastro.Cli;

/// <summary>
/// The <c>lastro</c> command line, for .NET. The command line is one program, written in Rust and shipped with every SDK
/// (crates/lastro-core/src/host/cli.rs); this one starts it, and runs .NET code for it (<c>run-code</c>).
/// </summary>
public static class Program
{
    public static async Task<int> Main(string[] argv)
    {
        if (argv is ["run-code"]) return await RunCodeAsync().ConfigureAwait(false);
        string program;
        try { program = EngineProcess.Require(); }
        catch (EngineException e)
        {
            Console.WriteLine(new JsonObject { ["error"] = e.Message }.ToJsonString(LastroJson.Indented));
            return 2;
        }
        // Ctrl+C reaches the program too: it decides when to stop.
        Console.CancelKeyPress += (_, e) => e.Cancel = true;
        var start = new ProcessStartInfo(program, argv) { UseShellExecute = false };
        start.Environment["LASTRO_DOTNET"] = typeof(Program).Assembly.Location;
        start.Environment.TryAdd("LASTRO_REVIEW_APP", Path.Combine(AppContext.BaseDirectory, "review"));
        using var p = Process.Start(start)!;
        await p.WaitForExitAsync().ConfigureAwait(false);
        return p.ExitCode;
    }

    /// <summary>
    /// Runs the code of an assembly for the program, one JSON message per line: <c>open</c> names the assembly and the
    /// <c>Namespace.Type.Method</c>, <c>run</c> brings an input.
    /// </summary>
    private static async Task<int> RunCodeAsync()
    {
        var utf8 = new UTF8Encoding(false);
        using var input = new StreamReader(Console.OpenStandardInput(), utf8);
        await using var output = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true };
        // What the code prints goes to stderr: stdout belongs to the answers.
        // In UTF-8 whatever the console's own encoding is: the program keeps it with the input it was for.
        Console.SetError(TextWriter.Synchronized(new StreamWriter(Console.OpenStandardError(), utf8) { AutoFlush = true }));
        Console.SetOut(Console.Error);
        Subject? code = null;
        while (await input.ReadLineAsync().ConfigureAwait(false) is { } line)
        {
            var message = JsonNode.Parse(line)!;
            JsonObject answer;
            try
            {
                if ((string?)message["lastro"] == "open")
                {
                    code = Load((string)message["module"]!, (string?)message["export"] ?? "");
                    answer = new JsonObject { ["lastro"] = "ready" };
                }
                else
                {
                    var o = await code!(LastroJson.FromNode<Env>(message["input"])).ConfigureAwait(false);
                    answer = new JsonObject { ["lastro"] = "answer", ["output"] = LastroJson.ToNode(o) };
                }
            }
            catch (Exception e)
            {
                answer = new JsonObject { ["lastro"] = SetupError.Is(e) ? "setup" : "error", ["message"] = e.Message };
            }
            await output.WriteAsync("\n" + answer.ToJsonString(LastroJson.Options) + "\n").ConfigureAwait(false);
        }
        return 0;
    }

    /// <summary>
    /// Loads <c>Namespace.Type.Method</c> from an assembly as a subject. The method is static, takes one argument
    /// (<see cref="Env"/>, or a dictionary of string to object) and returns the same kinds, optionally as a Task.
    /// Integers arrive as <c>long</c>, other numbers as <c>double</c>. The assembly does not need to reference Lastro.
    /// </summary>
    private static Subject Load(string path, string export)
    {
        var dot = export.LastIndexOf('.');
        if (dot < 0) throw new ArgumentException($"--export must be Namespace.Type.Method, got \"{export}\"");
        var type = Assembly.LoadFrom(path).GetType(export[..dot]) ?? throw new ArgumentException($"{path} has no type {export[..dot]}");
        var method = type.GetMethods(BindingFlags.Public | BindingFlags.Static).FirstOrDefault(m => m.Name == export[(dot + 1)..] && m.GetParameters().Length == 1)
                     ?? throw new ArgumentException($"{type.FullName} has no public static method {export[(dot + 1)..]} with one parameter");
        var paramType = method.GetParameters()[0].ParameterType;
        return async input =>
        {
            object arg = paramType.IsAssignableFrom(typeof(Env)) && paramType != typeof(object) ? input : input.ToObjects();
            if (!paramType.IsInstanceOfType(arg)) throw new InvalidOperationException($"{export} must take Env or IDictionary<string, object?>");
            var result = method.Invoke(null, BindingFlags.DoNotWrapExceptions, null, [arg], null);
            if (result is Task task)
            {
                await task.ConfigureAwait(false);
                result = task.GetType().GetProperty("Result")?.GetValue(task);
            }
            return result switch
            {
                null => null!, // a step whose event is not enabled in that state
                Env env => env,
                IEnumerable<KeyValuePair<string, object?>> d => Env.From(d),
                JsonObject o => LastroJson.FromNode<Env>(o),
                _ => throw new InvalidOperationException($"{export} returned {result.GetType().Name}, expected a dictionary"),
            };
        };
    }
}
