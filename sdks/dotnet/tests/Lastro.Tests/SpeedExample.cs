using System.Text.Json;

namespace Lastro.Tests;

/// <summary>
/// The code of sdks/typescript/subjects/speed.mjs as a .NET subject: it notes every run in the file SPEED_LOG names,
/// waits up to SPEED_WAIT milliseconds for another run to be on at the same time, and breaks its promise when SPEED_MODE is violated.
/// </summary>
public static class SpeedExample
{
    public static Env Toy(Env input)
    {
        var x = input["x"].AsNumber;
        var log = Environment.GetEnvironmentVariable("SPEED_LOG")!;
        Note(log, new { what = "start", name = x, pid = Environment.ProcessId });
        _ = int.TryParse(Environment.GetEnvironmentVariable("SPEED_WAIT"), out var wait);
        for (var until = Environment.TickCount64 + wait; Environment.TickCount64 < until; Thread.Sleep(10))
        {
            var events = Read(log).Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => JsonDocument.Parse(l).RootElement.GetProperty("what").GetString()).ToList();
            if (events.Contains("met")) break;
            if (events.Count(e => e == "start") - events.Count(e => e == "end") < 2) continue;
            Note(log, new { what = "met" });
            break;
        }
        Note(log, new { what = "end", name = x, pid = Environment.ProcessId });
        return Env.From(new Dictionary<string, object?> { ["y"] = Environment.GetEnvironmentVariable("SPEED_MODE") != "violated" || x != 0 });
    }

    // Several processes write to the log at once, and appending is not atomic in .NET.
    private static readonly Mutex Turn = new(false, "lastro-speed-example");

    private static void Note(string log, object e)
    {
        Turn.WaitOne();
        try
        {
            using var f = new FileStream(log, FileMode.Append, FileAccess.Write, FileShare.ReadWrite);
            f.Write(JsonSerializer.SerializeToUtf8Bytes(e).Append((byte)'\n').ToArray());
        }
        finally { Turn.ReleaseMutex(); }
    }

    private static string Read(string log)
    {
        using var r = new StreamReader(new FileStream(log, FileMode.Open, FileAccess.Read, FileShare.ReadWrite));
        var text = r.ReadToEnd();
        return text[..(text.LastIndexOf('\n') + 1)];
    }
}
