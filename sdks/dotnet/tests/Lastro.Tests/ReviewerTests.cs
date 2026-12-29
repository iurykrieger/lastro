using Xunit;

namespace Lastro.Tests;

/// <summary>Who reviews: LASTRO_REVIEWER over the GitHub account and git's name (the engine's own tests cover those), and never an agent.</summary>
public class ReviewerTests
{
    [Fact]
    public void TellsAnAgentsNameFromAPersons()
    {
        Assert.True(Reviewer.IsAgentName("Claude"));
        Assert.Matches(Reviewer.AgentNames, "bot");
        Assert.False(Reviewer.IsAgentName("ana"));
        Assert.Contains(Reviewer.Find().Source, new[] { "env", "github", "git", "none" });
    }
}
