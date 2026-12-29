using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>What driving one proof showed.</summary>
public sealed record DrivenOutcome(string Verdict, bool Passed, ProofCounterexample? Counterexample = null, string? Note = null);

/// <summary>Runs driven scenarios and properties; <see cref="Drivers"/> is the one Lastro brings.</summary>
public interface IDriveRunner
{
    Task<DrivenOutcome> RunAsync(ProofEntry proof);
}

/// <summary>Runs driven scenarios and properties through the application's surfaces: the engine starts the drivers, acts and compares.</summary>
/// <param name="config"><c>drivers</c> in .lastro.yaml.</param>
/// <param name="dir">The workspace (.lastro/); commands run in the folder above it.</param>
public sealed class Drivers(JsonObject? config, string dir) : IDriveRunner
{
    public Task<DrivenOutcome> RunAsync(ProofEntry proof) => Task.Run(() => EngineProcess.Call<DrivenOutcome>("drive", proof, config ?? [], dir));
}
