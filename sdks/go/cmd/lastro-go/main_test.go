package main

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"regexp"
	"runtime"
	"strings"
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

func write(t *testing.T, path string, v any) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, must(json.Marshal(v)), 0o644); err != nil {
		t.Fatal(err)
	}
}

func goCLI(t *testing.T, ws []string, argv ...string) (int, map[string]any) {
	t.Helper()
	code, body := run(context.Background(), append(argv, ws...))
	var out map[string]any
	if err := json.Unmarshal([]byte(lastro.StringifyIndent(body)), &out); err != nil {
		t.Fatal(err)
	}
	return code, out
}

// shipping is the decision core; buggy charges an order of exactly 100.
func shipping(buggy bool) lastro.Subject {
	return func(in lastro.Env) (lastro.Env, error) {
		sub, member := in["subtotal"].(float64), in["member"].(bool)
		free := sub >= 100
		if buggy {
			free = sub > 100
		}
		if member || free {
			return lastro.Env{"fee": 0.0}, nil
		}
		return lastro.Env{"fee": 15.0}, nil
	}
}

func tables(t *testing.T, dir string) (good, bad string) {
	var model lastro.Model
	must(0, readJSON(filepath.Join(example, "model.json"), &model))
	good, bad = filepath.Join(dir, "good.json"), filepath.Join(dir, "bad.json")
	write(t, good, must(lastro.Tabulate(model, shipping(false), 0)))
	write(t, bad, must(lastro.Tabulate(model, shipping(true), 0)))
	return good, bad
}

