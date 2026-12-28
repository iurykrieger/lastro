package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// bundleFixture is the TS SDK's test/bundle.fixture.json: a proposal's files and the bundle the TS SDK makes of them.
func bundleFixture(t *testing.T) ([]lastro.LocalFile, string) {
	t.Helper()
	raw := must(os.ReadFile(filepath.Join("..", "..", "..", "typescript", "test", "bundle.fixture.json")))
	var fx struct {
		Files []struct {
			Path   string `json:"path"`
			Base64 string `json:"base64"`
		} `json:"files"`
		Bundle string `json:"bundle"`
	}
	if err := json.Unmarshal(raw, &fx); err != nil {
		t.Fatal(err)
	}
	files := []lastro.LocalFile{}
	for _, f := range fx.Files {
		files = append(files, lastro.LocalFile{Path: f.Path, Bytes: must(base64.StdEncoding.DecodeString(f.Base64))})
	}
	return files, fx.Bundle
}

func TestBundleIsTheTypeScriptFixtureByteForByte(t *testing.T) {
	files, want := bundleFixture(t)
	var p lastro.Proposal
	for _, f := range files {
		if strings.HasSuffix(f.Path, "P-ship.json") {
			if err := json.Unmarshal(f.Bytes, &p); err != nil {
				t.Fatal(err)
			}
		}
	}
	reversed := append([]lastro.LocalFile(nil), files...)
	for i, j := 0, len(reversed)-1; i < j; i, j = i+1, j-1 {
		reversed[i], reversed[j] = reversed[j], reversed[i]
	}
	for _, fs := range [][]lastro.LocalFile{files, reversed} {
		if got := lastro.BundleText(must(lastro.BuildBundle(p, fs))); got != want {
			t.Fatalf("bundle differs from the TS fixture:\n%s\n%s", got, want)
		}
	}
	var b lastro.ProposalBundle
	if err := json.Unmarshal([]byte(want), &b); err != nil {
		t.Fatal(err)
	}
	if _, got, err := lastro.CheckBundle(b, nil, nil, false); err != nil || len(got) != 3 {
		t.Fatalf("the fixture does not check: %v", err)
	}
}

// TestBundleCrossesBetweenTypeScriptAndGo exports with one CLI and imports with the other, both ways.
func TestBundleCrossesBetweenTypeScriptAndGo(t *testing.T) {
	cli := must(filepath.Abs(filepath.Join("..", "..", "..", "typescript", "dist", "src", "cli.js")))
	if _, err := os.Stat(cli); err != nil {
		t.Skip("TS SDK not built: run `npm run build -w lastro`")
	}
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node not found")
	}
	files, want := bundleFixture(t)
	ts := func(argv ...string) int {
		cmd := exec.Command("node", append([]string{cli}, argv...)...)
		cmd.Stderr = os.Stderr
		out, err := cmd.Output()
		if ee, ok := err.(*exec.ExitError); ok {
			t.Logf("%s", out)
			return ee.ExitCode()
		} else if err != nil {
			t.Fatal(err)
		}
		return 0
	}
	for _, goExports := range []bool{true, false} {
		from, to := filepath.Join(t.TempDir(), ".lastro"), filepath.Join(t.TempDir(), ".lastro")
		goCLI(t, []string{"--dir", from}, "init")
		goCLI(t, []string{"--dir", to}, "init")
		for _, f := range files {
			path := filepath.Join(append([]string{from}, strings.Split(f.Path, "/")...)...)
			_ = os.MkdirAll(filepath.Dir(path), 0o755)
			if err := os.WriteFile(path, f.Bytes, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		file := filepath.Join(filepath.Dir(from), "ship.lastro-bundle.json")
		if goExports {
			if code, body := goCLI(t, []string{"--dir", from}, "export", "P-ship", "--out", file); code != 0 {
				t.Fatalf("go export: %v", body)
			}
		} else if ts("export", "P-ship", "--dir", from, "--out", file) != 0 {
			t.Fatal("ts export failed")
		}
		if got := string(must(os.ReadFile(file))); got != want {
			t.Fatalf("the exported bundle differs from the fixture (go exports: %v)", goExports)
		}
		if goExports {
			if ts("import", file, "--dir", to) != 0 {
				t.Fatal("ts import failed")
			}
		} else if code, body := goCLI(t, []string{"--dir", to}, "import", file); code != 0 {
			t.Fatalf("go import: %v", body)
		}
		for _, f := range files {
			got := must(os.ReadFile(filepath.Join(append([]string{to}, strings.Split(f.Path, "/")...)...)))
			if !bytes.Equal(got, f.Bytes) {
				t.Fatalf("%s differs after import", f.Path)
			}
		}
	}
}

// TestImportAndReviewKeepTheSummaryTrue: a review action writes the summary again when there is one, and an
// import removes what an older version left behind.
func TestImportAndReviewKeepTheSummaryTrue(t *testing.T) {
	_, bundle := bundleFixture(t)
	dir := t.TempDir()
	ws := []string{"--dir", filepath.Join(dir, ".lastro")}
	file := filepath.Join(dir, "ship.lastro-bundle.json")
	write(t, file, json.RawMessage(bundle))
	goCLI(t, ws, "init")
	if code, body := goCLI(t, ws, "import", file); code != 0 {
		t.Fatal(body)
	}
	summaryFile, receipt := filepath.Join(dir, ".lastro", "proposals", "P-ship.summary.md"), filepath.Join(dir, ".lastro", "proposals", "P-ship.receipt.md")
	comment := func() {
		if code, body := goCLI(t, ws, "review", "P-ship", "--as", "ana", "comment", "I-01", "Why?"); body["status"] != "reviewed" {
			t.Fatal(code, body)
		}
	}
	comment()
	if _, err := os.Stat(summaryFile); err == nil {
		t.Fatal("a summary was written before any run")
	}
	for _, f := range []string{summaryFile, receipt} {
		if err := os.WriteFile(f, []byte("old"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	comment()
	if got := string(must(os.ReadFile(summaryFile))); !strings.Contains(got, "## What changes") {
		t.Fatalf("the summary was not refreshed: %q", got)
	}
	if code, body := goCLI(t, ws, "import", file, "--force"); code != 0 {
		t.Fatal(body)
	}
	for _, f := range []string{summaryFile, receipt} {
		if _, err := os.Stat(f); err == nil {
			t.Fatalf("%s was left behind", f)
		}
	}
}
