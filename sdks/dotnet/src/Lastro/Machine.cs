using System.Text.Json.Nodes;

namespace Lastro;

// State-machine proofs: a port of the TS SDK's machine.ts (breadth-first exploration, random walks, statecharts).
//
// A machine model has shared state variables, per-actor (local) variables, an initial state and events with finite
// inputs. Actors are copies of the same process: their events interleave in every possible order. The code under
// proof is a step function from a state and an event, raised by an actor, to the next state (null when the event is
// not enabled there). Exploration is breadth first in one canonical order (actors ascending, events by name, inputs in
// domain order), so the shortest counterexample is always the same one. The exploration and its verdicts are the engine's
// (crates/lastro-core/src/machine.rs); this file asks it, and draws the statechart.

/// <summary>A state machine: shared and per-actor variables, their initial values and the events.</summary>
public sealed class MachineModel
{
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "machine";
    public Dictionary<string, Domain> State { get; set; } = new(StringComparer.Ordinal);
    public Dictionary<string, Domain>? Local { get; set; }
    public int? Actors { get; set; }
    public Env Initial { get; set; } = new();
    public Dictionary<string, Dictionary<string, Domain>> Events { get; set; } = new(StringComparer.Ordinal);
    /// <summary>Kept as written: the TS SDK proves large spaces from them by SMT.</summary>
    public JsonNode? Transitions { get; set; }
}

/// <summary>An invariant (<c>Holds</c>), a step clause (<c>Requires</c>, <c>Ensures</c>) or a reachability condition.</summary>
public sealed class MachineClause
{
    public string Id { get; set; } = "";
    /// <summary><c>invariant</c>, <c>step</c> or <c>reach</c>.</summary>
    public string Kind { get; set; } = "invariant";
    public string? Description { get; set; }
    public Expr? Holds { get; set; }
    public Expr? Requires { get; set; }
    public Expr? Ensures { get; set; }
    public Expr? Condition { get; set; }
    /// <summary>The clause's proof in Lean 4, when there are too many states to explore.</summary>
    public string? Lean { get; set; }
}

/// <summary>The code under proof: null when the event is not enabled in that state.</summary>
public delegate Task<Env?> MachineStep(Env input);

/// <summary>One event raised by one actor.</summary>
public sealed class MachineEvent
{
    public int Actor { get; set; }
    public string Event { get; set; } = "";
    public Env Input { get; set; } = new();
}

public sealed class MachineClauseResult
{
    public string ClauseId { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Verdict { get; set; } = "not-run";
    public string Evidence { get; set; } = "none";
    /// <summary><c>bfs</c>, <c>z3</c>, <c>cvc5</c>, <c>lean</c>, <c>random-walk</c> or <c>conflict</c>.</summary>
    public string Method { get; set; } = "bfs";
    public int Checked { get; set; }
    public List<MachineEvent>? Path { get; set; }
    public Env? State { get; set; }
    public double? FailureRateUpperBound95 { get; set; }
    public string? Note { get; set; }
    public List<Tried>? Tried { get; set; }
}

public sealed class MachineReport
{
    /// <summary>What decided every verdict: its name and version.</summary>
    public string Engine { get; set; } = "";
    public string Model { get; set; } = "";
    public string Method { get; set; } = "bfs";
    public int States { get; set; }
    public int Transitions { get; set; }
    public bool Complete { get; set; }
    public List<MachineClauseResult> Clauses { get; set; } = [];
    public List<string> Errors { get; set; } = [];
    /// <summary>Why the code cannot run on this machine: nothing was explored.</summary>
    public string? Setup { get; set; }
}

/// <summary>One step the code was asked about: the step input and the next state it returned (null: not enabled).</summary>
public sealed class StepRow
{
    public Env Input { get; set; } = new();
    public Env? Output { get; set; }
}

public sealed class StatechartState
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public bool Initial { get; set; }
    public bool Forbidden { get; set; }
}

public sealed class StatechartTransition
{
    public string From { get; set; } = "";
    public string To { get; set; } = "";
    public string Event { get; set; } = "";
    public bool OnPath { get; set; }
}

/// <summary>The shared state (<c>shared</c>) or one actor's own variables (<c>actor &lt;k&gt;</c>).</summary>
public sealed class StatechartRegion
{
    public string Name { get; set; } = "";
    public List<StatechartState> States { get; set; } = [];
    public List<StatechartTransition> Transitions { get; set; } = [];
}

public sealed class Statechart
{
    public string Model { get; set; } = "";
    public List<StatechartRegion> Regions { get; set; } = [];
}

public static class Machines
{
    /// <summary>A clause's expressions, validated against the machine.</summary>
    public static List<string> ClauseProblems(MachineModel m, MachineClause c) =>
        EngineProcess.Call<List<string>>("machineClauseProblems", m, c);

    /// <summary>The machine clause a machine proof checks, named by the proof's id.</summary>
    public static MachineClause ClauseOf(ProofEntry pr) =>
        EngineProcess.Call<MachineClause>("machineClauseOf", pr);

    /// <summary>What is wrong with a model: infinite domains, no events, an initial value out of its domain.</summary>
    public static List<string> Problems(MachineModel m) =>
        EngineProcess.Call<List<string>>("machineProblems", m);

    /// <summary>Explores a machine against its clauses with the code's step function.</summary>
    public static Task<MachineReport> ExploreAsync(MachineModel m, MachineStep step, IReadOnlyList<MachineClause> clauses, int limit = 100_000, long seed = 42, int walks = 200, int depth = 50) =>
        EngineProcess.RunAsync<MachineReport>("machine", new { machine = m, clauses, options = new { limit, seed, walks, depth } }, async x => (await step(x).ConfigureAwait(false))!);

    /// <summary>A step function that answers from a recorded step table.</summary>
    public static MachineStep TableStep(IEnumerable<StepRow> rows)
    {
        static string Key(Env e) => LastroJson.Serialize(new SortedDictionary<string, Value>(e, StringComparer.Ordinal));
        var table = new Dictionary<string, Env?>(StringComparer.Ordinal);
        foreach (var r in rows) table[Key(r.Input)] = r.Output;
        return input => Task.FromResult(table.TryGetValue(Key(input), out var output) ? output : throw new InvalidOperationException($"no row for input {input}"));
    }

    /// <summary>The machine as the user sees it: forbidden states marked, the counterexample path's edges flagged.</summary>
    public static async Task<Statechart> StatechartAsync(MachineModel m, MachineStep step, IReadOnlyList<MachineClause>? clauses = null, IReadOnlyList<MachineEvent>? path = null)
    {
        var r = await EngineProcess.RunAsync<JsonObject>("chart", new { machine = m, clauses = clauses ?? [], path = path ?? [] }, async x => (await step(x).ConfigureAwait(false))!).ConfigureAwait(false);
        return LastroJson.FromNode<Statechart>(r["chart"]);
    }

    /// <summary>The statechart in Mermaid (stateDiagram-v2), one concurrent region per actor; forbidden states styled.</summary>
    public static string Mermaid(Statechart c) =>
        EngineProcess.Call<string>("mermaidStatechart", c);
}
