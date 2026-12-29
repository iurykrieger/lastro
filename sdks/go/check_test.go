package lastro_test

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

func appCode(kind string) lastro.Subject {
	return func(in lastro.Env) (lastro.Env, error) {
		if kind == "setup" {
			return nil, &lastro.SetupError{Msg: "no database"}
		}
		y := 2 * in["x"].(float64)
		if kind == "bug" && in["x"] == 3.0 {
			y++
		}
		return lastro.Env{"y": y}, nil
	}
}

// The same checks as the TS SDK's app-test.test.ts, on the same workspace.
func TestCheckProofInAnAppTest(t *testing.T) {
	raw, err := os.ReadFile("../typescript/test/app-test.fixture.json")
	if err != nil {
		t.Skip("the TypeScript SDK is not here")
	}
	var fixture struct {
		Files  map[string]string
		Checks []struct{ Asks, Result, ID, Code string }
	}
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	for f, text := range fixture.Files {
		p := filepath.Join(root, f)
		if err := errors.Join(os.MkdirAll(filepath.Dir(p), 0o755), os.WriteFile(p, []byte(text), 0o644)); err != nil {
			t.Fatal(err)
		}
	}
	state := func() string {
		var out strings.Builder
		_ = filepath.WalkDir(root, func(p string, d fs.DirEntry, _ error) error {
			raw, _ := os.ReadFile(p)
			out.WriteString(p + string(raw))
			return nil
		})
		return out.String()
	}
	before, dir, ctx := state(), filepath.Join(root, ".lastro"), context.Background()
	seen := []map[string]any{}
	for _, c := range fixture.Checks {
		why := ""
		if _, err := lastro.CheckProof(ctx, c.ID, appCode(c.Code), dir, lastro.VerifyOptions{}); err != nil {
			why = err.Error()
		}
		passes := why == ""
		seen = append(seen, map[string]any{"asks": c.Asks, "result": c.Result, "passes": passes, "counterexample": strings.Contains(why, `counterexample: for {"x":3} the code returned {"y":7}`), "reason": !passes, "filesChanged": state() != before})
		if passes != (c.Asks != "unknown" && slices.Contains([]string{"proved", "evidenced"}, c.Result)) {
			t.Errorf("%s %s: %s", c.ID, c.Code, why)
		}
	}
	if out := os.Getenv("LASTRO_OBSERVE"); out != "" {
		raw, _ := json.Marshal(seen)
		if err := os.WriteFile(out, raw, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	r, err := lastro.CheckProof(ctx, "P-twice.F-wide", appCode("right"), dir, lastro.VerifyOptions{Cases: []lastro.Env{{"x": 1}, {"x": 2}}, OnlyCases: true})
	if err != nil || !strings.Contains(r[0].Note, "checked only on the 2 test cases given") {
		t.Fatal(r, err)
	}
	var failed *lastro.ProofError
	if _, err := lastro.CheckProof(ctx, "F-double", appCode("setup"), dir, lastro.VerifyOptions{}); !errors.As(err, &failed) || failed.Outcomes[0].Verdict != "not-run" {
		t.Fatal(err)
	}
}
