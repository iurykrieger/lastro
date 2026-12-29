namespace Lastro;

/// <summary>
/// The receipt: what was proved, what was trusted, what is only evidenced, and where proof stops.
/// Markdown meant for a pull request. Same text as the TypeScript SDK's <c>renderReceipt</c>.
/// </summary>
public static class Receipt
{
    public static string Render(VerificationReport report, ProofPlan? plan = null) =>
        EngineProcess.Call<string>("renderReceipt", report, plan);
}
