package lastro

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const reviewerSecret = "sk-ant-oat01-SECRET"

// fakeHome writes files (relative path → JSON value or raw string) into a new home folder.
func fakeHome(t *testing.T, files map[string]any) string {
	t.Helper()
	dir := t.TempDir()
	for rel, body := range files {
		p := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		b, ok := body.(string)
		if !ok {
			j, _ := json.Marshal(body)
			b = string(j)
		}
		if err := os.WriteFile(p, []byte(b), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func fakeJWT(claims map[string]any) string {
	j, _ := json.Marshal(claims)
	return "e30." + base64.RawURLEncoding.EncodeToString(j) + ".c2ln"
}

func claudeRecord(account map[string]any) map[string]any {
	account["accountUuid"] = "a"
	return map[string]any{".claude.json": map[string]any{"oauthAccount": account, "primaryApiKey": reviewerSecret}}
}

func codexRecord(claims map[string]any) map[string]any {
	return map[string]any{".codex/auth.json": map[string]any{"OPENAI_API_KEY": reviewerSecret, "tokens": map[string]any{"id_token": fakeJWT(claims), "access_token": reviewerSecret}}}
}

func merge(ms ...map[string]any) map[string]any {
	out := map[string]any{}
	for _, m := range ms {
		for k, v := range m {
			out[k] = v
		}
	}
	return out
}

func reviewerIn(home string, env map[string]string, email string) FoundReviewer {
	return FindReviewer(ReviewerContext{
		Getenv:   func(k string) (string, bool) { v, ok := env[k]; return v, ok },
		Home:     home,
		Platform: "linux",
		GitEmail: func() string { return email },
	})
}

func TestReviewerOrder(t *testing.T) {
	both := fakeHome(t, merge(claudeRecord(map[string]any{"displayName": "Iury"}), codexRecord(map[string]any{"name": "Iury K"})))
	cases := []struct {
		home  string
		env   map[string]string
		email string
		want  FoundReviewer
	}{
		{both, map[string]string{"LASTRO_REVIEWER": "Ana"}, "iury-k@example.com", FoundReviewer{"Ana", "env"}},
		{both, map[string]string{"LASTRO_REVIEWER": ""}, "iury-k@example.com", FoundReviewer{"", "env"}},
		{both, nil, "iury-k@example.com", FoundReviewer{"Iury", "claude"}},
		{fakeHome(t, codexRecord(map[string]any{"name": "Iury K"})), nil, "iury-k@example.com", FoundReviewer{"Iury K", "codex"}},
		{fakeHome(t, nil), nil, "iury-k@example.com", FoundReviewer{"iury-k", "git"}},
		{fakeHome(t, nil), nil, "", FoundReviewer{"", "none"}},
		{fakeHome(t, claudeRecord(map[string]any{"emailAddress": "iury.k@example.com"})), nil, "", FoundReviewer{"iury.k", "claude"}},
		{fakeHome(t, codexRecord(map[string]any{"email": "iury@example.com"})), nil, "", FoundReviewer{"iury", "codex"}},
		{fakeHome(t, merge(claudeRecord(map[string]any{"displayName": "Claude"}), codexRecord(map[string]any{"name": "codex"}))), map[string]string{"LASTRO_REVIEWER": "agent"}, "iury@example.com", FoundReviewer{"iury", "git"}},
		{fakeHome(t, map[string]any{".claude.json": "{not json", ".codex/auth.json": map[string]any{"tokens": map[string]any{"id_token": "nope"}}}), nil, "ana@example.com", FoundReviewer{"ana", "git"}},
		{fakeHome(t, map[string]any{".config/Claude/config.json": map[string]any{"oauthAccount": map[string]any{"displayName": "Desktop"}}}), nil, "", FoundReviewer{"Desktop", "claude"}},
	}
	for i, c := range cases {
		if got := reviewerIn(c.home, c.env, c.email); got != c.want {
			t.Errorf("case %d: got %+v, want %+v", i, got, c.want)
		}
	}
}

func TestReviewerNeverLeaks(t *testing.T) {
	for _, h := range []string{
		fakeHome(t, claudeRecord(map[string]any{"displayName": "iury@example.com", "emailAddress": "iury@example.com", "organizationName": "Acme"})),
		fakeHome(t, codexRecord(map[string]any{"name": "iury@example.com", "email": "iury@example.com"})),
	} {
		out, _ := json.Marshal(reviewerIn(h, nil, ""))
		for _, leak := range []string{reviewerSecret, "Acme", "example.com", "@"} {
			if strings.Contains(string(out), leak) {
				t.Errorf("%s leaks %q", out, leak)
			}
		}
	}
}
