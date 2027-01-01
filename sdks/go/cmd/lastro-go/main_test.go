package main

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

// The shipping example of the docs: prose, model, and the answers an agent writes to the two handoffs.
var example = filepath.Join("..", "..", "..", "..", "apps", "docs", "examples", "shipping")

func copyFile(t *testing.T, from, to string) {
	t.Helper()
	b, err := os.ReadFile(from)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(to, b, 0o644); err != nil {
		t.Fatal(err)
	}
}

// program is this command, built once.
var program = sync.OnceValue(func() string {
	to := filepath.Join(must(os.MkdirTemp("", "lastro-go")), "lastro-go.exe")
	if out, err := exec.Command("go", "build", "-o", to, ".").CombinedOutput(); err != nil {
		panic(string(out))
	}
	return to
})

func goCLI(t *testing.T, ws []string, argv ...string) (int, map[string]any) {
	t.Helper()
	cmd := exec.Command(program(), append(argv, ws...)...)
	cmd.Stderr = os.Stderr
	raw, err := cmd.Output()
	var ended *exec.ExitError
	if err != nil && !errors.As(err, &ended) {
		t.Fatal(err)
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("%v: %s", err, raw)
	}
	return cmd.ProcessState.ExitCode(), out
}

func ids(v any) []string {
	out := []string{}
	for _, x := range v.([]any) {
		switch y := x.(type) {
		case string:
			out = append(out, y)
		case map[string]any:
			// An intent by its id, a proof by its slug, a failure by its proof.
			if y["change"] != nil {
				out = append(out, y["id"].(string))
			} else if slug, ok := y["slug"].(string); ok {
				out = append(out, slug)
			} else {
				out = append(out, y["proof"].(string))
			}
		}
	}
	return out
}

