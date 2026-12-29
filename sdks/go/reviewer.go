package lastro

import (
	"regexp"
)

// AgentNames matches the names an agent would use. Intents are reviewed by people.
var AgentNames = regexp.MustCompile(`(?i)^(claude|codex|agent|assistant|ai|bot)$`)

// FoundReviewer is the reviewer's name ("" when none was found), its picture (the GitHub avatar's address, or ""
// for the name's initials) and where the name came from: "env", "github", "git" or "none".
type FoundReviewer struct {
	Reviewer string `json:"reviewer"`
	Avatar   string `json:"avatar"`
	Source   string `json:"source"`
}

// IsAgentName tells whether a name belongs to an agent.
func IsAgentName(name string) bool {
	return rust[bool]("isAgentName", name)
}
