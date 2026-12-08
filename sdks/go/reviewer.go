package lastro

// Who reviews: the name that records each approval, amendment, rejection and answer (P-014). A port of the TS SDK's
// reviewer.ts. The GitHub CLI is a required dependency of Lastro, so the reviewer is the GitHub account signed in to
// it on this machine (the active github.com account in `gh auth status`): its login is the name, and its avatar on
// GitHub the picture. Without one, the reviewer is git's user.name, and the picture is the name's initials (drawn by
// the review app). LASTRO_REVIEWER, when set, overrides both, only for tests and CI. No email address and no token
// is ever asked for, shown or recorded. An agent's name is not skipped here: the review server refuses every action
// under it.

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"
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

// ReviewerContext is what FindReviewer looks at. Zero values read this machine.
type ReviewerContext struct {
	// Getenv reads an environment variable and whether it is set; os.LookupEnv by default.
	Getenv func(string) (string, bool)
	// GithubLogin returns the GitHub CLI's active github.com login, "" when none; GHLogin by default.
	GithubLogin func() string
	// GitName returns git's user.name; `git config user.name` by default.
	GitName func() string
}

// IsAgentName tells whether a name belongs to an agent.
func IsAgentName(name string) bool { return AgentNames.MatchString(strings.TrimSpace(name)) }

// GithubAvatar is the avatar of a GitHub login: GitHub serves it at github.com/<login>.png.
func GithubAvatar(login string) string { return "https://github.com/" + url.PathEscape(login) + ".png" }

var githubLoginPattern = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`)
var githubLoginText = regexp.MustCompile(`Logged in to github\.com (?:account|as) ([A-Za-z0-9-]+)`)

// runOutput runs a command and returns its standard output, even when it exits with an error
// (`gh auth status` exits 1 when a token fails to validate, but still prints the account).
func runOutput(name string, args ...string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, name, args...).Output()
	var exit *exec.ExitError
	if err != nil && !errors.As(err, &exit) {
		return ""
	}
	return string(out)
}

// GHLogin is the GitHub CLI's active github.com account, from `gh auth status --json hosts` (no token is asked for:
// without --show-token the JSON carries none). Older GitHub CLIs without --json print "account <login>".
func GHLogin() string {
	var status struct {
		Hosts map[string][]struct {
			Login  string `json:"login"`
			Active bool   `json:"active"`
		} `json:"hosts"`
	}
	if json.Unmarshal([]byte(runOutput("gh", "auth", "status", "--hostname", "github.com", "--json", "hosts")), &status) == nil {
		accounts := status.Hosts["github.com"]
		login := ""
		for _, a := range accounts {
			if a.Active {
				login = a.Login
				break
			}
		}
		if login == "" && len(accounts) > 0 {
			login = accounts[0].Login
		}
		if githubLoginPattern.MatchString(login) {
			return login
		}
	}
	m := githubLoginText.FindStringSubmatch(runOutput("gh", "auth", "status", "--hostname", "github.com"))
	if m != nil && githubLoginPattern.MatchString(m[1]) {
		return m[1]
	}
	return ""
}

func gitUserName() string { return strings.TrimSpace(runOutput("git", "config", "user.name")) }

// FindReviewer is the reviewer Lastro would use on this machine, its picture, and where the name came from.
func FindReviewer(ctx ReviewerContext) FoundReviewer {
	getenv := ctx.Getenv
	if getenv == nil {
		getenv = os.LookupEnv
	}
	if v, _ := getenv("LASTRO_REVIEWER"); strings.TrimSpace(v) != "" {
		return FoundReviewer{strings.TrimSpace(v), "", "env"}
	}
	githubLogin := ctx.GithubLogin
	if githubLogin == nil {
		githubLogin = GHLogin
	}
	if login := strings.TrimSpace(githubLogin()); login != "" {
		return FoundReviewer{login, GithubAvatar(login), "github"}
	}
	gitName := ctx.GitName
	if gitName == nil {
		gitName = gitUserName
	}
	// A name is never an email address: an identity that holds one is not shown.
	if name := strings.TrimSpace(gitName()); name != "" && !strings.Contains(name, "@") {
		return FoundReviewer{name, "", "git"}
	}
	return FoundReviewer{"", "", "none"}
}
