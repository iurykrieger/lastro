package lastro

// Who reviews: the name that records each approval, amendment, rejection and answer. A port of the TS SDK's
// reviewer.ts: the first source that gives a person's name wins, among LASTRO_REVIEWER (set but empty, every
// reviewer types their name), the Claude account signed in on this machine (Claude Code's .claude.json, else the
// Claude desktop app's record), the Codex account signed in on this machine (Codex's auth.json), and the part
// before the @ of git's user.email. Only the name and email are taken from a record, never a token; nothing goes
// over the network; the full email is never returned; an agent's name is skipped wherever it comes from.

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

// AgentNames matches the names an agent would use. Intents are reviewed by people.
var AgentNames = regexp.MustCompile(`(?i)^(claude|codex|agent|assistant|ai|bot)$`)

// FoundReviewer is the reviewer's name ("" when the reviewer must type it) and where it came from:
// "env", "claude", "codex", "git" or "none".
type FoundReviewer struct {
	Reviewer string `json:"reviewer"`
	Source   string `json:"source"`
}

// ReviewerContext is what FindReviewer looks at. Zero values read this machine (tests pass a fake home).
type ReviewerContext struct {
	// Getenv reads an environment variable and whether it is set; os.LookupEnv by default.
	Getenv   func(string) (string, bool)
	Home     string
	Platform string // runtime.GOOS values: "windows", "darwin", "linux"
	// GitEmail returns git's user.email; `git config user.email` by default.
	GitEmail func() string
}

// IsAgentName tells whether a name belongs to an agent.
func IsAgentName(name string) bool { return AgentNames.MatchString(strings.TrimSpace(name)) }

// EmailName is the part of an email address before the @, or "" when it is not an email address.
func EmailName(email string) string {
	at := strings.Index(email, "@")
	if at <= 0 {
		return ""
	}
	return strings.TrimSpace(email[:at])
}

func personName(name, email any) string {
	n, _ := name.(string)
	e, _ := email.(string)
	for _, c := range []string{strings.TrimSpace(n), EmailName(e)} {
		if c == "" || strings.Contains(c, "@") {
			continue
		}
		if IsAgentName(c) {
			return ""
		}
		return c
	}
	return ""
}

func readObject(path string) map[string]any {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var v map[string]any
	if json.Unmarshal(b, &v) != nil {
		return nil
	}
	return v
}

func objectOf(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

// ClaudeAccountFiles lists Claude Code's account record, then the Claude desktop app's, in the order they are read.
func ClaudeAccountFiles(home string, getenv func(string) (string, bool), platform string) []string {
	env := func(k string) string { v, _ := getenv(k); return v }
	var files []string
	if d := env("CLAUDE_CONFIG_DIR"); d != "" {
		files = append(files, filepath.Join(d, ".claude.json"))
	}
	files = append(files, filepath.Join(home, ".claude.json"), filepath.Join(home, ".claude", ".claude.json"))
	var desktop string
	switch platform {
	case "windows":
		appData := env("APPDATA")
		if appData == "" {
			appData = filepath.Join(home, "AppData", "Roaming")
		}
		desktop = filepath.Join(appData, "Claude")
	case "darwin":
		desktop = filepath.Join(home, "Library", "Application Support", "Claude")
	default:
		cfg := env("XDG_CONFIG_HOME")
		if cfg == "" {
			cfg = filepath.Join(home, ".config")
		}
		desktop = filepath.Join(cfg, "Claude")
	}
	return append(files, filepath.Join(desktop, ".claude.json"), filepath.Join(desktop, "config.json"))
}

// ClaudeAccountName is the signed-in Claude account's name, from the oauthAccount of the first record that has one.
func ClaudeAccountName(files []string) string {
	for _, f := range files {
		account := objectOf(readObject(f)["oauthAccount"])
		if len(account) == 0 {
			continue
		}
		return personName(account["displayName"], account["emailAddress"])
	}
	return ""
}

// CodexAccountName is the signed-in Codex account's name: the name and email claims of the identity statement
// (tokens.id_token) Codex keeps from sign-in, and nothing else of the file.
func CodexAccountName(file string) string {
	idToken, _ := objectOf(readObject(file)["tokens"])["id_token"].(string)
	parts := strings.Split(idToken, ".")
	if len(parts) < 2 || parts[1] == "" {
		return ""
	}
	payload := strings.NewReplacer("+", "-", "/", "_").Replace(strings.TrimRight(parts[1], "="))
	raw, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil {
		return ""
	}
	var claims map[string]any
	if json.Unmarshal(raw, &claims) != nil {
		return ""
	}
	return personName(claims["name"], claims["email"])
}

func gitUserEmail() string {
	out, err := exec.Command("git", "config", "user.email").Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

// FindReviewer is the reviewer Lastro would use on this machine, and where the name came from.
func FindReviewer(ctx ReviewerContext) FoundReviewer {
	getenv := ctx.Getenv
	if getenv == nil {
		getenv = os.LookupEnv
	}
	home := ctx.Home
	if home == "" {
		home, _ = os.UserHomeDir()
	}
	platform := ctx.Platform
	if platform == "" {
		platform = runtime.GOOS
	}
	if v, ok := getenv("LASTRO_REVIEWER"); ok && !IsAgentName(v) {
		return FoundReviewer{strings.TrimSpace(v), "env"}
	}
	if n := ClaudeAccountName(ClaudeAccountFiles(home, getenv, platform)); n != "" {
		return FoundReviewer{n, "claude"}
	}
	codexHome, _ := getenv("CODEX_HOME")
	if codexHome == "" {
		codexHome = filepath.Join(home, ".codex")
	}
	if n := CodexAccountName(filepath.Join(codexHome, "auth.json")); n != "" {
		return FoundReviewer{n, "codex"}
	}
	gitEmail := ctx.GitEmail
	if gitEmail == nil {
		gitEmail = gitUserEmail
	}
	if n := personName("", gitEmail()); n != "" {
		return FoundReviewer{n, "git"}
	}
	return FoundReviewer{"", "none"}
}
