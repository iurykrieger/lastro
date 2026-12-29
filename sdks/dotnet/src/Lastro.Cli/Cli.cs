using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Lastro.Claude;

namespace Lastro.Cli;

/// <summary>
/// <c>lastro</c> on .NET: the SDK as a command line, for people and for any agent harness. Every command
/// prints one JSON object and keeps its state in <c>.lastro/</c>, in the same format as the TypeScript CLI,
/// so the two are interchangeable on one workspace.
///
/// Exit codes: 0 done/ok · 1 not ok (pending review, refused, failing proofs) · 2 usage or error ·
/// 3 an LLM answer is needed (handoff).
/// </summary>
public static class Cli
{
    public const string Usage = """
        lastro <command> [options]

          init [--model <model.json>] [--subject <assembly.dll>#<Namespace.Type.Method>] [--approvals N] [--submitter-cannot-approve] [--language <tag>]
                                                        write .lastro.yaml and start the workspace (or add a model to it)
          config [<key> [<value>]]                      print the configuration of .lastro.yaml, or one key, or set one:
                                                        language (BCP 47: en-US, pt-BR...), review.approvals, review.submitterCanApprove,
                                                        proofs.enforcement (required, warn, none)
          draft <prose-file> [--as <submitter>]         keep an idea still being discussed as a draft: its prose only, no
                                                        intents and no review; again on the same file updates its prose
          propose <prose-file> [--section <heading>] [--as <submitter>] [--proposal <P>]
                                                        create a proposal (or make a draft ready) and extract its intents
                                                        against the features; --proposal re-extracts an existing one and
                                                        keeps its review. A proposal stays open to amendments until it is
                                                        sealed; amending an applied one takes its apply back first
          link <P> <url>... [--state open|merged|closed]
                                                        link the pull requests that carry the proposal's work, in stack
                                                        order; --state sets their state. Merged, with none open: sealed
          status [<P>]                                  proposals with their status and stage, or one proposal's intents and pending items
          review <P> --as <name> <action> ...           approve <I..> | approve-all | amend <I> <text> [--kinds ui,logic] [--drop F-a,F-b] | reject <I> <note>
                                                        answer <D> <option> | comment <I|PF|F|prose> <text> | reply <T> <text>
                                                        resolve <T> | rewrite <F> <after> | recombine <F> [instructions]
                                                        problem <text>: correct the problem it solves; no approval is lost
                                                        after the proof run: signoff <I> | request-changes <I> <note>
                                                        accept <U>
                                                        --said "<phrase>": the reviewer answered in the chat; their exact
                                                        words, which must cite the intent or the decision, or approve everything
          share <P> [--intents I-05,I-07 | --at <url>]  the proposal as one Markdown document to publish, with its images, made by
                                                        the TypeScript CLI (Node.js); --at records where it was published, to update it
                                                        there; --intents summarizes those intents instead (see lastro share)
          explore [<request.json>]                      explore a state machine over a recorded step table (stdin without a
                                                        file), as the Rust prover does: the engines' cross-check
          map [<P>]                                     the feature map (surfaces and dependencies); with a proposal, the
                                                        features it changes and the ones affected
          demonstrate <P> [--intents I-05,I-07] [--setup] [--skip I-05,..]
                                                        ask the calling agent (always by handoff) to build each intent's
                                                        demonstrations and each feature's global one under
                                                        .lastro/demonstrations/<P>/, with the steps it tried; --intents tries
                                                        those again, --setup sets the repository's tools up first, --skip
                                                        marks failed ones as skipped
          derive <P>                                    derive the pending proofs of the approved intents
          derive --features [F-003,F-016]               derive proofs straight from the established features (default:
                                                        every feature with no passed proof) into each feature's proofs/
          prove [<P>] [<assembly.dll> --export <Namespace.Type.Method>] [--stream] [--jobs <n>] [--fresh]
                                                        run its proofs and every feature's proofs (regression);
                                                        writes its summary (P-<slug>.summary.md), for a pull request; --jobs runs n pairs of model
                                                        and subject at once (default: proofs.jobs, else half the cores), and
                                                        --fresh runs every proof instead of reusing the unchanged ones that
                                                        passed (apply needs a run that reused nothing)
          prove --features [<assembly.dll> --export <Namespace.Type.Method>] [--jobs <n>] [--fresh]
                                                        run the features' pending proofs with every passed one; a pending
                                                        proof that passes becomes a regression test
          derive --quotes                               link every established proof with no quotes to the words it checks
                                                        (only the quotes change; checks and verdicts stay)
          show <proof-id> [--json]                      print one proof in the readable notation (from a proposal or
                                                        from a feature's proofs/); --json adds each line's quote
          feedback <P>                                  the last run's failures, as a brief for whoever writes the code
          waive <proof> --reason <text> [--as <name>] [--proposal <P>]
                                                        waive a regression that could not run on this machine (not-run in
                                                        the last run), so apply can go through; --as defaults to whoami
          export [<P>] [--out <file>]                   bundle the proposal's local files (record, runs, stages, summary,
                                                        snapshots) into one self-checking P-<slug>.lastro-bundle.json
          import <bundle> [--force]                     check a bundle (hashes, paths, approval, baseline) and write the
                                                        proposal here; --force replaces a different local copy
          apply <P>                                     sync .lastro/features/ and write the proofs into each feature's proofs/
          regress [<assembly.dll> --export <Namespace.Type.Method>] [--jobs <n>] [--fresh]
                                                        run every feature's passed proofs alone
          whoami                                        the reviewer Lastro would use on this machine: name, avatar and source
                                                        (env, claude, codex, git or none), as JSON
          ui [<P>] [--port N]                           the review UI, served by the TypeScript CLI (Node.js): prints the
                                                        proposal's page as { url, pid } (see lastro ui)

          <P> is a proposal id (P-001, or 1) or slug; without it, the latest open proposal.
          --dir <path>          workspace (default .lastro)
          --llm anthropic|handoff
          --help, -h            print this usage (or one command's) and exit 0; changes nothing
        """;

    /// <summary>
    /// The usage <c>--help</c> prints: the whole of it without a command; for one, every entry of that command and the
    /// general options (the lines after the last blank one); null for a command the usage does not list. As the TS CLI.
    /// </summary>
    public static string? UsageFor(string usage, string? cmd)
    {
        if (cmd is null) return usage;
        var lines = usage.Split('\n');
        var end = Array.LastIndexOf(lines, "");
        var entries = new List<string>();
        var mine = false;
        foreach (var l in lines[..end])
        {
            if (l.Length > 2 && l.StartsWith("  ", StringComparison.Ordinal) && l[2] is >= 'a' and <= 'z')
                mine = l == $"  {cmd}" || l.StartsWith($"  {cmd} ", StringComparison.Ordinal);
            else if (!l.StartsWith("   ", StringComparison.Ordinal)) mine = false;
            if (mine) entries.Add(l);
        }
        return entries.Count > 0 ? string.Join("\n", entries.Concat(lines[end..])) : null;
    }

    /// <summary><c>--help</c> or <c>-h</c> anywhere: the usage, before anything reads or writes the workspace.</summary>
    private static (int Code, JsonObject Body)? Help(string[] argv)
    {
        if (!argv.Contains("--help") && !argv.Contains("-h")) return null;
        var cmd = Parse([.. argv.Where(a => a != "-h")]).Positional.FirstOrDefault();
        var usage = UsageFor(Usage, cmd);
        if (usage is null) return (2, Obj(("error", $"unknown command {cmd}"), ("usage", Usage)));
        var body = Obj(("status", "help"), ("usage", usage));
        if (cmd is not null) body["command"] = cmd;
        return (0, body);
    }

    public sealed class ExitException(int code, JsonObject body) : Exception(body["error"]?.ToString() ?? body["status"]?.ToString() ?? code.ToString(CultureInfo.InvariantCulture))
    {
        public int Code { get; } = code;
        public JsonObject Body { get; } = body;
    }

    /// <summary>Flags that never take a value.</summary>
    private static readonly HashSet<string> BooleanFlags = new(StringComparer.Ordinal) { "help", "stream", "force", "submitter-cannot-approve", "quotes", "json", "fresh" };

    /// <summary>One <c>prove --stream</c> progress event every this many runs of the code, as in the TS CLI.</summary>
    public const int StreamProgressEvery = 100;

    /// <summary>The intent-artifact/v0 workspace files, which proposal/v1 refuses.</summary>
    private static readonly string[] LegacyFiles = ["intents.json", "spec.json", "proof.json"];

    /// <summary>True when <c>--stream</c> is on the command line.</summary>
    public static bool IsStreaming(string[] argv) => Parse(argv).Flags.ContainsKey("stream");

    private sealed record Args(List<string> Positional, Dictionary<string, string> Flags);

    private static Args Parse(string[] argv)
    {
        var args = new Args([], new Dictionary<string, string>(StringComparer.Ordinal));
        for (var i = 0; i < argv.Length; i++)
        {
            var a = argv[i];
            if (a.StartsWith("--", StringComparison.Ordinal))
            {
                var k = a[2..];
                if (i + 1 >= argv.Length || argv[i + 1].StartsWith("--", StringComparison.Ordinal) || BooleanFlags.Contains(k)) args.Flags[k] = "true";
                else args.Flags[k] = argv[++i];
            }
            else args.Positional.Add(a);
        }
        return args;
    }

    private static T ReadJson<T>(string path) => LastroJson.Deserialize<T>(File.ReadAllText(path));

