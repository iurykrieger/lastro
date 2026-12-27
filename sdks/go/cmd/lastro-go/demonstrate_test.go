package main

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// copyTree copies a workspace folder, so that both CLIs start from the same bytes.
func copyTree(t *testing.T, from, to string) {
	t.Helper()
	err := filepath.Walk(from, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(from, path)
		if info.IsDir() {
			return os.MkdirAll(filepath.Join(to, rel), 0o755)
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(to, rel), b, 0o644)
	})
	if err != nil {
		t.Fatal(err)
	}
}

// `demonstrate` must behave as the TS CLI's: the same handoff requests (same ids, so the same prompts), the same
// answers accepted or refused with the same problems, and the same files written under .lastro/.
func TestDemonstrateMatchesTheTSCLI(t *testing.T) {
	cli := must(filepath.Abs(filepath.Join("..", "..", "..", "typescript", "dist", "src", "cli.js")))
	if _, err := os.Stat(cli); err != nil {
		t.Skip("TS SDK not built: run `npm run build -w lastro`")
	}
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node not found")
	}
	root := t.TempDir()
	base := filepath.Join(root, "base", ".lastro")
	bws := []string{"--dir", base, "--llm", "handoff"}
	goCLI(t, bws, "init", "--model", filepath.Join(example, "model.json"))
	_, body := goCLI(t, bws, "propose", filepath.Join(example, "prose.md"), "--as", "ana")
	copyFile(t, filepath.Join(example, "answers", "propose.json"), body["answer"].(string))
	if code, body := goCLI(t, bws, "propose", filepath.Join(example, "prose.md"), "--as", "ana"); code != 1 {
		t.Fatalf("propose: %d %v", code, body)
	}
	tsDir, goDir := filepath.Join(root, "ts", ".lastro"), filepath.Join(root, "go", ".lastro")
	// The whole project: .lastro.yaml and docs/ sit next to .lastro/.
	copyTree(t, filepath.Dir(base), filepath.Dir(tsDir))
	copyTree(t, filepath.Dir(base), filepath.Dir(goDir))

	// norm replaces each workspace's own path, so the two bodies compare.
	norm := func(b []byte, dir string) map[string]any {
		t.Helper()
		b = bytes.ReplaceAll(b, []byte(strings.ReplaceAll(dir, `\`, `\\`)), []byte("<dir>"))
		var out map[string]any
		if err := json.Unmarshal(b, &out); err != nil {
			t.Fatalf("%v: %s", err, b)
		}
		return out
	}
	both := func(argv ...string) (int, map[string]any) {
		t.Helper()
		cmd := exec.Command("node", append([]string{cli}, append(argv, "--dir", tsDir)...)...)
		cmd.Stderr = os.Stderr
		out, err := cmd.Output()
		tsCode := 0
		if ee, ok := err.(*exec.ExitError); ok {
			tsCode = ee.ExitCode()
		} else if err != nil {
			t.Fatal(err)
		}
		goCode, goBody := run(context.Background(), append(argv, "--dir", goDir))
		tsB, goB := norm(out, tsDir), norm([]byte(lastro.StringifyIndent(goBody)), goDir)
		if tsCode != goCode || !reflect.DeepEqual(tsB, goB) {
			t.Fatalf("%v differs:\nTS %d %s\nGo %d %s", argv, tsCode, must(json.Marshal(tsB)), goCode, must(json.Marshal(goB)))
		}
		for _, f := range []string{filepath.Join("proposals", "P-shipping-fee.demonstrations.json"), filepath.Join("demonstrations", "setup.json")} {
			a, _ := os.ReadFile(filepath.Join(tsDir, f))
			b, _ := os.ReadFile(filepath.Join(goDir, f))
			if !bytes.Equal(a, b) {
				t.Fatalf("%v: %s differs:\nTS %s\nGo %s", argv, f, a, b)
			}
		}
		if goCode == 3 {
			var ts, g map[string]any
			must(0, readJSON(strings.Replace(goB["request"].(string), "<dir>", tsDir, 1), &ts))
			must(0, readJSON(strings.Replace(goB["request"].(string), "<dir>", goDir, 1), &g))
			delete(ts, "instructions")
			delete(g, "instructions")
			if !reflect.DeepEqual(ts, g) {
				t.Fatalf("%v: the requests differ", argv)
			}
		}
		return goCode, goB
	}
	// Answers keep the schema's key order, as an agent writes them: the TS CLI keeps an answer's own key order.
	answer := func(body map[string]any, demos []any, tools ...any) {
		t.Helper()
		for _, dir := range []string{tsDir, goDir} {
			v := obj{{"demonstrations", demos}, {"tools", append([]any{}, tools...)}}
			if err := os.WriteFile(strings.Replace(body["answer"].(string), "<dir>", dir, 1), []byte(lastro.StringifyIndent(v)), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	tool := func(id, name, status, note string) obj {
		return obj{{"id", id}, {"name", name}, {"status", status}, {"note", note}}
	}
	demo := func(intent, kind, status string, files ...string) obj {
		rows := []any{}
		if status == "built" && len(files) == 0 {
			rows = append(rows, obj{{"input", "subtotal 100"}, {"before", "15"}, {"after", "0"}, {"changed", true}})
		}
		missing := "a running app"
		if status == "built" {
			missing = ""
		}
		return obj{
			{"intent", intent}, {"feature", "F-charge-shipping"}, {"kind", kind}, {"title", "Fee by subtotal"}, {"status", status},
			{"before", []string{}}, {"after", append([]string{}, files...)}, {"rows", rows}, {"tools", []string{"code"}},
			{"steps", []any{obj{{"step", "read the fee rule"}, {"ok", status == "built"}, {"missing", missing}}}},
		}
	}

	code, body := both("demonstrate", "P-shipping-fee")
	if code != 3 || body["step"] != "demonstrate" {
		t.Fatalf("demonstrate: %d %v", code, body)
	}
	answer(body, []any{
		demo("I-01", "examples", "built"), demo("P-shipping-fee.I-02", "screenshot", "built", `.lastro\demonstrations\P-shipping-fee\i-02.png`), demo("P-shipping-fee.I-03", "recording", "failed"), demo("P-shipping-fee.I-04", "examples", "built"),
	}, tool("playwright", "Playwright", "missing", "not installed"), tool("Code", "Reading the code", "ready", ""), tool("code", "Reading the code", "ready", ""), tool("a_b", "x", "unknown", ""), tool("a-b", "x", "unknown", ""))
	if code, body = both("demonstrate", "P-shipping-fee"); code != 1 || body["status"] != "needs-setup" {
		t.Fatalf("a failed demonstration needs setup: %d %v", code, body)
	}
	// The demonstrations file sits next to the proposal, and is not read as one.
	if code, body = both("status"); len(body["proposals"].([]any)) != 1 {
		t.Fatalf("status lists only the proposal: %d %v", code, body)
	}
	if _, body = both("status", "P-shipping-fee"); body["proposal"].(map[string]any)["id"] != "P-shipping-fee" {
		t.Fatalf("status P-shipping-fee: %v", body)
	}
	both("demonstrate", "P-shipping-fee", "--skip", "I-03")

	_, ask := both("demonstrate", "P-shipping-fee", "--intents", "I-03")
	answer(ask, []any{
		demo("P-shipping-fee.I-03", "screenshot", "built", "docs/fee.png"), demo("I-09", "screenshot", "failed", ".lastro/demonstrations/P-shipping-fee/../x.png"), demo("I-03", "movie", "done"),
	})
	if code, body = both("demonstrate", "P-shipping-fee", "--intents", "I-03"); code != 2 || !strings.Contains(body["error"].(string), "is not under") {
		t.Fatalf("refused: %d %v", code, body)
	}
	answer(ask, []any{demo("P-shipping-fee.I-03", "recording", "built", ".lastro/demonstrations/P-shipping-fee/fee.png")})
	if code, body = both("demonstrate", "P-shipping-fee", "--intents", "I-03"); code != 0 {
		t.Fatalf("built: %d %v", code, body)
	}

	// Every intent has one: now the feature's global demonstration.
	code, body = both("demonstrate", "P-shipping-fee")
	if code != 3 {
		t.Fatalf("global: %d %v", code, body)
	}
	global := demo("", "flowchart", "built", ".lastro/demonstrations/P-shipping-fee/flow.mmd")
	answer(body, []any{global})
	if code, body = both("demonstrate", "P-shipping-fee"); code != 0 || body["status"] != "demonstrated" {
		t.Fatalf("demonstrated: %d %v", code, body)
	}

	// Trying an intent again marks the global stale; the next round builds it again; --setup always asks.
	_, body = both("demonstrate", "P-shipping-fee", "--intents", "I-01")
	answer(body, []any{demo("P-shipping-fee.I-01", "examples", "built")})
	_, body = both("demonstrate", "P-shipping-fee", "--intents", "I-01")
	if !strings.Contains(string(must(json.Marshal(body["demonstrations"]))), `"stale":true`) {
		t.Fatalf("the global is stale: %v", body)
	}
	// The same request as before: the agent's earlier answer is read again, and the global is fresh.
	if _, body = both("demonstrate", "P-shipping-fee"); strings.Contains(string(must(json.Marshal(body["demonstrations"]))), "stale") {
		t.Fatalf("the global is built again: %v", body)
	}
	_, body = both("demonstrate", "P-shipping-fee", "--setup")
	answer(body, []any{}, tool("playwright", "Playwright", "ready", "npx playwright"))
	if code, body = both("demonstrate", "P-shipping-fee", "--setup"); code != 0 {
		t.Fatalf("setup: %d %v", code, body)
	}
}
