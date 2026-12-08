package lastro

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func reviewerCtx(login, name string, env map[string]string) ReviewerContext {
	return ReviewerContext{
		Getenv:      func(k string) (string, bool) { v, ok := env[k]; return v, ok },
		GithubLogin: func() string { return login },
		GitName:     func() string { return name },
	}
}

func TestReviewerIsTheGitHubAccountElseGitUserName(t *testing.T) {
	cases := []struct {
		login, name string
		env         map[string]string
		want        FoundReviewer
	}{
		{"iurykrieger", "Iury K", nil, FoundReviewer{"iurykrieger", "https://github.com/iurykrieger.png", "github"}},
		{"", "Iury K", nil, FoundReviewer{"Iury K", "", "git"}},
		{"iurykrieger", "Iury K", map[string]string{"LASTRO_REVIEWER": "ana"}, FoundReviewer{"ana", "", "env"}},
		// Set but empty, LASTRO_REVIEWER overrides nothing.
		{"iurykrieger", "Iury K", map[string]string{"LASTRO_REVIEWER": " "}, FoundReviewer{"iurykrieger", GithubAvatar("iurykrieger"), "github"}},
		{"", "", nil, FoundReviewer{"", "", "none"}},
		// An email address is never the reviewer.
		{"", "iury@example.com", nil, FoundReviewer{"", "", "none"}},
		// An agent's name is found as it is: the review server refuses every action under it.
		{"", "claude", nil, FoundReviewer{"claude", "", "git"}},
	}
	for _, c := range cases {
		if got := FindReviewer(reviewerCtx(c.login, c.name, c.env)); got != c.want {
			t.Errorf("FindReviewer(%q, %q, %v) = %+v, want %+v", c.login, c.name, c.env, got, c.want)
		}
	}
}

// fakeGh puts a `gh` first on PATH that runs the given shell script body.
func fakeGh(t *testing.T, body string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the fake gh is a shell script")
	}
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "gh"), []byte("#!/bin/sh\n"+body), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
}

func TestGHLoginReadsTheActiveAccountWithoutAToken(t *testing.T) {
	fakeGh(t, `for a in "$@"; do [ "$a" = "--show-token" ] && { echo ghp_SECRET; exit 0; }; done
for a in "$@"; do [ "$a" = "--json" ] && { echo '{"hosts":{"github.com":[{"login":"other","active":false},{"login":"iurykrieger","active":true}]}}'; exit 1; }; done
exit 1
`)
	if got := GHLogin(); got != "iurykrieger" {
		t.Fatalf("GHLogin() = %q", got)
	}
}

func TestGHLoginFallsBackToTheTextOfOlderCLIs(t *testing.T) {
	fakeGh(t, `for a in "$@"; do [ "$a" = "--json" ] && { echo "unknown flag: --json" >&2; exit 1; }; done
printf 'github.com\n  ✓ Logged in to github.com account iurykrieger (keyring)\n'
`)
	if got := GHLogin(); got != "iurykrieger" {
		t.Fatalf("GHLogin() = %q", got)
	}
}

func TestGHLoginGivesNothingWhenNoOneIsSignedIn(t *testing.T) {
	fakeGh(t, `echo "You are not logged into any GitHub hosts. To log in, run: gh auth login" >&2; exit 1
`)
	if got := GHLogin(); got != "" {
		t.Fatalf("GHLogin() = %q", got)
	}
}
