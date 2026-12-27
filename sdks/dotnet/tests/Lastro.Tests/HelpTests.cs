using Xunit;

namespace Lastro.Tests;

/// <summary>P-cli-help: --help and -h print the usage, exit 0 and change nothing, as in the TS and Go CLIs.</summary>
public class HelpTests
{
    private static string[] Tree(string dir) =>
        Directory.Exists(dir) ? [.. Directory.GetFileSystemEntries(dir, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal)] : [];

    [Fact]
    public async Task HelpPrintsUsageAndChangesNothing()
    {
        var root = Path.Combine(Path.GetTempPath(), "lastro-help-" + Guid.NewGuid().ToString("N"));
        var dir = Path.Combine(root, ".lastro");
        await Cli.Cli.RunAsync(["init", "--dir", dir]);
        var before = Tree(root);
        foreach (var flag in new[] { "--help", "-h" })
        {
            var (code, all) = await Cli.Cli.RunAsync([flag, "--dir", dir]);
            Assert.Equal(0, code);
            Assert.Equal("help", all["status"]!.GetValue<string>());
            Assert.Equal(Cli.Cli.Usage, all["usage"]!.GetValue<string>());
            Assert.Contains("--help, -h", Cli.Cli.Usage);
            Assert.Null(all["command"]);
            foreach (var argv in new[] { new[] { "apply", flag, "P-1" }, [flag, "apply", "P-1"], ["apply", "P-1", flag] })
            {
                var (c, r) = await Cli.Cli.RunAsync([.. argv, "--dir", dir]);
                Assert.Equal(0, c);
                Assert.Equal("apply", r["command"]!.GetValue<string>());
                var usage = r["usage"]!.GetValue<string>();
                Assert.Single(usage.Split('\n'), l => l.Length > 2 && l.StartsWith("  ", StringComparison.Ordinal) && char.IsAsciiLetterLower(l[2]));
                Assert.Contains("--dir <path>", usage);
            }
            var (_, derive) = await Cli.Cli.RunAsync(["derive", flag, "--dir", dir]);
            Assert.Equal(3, derive["usage"]!.GetValue<string>().Split('\n').Count(l => l.StartsWith("  derive ", StringComparison.Ordinal)));
            var (bad, unknown) = await Cli.Cli.RunAsync(["frobnicate", flag, "--dir", dir]);
            Assert.Equal(2, bad);
            Assert.Contains("unknown command frobnicate", unknown["error"]!.GetValue<string>());
        }
        Assert.Equal(before, Tree(root));
        var missing = Path.Combine(root, "missing");
        Assert.Equal(0, (await Cli.Cli.RunAsync(["apply", "--help", "--dir", missing])).Code);
        Assert.False(Directory.Exists(missing));
        File.WriteAllText(Path.Combine(dir, "intents.json"), "{}");
        Assert.Equal(0, (await Cli.Cli.RunAsync(["status", "--help", "--dir", dir])).Code);
    }
}
