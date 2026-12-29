package lastro_test

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// The engine reads what this SDK's types write: a file of the framework that goes through them loses nothing.
func TestTypesKeepEverythingTheFilesHold(t *testing.T) {
	read := func(path string, into any) {
		t.Helper()
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(raw, into); err != nil {
			t.Fatalf("%s: %v", path, err)
		}
		// A proof's file leaves the feature to its folder.
		if got, want := strings.Replace(canonOf(t, into), `"feature":"",`, "", 1), canon(t, json.RawMessage(raw)); got != want {
			t.Errorf("%s:\n in  %s\n out %s", path, want, got)
		}
	}
	n := 0
	err := filepath.WalkDir(filepath.Join("..", "..", "docs"), func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".json") {
			return err
		}
		switch at := filepath.ToSlash(path); {
		case strings.Contains(at, "/proofs/"):
			read(path, &lastro.ProofEntry{})
		case strings.Contains(at, "/models/"):
			var kind struct{ Kind string }
			raw, _ := os.ReadFile(path)
			_ = json.Unmarshal(raw, &kind)
			if kind.Kind == "machine" {
				read(path, &lastro.MachineModel{})
			} else {
				read(path, &lastro.Model{})
			}
		default:
			return nil
		}
		n++
		return nil
	})
	if err != nil || n == 0 {
		t.Fatal(n, err)
	}
	m := `{"name":"m","inputs":{"xs":{"type":"list","items":{"type":"decimal","min":0,"max":1,"places":1},"max":2}},"outputs":{"ok":{"type":"bool"}},"defines":{"ok":{"forall":"x","in":{"var":"in.xs"},"body":{"op":"ge","args":[{"var":"x"},{"const":0}]}}}}`
	var model lastro.Model
	if err := json.Unmarshal([]byte(m), &model); err != nil {
		t.Fatal(err)
	}
	if got := text(model); got != m {
		t.Errorf("model:\n in  %s\n out %s", m, got)
	}
	a := lastro.Exists("x", lastro.In("xs"), lastro.Eq(lastro.Mod(lastro.V("x"), 2), lastro.Length("ab")))
	if errs := lastro.ValidateExpr(a, model, nil, "e"); len(errs) != 0 {
		t.Error(errs)
	}
	if ok, err := lastro.Holds(a, lastro.EvalContext{Input: lastro.Env{"xs": []any{0.0, 2.0}}}); err != nil || ok {
		t.Errorf("held: %v %v", ok, err)
	}
}

// A comment's type, the wording it was made on and what the agent's answer changed survive the types.
func TestThreadsKeepTheirTypeAndChanges(t *testing.T) {
	in := `{"id":"T1","on":"P-x.I-01","by":"ana","comments":[{"by":"ana","text":"?"},{"by":"claude","text":"Done.","change":[{"before":"over 100","after":"over 150"}]}],"resolved":false,"type":"change","wording":["Orders over 100 ship free."]}`
	var thread lastro.Thread
	if err := json.Unmarshal([]byte(in), &thread); err != nil {
		t.Fatal(err)
	}
	if got := text(thread); got != in {
		t.Errorf("in  %s\nout %s", in, got)
	}
}
