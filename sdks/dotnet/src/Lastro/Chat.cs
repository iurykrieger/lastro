namespace Lastro;

/// <summary>Where the proposal's document was published.</summary>
public sealed class PublishedDocument
{
    public string Url { get; set; } = "";
}

/// <summary>One review action a reviewer gave in the chat, with their exact phrase. Outside the reviewed core.</summary>
public sealed class ChatAnswer
{
    public string By { get; set; } = "";
    public string Action { get; set; } = "";
    public List<string> On { get; set; } = [];
    public string Phrase { get; set; } = "";
    public string At { get; set; } = "";
}

/// <summary>
/// A review given in the chat (P-review-from-the-chat). A phrase counts only when it cites what the action is about, or
/// when it says it approves everything. Nothing here proves who wrote the phrase. The words and the rules are the
/// TypeScript SDK's (chat.ts).
/// </summary>
public static class Chat
{
    /// <summary>Whether the phrase says, with no reservation and naming no id, that it approves everything.</summary>
    public static bool ApprovesEverything(string phrase) =>
        EngineProcess.Call<bool>("approvesEverything", phrase);

    /// <summary>Whether the phrase cites this item of the proposal, by its id or by its whole name (two words or more).</summary>
    public static bool Cites(Proposal p, string phrase, string id) =>
        EngineProcess.Call<bool>("citesItem", p, phrase, id);

    /// <summary>
    /// The proposal, just reviewed with <paramref name="action"/>, with the phrase that asked for it. The targets are the
    /// action's arguments naming what it reviews (approve: every intent; the others: the first one). A phrase that does
    /// not cite them is refused.
    /// </summary>
    public static Proposal Record(Proposal p, string by, string action, IEnumerable<string> targets, string phrase, string at) =>
        EngineProcess.Call<Proposal>("recordChatAnswer", p, new { by, action, targets, phrase, at });
}
