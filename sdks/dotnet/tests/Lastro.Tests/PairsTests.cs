using Xunit;

namespace Lastro.Tests;

public class PairsTests
{
    [Fact]
    public async Task The_code_runs_once_per_input()
    {
        var runs = 0;
        var table = new InputTable(input =>
        {
            Interlocked.Increment(ref runs);
            if (input["x"].AsNumber == 1) throw new InvalidOperationException("boom");
            return Task.FromResult(Env.From(new Dictionary<string, object?> { ["y"] = input["x"].AsNumber }));
        });
        Env X(double x) => Env.From(new Dictionary<string, object?> { ["x"] = x });
        await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => Task.Run(async () =>
        {
            Assert.Equal(2, (await table.RunAsync(X(2)))["y"].AsNumber);
            Assert.Equal("boom", (await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(X(1)))).Message);
        })));
        Assert.Equal(2, runs);
        table.Add(X(3), X(9));
        Assert.Equal(9, (await table.RunAsync(X(3)))["x"].AsNumber);
        Assert.Equal(2, runs);
        Assert.Null(table.Peek(X(1)));
    }
}