    /// <summary>Writes <c>JSON.stringify(value, null, 2) + "\n"</c>, as the TS CLI does.</summary>
    private static void WriteJson(string path, JsonNode? value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, JsJson.Stringify(value, indent: 2) + "\n");
    }

    private static void WriteJson<T>(string path, T value) => WriteJson(path, LastroJson.ToNode(value));

    private static JsonObject Obj(params (string Key, JsonNode? Value)[] items)
    {
        var o = new JsonObject();
        foreach (var (k, v) in items) o[k] = v;
        return o;
    }

    private static string? S(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var x) ? x : null;

    private static JsonArray Strings(IEnumerable<string> xs) => new([.. xs.Select(x => (JsonNode)JsonValue.Create(x)!)]);

    /// <summary>The <c>warnings</c> of prove and regress: that lastro-prove was not found, when it was not.</summary>
    /// <summary>A run's exit code: 1 only when proofs failed under the required enforcement level.</summary>
    private static int ExitFor(bool ok, string level) => ok || level != "required" ? 0 : 1;

    private static JsonObject ProverWarnings(RustProver? rust) => rust is null ? Obj(("warnings", Strings([RustProver.Missing]))) : new JsonObject();

    private static JsonObject With(JsonObject head, JsonObject tail)
    {
        foreach (var (k, v) in tail) head[k] = v?.DeepClone();
        return head;
    }

    // -----------------------------------------------------------------------
    // Workspace (same files as the TS CLI's lastro/workspace)
    // -----------------------------------------------------------------------

    internal sealed class Config
    {
        /// <summary>Models in config order.</summary>
        public Dictionary<string, Model> Models { get; } = new(StringComparer.Ordinal);
        /// <summary>The state-machine models (<c>"kind": "machine"</c>), kept as written in <see cref="Raw"/>.</summary>
        public Dictionary<string, MachineModel> Machines { get; } = new(StringComparer.Ordinal);
        /// <summary>Every model name in config order, with the raw JSON of state machines.</summary>
        public List<string> Order { get; } = [];
        public Dictionary<string, JsonNode> Raw { get; } = new(StringComparer.Ordinal);
        /// <summary>.lastro.yaml as read and validated, without defaults (the TS <c>ProjectConfig</c>).</summary>
        public JsonObject Project { get; set; } = [];
        public JsonObject? Drivers => Project["drivers"] as JsonObject;
        /// <summary>The folder of the repository's demonstration guides (P-025), relative to its root: <c>demonstrations.guides</c>, else <c>&lt;docs&gt;/demonstrations</c>.</summary>
        public string GuidesFolder =>
            Project["demonstrations"]?["guides"] is JsonValue g && g.TryGetValue<string>(out var s) ? s
            : Project["docs"] is JsonValue d && d.TryGetValue<string>(out var docs) ? $"{docs}/demonstrations"
            : IntentKinds.DefaultGuidesFolder;
        /// <summary>The TS CLI's <c>{module, export}</c> entries, from docs/subjects/S-&lt;name&gt;.json in file-name order.</summary>
        public JsonObject Subjects { get; set; } = [];
        public ProposalPolicy Review { get; set; } = new();
        /// <summary><c>proofs.enforcement</c>: required, warn or none (required when unset).</summary>
        public string Enforcement { get; set; } = "required";
    }

    internal sealed class Workspace(string dir)
    {
        public string Dir { get; } = dir;

        public string File(params string[] parts) => Path.Combine([Dir, .. parts]);

        /// <summary>The project's configuration, .lastro.yaml next to .lastro/ (P-essential-config-in-lastro-yaml).</summary>
        public string ConfigPath => Path.Combine(Root, ProjectConfig.File);

        public bool Exists => System.IO.File.Exists(ConfigPath);

        public List<string> Legacy() => LegacyFiles.Where(f => System.IO.File.Exists(File(f))).ToList();

        /// <summary>.lastro.yaml as read and validated, with its warnings (empty when there is none). A bad file throws <see cref="ConfigException"/>.</summary>
        public (JsonObject Config, List<string> Warnings) Project() =>
            Exists ? ProjectConfig.Read(System.IO.File.ReadAllText(ConfigPath)) : ([], []);

        /// <summary>The warnings .lastro.yaml gives (each unknown key); none when it is missing or invalid.</summary>
        public List<string> ConfigWarnings()
        {
            try { return Project().Warnings; }
            catch (ConfigException) { return []; }
        }

        public Config Config()
        {
            if (!Exists) throw new ExitException(2, Obj(("error", $"no workspace at {Root}: run `lastro init`")));
            var raw = Project().Config;
            var c = new Config { Project = raw };
            // The models live one per file in docs/models/M-<name>.json, in file-name order.
            foreach (var f in JsonFiles(Doc("models")).Where(f => f.StartsWith("M-", StringComparison.Ordinal)))
            {
                var m = JsonNode.Parse(System.IO.File.ReadAllText(Doc("models", f)));
                var name = S(m?["name"]) ?? f[2..^5];
                c.Order.Add(name);
                if (S(m?["kind"]) == "machine")
                {
                    c.Machines[name] = LastroJson.FromNode<MachineModel>(m);
                    c.Raw[name] = m!.DeepClone();
                }
                else c.Models[name] = LastroJson.FromNode<Model>(m);
            }
            // The subjects live one per file in docs/subjects/S-<name>.json.
            foreach (var f in JsonFiles(Doc("subjects")).Where(f => f.StartsWith("S-", StringComparison.Ordinal)))
            {
                var s = JsonNode.Parse(System.IO.File.ReadAllText(Doc("subjects", f)));
                var reference = Obj(("module", S(s?["module"])));
                if (S(s?["export"]) is { Length: > 0 } exp) reference["export"] = exp;
                if (s is JsonObject so && so.TryGetPropertyValue("sources", out var sources))
                    reference["sources"] = sources is JsonArray list && list.All(x => S(x) is { Length: > 0 }) ? list.DeepClone() : throw new InvalidOperationException($"{f}: sources accepts a list of path patterns");
                if (s is JsonObject se && se.TryGetPropertyValue("exclusive", out var exclusive))
                    reference["exclusive"] = exclusive is JsonValue ev && ev.TryGetValue<bool>(out var alone) ? alone : throw new InvalidOperationException($"{f}: exclusive accepts true or false");
                c.Subjects[S(s?["name"]) ?? f[2..^5]] = reference;
            }
            var review = raw["review"] as JsonObject;
            c.Review = new ProposalPolicy
            {
                Approvals = Math.Max(1, review?["approvals"] is JsonValue a ? (int)a.GetValue<long>() : 1),
                SubmitterCanApprove = review?["submitterCanApprove"] is not JsonValue sc || sc.GetValue<bool>(),
            };
            c.Enforcement = S(raw["proofs"]?["enforcement"]) ?? "required";
            return c;
        }

        /// <summary>The project's language and what it gives (en-US without a workspace or a setting).</summary>
        public LanguageChoice Language()
        {
            try { return Languages.Resolve(S(Project().Config["language"])); }
            catch (Exception e) when (e is IOException or ConfigException) { return Languages.Resolve(null); }
        }

        /// <summary>Runs driven scenarios and properties through the configured drivers, from the folder that holds .lastro/.</summary>
        public IDriveRunner Drive(Config c) => new Drivers(c.Drivers, Dir, Root);

        /// <summary>
        /// Writes each model to docs/models/M-&lt;name&gt;.json and each subject to docs/subjects/S-&lt;name&gt;.json, deleting the
        /// files it no longer has; a file whose content is the same is left alone. .lastro.yaml is never touched.
        /// </summary>
        public void WriteConfig(Config c)
        {
            void Sync(string sub, string prefix, IEnumerable<(string Name, JsonNode? Value)> items)
            {
                var keep = new HashSet<string>(StringComparer.Ordinal);
                foreach (var (name, value) in items)
                {
                    var f = $"{prefix}-{name}.json";
                    keep.Add(f);
                    var path = Doc(sub, f);
                    if (!System.IO.File.Exists(path) || System.IO.File.ReadAllText(path) != JsJson.Stringify(value, indent: 2) + "\n") WriteJson(path, value);
                }
                foreach (var f in JsonFiles(Doc(sub)).Where(f => f.StartsWith(prefix + "-", StringComparison.Ordinal) && !keep.Contains(f)).ToList())
                    System.IO.File.Delete(Doc(sub, f));
            }
            Sync("models", "M", c.Order.Select(n => (n, c.Models.TryGetValue(n, out var m) ? LastroJson.ToNode(m) : c.Raw[n].DeepClone())));
            Sync("subjects", "S", c.Subjects.Select(kv =>
            {
                var f = Obj(("name", kv.Key), ("module", S(kv.Value?["module"])));
                if (S(kv.Value?["export"]) is { Length: > 0 } exp) f["export"] = exp;
                foreach (var k in new[] { "sources", "exclusive" })
                    if (kv.Value?[k] is { } v) f[k] = v.DeepClone();
                return (kv.Key, (JsonNode?)f);
            }).ToList());
        }

        /// <summary>Writes .lastro.yaml whole (<c>lastro init</c> in a new project), creating the folder that holds it.</summary>
        public void WriteYaml(string text)
        {
            Directory.CreateDirectory(Root);
            System.IO.File.WriteAllText(ConfigPath, text);
        }

        /// <summary>Sets one key of .lastro.yaml (creating the file), keeping comments and every other line.</summary>
        public void SetConfigKey(IReadOnlyList<string> path, object value) =>
            WriteYaml(ProjectConfig.SetYamlKey(Exists ? System.IO.File.ReadAllText(ConfigPath) : "", path, value));

        /// <summary>The folder that holds the workspace; docs/ and .lastro.yaml are next to .lastro/.</summary>
        public string Root => Path.GetDirectoryName(Path.GetFullPath(Dir))!;

        /// <summary>The versioned docs folder: docs/, or the one .lastro.yaml names.</summary>
        public string DocsName
        {
            get
            {
                try { return S(Project().Config["docs"]) ?? "docs"; }
                catch (Exception e) when (e is IOException or ConfigException) { return "docs"; }
            }
        }

        /// <summary>A path inside the versioned docs folder.</summary>
        public string Doc(params string[] parts) => Path.Combine([Root, DocsName, .. parts]);

        /// <summary>Starts the docs folder (an empty feature map) and keeps the workspace out of git: .lastro.yaml and docs/ are versioned, .lastro/ is this machine's work in progress.</summary>
        public void InitDocs()
        {
            Directory.CreateDirectory(Dir); // .lastro/, this machine's work in progress
            if (!System.IO.File.Exists(Doc("features", "index.json"))) WriteJson(Doc("features", "index.json"), FeatureIndex([]));
            foreach (var sub in new[] { "proposals", "models", "subjects", "demonstrations" }) Directory.CreateDirectory(Doc(sub));
            var path = Path.Combine(Root, ".gitignore");
            var have = System.IO.File.Exists(path) ? System.IO.File.ReadAllText(path) : "";
            var ws = Path.GetFileName(Path.GetFullPath(Dir).TrimEnd(Path.DirectorySeparatorChar));
            if (have.Replace("\r\n", "\n").Split('\n').Any(l => l.Trim() == ws || l.Trim() == $"{ws}/" || l.Trim() == $"/{ws}" || l.Trim() == $"/{ws}/")) return;
            System.IO.File.WriteAllText(path, have + (have.Length > 0 && !have.EndsWith('\n') ? "\n" : "") + $"{ws}/\n");
        }

        private static IEnumerable<string> JsonFiles(string dir) =>
            Directory.Exists(dir) ? Directory.GetFiles(dir, "*.json").Select(Path.GetFileName).OrderBy(f => f, StringComparer.Ordinal)!.Cast<string>() : [];

        private static readonly Regex FeatureDirPattern = new("^[a-z0-9]+(-[a-z0-9]+)*$");

        /// <summary>A feature's folder: docs/features/&lt;slug&gt;/.</summary>
        public string FeatureDir(string slug) => Doc("features", slug);

        /// <summary>The feature folders, in name order. Features are flat: only &lt;slug&gt;/F-&lt;slug&gt;.json directly under features/ counts.</summary>
        public List<string> FeatureDirs() =>
            Directory.Exists(Doc("features"))
                ? Directory.GetDirectories(Doc("features")).Select(d => Path.GetFileName(d)!)
                    .Where(d => FeatureDirPattern.IsMatch(d) && System.IO.File.Exists(Doc("features", d, $"F-{d}.json")))
                    .OrderBy(d => d, StringComparer.Ordinal).ToList()
                : [];

        /// <summary>The feature map, docs/features/index.json: each entry's id, slug, name, surfaces and dependencies.</summary>
        public List<JsonObject> Map() =>
            System.IO.File.Exists(Doc("features", "index.json")) && JsonNode.Parse(System.IO.File.ReadAllText(Doc("features", "index.json")))?["features"] is JsonArray a
                ? a.OfType<JsonObject>().Select(x => (JsonObject)x.DeepClone()).ToList()
                : [];

        /// <summary>The feature map: every entry in id order.</summary>
        public static JsonObject FeatureIndex(IEnumerable<JsonObject> entries)
        {
            var list = new JsonArray();
            foreach (var e in entries.OrderBy(e => S(e["id"]), StringComparer.Ordinal))
                list.Add(Obj(("id", S(e["id"])), ("slug", S(e["slug"])), ("name", S(e["name"])), ("surfaces", e["surfaces"]?.DeepClone() ?? new JsonArray()), ("dependsOn", e["dependsOn"]?.DeepClone() ?? new JsonArray())));
            return Obj(("features", list));
        }

        private void WriteMapEntry(string id, JsonObject? entry)
        {
            var map = Map().Where(e => S(e["id"]) != id).ToList();
            if (entry is not null) map.Add(entry);
            WriteJson(Doc("features", "index.json"), FeatureIndex(map));
        }

        /// <summary>Every proof file of every feature, with the file it came from. A proof belongs to the feature whose folder holds it.</summary>
        public List<(string File, ProofEntry Proof)> ProofFiles() =>
            FeatureDirs().SelectMany(d =>
            {
                var id = ReadJson<Feature>(Doc("features", d, $"F-{d}.json")).Id;
                return JsonFiles(Doc("features", d, "proofs")).Select(f =>
                {
                    var pr = ReadJson<ProofEntry>(Doc("features", d, "proofs", f));
                    pr.Feature = id;
                    return (Doc("features", d, "proofs", f), pr);
                });
            }).ToList();

        /// <summary>The features, each with the proofs in its folder's proofs/ and its surfaces and dependencies from the map.</summary>
        public List<Feature> Features()
        {
            var files = ProofFiles().Select(x => x.Proof).ToList();
            var map = Map();
            return FeatureDirs().Select(d =>
            {
                var u = ReadJson<Feature>(Doc("features", d, $"F-{d}.json"));
                if (map.FirstOrDefault(e => S(e["id"]) == u.Id) is { } links)
                {
                    if (links["surfaces"] is JsonArray { Count: > 0 } sf) u.Surfaces = LastroJson.FromNode<List<Surface>>(sf);
                    if (links["dependsOn"] is JsonArray { Count: > 0 } dp) u.DependsOn = LastroJson.FromNode<List<string>>(dp);
                }
                u.Proofs = [.. files.Where(x => x.Feature == u.Id)];
                return u;
            }).ToList();
        }

        /// <summary>A feature's F-&lt;slug&gt;.json: every field but its proofs (in proofs/) and its links (in the map), in the same order in every SDK.</summary>
        public static JsonObject FeatureFile(Feature u)
        {
            var o = Obj(("id", u.Id), ("slug", u.Slug), ("name", u.Name), ("description", u.Description), ("history", LastroJson.ToNode(u.History ?? [])));
            if (!string.IsNullOrEmpty(u.Language)) o["language"] = u.Language; // what it was written in, when not en-US (P-022)
            return o;
        }

        /// <summary>A proof as its feature's folder stores it: the folder names the feature, so the file does not.</summary>
        public static JsonObject ProofFile(ProofEntry pr)
        {
            var o = (JsonObject)LastroJson.ToNode(pr)!;
            o.Remove("feature");
            if (o["because"] is JsonArray { Count: 0 }) o.Remove("because");
            if (o["replaces"] is JsonArray { Count: 0 }) o.Remove("replaces");
            var language = o["language"]?.GetValue<string>();
            o.Remove("language");
            if (!string.IsNullOrEmpty(language)) o["language"] = language; // last, as in every SDK (P-022)
            return o;
        }

        /// <summary>Writes a feature's folder: F-&lt;slug&gt;.json, each proof to proofs/, deleting the proof files it no longer has; then its entry in the map.</summary>
        public void WriteFeature(Feature u)
        {
            var dir = FeatureDir(u.Slug);
            WriteJson(Path.Combine(dir, $"F-{u.Slug}.json"), FeatureFile(u));
            var keep = new HashSet<string>(StringComparer.Ordinal);
            foreach (var pr in u.Proofs)
            {
                var path = Path.Combine(dir, "proofs", Proposals.FileNameOf(pr.Id));
                keep.Add(path);
                WriteJson(path, ProofFile(pr));
            }
            foreach (var f in JsonFiles(Path.Combine(dir, "proofs")).Select(f => Path.Combine(dir, "proofs", f)).Where(f => !keep.Contains(f)).ToList())
                System.IO.File.Delete(f);
            WriteMapEntry(u.Id, Obj(("id", u.Id), ("slug", u.Slug), ("name", u.Name), ("surfaces", LastroJson.ToNode(u.Surfaces ?? [])), ("dependsOn", LastroJson.ToNode(u.DependsOn ?? []))));
        }

        /// <summary>Deletes a feature's whole folder, its proofs and demonstrations with it, and its entry in the map.</summary>
        public void RemoveFeature(Feature u)
        {
            var dir = FeatureDir(u.Slug);
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
            WriteMapEntry(u.Id, null);
        }

        /// <summary>Replaces a feature's demonstrations/ with these files (the after of the proposal that changed it).</summary>
        public void WriteDemonstrations(string slug, IEnumerable<string> files)
        {
            var dir = Path.Combine(FeatureDir(slug), "demonstrations");
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
            foreach (var f in files)
            {
                Directory.CreateDirectory(dir);
                System.IO.File.Copy(f, Path.Combine(dir, Path.GetFileName(f)), overwrite: true);
            }
        }

        /// <summary>Every proposal; <c>P-&lt;slug&gt;.demonstrations.json</c> sits next to them and is not one.</summary>
        public List<Proposal> All() => JsonFiles(File("proposals")).Where(f => !f.EndsWith(".demonstrations.json", StringComparison.Ordinal)).Select(f => ReadJson<Proposal>(File("proposals", f))).ToList();

        /// <summary>A proposal by id ("P-&lt;slug&gt;") or slug; without one, the latest that is not applied or closed.</summary>
        public Proposal Proposal(string? reference)
        {
            var all = All();
            if (string.IsNullOrEmpty(reference))
                return all.LastOrDefault(p => p.Status is not ("applied" or "closed")) ?? throw new ExitException(2, Obj(("error", "no open proposal: run `lastro propose <prose-file>`")));
            return all.FirstOrDefault(p => p.Id == reference || p.Slug == reference) ?? throw new ExitException(2, Obj(("error", $"no proposal {reference}")));
        }

        /// <summary>A proposal's local file (.lastro/proposals/P-&lt;slug&gt;&lt;ext&gt;); its prose, ".md", is the versioned docs/proposals/P-&lt;slug&gt;.md.</summary>
        public string ProposalPath(Proposal p, string ext) => ext == ".md" ? Doc("proposals", $"{p.Id}.md") : File("proposals", $"{p.Id}{ext}");

        /// <summary>A proposal's local files (record, logs, summary, snapshots), by their path inside the workspace folder.</summary>
        public List<LocalFile> ProposalFiles(Proposal p)
        {
            var out_ = new List<LocalFile>();
            foreach (var ext in new[] { ".json", ".runs.jsonl", ".stages.jsonl", ".summary.md" })
                if (System.IO.File.Exists(ProposalPath(p, ext))) out_.Add(new LocalFile($"proposals/{p.Id}{ext}", System.IO.File.ReadAllBytes(ProposalPath(p, ext))));
            var docs = File("docs", p.Id);
            if (Directory.Exists(docs))
                foreach (var f in Directory.EnumerateFiles(docs, "*", SearchOption.AllDirectories))
                    out_.Add(new LocalFile(Path.GetRelativePath(Dir, f).Replace('\\', '/'), System.IO.File.ReadAllBytes(f)));
            return out_;
        }

        /// <summary>Replaces a proposal's local files with these, then regenerates its prose.</summary>
        public void ReplaceProposalFiles(Proposal p, IEnumerable<LocalFile> files)
        {
            // An older version's receipt goes too: it would describe the proposal that was here.
            foreach (var ext in new[] { ".json", ".runs.jsonl", ".stages.jsonl", ".summary.md", ".receipt.md" }) if (System.IO.File.Exists(ProposalPath(p, ext))) System.IO.File.Delete(ProposalPath(p, ext));
            if (Directory.Exists(File("docs", p.Id))) Directory.Delete(File("docs", p.Id), recursive: true);
            foreach (var f in files)
            {
                var path = File(f.Path.Split('/'));
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                System.IO.File.WriteAllBytes(path, f.Bytes);
            }
            var md = ProposalPath(p, ".md");
            Directory.CreateDirectory(Path.GetDirectoryName(md)!);
            System.IO.File.WriteAllText(md, ProposalDoc.Markdown(p));
        }

        /// <summary>A proposal's demonstrations (none yet: an empty set), as written.</summary>
        public JsonObject DemonstrationSet(Proposal p) =>
            System.IO.File.Exists(ProposalPath(p, ".demonstrations.json")) ? JsonNode.Parse(System.IO.File.ReadAllText(ProposalPath(p, ".demonstrations.json")))!.AsObject() : Lastro.Demonstrations.EmptySet(p);

        public void WriteDemonstrationSet(Proposal p, JsonObject set) => WriteJson(ProposalPath(p, ".demonstrations.json"), set);

        /// <summary>The repository's demonstration tools and their status.</summary>
        public JsonObject DemonstrationSetup() =>
            System.IO.File.Exists(File("demonstrations", "setup.json")) ? JsonNode.Parse(System.IO.File.ReadAllText(File("demonstrations", "setup.json")))!.AsObject() : Lastro.Demonstrations.EmptySetup();

        public void WriteDemonstrationSetup(JsonObject setup) => WriteJson(File("demonstrations", "setup.json"), setup);

        /// <summary>Writes a proposal and its Markdown, and logs its stage in <c>P-&lt;slug&gt;.stages.jsonl</c> when the stage changed (P-017).</summary>
        public void WriteProposal(Proposal p)
        {
            var path = ProposalPath(p, ".json");
            Proposal? before = null;
            if (System.IO.File.Exists(path))
                try { before = ReadJson<Proposal>(path); } catch (System.Text.Json.JsonException) { }
            WriteJson(path, p);
            var md = ProposalPath(p, ".md");
            Directory.CreateDirectory(Path.GetDirectoryName(md)!);
            System.IO.File.WriteAllText(md, ProposalDoc.Markdown(p));
            var record = ProposalStages.RecordOf(before, p, DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
            if (record is not null) System.IO.File.AppendAllText(ProposalPath(p, ".stages.jsonl"), LastroJson.Serialize(record) + "\n");
        }

        /// <summary>Adds one line to <c>P-&lt;slug&gt;.runs.jsonl</c>: every prove run, with its time and commit.</summary>
        public void AppendRun(Proposal p, ProposalRun run)
        {
            var path = ProposalPath(p, ".runs.jsonl");
            var n = 1 + (System.IO.File.Exists(path) ? System.IO.File.ReadAllLines(path).Count(l => !string.IsNullOrWhiteSpace(l)) : 0);
            var line = Obj(("run", n), ("at", DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture)));
            var root = Path.GetDirectoryName(Dir)!;
            if (Git(root, "rev-parse", "HEAD") is { } head)
            {
                line["commit"] = head.Trim();
                if (Git(root, "status", "--porcelain") is { } st && st.Trim() != "") line["dirty"] = true;
            }
            var r = LastroJson.ToNode(run)!.AsObject();
            foreach (var k in new[] { "ok", "outcomes", "regressions", "notRun", "replacedStillPass", "unproved", "enginesAgree" })
                if (r[k] is { } v) line[k] = v.DeepClone();
                else if (k == "notRun") line[k] = new JsonArray();
            System.IO.File.AppendAllText(path, JsJson.Stringify(line) + "\n");
        }

        private static string? Git(string cwd, params string[] args)
        {
            try
            {
                var psi = new ProcessStartInfo("git") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
                foreach (var a in (string[])["-C", cwd, .. args]) psi.ArgumentList.Add(a);
                using var p = Process.Start(psi)!;
                var o = p.StandardOutput.ReadToEnd();
                p.WaitForExit();
                return p.ExitCode == 0 ? o : null;
            }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
            {
                return null;
            }
        }
    }

    // -----------------------------------------------------------------------
    // LLM
    // -----------------------------------------------------------------------

    /// <summary>handoff: a deterministic request file per question, the answer file next to it.</summary>
    private static AskJson HandoffAsk(string dir) => (req, _) =>
    {
        var id = req.Id;
        var answer = Path.Combine(dir, "llm", $"{id}.answer.json");
        if (File.Exists(answer)) return Task.FromResult(JsonNode.Parse(File.ReadAllText(answer)));
        var request = Path.Combine(dir, "llm", $"{id}.request.json");
        var body = new JsonObject
        {
            ["instructions"] = $"Act as the system described in \"system\". Read \"user\". Write ONLY a JSON value matching \"schema\" to {answer}, then run the same lastro command again.",
        };
        foreach (var (k, v) in req.ToJson()) body[k] = v?.DeepClone();
        WriteJson(request, body);
        throw new ExitException(3, Obj(("status", "needs-llm"), ("step", req.Step), ("request", request), ("answer", answer)));
    };

    private static AskJson PickAsk(Args args, string dir)
    {
        var mode = args.Flags.GetValueOrDefault("llm") ?? (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY")) ? "handoff" : "anthropic");
        // Every AI step writes in the project's language (P-013): the system prompt names it.
        var language = new Workspace(dir).Language().Ai;
        return mode switch
        {
            "anthropic" => Languages.Ask(ClaudeAsk.Create(), language),
            "handoff" => Languages.Ask(HandoffAsk(dir), language),
            _ => throw new ExitException(2, Obj(("error", $"unknown --llm {mode}"))),
        };
    }

    // -----------------------------------------------------------------------
    // Output
    // -----------------------------------------------------------------------

    /// <summary>The body of the Markdown section whose heading is <paramref name="title"/>, up to the next heading of the same or a higher level.</summary>
    private static string Section(string markdown, string title)
    {
        var lines = markdown.Split('\n');
        var heading = new Regex("^(#{1,6})\\s");
        static string Norm(string s) => s.Trim().ToLowerInvariant();
        var start = Array.FindIndex(lines, l => heading.IsMatch(l) && Norm(l.TrimStart('#')) == Norm(title));
        if (start < 0) throw new ExitException(2, Obj(("error", $"no section \"{title}\"")));
        var level = heading.Match(lines[start]).Groups[1].Value.Length;
        var end = lines.Length;
        for (var i = start + 1; i < lines.Length; i++)
            if (heading.Match(lines[i]) is { Success: true } m && m.Groups[1].Value.Length <= level)
            {
                end = i;
                break;
            }
        return string.Join("\n", lines[(start + 1)..end]);
    }

    /// <summary>One proposal as the CLI prints it, key for key the TS CLI's summary().</summary>
    private static JsonObject Summary(Proposal p, IReadOnlyList<Feature> features)
    {
        var described = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var x in features.SelectMany(u => u.Proofs)) described[x.Id] = x.Description;
        var pending = Proposals.Pending(p);
        var changes = new JsonArray();
        foreach (var c in p.Features)
        {
            var o = Obj(("feature", c.Feature), ("slug", c.Slug), ("change", c.Change), ("name", c.Name));
            if (c.Stale == true) o["stale"] = true;
            o["intents"] = Strings(c.Intents);
            changes.Add(o);
        }
        var intents = new JsonArray();
        foreach (var i in p.Intents)
        {
            var entry = Obj(("id", i.Id), ("change", i.Change), ("feature", i.Feature), ("status", i.Status), ("approvals", Strings(i.Approvals)),
                ("name", i.Name), ("description", i.Description), ("provability", i.Provability),
                ("replaces", new JsonArray([.. i.Affects().SelectMany(a => a.Replaces).Select(r => (JsonNode)Obj(("proof", r.Proof), ("reason", r.Reason), ("description", described.TryGetValue(r.Proof, out var d) ? d : null)))])));
            if (i.Also is not null) entry.Insert(3, "also", new JsonArray([.. i.Also.Select(a => (JsonNode)Obj(("change", a.Change), ("feature", a.Feature)))]));
            if (i.Previous is { } pw)
            {
                entry["previous"] = Obj(("description", pw.Description), ("feature", pw.Feature), ("approvals", Strings(pw.Approvals)));
                if (pw.Features is not null) entry["previous"]!["features"] = Strings(pw.Features);
                if (pw.Views is { Count: > 0 }) entry["previous"]!["views"] = LastroJson.ToNode(pw.Views);
            }
            if (i.Views is { Count: > 0 }) entry["views"] = new JsonArray([.. i.Views.Select(v => (JsonNode)Obj(("kind", v.Kind), ("title", v.Title)))]);
            intents.Add(entry);
        }
        var decisions = new JsonArray();
        foreach (var d in p.Decisions)
            decisions.Add(Obj(("id", d.Id), ("origin", d.Origin), ("question", d.Question), ("options", Strings(d.Options.Select(o => o.Label))),
                ("chosen", d.Chosen is { } c ? JsonValue.Create(c) : null), ("recommended", d.Recommended)));
        var threads = new JsonArray();
        foreach (var t in p.Threads.Where(t => !t.Resolved))
            threads.Add(Obj(("id", t.Id), ("on", t.On), ("by", t.By), ("comments", LastroJson.ToNode(t.Comments))));
        var proofs = new JsonArray();
        foreach (var x in p.Proofs)
        {
            var o = Obj(("id", x.Id), ("intent", x.Intent), ("feature", x.Feature), ("kind", x.Check.Kind), ("description", x.Description), ("status", x.Status));
            if (x.Replaces is { Count: > 0 }) o["replaces"] = Strings(x.Replaces);
            proofs.Add(o);
        }
        return With(Obj(
            ("proposal", Obj(("id", p.Id), ("slug", p.Slug), ("name", p.Name), ("status", p.Status), ("stage", LastroJson.ToNode(ProposalStages.Of(p))), ("submittedBy", p.SubmittedBy), ("policy", LastroJson.ToNode(p.Policy)), ("approved", p.Hash is not null))),
            ("features", changes), ("intents", intents), ("decisions", decisions), ("threads", threads), ("supersedes", Strings(p.Supersedes)),
            ("proofs", proofs), ("pending", Strings(pending)), ("ready", p.Status != "draft" && pending.Count == 0)), With(LifecycleOf(p), EvidenceOf(p)));
    }

    /// <summary>The revision, the changes of the last one, the linked pull requests and the seal (as the TS CLI prints them).</summary>
    private static JsonObject LifecycleOf(Proposal p)
    {
        var o = Obj(("revision", Lifecycle.RevisionOf(p)));
        if (p.Revisions is { Count: > 0 } revs)
            o["lastRevision"] = Obj(("added", Strings(revs[^1].Added)), ("changed", Strings(revs[^1].Changed)), ("removed", Strings(revs[^1].Removed)));
        o["pullRequests"] = LastroJson.ToNode(p.PullRequests ?? []);
        o["sealed"] = Lifecycle.IsSealed(p);
        return o;
    }

    /// <summary>After a proof run: the snapshots taken, the sign-offs still due and the unexpected changes to accept.</summary>
    private static JsonObject EvidenceOf(Proposal p)
    {
        if (p.Snapshots is not { Count: > 0 } && p.LastRun is null) return [];
        var due = Proposals.DueOf(p);
        var unexpected = new JsonArray();
        foreach (var u in p.Unexpected ?? [])
            unexpected.Add(Obj(("id", u.Id), ("intent", u.Intent), ("input", u.Input?.DeepClone()), ("before", u.Before?.DeepClone()), ("after", u.After?.DeepClone()), ("acceptedBy", Strings(u.AcceptedBy))));
        return Obj(("evidence", Obj(("snapshots", Strings((p.Snapshots ?? []).Select(x => x.Path))), ("signoffsDue", Strings(due.Signoffs)), ("unexpected", unexpected),
            ("changesRequested", Strings(due.ChangesRequested)), ("judgment", Strings(Proposals.JudgmentIntents(p))))));
    }

    /// <summary>The results reused from earlier runs, when there are any: each proof with the date of the run it comes from.</summary>
    private static JsonObject ReusedBody(IEnumerable<ProofOutcome> outcomes) =>
        Proposals.ReusedOf(outcomes) is { Count: > 0 } reused ? Obj(("reused", LastroJson.ToNode(reused))) : [];

    private static JsonObject RunBody(ProposalRun run) => With(Obj(
        ("ok", run.Ok), ("enginesAgree", run.EnginesAgree is { } ea ? JsonValue.Create(ea) : null),
        ("failures", LastroJson.ToNode(run.Outcomes.Where(x => x.Role != "superseded" && !x.Passed && x.Verdict != "not-run").ToList())),
        ("notRun", LastroJson.ToNode(run.Outcomes.Where(x => x.Role != "superseded" && x.Verdict == "not-run").ToList())),
        ("regressions", Strings(run.Regressions)), ("replacedStillPass", Strings(run.ReplacedStillPass)), ("unproved", Strings(run.Unproved))), ReusedBody(run.Outcomes));

    private static ProofSetup Setup(Config cfg)
    {
        var subjects = cfg.Subjects.Select(kv => kv.Key).ToList();
        return new ProofSetup(cfg.Models, subjects.Count > 0 ? subjects : [.. cfg.Order], cfg.Machines);
    }

    /// <summary>Keeps the summary true after a review action: written again, only when prove already wrote it.</summary>
    private static void RefreshSummary(Workspace ws, Proposal p, IReadOnlyList<Feature> features)
    {
        if (File.Exists(ws.ProposalPath(p, ".summary.md"))) WriteSummary(ws, p, features);
    }

    private static string WriteSummary(Workspace ws, Proposal p, IReadOnlyList<Feature> features)
    {
        var path = ws.ProposalPath(p, ".summary.md");
        File.WriteAllText(path, Summaries.Render(p, features, ws.Language().Language));
        return path;
    }

    /// <summary>
    /// What prove and regress run with. The code under proof, by subject name, asked once per input: an assembly's static method (positional <c>.dll</c> with <c>--export</c>,
    /// or the config's subject when its module is an assembly). --jobs pairs run at a time, each in its own process, and
    /// the pairs in which nothing changed are reused, unless --fresh. The caller disposes the processes.
    /// </summary>
    private static (RunOptions Options, IDisposable Processes) RunOptionsOf(Args args, List<string> rest, Config cfg, Workspace ws, RustProver? rust, Action<JsonObject>? stream)
    {
        var flag = args.Flags.GetValueOrDefault("jobs");
        var jobs = Pairs.Jobs(flag, cfg.Project["proofs"]?["jobs"] is JsonValue j ? j.GetValue<long>() : null)
            ?? throw new ExitException(2, Obj(("error", $"--jobs accepts {ProjectConfig.JobsAccepts}, not \"{(flag == "true" ? "" : flag)}\"")));
        var names = cfg.Subjects.Select(kv => kv.Key).ToList();
        if (names.Count > 1)
            throw new ExitException(2, Obj(("error", $"the workspace declares {names.Count} subjects ({string.Join(", ", names)}); the .NET CLI proves exactly one per run")));
        var name = names.Count == 1 ? names[0] : cfg.Models.Keys.FirstOrDefault() ?? "default";
        var assembly = rest.FirstOrDefault(x => x.EndsWith(".dll", StringComparison.OrdinalIgnoreCase));
        var export = args.Flags.GetValueOrDefault("export");
        if (assembly is null && names.Count == 1 && cfg.Subjects[names[0]] is JsonObject entry && entry["module"]?.GetValue<string>() is { } module
            && module.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))
        {
            assembly = Path.GetFullPath(module, Path.GetDirectoryName(ws.Dir)!);
            export ??= entry["export"]?.GetValue<string>();
        }
        if (assembly is null)
            throw new ExitException(2, Obj(("error", "the code under proof is missing: <assembly.dll> --export <Namespace.Type.Method>, or init --subject <assembly.dll>#<Namespace.Type.Method>")));
        assembly = Path.GetFullPath(assembly);
        var pool = new Pairs.Pool(LoadSubject(assembly, export), assembly, export!);
        Subject subject = pool.RunAsync;
        if (stream is not null)
        {
            var inner = subject;
            var runs = 0;
            subject = input =>
            {
                lock (stream)
                    if (++runs % StreamProgressEvery == 0) stream(Obj(("event", "progress"), ("runs", runs)));
                return inner(input);
            };
        }
        var table = new InputTable(subject);
        return (new RunOptions(new Dictionary<string, Subject>(StringComparer.Ordinal) { [name] = table.RunAsync }, cfg.Models, rust, Machines: cfg.Machines, Drive: ws.Drive(cfg))
        {
            Jobs = jobs,
            Exclusive = cfg.Subjects.Where(kv => kv.Value?["exclusive"]?.GetValue<bool>() == true).Select(kv => kv.Key).ToHashSet(StringComparer.Ordinal),
            Reuse = new Pairs.ReuseStore(ws.File("reuse.json"), ws.Root, args.Flags.ContainsKey("fresh"), cfg, assembly, export!, table, rust?.Executable),
        }, pool);
    }

    /// <param name="emit">Receives the <c>prove --stream</c> events (start, progress, proof, crosscheck) in the
    /// TS CLI's order and shape; the caller prints the closing <c>{"event":"result",...}</c>.</param>
    /// <summary>
    /// <c>ui</c> and <c>share</c>: the TypeScript CLI's own, which has the review app, over the same workspace:
    /// LASTRO_NODE_CLI (a command, e.g. "node path/to/cli.js"), else <c>npx --yes lastro</c>. Without Node.js it
    /// says how to start it.
    /// </summary>
    private static async Task<(int Code, JsonObject Body)> ThroughNodeAsync(string dir, IReadOnlyList<string> commandArgs, string? port)
    {
        List<string> argv = [.. commandArgs, "--dir", dir];
        if (port is not null) argv.AddRange(["--port", port]);
        var line = string.Join(" ", argv.Select(Quote));
        var hint = $"npx lastro {line}";
        if (!OnPath("node"))
            throw new ExitException(2, Obj(("error", $"the review UI is served by the TypeScript CLI, which needs Node.js: install it, then run `{hint}`"), ("hint", hint)));
        var command = Environment.GetEnvironmentVariable("LASTRO_NODE_CLI");
        if (string.IsNullOrEmpty(command)) command = "npx --yes lastro";
        var windows = OperatingSystem.IsWindows();
        var psi = new ProcessStartInfo(windows ? "cmd" : "sh") { RedirectStandardOutput = !windows, UseShellExecute = false };
        // Windows: the server the TS CLI starts inherits every inheritable handle, so a pipe would stay open until it
        // stops; its answer goes to a file instead. The line goes verbatim, not through ArgumentList, whose MSVC
        // quoting turns the inner quotes into \", which cmd does not understand. With /s, cmd strips only the pair
        // around the whole line (as Node's shell: true does).
        var answer = windows ? Path.GetTempFileName() : null;
        if (windows) psi.Arguments = $"/d /s /c \"{command} {line} > \"{answer}\"\"";
        else
        {
            psi.ArgumentList.Add("-c");
            psi.ArgumentList.Add($"{command} {line}");
        }
        using var proc = Process.Start(psi) ?? throw new ExitException(2, Obj(("error", $"`{command} {line}` did not start"), ("hint", hint)));
        string output;
        if (answer is not null)
        {
            await proc.WaitForExitAsync().ConfigureAwait(false);
            output = File.ReadAllText(answer);
            File.Delete(answer);
        }
        else
        {
            output = await proc.StandardOutput.ReadToEndAsync().ConfigureAwait(false);
            await proc.WaitForExitAsync().ConfigureAwait(false);
        }
        JsonObject? body;
        try
        {
            body = JsonNode.Parse(output) as JsonObject;
        }
        catch (System.Text.Json.JsonException)
        {
            body = null;
        }
        if (body is null) throw new ExitException(2, Obj(("error", $"`{command} {line}` printed no JSON: {output.Trim()}"), ("hint", hint)));
        var o = new JsonObject();
        foreach (var k in new[] { "status", "url", "pid", "port", "reused", "proposal", "name", "link", "intents", "document", "files", "published", "note", "error" })
            if (body.TryGetPropertyValue(k, out var v)) o[k] = v?.DeepClone();
        return (proc.ExitCode, o);

        static string Quote(string x) =>
            Regex.IsMatch(x, @"^[\w./:@=-]+$") ? x : OperatingSystem.IsWindows() ? $"\"{x.Replace("\"", "\\\"", StringComparison.Ordinal)}\"" : $"'{x.Replace("'", "'\\''", StringComparison.Ordinal)}'";

        static bool OnPath(string exe) =>
            (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
                .Any(d => File.Exists(Path.Combine(d, exe)) || File.Exists(Path.Combine(d, exe + ".exe")));
    }

    /// <summary>
    /// Run one command. The human-readable fields of the answer (error, note, warnings, pending) come in the project's
    /// language (P-013); a language Lastro does not ship adds a warning saying its texts fell back to en-US.
    /// </summary>
    public static async Task<(int Code, JsonObject Body)> RunAsync(string[] argv, Action<JsonObject>? emit = null)
    {
        if (Help(argv) is { } help) return help;
        var (code, body) = await RunCommandAsync(argv, emit).ConfigureAwait(false);
        var ws = new Workspace(Path.GetFullPath(Parse(argv).Flags.GetValueOrDefault("dir") ?? ".lastro"));
        // Each unknown key of .lastro.yaml, then the language fallback, join the answer's warnings.
        var extra = ws.ConfigWarnings();
        if (extra.Count > 0)
        {
            if (body["warnings"] is not JsonArray warnings) body["warnings"] = warnings = [];
            foreach (var w in extra) warnings.Add(w);
        }
        return (code, Languages.LocalizeBody(ws.Language(), body));
    }

    private static async Task<(int Code, JsonObject Body)> RunCommandAsync(string[] argv, Action<JsonObject>? emit)
    {
        var args = Parse(argv);
        var cmd = args.Positional.FirstOrDefault();
        var rest = args.Positional.Skip(1).ToList();
        var ws = new Workspace(Path.GetFullPath(args.Flags.GetValueOrDefault("dir") ?? ".lastro"));
        string Arg(List<string> xs, int i) => i < xs.Count ? xs[i] : "";

        try
        {
            if (cmd is not null && cmd != "init" && ws.Legacy() is { Count: > 0 } legacy)
                throw new ExitException(2, Obj(("error", $"{ws.Dir} holds {string.Join(", ", legacy)} from the old workspace format, which this version does not read. Delete them and run `lastro propose <prose-file>` again."),
                    ("legacy", Strings(legacy))));
            // A .lastro.yaml that is not valid stops every command (exit 2), naming the key and what it accepts.
            try { ws.Project(); }
            catch (ConfigException e) { throw new ExitException(2, Obj(("error", e.Message))); }
            if (cmd is "plan" or "spec")
                throw new ExitException(2, Obj(("error", $"`lastro {cmd}` was replaced: use `lastro propose`, `lastro review` and `lastro derive`"), ("usage", Usage)));

            switch (cmd)
            {
                case "init":
                {
                    // Without --model the workspace starts empty: proposals can be written and reviewed, and a bootstrap brings models later.
                    var modelRaw = args.Flags.TryGetValue("model", out var modelPath) && modelPath != "true" ? JsonNode.Parse(File.ReadAllText(Path.GetFullPath(modelPath))) : null;
                    var model = modelRaw is null ? null : LastroJson.FromNode<Model>(modelRaw);
                    if (model is null && args.Flags.TryGetValue("subject", out var subj) && subj != "true") throw new ExitException(2, Obj(("error", "--subject needs --model <model.json>")));
                    var cfg = ws.Exists ? ws.Config() : new Config();
                    if (model is not null)
                    {
                        if (!cfg.Models.ContainsKey(model.Name) && !cfg.Machines.ContainsKey(model.Name)) cfg.Order.Add(model.Name);
                        if (S(modelRaw?["kind"]) == "machine")
                        {
                            // A state machine is kept as written.
                            cfg.Models.Remove(model.Name);
                            cfg.Machines[model.Name] = LastroJson.FromNode<MachineModel>(modelRaw);
                            cfg.Raw[model.Name] = modelRaw!.DeepClone();
                        }
                        else cfg.Models[model.Name] = model;
                    }
                    if (model is not null && args.Flags.TryGetValue("subject", out var s) && s != "true")
                    {
                        var hash = s.IndexOf('#');
                        var reference = Obj(("module", hash < 0 ? s : s[..hash]));
                        if (hash >= 0 && hash < s.Length - 1) reference["export"] = s[(hash + 1)..];
                        var name = args.Flags.GetValueOrDefault("subject-name") ?? model.Name;
                        foreach (var k in new[] { "sources", "exclusive" })
                            if (cfg.Subjects[name]?[k] is { } kept) reference[k] = kept.DeepClone();
                        cfg.Subjects[name] = reference;
                    }
                    int? approvals = null;
                    if (args.Flags.TryGetValue("approvals", out var ap))
                    {
                        if (!int.TryParse(ap, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n)) throw new ExitException(2, Obj(("error", "--approvals needs a number")));
                        approvals = Math.Max(1, n);
                    }
                    var cannot = args.Flags.ContainsKey("submitter-cannot-approve");
                    string? language = null;
                    if (args.Flags.TryGetValue("language", out var tag))
                    {
                        if (tag == "true") throw new ExitException(2, Obj(("error", "language needs a BCP 47 tag, such as en-US or pt-BR")));
                        if (!Languages.IsTag(tag)) throw new ExitException(2, Obj(("error", $"{tag} is not a BCP 47 tag, such as en-US or pt-BR")));
                        language = Languages.Normalize(tag);
                    }
                    // A new project gets its .lastro.yaml with the language, the review policy and the enforcement level written;
                    // in one that has it, init changes only the keys asked for.
                    if (!ws.Exists) ws.WriteYaml(ProjectConfig.InitialYaml(language ?? Languages.Default, approvals ?? 1, !cannot));
                    else
                    {
                        if (language is not null) ws.SetConfigKey(["language"], language);
                        if (approvals is { } a) ws.SetConfigKey(["review", "approvals"], a);
                        if (cannot) ws.SetConfigKey(["review", "submitterCanApprove"], false);
                    }
                    ws.WriteConfig(cfg);
                    ws.InitDocs();
                    var after = ws.Config();
                    return (0, Obj(("status", "initialized"), ("dir", ws.Dir), ("config", ws.ConfigPath), ("docs", ws.Doc()), ("models", Strings(after.Order)), ("subjects", Strings(after.Subjects.Select(kv => kv.Key))),
                        ("review", LastroJson.ToNode(after.Review)), ("enforcement", after.Enforcement), ("language", ws.Language().Language)));
                }
                case "config":
                {
                    // lastro config [<key> [<value>]]: print the configuration, or one key, or change one key of .lastro.yaml.
                    if (!ws.Exists) throw new ExitException(2, Obj(("error", $"no workspace at {ws.Root}: run `lastro init` first")));
                    if (rest.Count == 0)
                    {
                        var c = ws.Config();
                        var body = Obj(("status", "config"), ("file", ws.ConfigPath), ("language", ws.Language().Language), ("review", LastroJson.ToNode(c.Review)),
                            ("proofs", Obj(("enforcement", c.Enforcement))), ("docs", S(c.Project["docs"]) ?? "docs"), ("demonstrations", Obj(("guides", c.GuidesFolder))));
                        if (c.Project["plugin"] is JsonObject plugin) body["plugin"] = plugin.DeepClone();
                        return (0, body);
                    }
                    var key = rest[0];
                    var hasValue = rest.Count > 1;
                    var value = hasValue ? rest[1] : "";
                    if (key == "language")
                    {
                        var status = "config";
                        if (hasValue)
                        {
                            if (!Languages.IsTag(value)) throw new ExitException(2, Obj(("error", $"{value} is not a BCP 47 tag, such as en-US or pt-BR")));
                            ws.SetConfigKey(["language"], Languages.Normalize(value));
                            status = "configured";
                        }
                        var lang = ws.Language();
                        return (0, Obj(("status", status), ("language", lang.Language), ("texts", lang.Texts), ("shipped", Strings(Languages.Shipped))));
                    }
                    var settable = new Dictionary<string, (string[] Path, Func<string, object?> Read, string Accepts)>(StringComparer.Ordinal)
                    {
                        ["review.approvals"] = (["review", "approvals"], v => Regex.IsMatch(v, @"^-?\d+$") && int.TryParse(v, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var n) ? Math.Max(1, n) : null, "a whole number"),
                        ["review.submitterCanApprove"] = (["review", "submitterCanApprove"], v => v == "true" ? true : v == "false" ? false : null, "true or false"),
                        ["proofs.enforcement"] = (["proofs", "enforcement"], v => ProjectConfig.EnforcementLevels.Contains(v) ? v : null, string.Join(", ", ProjectConfig.EnforcementLevels)),
                    };
                    if (!settable.TryGetValue(key, out var setting))
                        throw new ExitException(2, Obj(("error", $"unknown config key {key}: use language, {string.Join(", ", settable.Keys)}"), ("usage", Usage)));
                    var current = ws.Config();
                    if (!hasValue)
                    {
                        JsonNode? now = setting.Path[0] == "proofs" ? current.Enforcement : setting.Path[1] == "approvals" ? current.Review.Approvals : current.Review.SubmitterCanApprove;
                        return (0, Obj(("status", "config"), ("key", key), ("value", now)));
                    }
                    var read = setting.Read(value) ?? throw new ExitException(2, Obj(("error", $"{ProjectConfig.File}: {key} accepts {setting.Accepts}, not \"{value}\"")));
                    ws.SetConfigKey(setting.Path, read);
                    return (0, Obj(("status", "configured"), ("key", key), ("value", read switch { int n => n, bool b => b, _ => (JsonNode)(string)read })));
                }
                case "propose":
                {
                    var cfg = ws.Config();
                    if (rest.Count == 0) throw new ExitException(2, Obj(("error", "propose needs a prose file")));
                    var proseFile = Path.GetFullPath(rest[0]);
                    var text = File.ReadAllText(proseFile);
                    if (args.Flags.TryGetValue("section", out var section)) text = Section(text, section);
                    var prose = ProposalDoc.ProseOf(text);
                    var features = ws.Features();
                    // A prose file in docs/proposals/ named P-<slug>.md names its proposal: re-extract it if it exists.
                    var named = Path.GetDirectoryName(proseFile) == ws.Doc("proposals") ? Regex.Match(Path.GetFileName(proseFile), "^(P-[a-z0-9]+(?:-[a-z0-9]+)*)\\.md$") : Match.Empty;
                    var all = ws.All();
                    Proposal? previous = args.Flags.TryGetValue("proposal", out var pref) ? ws.Proposal(pref)
                        : named.Success ? all.FirstOrDefault(x => x.Id == named.Groups[1].Value) : null;
                    var id = previous?.Id ?? (named.Success ? named.Groups[1].Value : "");
                    var submittedBy = args.Flags.GetValueOrDefault("as") ?? previous?.SubmittedBy;
                    if (string.IsNullOrEmpty(submittedBy)) submittedBy = Environment.GetEnvironmentVariable("LASTRO_USER");
                    if (string.IsNullOrEmpty(submittedBy)) submittedBy = "submitter";
                    var warnings = new List<string>();
                    if (previous is not null && Lifecycle.IsSealed(previous))
                        throw new ExitException(1, Obj(("status", "sealed"), ("error", $"{previous.Id} is sealed: its pull requests are merged. Write the next change as a new proposal"), ("pullRequests", LastroJson.ToNode(previous.PullRequests))));
                    if (previous?.Status == "closed") throw new ExitException(1, Obj(("status", "closed"), ("error", $"{previous.Id} is closed: write the next change as a new proposal")));
                    // Amending an applied proposal: its apply is taken back first, so it is read against the features it changed.
                    JsonObject? takenBack = null;
                    if (previous?.Status == "applied")
                    {
                        var back = Lifecycle.Unapply(previous, features);
                        foreach (var fid in back.Removed)
                            if (features.FirstOrDefault(x => x.Id == fid) is { } gone) ws.RemoveFeature(gone);
                        foreach (var fid in back.Written) ws.WriteFeature(back.Features.First(u => u.Id == fid));
                        features = back.Features;
                        takenBack = Obj(("written", Strings(back.Written)), ("removed", Strings(back.Removed)));
                        // Written at once: if the extraction waits for an answer, the next run finds it taken back already.
                        ws.WriteProposal(back.Proposal);
                        previous = back.Proposal;
                    }
                    // Extracting a draft is its first review: nothing of the draft is carried, its id and slug stay.
                    var carried = previous?.Status == "draft" ? null : previous;
                    var p = await Proposals.ExtractAsync(PickAsk(args, ws.Dir), new ProposeInput(id, prose, submittedBy, features, cfg.Review, carried, cfg.Models, warnings)).ConfigureAwait(false);
                    if (previous is null && all.Any(x => x.Id == p.Id))
                        throw new ExitException(2, Obj(("error", $"{p.Id} already exists: a proposal's slug is unique; re-extract it with --proposal {p.Id} or name this one differently")));
                    if (carried is not null)
                    {
                        p = Proposals.CarryReview(carried, p);
                        // Every review carried over and nothing waits: the reviewer's approval stands, bound to the current features.
                        if (Proposals.Pending(p).Count == 0 && string.IsNullOrEmpty(p.Hash)) p = Proposals.Approve(p, features);
                    }
                    if (previous is not null) p.Slug = previous.Slug; // slugs are stable
                    else if (named.Success) p.Slug = Proposals.SlugOfId(named.Groups[1].Value); // the file's name is the proposal's slug
                    if (previous?.Document is { } published) p.Document = LastroJson.Clone(published);
                    if (previous?.PullRequests is { } prs) p.PullRequests = LastroJson.Clone(prs);
                    p = Lifecycle.WithRevision(previous, p, DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
                    p.Language = Languages.Recorded(ws.Language().Ai); // what its texts were written in (P-022)
                    ws.WriteProposal(p);
                    var body = With(Obj(("status", "proposed"), ("file", ws.ProposalPath(p, ".json"))), Summary(p, features));
                    if (takenBack is not null) body["takenBack"] = takenBack;
                    if (warnings.Count > 0) body["warnings"] = Strings(warnings);
                    return (Proposals.Pending(p).Count == 0 ? 0 : 1, body);
                }
                case "draft":
                {
                    var cfg = ws.Config();
                    if (rest.Count == 0) throw new ExitException(2, Obj(("error", "draft needs a prose file")));
                    var proseFile = Path.GetFullPath(rest[0]);
                    var prose = ProposalDoc.ProseOf(File.ReadAllText(proseFile));
                    var slug = Lifecycle.DraftSlug(prose, Path.GetDirectoryName(proseFile) == ws.Doc("proposals") ? Path.GetFileName(proseFile) : null);
                    var previous = ws.All().FirstOrDefault(x => x.Slug == slug);
                    var submittedBy = args.Flags.GetValueOrDefault("as") ?? previous?.SubmittedBy;
                    if (string.IsNullOrEmpty(submittedBy)) submittedBy = Environment.GetEnvironmentVariable("LASTRO_USER");
                    if (string.IsNullOrEmpty(submittedBy)) submittedBy = "submitter";
                    var p = Lifecycle.Draft(prose, slug, submittedBy, ws.Features(), cfg.Review, previous);
                    p.Language = Languages.Recorded(ws.Language().Ai);
                    ws.WriteProposal(p);
                    var md = ws.ProposalPath(p, ".md");
                    return (0, Obj(("status", previous is null ? "drafted" : "draft-updated"), ("file", ws.ProposalPath(p, ".json")), ("prose", md),
                        ("proposal", Obj(("id", p.Id), ("slug", p.Slug), ("name", p.Name), ("status", p.Status), ("stage", LastroJson.ToNode(ProposalStages.Of(p))))),
                        ("next", $"lastro propose {md} once the plan is formal")));
                }
                case "link":
                {
                    if (rest.Count < 2) throw new ExitException(2, Obj(("error", "link needs a proposal and at least one pull request url"), ("usage", Usage)));
                    var state = args.Flags.GetValueOrDefault("state");
                    if (state is not null && state is not ("open" or "merged" or "closed")) throw new ExitException(2, Obj(("error", $"unknown state {state}: open, merged or closed")));
                    var p = Lifecycle.Link(ws.Proposal(rest[0]), [.. rest.Skip(1)], state);
                    ws.WriteProposal(p);
                    return (0, Obj(("status", "linked"), ("proposal", p.Id), ("pullRequests", LastroJson.ToNode(p.PullRequests)), ("sealed", Lifecycle.IsSealed(p))));
                }
                case "explore":
                {
                    // A state machine over a recorded step table, as the Rust prover takes it: the cross-check of the engines.
                    var text = rest.Count > 0 ? File.ReadAllText(rest[0]) : await Console.In.ReadToEndAsync().ConfigureAwait(false);
                    var req = JsonNode.Parse(text) as JsonObject ?? throw new ExitException(2, Obj(("error", "explore needs {machine, clauses, table}")));
                    var m = LastroJson.FromNode<MachineModel>(req["machine"]);
                    var clauses = LastroJson.FromNode<List<MachineClause>>(req["clauses"]);
                    var step = Machines.TableStep(LastroJson.FromNode<List<StepRow>>(req["table"]));
                    var limit = req["limit"]?.GetValue<int>() ?? 0;
                    var report = await Machines.ExploreAsync(m, step, clauses, limit).ConfigureAwait(false);
                    var chart = await Machines.StatechartAsync(m, step, clauses, req["path"] is { } path ? LastroJson.FromNode<List<MachineEvent>>(path) : [], limit).ConfigureAwait(false);
                    return (0, Obj(("status", "explored"), ("report", LastroJson.ToNode(report)), ("statechart", LastroJson.ToNode(chart)), ("mermaid", Machines.Mermaid(chart))));
                }
                case "map":
                {
                    var features = ws.Features();
                    var p = rest.Count > 0 ? ws.Proposal(rest[0]) : null;
                    var live = p?.Features ?? [];
                    var linked = features.Select(u => live.FirstOrDefault(x => x.Feature == u.Id && x.Change == "modify") is { } c
                            ? new Linked(u.Id, u.Slug, u.Name, c.Surfaces, c.DependsOn) : new Linked(u.Id, u.Slug, u.Name, u.Surfaces, u.DependsOn))
                        .Concat(live.Where(c => c.Change == "add").Select(c => new Linked(c.Feature, c.Slug, c.Name, c.Surfaces, c.DependsOn))).ToList();
                    try
                    {
                        var map = FeatureMaps.Build(linked, live.Where(c => c.Change == "remove").Select(c => c.Feature).ToList());
                        var changed = live.Select(c => c.Feature).ToList();
                        var affected = p is not null ? FeatureMaps.AffectedBy(map, changed) : [];
                        var body = Obj(("status", "map"));
                        if (p is not null) With(body, Obj(("proposal", p.Id), ("changed", Strings(changed)), ("affected", Strings(affected))));
                        return (0, With(body, Obj(("features", LastroJson.ToNode(map.Features)), ("unreachable", Strings(map.Features.Where(f => !f.Reachable).Select(f => f.Id))),
                            ("text", FeatureMaps.Render(map, affected)))));
                    }
                    catch (FeatureMapException e)
                    {
                        return (1, Obj(("status", "invalid-map"), ("error", e.Message), ("cycle", Strings(e.Cycle))));
                    }
                }
                case "status":
                {
                    var features = ws.Features();
                    var reference = Arg(rest, 0) is { Length: > 0 } r0 ? r0 : args.Flags.GetValueOrDefault("proposal");
                    if (string.IsNullOrEmpty(reference))
                    {
                        var all = ws.All();
                        var list = new JsonArray([.. all.Select(p => (JsonNode)Obj(("id", p.Id), ("slug", p.Slug), ("name", p.Name), ("status", p.Status), ("stage", LastroJson.ToNode(ProposalStages.Of(p))), ("pending", Proposals.Pending(p).Count)))]);
                        var open = all.Count(p => p.Status is not ("applied" or "closed"));
                        var body = Obj(("status", "status"), ("features", features.Count), ("proofs", features.Sum(u => Proposals.PassedProofs(u).Count)));
                        var proofs = features.SelectMany(u => u.Proofs).ToList();
                        if (proofs.Where(x => x.Status == "pending").Select(x => x.Id).ToList() is { Count: > 0 } pending) body["pendingProofs"] = Strings(pending);
                        if (proofs.Where(x => x.Status == "failed").Select(x => x.Id).ToList() is { Count: > 0 } failed) body["failedProofs"] = Strings(failed);
                        body["unproved"] = Strings(features.Where(u => Proposals.PassedProofs(u).Count == 0).Select(u => u.Id));
                        body["proposals"] = list;
                        return (open > 0 ? 1 : 0, body);
                    }
                    var one = ws.Proposal(reference);
                    return (Proposals.Pending(one).Count == 0 ? 0 : 1, With(Obj(("status", "status")), Summary(one, features)));
                }
                case "review":
                {
                    if (!args.Flags.TryGetValue("as", out var who) || who == "true") throw new ExitException(2, Obj(("error", "review needs --as <name>")));
                    if (rest.Count < 2) throw new ExitException(2, Obj(("error", "review needs a proposal and an action"), ("usage", Usage)));
                    var (reference, action, xs) = (rest[0], rest[1], rest.Skip(2).ToList());
                    var features = ws.Features();
                    // Outside what approval binds, so it is accepted at any stage, applied included.
                    if (action == "problem")
                    {
                        var corrected = Proposals.CorrectProblem(ws.Proposal(reference), who, string.Join(" ", xs));
                        ws.WriteProposal(corrected);
                        RefreshSummary(ws, corrected, features);
                        return (0, With(Obj(("status", "reviewed"), ("reviewer", who)), Summary(corrected, features)));
                    }
                    var r = Proposals.Review(ws.Proposal(reference), who);
                    var tail = string.Join(" ", xs.Skip(1));
                    switch (action)
                    {
                        case "approve": r.Approve([.. xs]); break;
                        case "approve-all": r.ApproveAll(); break;
                        case "amend":
                            r.Amend(Arg(xs, 0), tail, args.Flags.TryGetValue("kinds", out var kinds)
                                ? [.. kinds.Split(',').Select(k => k.Trim()).Where(k => k != "")] : null, args.Flags.TryGetValue("drop", out var drop)
                                ? [.. drop.Split(',').Select(f => f.Trim()).Where(f => f != "")] : null);
                            break;
                        case "reject": r.Reject(Arg(xs, 0), tail == "" ? "rejected" : tail); break;
                        case "answer":
                            if (!int.TryParse(Arg(xs, 1), NumberStyles.Integer, CultureInfo.InvariantCulture, out var option)) throw new ExitException(2, Obj(("error", "answer needs <decision> <option-index>")));
                            r.Answer(Arg(xs, 0), option);
                            break;
                        case "comment": r.Comment(Arg(xs, 0), tail); break;
                        case "reply": r.Reply(Arg(xs, 0), tail); break;
                        case "resolve": r.Resolve(Arg(xs, 0)); break;
                        case "rewrite": r.RewriteAfter(Arg(xs, 0), tail); break;
                        case "signoff": r.SignOff(Arg(xs, 0), [.. xs.Skip(1)]); break;
                        case "request-changes": r.RequestChanges(Arg(xs, 0), tail == "" ? "changes requested" : tail); break;
                        case "accept": r.Accept(Arg(xs, 0)); break;
                        case "reference": r.Reference(Arg(xs, 0)); break;
                        case "recombine":
                            var (name, after) = await Proposals.RecombineAsync(PickAsk(args, ws.Dir), r.Done(), Arg(xs, 0), tail).ConfigureAwait(false);
                            r.RewriteAfter(Arg(xs, 0), after, name);
                            break;
                        default: throw new ExitException(2, Obj(("error", $"unknown review action {action}"), ("usage", Usage)));
                    }
                    var p = r.Done();
                    if (args.Flags.TryGetValue("said", out var said))
                        p = Chat.Record(p, who, action, action == "approve" ? xs : xs.Take(1), said, DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture));
                    // Fully reviewed: approve it, bound to the current features.
                    if (Proposals.Pending(p).Count == 0 && p.Hash is null)
                    {
                        if (Proposals.BaselineOf(features) != p.Baseline)
                        {
                            ws.WriteProposal(p);
                            throw new ExitException(1, Obj(("status", "stale"), ("error", $"the features changed since {p.Id} was extracted: run `lastro propose <prose-file> --proposal {p.Id}` again")));
                        }
                        p = Proposals.Approve(p, features);
                    }
                    ws.WriteProposal(p);
                    RefreshSummary(ws, p, features);
                    return (0, With(Obj(("status", "reviewed"), ("reviewer", who)), Summary(p, features)));
                }
                case "derive" when args.Flags.ContainsKey("quotes"):
                {
                    var cfg = ws.Config();
                    var d = await Proposals.QuoteProofsAsync(PickAsk(args, ws.Dir), ws.Features(), ws.All(), cfg.Models).ConfigureAwait(false);
                    foreach (var u in d.Features) ws.WriteFeature(u);
                    if (d.Quoted.Count == 0) return (0, Obj(("status", "nothing-to-quote"), ("note", "every established proof has its quotes")));
                    return (0, Obj(("status", "quoted"), ("proofs", Strings(d.Quoted))));
                }
                case "show":
                {
                    var id = Arg(rest, 0);
                    if (string.IsNullOrEmpty(id)) throw new ExitException(2, Obj(("error", "usage: lastro show <proof-id> [--json]")));
                    IReadOnlyDictionary<string, Model> models = new Dictionary<string, Model>(StringComparer.Ordinal);
                    try { models = ws.Config().Models; } catch (ExitException) { }
                    ProofEntry? found = null;
                    foreach (var p in ws.All()) found = p.Proofs.FirstOrDefault(x => x.Id == id) ?? found;
                    found = ws.Features().SelectMany(u => u.Proofs).FirstOrDefault(x => x.Id == id) ?? found;
                    if (found is null) throw new ExitException(1, Obj(("status", "not-found"), ("error", $"no proof {id} in the open proposals or in docs/features")));
                    var r = Notation.Render(found, models.TryGetValue(found.Model, out var m) ? m : null);
                    var body = Obj(("status", "show"), ("proof", id), ("text", r.Text));
                    if (args.Flags.ContainsKey("json")) body["lines"] = new JsonArray([.. r.Lines.Select(l => (JsonNode)Obj(("line", l.Line), ("quote", l.Quote)))]);
                    return (0, body);
                }
                case "derive" when args.Flags.TryGetValue("features", out var ucFlag):
                {
                    var cfg = ws.Config();
                    var features = ws.Features();
                    var ids = Proposals.IsFeatureList(ucFlag) ? ucFlag.Split(',').Select(x => x.Trim()).ToList() : null;
                    var d = await Proposals.DeriveFeaturesAsync(PickAsk(args, ws.Dir), features, ids, Setup(cfg)).ConfigureAwait(false);
                    var had = features.SelectMany(u => u.Proofs).Select(x => x.Id).ToHashSet(StringComparer.Ordinal);
                    foreach (var x in d.Features.SelectMany(u => u.Proofs).Where(x => !had.Contains(x.Id))) x.Language = Languages.Recorded(ws.Language().Ai); // P-022
                    foreach (var u in d.Features) ws.WriteFeature(u);
                    if (d.Features.Count == 0) return (0, Obj(("status", "nothing-to-derive"), ("note", "every feature has passed proofs")));
                    var list = new JsonArray();
                    foreach (var u in d.Features)
                    {
                        var mine = d.Derived.Where(x => x.Feature == u.Id).ToList();
                        if (mine.Count == 0) continue;
                        list.Add(Obj(("id", u.Id), ("name", u.Name), ("proofs", new JsonArray([.. mine.Select(x => (JsonNode)Obj(("id", x.Id), ("description", x.Description), ("kind", x.Check.Kind)))]))));
                    }
                    var unprovable = new JsonArray([.. d.Unprovable.Select(x => (JsonNode)Obj(("feature", x.Feature), ("reason", x.Reason)))]);
                    return (0, Obj(("status", "derived"), ("features", list), ("unprovable", unprovable), ("next", "lastro prove --features")));
                }
                case "prove" when args.Flags.TryGetValue("features", out var ucFlag):
                {
                    var cfg = ws.Config();
                    var files = ucFlag.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? [ucFlag, .. rest] : rest;
                    var rust = RustProver.Locate();
                    var (options, processes) = RunOptionsOf(args, files, cfg, ws, rust, null);
                    using var _ = processes;
                    var (changed, run) = await Proposals.ProveFeaturesAsync(ws.Features(), options).ConfigureAwait(false);
                    foreach (var u in changed) ws.WriteFeature(u);
                    var body = Obj(("status", run.Ok ? "passed" : "failed"), ("ok", run.Ok), ("enginesAgree", run.EnginesAgree is { } ea ? JsonValue.Create(ea) : null),
                        ("passed", Strings(run.Outcomes.Where(x => x.Role == "feature" && x.Passed).Select(x => x.Proof))),
                        ("failed", Strings(run.Failed)), ("regressions", Strings(run.Regressions)),
                        ("failures", new JsonArray([.. run.Outcomes.Where(x => !x.Passed && x.Verdict != "not-run").Select(x => LastroJson.ToNode(x))])),
                        ("notRun", new JsonArray([.. run.Outcomes.Where(x => x.Verdict == "not-run").Select(x => LastroJson.ToNode(x))])),
                        ("unproved", Strings(run.Unproved)));
                    With(body, ReusedBody(run.Outcomes));
                    if (run.Note is { } note) body["note"] = note;
                    return (ExitFor(run.Ok, cfg.Enforcement), With(body, ProverWarnings(rust)));
                }
                case "demonstrate":
                {
                    // No AI step of Lastro: always the calling agent, by handoff, whatever --llm says.
                    var p = ws.Proposal(Arg(rest, 0));
                    var set = ws.DemonstrationSet(p);
                    if (args.Flags.TryGetValue("skip", out var skip))
                    {
                        set = Demonstrations.Skip(p, set, skip.Split(','));
                        ws.WriteDemonstrationSet(p, set);
                        if (!args.Flags.ContainsKey("intents") && !args.Flags.ContainsKey("setup"))
                            return (0, With(Obj(("status", "skipped"), ("proposal", p.Id)), Lastro.Demonstrations.Summary(set)));
                    }
                    var setup = args.Flags.ContainsKey("setup");
                    // The repository's guides (P-025): <root>/<guides folder>/D-<kind>.md, the folder from .lastro.yaml.
                    var root = Path.GetDirectoryName(Path.GetFullPath(ws.Dir))!;
                    var guidesFolder = ws.Exists ? ws.Config().GuidesFolder : IntentKinds.DefaultGuidesFolder;
                    string? ReadGuide(string path) => System.IO.File.Exists(Path.Combine(root, path)) ? System.IO.File.ReadAllText(Path.Combine(root, path)) : null;
                    var r = await Demonstrations.DemonstrateAsync(HandoffAsk(ws.Dir), p, set, ws.DemonstrationSetup(),
                        args.Flags.TryGetValue("intents", out var only) ? only.Split(',') : null, setup ? "setup" : "build",
                        guidesFolder: guidesFolder, readGuide: ReadGuide).ConfigureAwait(false);
                    if (r.Targets.Count > 0 || setup)
                    {
                        ws.WriteDemonstrationSet(p, r.Set);
                        ws.WriteDemonstrationSetup(r.Setup);
                    }
                    var failed = Lastro.Demonstrations.Failed(r.Set);
                    var body = With(Obj(("status", failed ? "needs-setup" : "demonstrated"), ("proposal", p.Id), ("folder", Demonstrations.Folder(p))), Lastro.Demonstrations.Summary(r.Set));
                    body["tools"] = (r.Setup["tools"] ?? new JsonArray()).DeepClone();
                    if (failed) body["next"] = $"lastro demonstrate {p.Id} --setup";
                    return (failed ? 1 : 0, body);
                }
                case "derive":
                {
                    var cfg = ws.Config();
                    var features = ws.Features();
                    var p = ws.Proposal(Arg(rest, 0));
                    if (p.Hash is null) throw new ExitException(1, Obj(("status", "review-pending"), ("pending", Strings(Proposals.Pending(p)))));
                    var next = await Proposals.DeriveAsync(PickAsk(args, ws.Dir), p, features, Setup(cfg)).ConfigureAwait(false);
                    // The proofs derived now are written in the project's language (P-022); earlier ones keep theirs.
                    var had = p.Proofs.Select(x => x.Id).ToHashSet(StringComparer.Ordinal);
                    foreach (var x in next.Proofs.Where(x => !had.Contains(x.Id))) x.Language = Languages.Recorded(ws.Language().Ai);
                    ws.WriteProposal(next);
                    if (next.Hash is null)
                        return (1, With(Obj(("status", "back-to-review"), ("note", $"Derivation raised decisions. Answer them with `lastro review {next.Id} --as <name> answer <D> <option>`, review the intents they reopened, and run `lastro derive {next.Id}` again.")),
                            Summary(next, features)));
                    return (0, With(Obj(("status", "derived")), Summary(next, features)));
                }
                case "prove":
                {
                    var cfg = ws.Config();
                    var features = ws.Features();
                    var p = ws.Proposal(rest.FirstOrDefault(x => !x.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)));
                    var stream = args.Flags.ContainsKey("stream") ? emit : null;
                    var rust = RustProver.Locate();
                    var (options, processes) = RunOptionsOf(args, rest, cfg, ws, rust, stream);
                    using var _ = processes;
                    stream?.Invoke(Obj(("event", "start"), ("proposal", p.Id), ("proofs", Strings(p.Proofs.Select(x => x.Id)))));
                    var (proposal, run) = await Proposals.ProveAsync(p, features, options).ConfigureAwait(false);
                    if (stream is not null)
                    {
                        foreach (var o in run.Outcomes)
                        {
                            var ev = Obj(("event", "proof"), ("proof", o.Proof), ("role", o.Role), ("verdict", o.Verdict), ("passed", o.Passed));
                            if (o.Counterexample is { } cx) ev["counterexample"] = LastroJson.ToNode(cx);
                            if (o.ReusedFrom is { } at) ev["reusedFrom"] = at;
                            stream(ev);
                        }
                        if (run.EnginesAgree is { } agree) stream(Obj(("event", "crosscheck"), ("enginesAgree", agree)));
                    }
                    if (cfg.Subjects.Count > 0)
                    {
                        // As in the TS CLI, a failure to take snapshots never fails the run; the proposal records what was taken.
                        try
                        {
                            proposal = Proposals.WithStatus(await Snapshots.Take(proposal, "after", new SnapshotContext(ws.Dir, cfg.Models, options.Subjects, features)).ConfigureAwait(false));
                        }
                        catch (Exception e) when (e is IOException or InvalidOperationException or System.Text.Json.JsonException or ProposalException) { }
                    }
                    ws.WriteProposal(proposal);
                    ws.AppendRun(proposal, run);
                    var summaryFile = WriteSummary(ws, proposal, features);
                    var due = Proposals.DueOf(proposal);
                    var waiting = new JsonObject();
                    if (due.Signoffs.Count > 0) waiting["signoffsDue"] = Strings(due.Signoffs);
                    if (due.Unexpected.Count > 0) waiting["unexpected"] = LastroJson.ToNode((proposal.Unexpected ?? []).Where(u => due.Unexpected.Contains(u.Id)).ToList());
                    if (due.ChangesRequested.Count > 0) waiting["changesRequested"] = Strings(due.ChangesRequested);
                    var status = !run.Ok ? "not-proved" : proposal.Status == "proved" ? "proved" : "waiting-for-review";
                    return (ExitFor(run.Ok, cfg.Enforcement), With(With(With(Obj(("status", status), ("proposal", proposal.Id), ("enforcement", cfg.Enforcement)), RunBody(run)), waiting),
                        With(Obj(("summary", summaryFile), ("feedback", Proposals.Feedback(proposal, features))), ProverWarnings(rust))));
                }
                case "feedback":
                {
                    var features = ws.Features();
                    var p = ws.Proposal(Arg(rest, 0));
                    return (p.LastRun is { Ok: true } ? 0 : 1, Obj(("status", "feedback"), ("proposal", p.Id), ("feedback", Proposals.Feedback(p, features))));
                }
                case "apply":
                {
                    var features = ws.Features();
                    var p = ws.Proposal(Arg(rest, 0));
                    var enforcement = ws.Exists ? ws.Config().Enforcement : "required";
                    var applied = Proposals.Apply(p, features, enforcement);
                    foreach (var u in features.Where(u => applied.Removed.Contains(u.Id))) ws.RemoveFeature(u);
                    foreach (var u in applied.Features.Where(u => applied.Written.Contains(u.Id)))
                    {
                        ws.WriteFeature(u);
                        // The after demonstrations become the feature's current ones: the before of its next change.
                        var after = (p.Snapshots ?? []).Where(x => x.Feature == u.Id && x.Side == "after").Select(x => ws.File(x.Path)).Where(File.Exists).ToList();
                        if (after.Count > 0) ws.WriteDemonstrations(u.Slug, after);
                    }
                    ws.WriteProposal(applied.Proposal);
                    var summaryFile = WriteSummary(ws, applied.Proposal, features);
                    var appliedBody = Obj(("status", "applied"), ("proposal", p.Id), ("enforcement", enforcement), ("written", Strings(applied.Written)), ("removed", Strings(applied.Removed)),
                        ("baseline", applied.Baseline), ("unproved", Strings(p.LastRun?.Unproved ?? [])));
                    if (applied.Unpassed.Count > 0) appliedBody["unpassed"] = Strings(applied.Unpassed);
                    appliedBody["summary"] = summaryFile;
                    return (0, appliedBody);
                }
                case "waive":
                {
                    var proof = Arg(rest, 0);
                    var reason = args.Flags.GetValueOrDefault("reason");
                    if (proof is null || reason is null || reason == "true") throw new ExitException(2, Obj(("error", "usage: lastro waive <proof> --reason <text> [--as <name>] [--proposal <P>]")));
                    var who = args.Flags.GetValueOrDefault("as") is { } a && a != "true" ? a : Reviewer.Find().Reviewer;
                    var candidates = args.Flags.GetValueOrDefault("proposal") is { } named
                        ? [ws.Proposal(named)]
                        : ws.All().Where(p => p.Status is not "applied" and not "closed" && p.LastRun?.Outcomes.Any(x => x.Proof == proof && x.Role == "regression" && x.Verdict == "not-run") == true).ToList();
                    if (candidates.Count != 1)
                        throw new ExitException(2, Obj(("error", candidates.Count > 0 ? $"{proof} did not run in several proposals ({string.Join(", ", candidates.Select(p => p.Id))}): name one with --proposal" : $"no open proposal has {proof} as a regression that did not run: name one with --proposal")));
                    var waived = Proposals.WaiveNotRun(candidates[0], proof, who, reason);
                    ws.WriteProposal(waived);
                    RefreshSummary(ws, waived, ws.Features());
                    return (0, Obj(("status", "waived"), ("proposal", waived.Id), ("waiver", LastroJson.ToNode(waived.Waivers!.First(w => w.Proof == proof))), ("blocking", Strings(Proposals.BlockingOf(waived).Select(x => x.Proof)))));
                }
                case "export":
                {
                    var p = ws.Proposal(Arg(rest, 0));
                    var bundle = Bundles.Build(p, ws.ProposalFiles(p));
                    var file = Path.GetFullPath(args.Flags.GetValueOrDefault("out") ?? Bundles.FileName(p.Id));
                    Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                    File.WriteAllText(file, Bundles.Text(bundle));
                    return (0, Obj(("status", "exported"), ("proposal", p.Id), ("file", file), ("sha256", bundle["sha256"]!.GetValue<string>()), ("files", bundle["files"]!.AsArray().Count)));
                }
                case "import":
                {
                    var path = Arg(rest, 0) ?? throw new ExitException(2, Obj(("error", "usage: lastro import <bundle> [--force]")));
                    if (!ws.Exists) throw new ExitException(2, Obj(("error", $"no workspace at {ws.Dir}: run `lastro init` first")));
                    JsonObject bundle;
                    try { bundle = JsonNode.Parse(File.ReadAllText(path))!.AsObject(); }
                    catch (Exception e) when (e is IOException or System.Text.Json.JsonException or InvalidOperationException or NullReferenceException or UnauthorizedAccessException)
                    { throw new ExitException(2, Obj(("error", $"cannot read the bundle {path}: {e.Message}"))); }
                    var id = bundle["proposal"]?.GetValue<string>() ?? "";
                    var localPath = ws.File("proposals", $"{id}.json");
                    var local = File.Exists(localPath) ? File.ReadAllText(localPath) : null;
                    var (proposal, files) = Bundles.Check(bundle, ws.Features(), local, args.Flags.ContainsKey("force"));
                    ws.ReplaceProposalFiles(proposal, files);
                    var body = Obj(("status", "imported"), ("proposal", proposal.Id), ("stage", LastroJson.ToNode(ProposalStages.Of(proposal))), ("files", files.Count));
                    if (local is not null) body["replaced"] = true;
                    return (0, body);
                }
                case "whoami":
                {
                    var r = Reviewer.Find();
                    return (0, Obj(("reviewer", r.Reviewer), ("avatar", r.Avatar), ("source", r.Source)));
                }
                case "ui":
                    return await ThroughNodeAsync(ws.Dir, ["ui", .. rest], args.Flags.GetValueOrDefault("port")).ConfigureAwait(false);
                case "share":
                    return await ThroughNodeAsync(ws.Dir, ["share", .. rest, .. new[] { "intents", "at" }.Where(args.Flags.ContainsKey).SelectMany(k => new[] { "--" + k, args.Flags[k] })], args.Flags.GetValueOrDefault("port")).ConfigureAwait(false);
                case "regress":
                {
                    var cfg = ws.Config();
                    var features = ws.Features();
                    var rust = RustProver.Locate();
                    var (options, processes) = RunOptionsOf(args, rest, cfg, ws, rust, null);
                    using var _ = processes;
                    var run = await Proposals.RegressAsync(features, options).ConfigureAwait(false);
                    return (ExitFor(run.Ok, cfg.Enforcement), With(With(Obj(("status", run.Ok ? "no-regressions" : "regressions"), ("enforcement", cfg.Enforcement)), RunBody(run)), ProverWarnings(rust)));
                }
                default:
                    throw new ExitException(2, Obj(("error", cmd is null ? "no command" : $"unknown command {cmd}"), ("usage", Usage)));
            }
        }
        catch (ExitException e)
        {
            return (e.Code, e.Body);
        }
        catch (ProposalException e)
        {
            return (1, Obj(("status", "refused"), ("problems", Strings(e.Problems))));
        }
        catch (Exception e)
        {
            return (2, Obj(("error", e.Message)));
        }
    }

    /// <summary>
    /// Loads <c>Namespace.Type.Method</c> from an assembly as a subject. The method is static, takes one argument
    /// (<see cref="Env"/>, or a dictionary of string to object) and returns the same kinds, optionally as a Task.
    /// Integers arrive as <c>long</c>, other numbers as <c>double</c>. The assembly does not need to reference Lastro.
    /// </summary>
    public static Subject LoadSubject(string assemblyPath, string? export)
    {
        if (string.IsNullOrEmpty(export)) throw new ExitException(2, Obj(("error", "the code under proof needs --export <Namespace.Type.Method>")));
        var asm = Assembly.LoadFrom(assemblyPath);
        var dot = export.LastIndexOf('.');
        if (dot < 0) throw new ExitException(2, Obj(("error", $"--export must be Namespace.Type.Method, got {export}")));
        var type = asm.GetType(export[..dot]) ?? throw new ExitException(2, Obj(("error", $"{assemblyPath} has no type {export[..dot]}")));
        var method = type.GetMethods(BindingFlags.Public | BindingFlags.Static).FirstOrDefault(m => m.Name == export[(dot + 1)..] && m.GetParameters().Length == 1)
                     ?? throw new ExitException(2, Obj(("error", $"{type.FullName} has no public static method {export[(dot + 1)..]} with one parameter")));
        var paramType = method.GetParameters()[0].ParameterType;
        return async input =>
        {
            object arg = paramType.IsAssignableFrom(typeof(Env)) && paramType != typeof(object) ? input : input.ToObjects();
            if (!paramType.IsInstanceOfType(arg)) throw new InvalidOperationException($"{export} must take Env or IDictionary<string, object?>");
            object? result;
            try
            {
                result = method.Invoke(null, [arg]);
            }
            catch (TargetInvocationException e) when (e.InnerException is not null)
            {
                throw e.InnerException;
            }
            if (result is Task task)
            {
                await task.ConfigureAwait(false);
                result = task.GetType().GetProperty("Result")?.GetValue(task);
            }
            return result switch
            {
                Env env => env,
                IEnumerable<KeyValuePair<string, object?>> d => Env.From(d),
                JsonObject o => LastroJson.FromNode<Env>(o),
                _ => throw new InvalidOperationException($"{export} returned {result?.GetType().Name ?? "null"}, expected a dictionary"),
            };
        };
    }
}

public static class Program
{
    public static async Task<int> Main(string[] argv)
    {
        if (argv is [Pairs.Command, var assembly, "--export", var export]) return await Pairs.ServeAsync(Cli.LoadSubject(assembly, export)).ConfigureAwait(false);
        var streaming = Cli.IsStreaming(argv);
        var (code, body) = await Cli.RunAsync(argv, e => Console.Out.Write(JsJson.Stringify(e) + "\n")).ConfigureAwait(false);
        if (streaming)
        {
            var result = new JsonObject { ["event"] = "result" };
            foreach (var (k, v) in body) result[k] = v?.DeepClone();
            Console.Out.Write(JsJson.Stringify(result) + "\n");
        }
        else if (body["status"]?.ToString() == "show" && !argv.Contains("--json")) Console.Out.Write(body["text"]?.ToString() + "\n");
        else if (body["status"]?.ToString() == "help" && !argv.Contains("--json")) Console.Out.Write(body["usage"]?.ToString() + "\n");
        else Console.Out.Write(JsJson.Stringify(body, indent: 2) + "\n");
        return code;
    }
}
