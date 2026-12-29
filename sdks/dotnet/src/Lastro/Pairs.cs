using System.Collections.Concurrent;

namespace Lastro;

/// <summary>The proofs of one model on one subject: what runs together, over one table of inputs and outputs.</summary>
public sealed record ProofPair(string Model, string Subject, List<ProofEntry> Proofs);

/// <summary>What running a pair gave. <paramref name="ReusedFrom"/> is when the run it was reused from happened (ISO 8601); null when the pair ran now.</summary>
public sealed record PairResult(List<ProofOutcome> Outcomes, bool? EnginesAgree = null, string? ReusedFrom = null);

/// <summary>Keeps the results of the pairs that passed and gives them back while nothing they depend on changed.</summary>
public interface IPairReuse
{
    /// <summary>The pair's kept result, or null. Called for every pair before any code runs.</summary>
    PairResult? Find(ProofPair pair);

    /// <summary>Takes what ran.</summary>
    void Keep(IReadOnlyList<(ProofPair Pair, PairResult Result)> ran);
}

/// <summary>
/// Runs a subject once per distinct input: a later call gets the same answer, or the same exception. Several pairs can
/// use it at the same time; the subject under it is then called by several at once too.
/// </summary>
public sealed class InputTable(Subject subject)
{
    private readonly ConcurrentDictionary<string, Lazy<Task<Env>>> _rows = new(StringComparer.Ordinal);

    private static string Key(Env input) => JsJson.Canonical(LastroJson.ToNode(input));

    /// <summary>The <see cref="Subject"/>.</summary>
    public async Task<Env> RunAsync(Env input)
    {
        var row = _rows.GetOrAdd(Key(input), _ => new Lazy<Task<Env>>(async () => await subject(input.Copy()).ConfigureAwait(false)));
        // As without the table, an answer that is null reaches the engine as it came.
        return await row.Value.ConfigureAwait(false) is { } output ? output.Copy() : null!;
    }

    /// <summary>Puts an answer kept from an earlier run in the table, so the code does not run for it.</summary>
    public void Add(Env input, Env output) => _rows.TryAdd(Key(input), new Lazy<Task<Env>>(Task.FromResult(output)));

    /// <summary>The answer already in the table for an input, when the code gave one.</summary>
    public Env? Peek(Env input) => _rows.TryGetValue(Key(input), out var row) && row.IsValueCreated && row.Value.IsCompletedSuccessfully ? row.Value.Result?.Copy() : null;
}

/// <summary>A result a run took from an earlier one, with the date of that run.</summary>
public sealed record Reused(string Proof, string At);

public static partial class Proposals
{
    private static RunOptions WithTables(RunOptions o) =>
        o with { Subjects = o.Subjects.ToDictionary(kv => kv.Key, kv => (Subject)new InputTable(kv.Value).RunAsync, StringComparer.Ordinal) };

    /// <summary>Runs every pair: the kept ones from <see cref="RunOptions.Reuse"/>, <see cref="RunOptions.Jobs"/> others at a time, and the exclusive ones alone.</summary>
    private static async Task<PairResult[]> RunPairsAsync(IReadOnlyList<ProofPair> pairs, RunOptions o, Func<ProofPair, Task<PairResult>> run)
    {
        var results = new PairResult[pairs.Count];
        List<int> shared = [], alone = [];
        for (var i = 0; i < pairs.Count; i++)
        {
            if (o.Reuse?.Find(pairs[i]) is { } kept) results[i] = kept;
            else (o.Exclusive?.Contains(pairs[i].Subject) == true ? alone : shared).Add(i);
        }
        await Parallel.ForEachAsync(shared, new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, o.Jobs) },
            async (i, _) => results[i] = await run(pairs[i]).ConfigureAwait(false)).ConfigureAwait(false);
        foreach (var i in alone) results[i] = await run(pairs[i]).ConfigureAwait(false);
        o.Reuse?.Keep([.. shared.Concat(alone).Select(i => (pairs[i], results[i]))]);
        return results;
    }

    /// <summary>The results a run reused from earlier runs.</summary>
    public static List<Reused> ReusedOf(IEnumerable<ProofOutcome> outcomes) =>
        outcomes.Where(x => x.ReusedFrom is not null).Select(x => new Reused(x.Proof, x.ReusedFrom!)).ToList();
}
