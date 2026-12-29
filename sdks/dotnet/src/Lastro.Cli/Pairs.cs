using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Lastro.Cli;

/// <summary>
/// Running the pairs of model and subject of a proof run: how many at once, each on its own process of the code, and the
/// results that can be reused because nothing they depend on changed. The TS CLI's src/pairs.ts does the same.
/// </summary>
internal static class Pairs
{
    /// <summary>The hidden command that answers for a subject: one JSON input per line in, one answer per line out.</summary>
    public const string Command = "pair-process";

    /// <summary>How many pairs run at once: --jobs, else proofs.jobs, else half the cores (at least 1). Null when the flag is not a number of jobs.</summary>
    public static int? Jobs(string? flag, long? configured)
    {
        if (flag is null) return configured is { } c ? (int)Math.Min(c, int.MaxValue) : Math.Max(1, Environment.ProcessorCount / 2);
        return Regex.IsMatch(flag, "^[1-9][0-9]*\\z") && int.TryParse(flag, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : null;
    }

    /// <summary>Answers from this process and, when more are asked at the same time, from others running the same subject.</summary>
    public sealed class Pool(Subject here, string assembly, string export) : IDisposable
    {
        private readonly ConcurrentBag<Process> _free = [];
        private readonly ConcurrentBag<Process> _all = [];
        private int _hereBusy;

        public async Task<Env> RunAsync(Env input)
        {
            if (Interlocked.CompareExchange(ref _hereBusy, 1, 0) == 0)
            {
                try { return await here(input).ConfigureAwait(false); }
                finally { Volatile.Write(ref _hereBusy, 0); }
            }
            if (!_free.TryTake(out var p)) _all.Add(p = Start());
            await p.StandardInput.WriteLineAsync(JsJson.Stringify(LastroJson.ToNode(input))).ConfigureAwait(false);
            await p.StandardInput.FlushAsync().ConfigureAwait(false);
            // A process that ended is not put back: the next call starts another.
            var line = await p.StandardOutput.ReadLineAsync().ConfigureAwait(false) ?? throw new InvalidOperationException("the process running the code under proof ended before it answered");
            _free.Add(p);
            var answer = JsonNode.Parse(line)!.AsObject();
            if (answer["error"]?.GetValue<string>() is { } error) throw answer["setup"]?.GetValue<bool>() == true ? new SetupError(error) : new InvalidOperationException(error);
            return LastroJson.FromNode<Env>(answer["output"]!);
        }

        private Process Start()
        {
            var psi = new ProcessStartInfo("dotnet")
            {
                RedirectStandardInput = true, RedirectStandardOutput = true, UseShellExecute = false,
                StandardInputEncoding = new UTF8Encoding(false), StandardOutputEncoding = new UTF8Encoding(false),
            };
            foreach (var a in new[] { typeof(Pairs).Assembly.Location, Command, assembly, "--export", export }) psi.ArgumentList.Add(a);
            return Process.Start(psi) ?? throw new InvalidOperationException("could not start dotnet");
        }

        public void Dispose()
        {
            foreach (var p in _all)
            {
                try
                {
                    p.StandardInput.Close();
                    if (!p.WaitForExit(2000)) p.Kill();
                }
                catch (Exception e) when (e is InvalidOperationException or IOException or System.ComponentModel.Win32Exception) { }
                p.Dispose();
            }
        }
    }

    /// <summary>The other side of <see cref="Pool"/>.</summary>
    public static async Task<int> ServeAsync(Subject subject)
    {
        using var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        await using var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        // What the code prints goes to stderr: stdout belongs to the answers.
        Console.SetOut(Console.Error);
        while (await input.ReadLineAsync().ConfigureAwait(false) is { } line)
        {
            JsonObject answer;
            try { answer = new JsonObject { ["output"] = LastroJson.ToNode(await subject(LastroJson.Deserialize<Env>(line)).ConfigureAwait(false)) }; }
            catch (Exception e) { answer = new JsonObject { ["error"] = e.Message, ["setup"] = SetupError.Is(e) }; }
            await output.WriteLineAsync(JsJson.Stringify(answer)).ConfigureAwait(false);
        }
        return 0;
    }

    /// <summary>The files a pattern names, relative to root with "/", sorted: * and ? stay in one folder, ** crosses them.</summary>
    public static List<string> FilesMatching(string root, string pattern)
    {
        var path = pattern.Replace('\\', '/');
        if (path.StartsWith("./", StringComparison.Ordinal)) path = path[2..];
        var parts = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
        // Only the repository's own files.
        if (Regex.IsMatch(pattern, "^([A-Za-z]:|/)") || parts.Contains("..") || parts.Length == 0) return [];
        var re = new StringBuilder("^");
        for (var i = 0; i < parts.Length; i++)
        {
            var last = i == parts.Length - 1;
            if (parts[i] == "**") re.Append(last ? ".+" : "(?:[^/]+/)*");
            else re.Append(Regex.Replace(Regex.Escape(parts[i]), @"(\\\*)+", "[^/]*").Replace("\\?", "[^/]")).Append(last ? "" : "/");
        }
        var match = new Regex(re.Append("\\z").ToString(), RegexOptions.CultureInvariant);
        var found = new List<string>();
        void Walk(string dir)
        {
            var at = new DirectoryInfo(Path.Combine(root, dir));
            if (!at.Exists) return;
            foreach (var e in at.EnumerateFileSystemInfos())
            {
                var name = dir.Length == 0 ? e.Name : $"{dir}/{e.Name}";
                // Installed packages and git's own files count only when the pattern names them.
                if (e is DirectoryInfo)
                {
                    if (e.Name is not ("node_modules" or ".git") || parts.Contains(e.Name)) Walk(name);
                }
                else if (match.IsMatch(name)) found.Add(name);
            }
        }
        Walk(string.Join('/', parts[..^1].TakeWhile(p => p.IndexOfAny(['*', '?']) < 0)));
        found.Sort(StringComparer.Ordinal);
        return found;
    }

    private static string? FileHash(string? path) => path is not null && File.Exists(path) ? Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(path))).ToLowerInvariant() : null;

    /// <summary>Keeps the passed pairs in .lastro/reuse.json, shared with the other CLIs: each one's engine is in the key.</summary>
    public sealed class ReuseStore : IPairReuse
    {
        private readonly string _file, _root;
        private readonly bool _fresh;
        private readonly Cli.Config _cfg;
        private readonly JsonObject _code;
        private readonly InputTable _table;
        private readonly JsonObject _kept = [];
        private readonly Dictionary<string, string?> _keys = new(StringComparer.Ordinal), _hashes = new(StringComparer.Ordinal);
        private readonly Lazy<string> _engine;

        public ReuseStore(string file, string root, bool fresh, Cli.Config cfg, string assembly, string export, InputTable table, string? prover)
        {
            (_file, _root, _fresh, _cfg, _table) = (file, root, fresh, cfg, table);
            _code = new JsonObject { ["assembly"] = FileHash(assembly), ["export"] = export };
            // This SDK's own build and its Rust prover: another build is another engine.
            _engine = new Lazy<string>(() => $"dotnet {FileHash(typeof(Pairs).Assembly.Location)} {FileHash(typeof(Engine).Assembly.Location)} {FileHash(prover)}");
            try
            {
                if (File.Exists(file) && JsonNode.Parse(File.ReadAllText(file)) is JsonObject have && have["pairs"] is JsonObject pairs)
                    foreach (var (k, v) in pairs) _kept[k] = v?.DeepClone();
            }
            catch (Exception e) when (e is IOException or System.Text.Json.JsonException) { /* not readable: nothing to reuse */ }
        }

        private static string Name(ProofPair p) => $"{p.Model}/{p.Subject}";

        /// <summary>What the pair's result depends on; null when it must run: no sources, or one that names no file.</summary>
        private string? Key(ProofPair p)
        {
            if (_cfg.Subjects[p.Subject] is not JsonObject reference || reference["sources"] is not JsonArray { Count: > 0 } sources) return null;
            var files = new SortedSet<string>(StringComparer.Ordinal);
            foreach (var pattern in sources)
            {
                var found = FilesMatching(_root, pattern!.GetValue<string>());
                if (found.Count == 0) return null;
                files.UnionWith(found);
            }
            string? Hash(string f) => _hashes.TryGetValue(f, out var h) ? h : _hashes[f] = FileHash(Path.Combine(_root, f));
            return "sha256:" + Canonical.Sha256Hex(JsJson.Canonical(new JsonObject
            {
                ["engine"] = _engine.Value,
                ["code"] = _code.DeepClone(),
                ["subject"] = reference.DeepClone(),
                ["sources"] = new JsonArray([.. files.Select(f => new JsonArray(f, Hash(f)))]),
                ["model"] = _cfg.Models.TryGetValue(p.Model, out var m) ? LastroJson.ToNode(m) : _cfg.Raw[p.Model].DeepClone(),
                ["proofs"] = new JsonArray([.. p.Proofs.OrderBy(x => x.Id, StringComparer.Ordinal).Select(x => new JsonObject { ["id"] = x.Id, ["check"] = LastroJson.ToNode(x.Check) })]),
            }));
        }

        public PairResult? Find(ProofPair p)
        {
            // The key is read before the code runs, also with --fresh: a file edited meanwhile must not be taken for the one that was proved.
            var key = _keys[Name(p)] = Key(p);
            if (key is null || _fresh || _kept[Name(p)] is not JsonObject k || k["key"]?.GetValue<string>() != key) return null;
            foreach (var row in k["rows"] as JsonArray ?? [])
                _table.Add(LastroJson.FromNode<Env>(row!["input"]!), LastroJson.FromNode<Env>(row["output"]!));
            return new PairResult(
                [.. k["outcomes"]!.AsArray().Select(x => new ProofOutcome { Proof = x!["proof"]!.GetValue<string>(), Verdict = x["verdict"]!.GetValue<string>(), Passed = true, Note = x["note"]?.GetValue<string>() })],
                k["enginesAgree"]?.GetValue<bool>(), k["at"]!.GetValue<string>());
        }

        public void Keep(IReadOnlyList<(ProofPair Pair, PairResult Result)> ran)
        {
            var changed = false;
            foreach (var (p, r) in ran)
            {
                if (_keys.GetValueOrDefault(Name(p)) is { } key && r.EnginesAgree != false && r.Outcomes.Count == p.Proofs.Count && r.Outcomes.All(x => x.Passed))
                {
                    var k = new JsonObject { ["key"] = key, ["at"] = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture) };
                    if (r.EnginesAgree is { } agree) k["enginesAgree"] = agree;
                    k["outcomes"] = new JsonArray([.. r.Outcomes.Select(x =>
                    {
                        var o = new JsonObject { ["proof"] = x.Proof, ["verdict"] = x.Verdict };
                        if (!string.IsNullOrEmpty(x.Note)) o["note"] = x.Note;
                        return o;
                    })]);
                    k["rows"] = Examples(p);
                    _kept[Name(p)] = k;
                }
                else if (!_kept.Remove(Name(p))) continue;
                changed = true;
            }
            if (!changed) return;
            Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
            var tmp = $"{_file}.{Environment.ProcessId}.tmp";
            File.WriteAllText(tmp, JsJson.Stringify(new JsonObject { ["lastro"] = "reuse/v1", ["pairs"] = _kept.DeepClone() }) + "\n");
            File.Move(tmp, _file, overwrite: true);
        }

        /// <summary>The rows of a pair the snapshots read; the table has them, so the code does not run again.</summary>
        private JsonArray Examples(ProofPair p)
        {
            var rows = new JsonArray();
            if (!_cfg.Models.TryGetValue(p.Model, out var model)) return rows;
            var scenarios = p.Proofs.Where(x => x.Check.Kind == "scenario" && x.Check.Input is not null).Select(x => LastroJson.ToNode(x.Check.Input)!);
            foreach (var input in Snapshots.ExampleInputs(model, scenarios).Inputs)
                if (_table.Peek(LastroJson.FromNode<Env>(input)) is { } output)
                    rows.Add(new JsonObject { ["input"] = input.DeepClone(), ["output"] = LastroJson.ToNode(output) });
            return rows;
        }
    }
}
