using System.Text.Json.Nodes;

namespace Lastro;

/// <summary>A proof checked in a test of the application did not pass. The message has the counterexample, or why it did not run.</summary>
public sealed class ProofException(string message, IReadOnlyList<ProofOutcome> outcomes) : Exception(message)
{
    public IReadOnlyList<ProofOutcome> Outcomes { get; } = outcomes;
}

public static partial class Proposals
{
    private sealed record Asked(List<RoleProof> Proofs, Dictionary<string, Model> Models, Dictionary<string, MachineModel> Machines, JsonObject? Drivers, string Dir);

    /// <summary>
    /// Checks a proof (<c>P-&lt;slug&gt;.F-&lt;feature&gt;</c>), or every proof of a feature (<c>F-&lt;slug&gt;</c>), against
    /// <paramref name="code"/>, in a test of any framework. Throws a <see cref="ProofException"/> unless each one is proved or
    /// evidenced. No file of the workspace changes. <paramref name="dir"/> is the
    /// workspace (<c>.lastro</c>); without it, the one of the nearest folder above with a <c>.lastro.yaml</c>.
    /// </summary>
    public static async Task<List<ProofOutcome>> CheckProofAsync(string id, Subject code, VerifyOptions? opts = null, string? dir = null)
    {
        var asked = EngineProcess.Call<Asked>("proofsAsked", id, dir ?? "");
        var subjects = asked.Proofs.Select(x => x.Proof.Subject).Distinct().ToDictionary(s => s, _ => code);
        var outcomes = await RunProofsAsync([.. asked.Proofs.Select(x => (x.Proof, x.Role))], new RunOptions(subjects, asked.Models, opts, asked.Machines, new Drivers(asked.Drivers, asked.Dir))).ConfigureAwait(false);
        var failure = EngineProcess.Call<string>("proofFailure", outcomes);
        return failure is "" ? outcomes : throw new ProofException(failure, outcomes);
    }
}