func TestGoCLIAlone(t *testing.T) {
	dir := t.TempDir()
	ws := []string{"--dir", filepath.Join(dir, ".lastro"), "--llm", "handoff"}
	if code, body := goCLI(t, ws, "init", "--model", filepath.Join(example, "model.json"), "--approvals", "2"); code != 0 || body["review"].(map[string]any)["approvals"] != 2.0 {
		t.Fatal(body)
	}
	if code, body := goCLI(t, ws, "plan", "x.md"); code != 2 || !strings.Contains(body["error"].(string), "was replaced") {
		t.Fatal(body)
	}
	code, body := goCLI(t, ws, "propose", filepath.Join(example, "prose.md"), "--as", "ana")
	if code != 3 || body["step"] != "extract" {
		t.Fatalf("propose: %d %v", code, body)
	}
	copyFile(t, filepath.Join(example, "answers", "propose.json"), body["answer"].(string))
	code, body = goCLI(t, ws, "propose", filepath.Join(example, "prose.md"), "--as", "ana")
	if code != 1 || body["proposal"].(map[string]any)["slug"] != "shipping-fee" {
		t.Fatalf("proposed, review pending: %v", body)
	}
	if got := ids(body["intents"]); !reflect.DeepEqual(got, []string{"shipping-fee.I1", "shipping-fee.I2", "shipping-fee.I3", "shipping-fee.I4"}) {
		t.Fatal(got)
	}
	if _, body := goCLI(t, ws, "derive", "shipping-fee"); body["status"] != "review-pending" {
		t.Fatal(body)
	}
	goCLI(t, ws, "review", "shipping-fee", "--as", "ana", "answer", "D1", "1")
	goCLI(t, ws, "review", "shipping-fee", "--as", "ana", "comment", "I3", "Is 15 the final fee?")
	if _, body := goCLI(t, ws, "review", "shipping-fee", "--as", "bruno", "resolve", "T1"); body["status"] != nil {
		t.Fatalf("only the opener or the submitter resolves: %v", body)
	}
	goCLI(t, ws, "review", "shipping-fee", "--as", "ana", "reply", "T1", "Yes.")
	goCLI(t, ws, "review", "shipping-fee", "--as", "ana", "resolve", "T1")
	goCLI(t, ws, "review", "shipping-fee", "--as", "ana", "approve-all")
	code, body = goCLI(t, ws, "status", "shipping-fee")
	if code != 1 || !strings.Contains(strings.Join(ids(body["pending"]), ";"), "shipping-fee.I1 needs 1 more approval(s)") {
		t.Fatalf("a policy of two approvals: %v", body["pending"])
	}
	if _, body := goCLI(t, ws, "review", "shipping-fee", "--as", "bruno", "approve-all"); body["proposal"].(map[string]any)["approved"] != true {
		t.Fatal(body)
	}
	code, body = goCLI(t, ws, "derive", "shipping-fee")
	if code != 3 || body["step"] != "derive" {
		t.Fatal(body)
	}
	copyFile(t, filepath.Join(example, "answers", "proofs.json"), body["answer"].(string))
	if code, body := goCLI(t, ws, "derive", "shipping-fee"); code != 0 || len(ids(body["proofs"])) != 4 {
		t.Fatal(body)
	}

	code, body = goCLI(t, ws, "prove", "shipping-fee", "testdata/subjects", "--export", "Buggy")
	if code != 1 || !reflect.DeepEqual(ids(body["failures"]), []string{"free-from-100"}) || !strings.Contains(body["feedback"].(string), `counterexample: {"member":false,"subtotal":100} returned {"fee":15}`) {
		t.Fatal(body)
	}
	if code, _ := goCLI(t, ws, "apply", "shipping-fee"); code != 1 {
		t.Fatal("apply refuses a failed run")
	}
	if code, body := goCLI(t, ws, "prove", "shipping-fee", "testdata/subjects", "--export", "Shipping"); code != 0 || body["feedback"] != "Every proof passes." {
		t.Fatal(body)
	}
	runs := strings.Split(strings.TrimSpace(string(must(os.ReadFile(filepath.Join(dir, ".lastro", "proposals", "shipping-fee.runs.jsonl"))))), "\n")
	if len(runs) != 2 || !strings.HasPrefix(runs[1], `{"run":2,"at":"`) {
		t.Fatalf("one line per run: %v", runs)
	}
	code, body = goCLI(t, ws, "apply", "shipping-fee")
	if code != 0 || !reflect.DeepEqual(ids(body["written"]), []string{"charge-shipping"}) {
		t.Fatal(body)
	}
	var u lastro.Feature
	must(0, readJSON(filepath.Join(dir, "docs", "features", "charge-shipping", "charge-shipping.json"), &u))
	if len(u.Proofs) != 0 || !reflect.DeepEqual(u.History, []string{"shipping-fee"}) {
		t.Fatal(u)
	}
	// Each proof has its own file in its feature's proofs/ folder, which names the feature.
	files, _ := filepath.Glob(filepath.Join(dir, "docs", "features", "charge-shipping", "proofs", "*.json"))
	if len(files) != 4 {
		t.Fatal(files)
	}
	var stored map[string]any
	must(0, readJSON(files[0], &stored))
	if _, ok := stored["feature"]; ok {
		t.Fatal(stored)
	}
	if code, body := goCLI(t, ws, "regress", "testdata/subjects", "--export", "Buggy"); code != 1 || !reflect.DeepEqual(ids(body["regressions"]), []string{"free-from-100"}) {
		t.Fatal(body)
	}
	if code, body := goCLI(t, ws, "status"); code != 0 || body["proofs"] != 4.0 {
		t.Fatal(body)
	}
}

// What the engine's Go runner does with an answer that is no output.
func TestGoFunctionsThatDoNotAnswer(t *testing.T) {
	dir := t.TempDir()
	ws := []string{"--dir", filepath.Join(dir, ".lastro"), "--llm", "handoff"}
	goCLI(t, ws, "init", "--model", filepath.Join(example, "model.json"), "--approvals", "1")
	for _, step := range []struct{ command, answer string }{{"propose", "propose.json"}, {"derive", "proofs.json"}} {
		arg := "shipping-fee"
		if step.command == "propose" {
			arg = filepath.Join(example, "prose.md")
		}
		_, body := goCLI(t, ws, step.command, arg, "--as", "ana")
		copyFile(t, filepath.Join(example, "answers", step.answer), body["answer"].(string))
		goCLI(t, ws, step.command, arg, "--as", "ana")
		if step.command == "propose" {
			goCLI(t, ws, "review", "shipping-fee", "--as", "bia", "answer", "D1", "1")
			goCLI(t, ws, "review", "shipping-fee", "--as", "bia", "approve-all")
		}
	}
	for export, want := range map[string]string{"Panics": "boom", "Offline": "setup: no database here", "Nothing": "has no function export \"Nothing\""} {
		if code, body := goCLI(t, ws, "prove", "shipping-fee", "testdata/subjects", "--export", export); code == 0 || !strings.Contains(string(must(json.Marshal(body))), strings.ReplaceAll(want, "\"", "\\\"")) {
			t.Errorf("%s: exit %d, %v", export, code, body)
		}
	}
}

func readJSON(path string, into any) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, into)
}