func ids(v any) []string {
	out := []string{}
	for _, x := range v.([]any) {
		switch y := x.(type) {
		case string:
			out = append(out, y)
		case map[string]any:
			if id, ok := y["id"].(string); ok {
				out = append(out, id)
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
	if code != 1 || body["proposal"].(map[string]any)["id"] != "P-shipping-fee" {
		t.Fatalf("proposed, review pending: %v", body)
	}
	if got := ids(body["intents"]); !reflect.DeepEqual(got, []string{"P-shipping-fee.I-01", "P-shipping-fee.I-02", "P-shipping-fee.I-03", "P-shipping-fee.I-04"}) {
		t.Fatal(got)
	}
	if _, body := goCLI(t, ws, "derive", "P-shipping-fee"); body["status"] != "review-pending" {
		t.Fatal(body)
	}
	goCLI(t, ws, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1")
	goCLI(t, ws, "review", "P-shipping-fee", "--as", "ana", "comment", "I-03", "Is 15 the final fee?")
	if _, body := goCLI(t, ws, "review", "P-shipping-fee", "--as", "bruno", "resolve", "T1"); body["status"] != nil {
		t.Fatalf("only the opener or the submitter resolves: %v", body)
	}
	goCLI(t, ws, "review", "P-shipping-fee", "--as", "ana", "reply", "T1", "Yes.")
	goCLI(t, ws, "review", "P-shipping-fee", "--as", "ana", "resolve", "T1")
	goCLI(t, ws, "review", "P-shipping-fee", "--as", "ana", "approve-all")
	code, body = goCLI(t, ws, "status", "P-shipping-fee")
	if code != 1 || !strings.Contains(strings.Join(ids(body["pending"]), ";"), "P-shipping-fee.I-01 needs 1 more approval(s)") {
		t.Fatalf("a policy of two approvals: %v", body["pending"])
	}
	if _, body := goCLI(t, ws, "review", "shipping-fee", "--as", "bruno", "approve-all"); body["proposal"].(map[string]any)["approved"] != true {
		t.Fatal(body)
	}
	code, body = goCLI(t, ws, "derive", "P-shipping-fee")
	if code != 3 || body["step"] != "derive" {
		t.Fatal(body)
	}
	copyFile(t, filepath.Join(example, "answers", "proofs.json"), body["answer"].(string))
	if code, body := goCLI(t, ws, "derive", "P-shipping-fee"); code != 0 || len(ids(body["proofs"])) != 4 {
		t.Fatal(body)
	}

	good, bad := tables(t, dir)
	code, body = goCLI(t, ws, "prove", "P-shipping-fee", "--table", bad)
	if code != 1 || !reflect.DeepEqual(ids(body["failures"]), []string{"P-free-from-100.F-charge-shipping"}) || !strings.Contains(body["feedback"].(string), `counterexample: {"member":false,"subtotal":100} returned {"fee":15}`) {
		t.Fatal(body)
	}
	if code, _ := goCLI(t, ws, "apply", "P-shipping-fee"); code != 1 {
		t.Fatal("apply refuses a failed run")
	}
	if code, body := goCLI(t, ws, "prove", "P-shipping-fee", "--table", good); code != 0 || body["feedback"] != "Every proof passes." {
		t.Fatal(body)
	}
	runs := strings.Split(strings.TrimSpace(string(must(os.ReadFile(filepath.Join(dir, ".lastro", "proposals", "P-shipping-fee.runs.jsonl"))))), "\n")
	if len(runs) != 2 || !strings.HasPrefix(runs[1], `{"run":2,"at":"`) {
		t.Fatalf("one line per run: %v", runs)
	}
	code, body = goCLI(t, ws, "apply", "P-shipping-fee")
	if code != 0 || !reflect.DeepEqual(ids(body["written"]), []string{"F-charge-shipping"}) {
		t.Fatal(body)
	}
	var u lastro.Feature
	must(0, readJSON(filepath.Join(dir, "docs", "features", "charge-shipping", "F-charge-shipping.json"), &u))
	if len(u.Proofs) != 0 || !reflect.DeepEqual(u.History, []string{"P-shipping-fee"}) {
		t.Fatal(u)
	}
	// Each proof has its own file in its feature's proofs/ folder, which names the feature.
	files, _ := filepath.Glob(filepath.Join(dir, "docs", "features", "charge-shipping", "proofs", "P-*.F-charge-shipping.json"))
	if len(files) != 4 {
		t.Fatal(files)
	}
	var stored map[string]any
	must(0, readJSON(files[0], &stored))
	if _, ok := stored["feature"]; ok {
		t.Fatal(stored)
	}
	if code, body := goCLI(t, ws, "regress", "--table", bad); code != 1 || !reflect.DeepEqual(ids(body["regressions"]), []string{"P-free-from-100.F-charge-shipping"}) {
		t.Fatal(body)
	}
	if code, body := goCLI(t, ws, "status"); code != 0 || body["proofs"] != 4.0 {
		t.Fatal(body)
	}
}

func TestOldWorkspacesAreRefused(t *testing.T) {
	dir := t.TempDir()
	ws := []string{"--dir", dir}
	write(t, filepath.Join(dir, "intents.json"), map[string]any{})
	if code, body := goCLI(t, ws, "status"); code != 2 || !strings.Contains(body["error"].(string), "old workspace format") {
		t.Fatal(body)
	}
}

// TestSharedWorkspaceWithTheTSCLI runs one .lastro/ workspace through both CLIs: they ask the same
// handoff questions, print the same summaries, compute the same hashes and write the same receipts.
func TestSharedWorkspaceWithTheTSCLI(t *testing.T) {
	cli := must(filepath.Abs(filepath.Join("..", "..", "..", "typescript", "dist", "src", "cli.js")))
	if _, err := os.Stat(cli); err != nil {
		t.Skip("TS SDK not built: run `npm run build -w lastro`")
	}
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node not found")
	}
	dir := t.TempDir()
	lastroDir := filepath.Join(dir, ".lastro")
	ws := []string{"--dir", lastroDir, "--llm", "handoff"}
	ts := func(argv ...string) (int, map[string]any) {
		t.Helper()
		cmd := exec.Command("node", append([]string{cli}, append(argv, ws...)...)...)
		cmd.Dir = dir
		cmd.Stderr = os.Stderr
		out, err := cmd.Output()
		code := 0
		if ee, ok := err.(*exec.ExitError); ok {
			code = ee.ExitCode()
		} else if err != nil {
			t.Fatal(err)
		}
		var body map[string]any
		if err := json.Unmarshal(out, &body); err != nil {
			t.Fatalf("%v: %s", err, out)
		}
		return code, body
	}
	same := func(what string, a, b map[string]any) {
		t.Helper()
		if !reflect.DeepEqual(a, b) {
			t.Fatalf("%s differs:\nTS %s\nGo %s", what, must(json.Marshal(a)), must(json.Marshal(b)))
		}
	}
	for _, f := range []string{"model.json", "prose.md", "shipping.mjs", "shipping-buggy.mjs"} {
		copyFile(t, filepath.Join(example, f), filepath.Join(dir, f))
	}
	// The same JS implementation as a JSON-lines program, for the Go CLI.
	subject := func(module string) string {
		path := filepath.Join(dir, "lines-"+module)
		os.WriteFile(path, []byte(`import decide from "./`+module+`";
import { createInterface } from "node:readline";
for await (const line of createInterface({ input: process.stdin })) process.stdout.write(JSON.stringify(decide(JSON.parse(line))) + "\n");
`), 0o644)
		return "node " + filepath.ToSlash(path) // a command line: backslashes would be read as escapes
	}

	if code, body := ts("init", "--model", filepath.Join(dir, "model.json"), "--subject", "./shipping.mjs"); code != 0 {
		t.Fatal(body)
	}
	_, goInit := goCLI(t, ws, "init", "--model", filepath.Join(dir, "model.json"))
	_, tsInit := ts("init", "--model", filepath.Join(dir, "model.json"))
	same("init", tsInit, goInit)

	// Both CLIs ask the very same extract question.
	code, tsBody := ts("propose", filepath.Join(dir, "prose.md"), "--as", "ana")
	if code != 3 {
		t.Fatal(tsBody)
	}
	_, goBody := goCLI(t, ws, "propose", filepath.Join(dir, "prose.md"), "--as", "ana")
	same("the propose handoff", tsBody, goBody)
	copyFile(t, filepath.Join(example, "answers", "propose.json"), tsBody["answer"].(string))
	if code, _ := ts("propose", filepath.Join(dir, "prose.md"), "--as", "ana"); code != 1 {
		t.Fatal("TS propose")
	}
	_, a := ts("status", "P-shipping-fee")
	_, b := goCLI(t, ws, "status", "P-shipping-fee")
	same("status of a TS proposal", a, b)
	_, a = ts("map", "P-shipping-fee")
	_, b = goCLI(t, ws, "map", "P-shipping-fee")
	same("the feature map", a, b)

	// P-iterate-on-drafts-and-amend-until-merged: a draft and its linked pull requests read the same in both CLIs.
	os.WriteFile(filepath.Join(dir, "idea.md"), []byte("# Gift wrapping\n\nMaybe it is free for members.\n"), 0o644)
	_, a = ts("draft", filepath.Join(dir, "idea.md"), "--as", "ana")
	_, b = goCLI(t, ws, "draft", filepath.Join(dir, "idea.md"), "--as", "ana")
	a["status"], b["status"] = "", ""
	same("draft", a, b)
	_, a = ts("link", "P-gift-wrapping", "https://example.com/pr/1", "https://example.com/pr/2")
	_, b = goCLI(t, ws, "link", "P-gift-wrapping", "https://example.com/pr/1", "--state", "merged")
	_, a = ts("status", "P-gift-wrapping")
	_, b = goCLI(t, ws, "status", "P-gift-wrapping")
	same("status of a draft with pull requests", a, b)
	if code, _ := goCLI(t, ws, "review", "P-gift-wrapping", "--as", "ana", "approve-all"); code != 2 {
		t.Fatal("Go reviewed a draft")
	}

	// Go reviews what the TS CLI proposed; the TS CLI sees the approval as valid (same hash).
	goCLI(t, ws, "review", "P-shipping-fee", "--as", "ana", "answer", "D1", "1")
	if _, body := goCLI(t, ws, "review", "P-shipping-fee", "--as", "ana", "approve-all"); body["proposal"].(map[string]any)["approved"] != true {
		t.Fatal(body)
	}
	_, a = ts("status", "P-shipping-fee")
	_, b = goCLI(t, ws, "status", "P-shipping-fee")
	same("status of a Go-approved proposal", a, b)
	if a["proposal"].(map[string]any)["status"] != "approved" {
		t.Fatalf("the TS CLI recomputes the Go hash: %v", a["proposal"])
	}

	// P-011: re-extracting a reviewed proposal asks the same question in both CLIs, with the reviewed intents in it.
	edited := filepath.Join(dir, "prose-edited.md")
	os.WriteFile(edited, append(must(os.ReadFile(filepath.Join(dir, "prose.md"))), []byte("\nThe fee is shown before payment.\n")...), 0o644)
	code, tsBody = ts("propose", edited, "--proposal", "P-shipping-fee", "--as", "ana")
	if code != 3 {
		t.Fatal(tsBody)
	}
	_, goBody = goCLI(t, ws, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana")
	same("the re-extraction handoff", tsBody, goBody)
	if req := string(must(os.ReadFile(tsBody["request"].(string)))); !strings.Contains(req, "<reviewed-intents>") {
		t.Fatal("the re-extraction request lists the reviewed intents")
	}
	if req := string(must(os.ReadFile(tsBody["request"].(string)))); !strings.Contains(req, "<models>") {
		t.Fatal("the extraction request names the models views may use (P-009)")
	}
	// The same intents come back: every review carries over and the proposal stays approved, in both CLIs.
	copyFile(t, filepath.Join(example, "answers", "propose.json"), tsBody["answer"].(string))
	// The document published for it (lastro share --at) stays its document through a re-extraction in either CLI.
	if code, body := ts("share", "P-shipping-fee", "--at", "https://docs.example.test/d/1"); code != 0 {
		t.Fatal(body)
	}
	if code, body := ts("propose", edited, "--proposal", "P-shipping-fee", "--as", "ana"); code != 0 || body["proposal"].(map[string]any)["approved"] != true {
		t.Fatal("a re-extraction that carries every review stays approved (TS)", body)
	}
	if code, body := goCLI(t, ws, "propose", edited, "--proposal", "P-shipping-fee", "--as", "ana"); code != 0 || body["proposal"].(map[string]any)["approved"] != true {
		t.Fatal("a re-extraction that carries every review stays approved (Go)", body)
	}
	_, a = ts("status", "P-shipping-fee")
	_, b = goCLI(t, ws, "status", "P-shipping-fee")
	same("status after a re-extraction that carried every review", a, b)
	if raw, err := os.ReadFile(filepath.Join(dir, ".lastro", "proposals", "P-shipping-fee.json")); err != nil || !strings.Contains(string(raw), "https://docs.example.test/d/1") {
		t.Fatal("the re-extraction lost the published document", err)
	}

	// Both ask the same derive question; the TS CLI derives, the Go CLI proves.
	_, tsBody = ts("derive", "P-shipping-fee")
	_, goBody = goCLI(t, ws, "derive", "P-shipping-fee")
	same("the derive handoff", tsBody, goBody)
	copyFile(t, filepath.Join(example, "answers", "proofs.json"), tsBody["answer"].(string))
	if code, body := ts("derive", "P-shipping-fee"); code != 0 {
		t.Fatal(body)
	}
	receipt := filepath.Join(lastroDir, "proposals", "P-shipping-fee.receipt.md")
	read := func() string { return string(must(os.ReadFile(receipt))) }
	rust := lastro.FindRustProver() != nil
	_, tsBody = ts("prove", "P-shipping-fee", "./shipping-buggy.mjs")
	tsReceipt := read()
	code, goBody = goCLI(t, ws, "prove", "P-shipping-fee", "--cmd", subject("shipping-buggy.mjs"))
	if code != 1 {
		t.Fatal(goBody)
	}
	engines := regexp.MustCompile(` Engines agree: \w+\.`)
	if rust {
		same("prove (failing)", tsBody, goBody)
		if engines.ReplaceAllString(tsReceipt, "") != engines.ReplaceAllString(read(), "") {
			t.Fatalf("receipts differ:\nTS\n%s\nGo\n%s", tsReceipt, read())
		}
	}
	// Both took the same after snapshots: same files, same SHA-256.
	if !strings.Contains(read(), "## Snapshots") || !strings.Contains(read(), "after examples `docs/P-shipping-fee/") {
		t.Fatalf("the Go receipt has no after snapshots:\n%s", read())
	}
	_, a = ts("feedback", "P-shipping-fee")
	_, b = goCLI(t, ws, "feedback", "P-shipping-fee")
	same("feedback", a, b)

	// prove --stream: the same events (progress and crosscheck aside: they depend on the subject and the provers found).
	tsOut, _ := exec.Command("node", append([]string{cli, "prove", "P-shipping-fee", filepath.Join(dir, "shipping-buggy.mjs"), "--stream"}, ws...)...).Output()
	var goLines []string
	_, goResult := runWith(context.Background(), append([]string{"prove", "P-shipping-fee", "--stream", "--cmd", subject("shipping-buggy.mjs")}, ws...), func(e obj) { goLines = append(goLines, lastro.Stringify(e)) })
	goLines = append(goLines, lastro.Stringify(append(obj{{"event", "result"}}, goResult...)))
	events := func(lines []string) []map[string]any {
		out := []map[string]any{}
		for _, l := range lines {
			var e map[string]any
			if l == "" || json.Unmarshal([]byte(l), &e) != nil || e["event"] == "progress" || e["event"] == "crosscheck" {
				continue
			}
			delete(e, "enginesAgree")
			delete(e, "receipt")
			out = append(out, e)
		}
		return out
	}
	if te, ge := events(strings.Split(string(tsOut), "\n")), events(goLines); !reflect.DeepEqual(te, ge) {
		t.Fatalf("streams differ:\nTS %s\nGo %s", must(json.Marshal(te)), must(json.Marshal(ge)))
	}

	// Go proves the fixed code; the TS CLI applies what the Go CLI proved.
	if code, body := goCLI(t, ws, "prove", "P-shipping-fee", "--cmd", subject("shipping.mjs")); code != 0 {
		t.Fatal(body)
	}
	if code, body := ts("apply", "P-shipping-fee"); code != 0 {
		t.Fatalf("TS apply of a Go run: %v", body)
	}
	_, a = ts("status")
	_, b = goCLI(t, ws, "status")
	same("status after apply", a, b)
	// The Go workspace writes the feature folders the TS CLI wrote byte for byte.
	snapshot := func() map[string]string {
		out := map[string]string{}
		_ = filepath.WalkDir(filepath.Join(filepath.Dir(lastroDir), "docs", "features"), func(p string, d os.DirEntry, err error) error {
			if err == nil && !d.IsDir() {
				out[p] = string(must(os.ReadFile(p)))
			}
			return nil
		})
		return out
	}
	tsFiles := snapshot()
	gw := workspace{dir: lastroDir}
	for _, f := range must(gw.features()) {
		if err := gw.writeFeature(f); err != nil {
			t.Fatal(err)
		}
	}
	if goFiles := snapshot(); !reflect.DeepEqual(tsFiles, goFiles) {
		t.Fatalf("feature folders differ:\nTS %v\nGo %v", tsFiles, goFiles)
	}
	if code, body := goCLI(t, ws, "regress", "--cmd", subject("shipping.mjs")); code != 0 || len(body["failures"].([]any)) != 0 {
		t.Fatal(body)
	}

	// Proofs straight from an established feature: both CLIs ask the same derive question, the TS CLI writes
	// the pending proof into the feature's proofs/ folder, and the Go CLI proves it.
	write(t, filepath.Join(filepath.Dir(lastroDir), "docs", "features", "members-ship-free", "F-members-ship-free.json"), obj{{"id", "F-members-ship-free"}, {"slug", "members-ship-free"}, {"name", "Members ship free"}, {"description", "A member never pays shipping."}, {"history", []string{}}})
	_, tsBody = ts("derive", "--features")
	_, goBody = goCLI(t, ws, "derive", "--features")
	same("the derive --features handoff", tsBody, goBody)
	write(t, tsBody["answer"].(string), map[string]any{
		"proofs": []map[string]any{{"feature": "F-members-ship-free", "slug": "members-free", "name": "Members free", "description": "A member never pays shipping.", "model": "shipping_fee", "subject": "shipping_fee",
			"kind": "clause", "requires": `{"var":"in.member"}`, "ensures": `{"op":"eq","args":[{"var":"out.fee"},{"const":0}]}`, "assumptions": []string{}, "inputJson": "", "expect": ""}},
		"unprovable": []any{},
	})
	if code, body := ts("derive", "--features"); code != 0 {
		t.Fatal(body)
	}
	_, a = ts("status")
	_, b = goCLI(t, ws, "status")
	same("status with a pending feature proof", a, b)
	if !reflect.DeepEqual(ids(b["pendingProofs"]), []string{"P-members-free.F-members-ship-free"}) {
		t.Fatal(b)
	}
	code, goBody = goCLI(t, ws, "prove", "--features", "--cmd", subject("shipping.mjs"))
	if code != 0 || !reflect.DeepEqual(ids(goBody["passed"]), []string{"P-members-free.F-members-ship-free"}) {
		t.Fatal(goBody)
	}
	_, a = ts("status")
	_, b = goCLI(t, ws, "status")
	same("status after prove --features", a, b)
	if code, body := ts("derive", "--features", "F-members-ship-free"); code != 1 {
		t.Fatalf("a proven feature is refused: %v", body)
	}
}

// TestUIThroughTheTSCLI: `lastro-go ui` starts the review UI through the TypeScript CLI, on the same workspace, and
// says how to start it when Node.js is missing.
func TestUIThroughTheTSCLI(t *testing.T) {
	cli := must(filepath.Abs(filepath.Join("..", "..", "..", "typescript", "dist", "src", "cli.js")))
	if _, err := os.Stat(cli); err != nil {
		t.Skip("TS SDK not built: run `npm run build -w lastro`")
	}
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not found")
	}
	dir := filepath.Join(t.TempDir(), ".lastro")
	ws := []string{"--dir", dir}
	if code, body := goCLI(t, ws, "init"); code != 0 {
		t.Fatal(body)
	}
	app := t.TempDir()
	write(t, filepath.Join(app, "index.html"), "<!doctype html>")
	t.Setenv("LASTRO_NODE_CLI", "node "+cli)
	t.Setenv("LASTRO_REVIEW_APP", app)
	t.Setenv("LASTRO_UI_IDLE_MS", "5000")
	code, body := goCLI(t, ws, "ui")
	if code != 0 || body["status"] != "ui" || !strings.HasPrefix(body["url"].(string), "http://127.0.0.1:") {
		t.Fatal(body)
	}
	if p, err := os.FindProcess(int(body["pid"].(float64))); err == nil {
		defer p.Kill()
	}
	again, body2 := goCLI(t, ws, "ui")
	if again != 0 || body2["reused"] != true || body2["pid"] != body["pid"] {
		t.Fatal(body2)
	}
	t.Setenv("PATH", filepath.Dir(filepath.Dir(node))+string(os.PathListSeparator)+t.TempDir())
	if _, err := exec.LookPath("node"); err == nil {
		t.Skip("node is still on PATH")
	}
	code, body = goCLI(t, ws, "ui")
	if code != 2 || !strings.Contains(body["error"].(string), "needs Node.js") || !strings.HasPrefix(body["hint"].(string), "npx lastro ui --dir ") {
		t.Fatal(code, body)
	}
}

// TestWhoamiMatchesTheTSCLI: on the same machine (a fake gh and a fake git config), lastro-go whoami and lastro whoami
// print the same reviewer, avatar and source, for each source in the order (P-014).
func TestWhoamiMatchesTheTSCLI(t *testing.T) {
	cli := must(filepath.Abs(filepath.Join("..", "..", "..", "typescript", "dist", "src", "cli.js")))
	if _, err := os.Stat(cli); err != nil {
		t.Skip("TS SDK not built: run `npm run build -w lastro`")
	}
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node not found")
	}
	if runtime.GOOS == "windows" {
		t.Skip("the fake gh is a shell script")
	}
	signedIn := `for a in "$@"; do [ "$a" = "--show-token" ] && { echo ghp_SECRET; exit 0; }; done
echo '{"hosts":{"github.com":[{"login":"iurykrieger","active":true}]}}'
`
	signedOut := "echo 'You are not logged into any GitHub hosts.' >&2; exit 1\n"
	machines := map[string]struct{ gh, gitconfig, env string }{
		"github": {signedIn, "[user]\n\tname = Iury K\n\temail = iury@example.com\n", ""},
		"git":    {signedOut, "[user]\n\tname = Iury K\n\temail = iury@example.com\n", ""},
		"email":  {signedOut, "[user]\n\tname = iury@example.com\n", ""},
		"env":    {signedIn, "", "ana"},
		"none":   {signedOut, "", ""},
	}
	for name, m := range machines {
		t.Run(name, func(t *testing.T) {
			home := t.TempDir()
			bin := filepath.Join(home, "bin")
			_ = os.MkdirAll(bin, 0o755)
			if err := os.WriteFile(filepath.Join(bin, "gh"), []byte("#!/bin/sh\n"+m.gh), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(home, ".gitconfig"), []byte(m.gitconfig), 0o644); err != nil {
				t.Fatal(err)
			}
			t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
			t.Setenv("HOME", home)
			t.Setenv("GIT_CONFIG_GLOBAL", filepath.Join(home, ".gitconfig"))
			t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
			t.Setenv("LASTRO_REVIEWER", m.env)
			cmd := exec.Command("node", cli, "whoami")
			cmd.Dir = home // outside any repository: git reads only the fake global config
			out, err := cmd.Output()
			if err != nil {
				t.Fatal(err)
			}
			var tsBody map[string]any
			if err := json.Unmarshal(out, &tsBody); err != nil {
				t.Fatalf("%v: %s", err, out)
			}
			wd, _ := os.Getwd()
			_ = os.Chdir(home)
			defer os.Chdir(wd)
			_, goBody := goCLI(t, nil, "whoami")
			if !reflect.DeepEqual(tsBody, goBody) {
				t.Fatalf("whoami differs:\nTS %s\nGo %s", out, must(json.Marshal(goBody)))
			}
			if strings.Contains(string(out), "ghp_SECRET") || strings.Contains(string(out), "@") {
				t.Fatalf("whoami leaks: %s", out)
			}
		})
	}
}

// P-cli-help: --help and -h print the usage, exit 0 and change nothing, as in the TS and .NET CLIs.
func TestHelpPrintsUsageAndChangesNothing(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, ".lastro")
	ws := []string{"--dir", dir}
	if code, body := goCLI(t, ws, "init"); code != 0 {
		t.Fatal(body)
	}
	tree := func() []string {
		var out []string
		filepath.WalkDir(root, func(p string, _ os.DirEntry, _ error) error { out = append(out, p); return nil })
		return out
	}
	before := tree()
	for _, flag := range []string{"--help", "-h"} {
		code, all := goCLI(t, ws, flag)
		if code != 0 || all["status"] != "help" || all["usage"] != usage || all["command"] != nil || !strings.Contains(usage, "--help, -h") {
			t.Fatalf("%s: %d %v", flag, code, all)
		}
		for _, argv := range [][]string{{"apply", flag, "P-1"}, {flag, "apply", "P-1"}, {"apply", "P-1", flag}} {
			code, r := goCLI(t, ws, argv...)
			text, _ := r["usage"].(string)
			entries := 0
			for _, l := range strings.Split(text, "\n") {
				if len(l) > 2 && strings.HasPrefix(l, "  ") && l[2] >= 'a' && l[2] <= 'z' {
					entries++
				}
			}
			if code != 0 || r["command"] != "apply" || entries != 1 || !strings.HasPrefix(text, "  apply <P>") || !strings.Contains(text, "--dir <path>") {
				t.Fatalf("%v: %d %v", argv, code, r)
			}
		}
		if _, r := goCLI(t, ws, "derive", flag); strings.Count(r["usage"].(string), "\n  derive ") != 2 {
			t.Fatal(r)
		}
		if code, r := goCLI(t, ws, "frobnicate", flag); code != 2 || !strings.Contains(r["error"].(string), "unknown command frobnicate") {
			t.Fatal(r)
		}
	}
	if after := tree(); strings.Join(after, "\n") != strings.Join(before, "\n") {
		t.Fatalf("the workspace changed:\n%v\n%v", before, after)
	}
	missing := filepath.Join(root, "missing")
	if code, _ := goCLI(t, []string{"--dir", missing}, "apply", "--help"); code != 0 {
		t.Fatal(code)
	}
	if _, err := os.Stat(missing); err == nil {
		t.Fatal("a missing --dir was created")
	}
	os.WriteFile(filepath.Join(dir, "intents.json"), []byte("{}"), 0o644)
	if code, r := goCLI(t, ws, "status", "--help"); code != 0 {
		t.Fatal(r)
	}
}
