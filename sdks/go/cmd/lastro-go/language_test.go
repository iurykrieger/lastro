package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// P-013: the project's language, the same as the TS CLI.
func TestProjectLanguage(t *testing.T) {
	dir := filepath.Join(t.TempDir(), ".lastro")
	ws := []string{"--dir", dir}

	code, init := goCLI(t, ws, "init", "--language", "pt-br")
	if code != 0 || init["language"] != "pt-BR" {
		t.Fatalf("init: %d %v", code, init)
	}
	if yaml, _ := os.ReadFile(filepath.Join(filepath.Dir(dir), ".lastro.yaml")); !strings.Contains(string(yaml), "language: pt-BR") {
		t.Fatalf(".lastro.yaml: %s", yaml)
	}
	if _, body := goCLI(t, ws, "status", "P-404"); body["error"] != "a proposta P-404 não existe" {
		t.Fatalf("pt-BR error: %v", body)
	}
	_, set := goCLI(t, ws, "config", "language", "en-US")
	want := map[string]any{"status": "configured", "language": "en-US", "texts": "en-US", "shipped": []any{"en-US", "pt-BR"}}
	if !reflect.DeepEqual(set, want) {
		t.Fatalf("config language: %v", set)
	}
	if _, body := goCLI(t, ws, "status", "P-404"); body["error"] != "no proposal P-404" {
		t.Fatalf("en-US error: %v", body)
	}
	if code, _ := goCLI(t, ws, "config", "language", "pt_BR"); code != 2 {
		t.Fatalf("a bad tag must be refused")
	}
	_, es := goCLI(t, ws, "config", "language", "es-ES")
	if es["texts"] != "en-US" || !strings.Contains(es["warnings"].([]any)[0].(string), "does not ship es-ES") {
		t.Fatalf("fallback: %v", es)
	}
	// A message naming a command keeps the Go CLI's name in pt-BR.
	goCLI(t, ws, "config", "language", "pt-BR")
	if _, body := goCLI(t, ws, "propose"); body["error"] != "propose precisa de um arquivo de prosa" {
		t.Fatalf("propose: %v", body)
	}
}

// The TS CLI reads the language the Go CLI wrote, and answers the same.
func TestProjectLanguageWithTheTSCLI(t *testing.T) {
	cli := must(filepath.Abs(filepath.Join("..", "..", "..", "typescript", "dist", "src", "cli.js")))
	if _, err := os.Stat(cli); err != nil {
		t.Skip("TS SDK not built: run `npm run build -w lastro`")
	}
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node not found")
	}
	dir := filepath.Join(t.TempDir(), ".lastro")
	ws := []string{"--dir", dir}
	goCLI(t, ws, "init", "--language", "pt-BR")
	out, _ := exec.Command("node", cli, "config", "language", "--dir", dir).Output()
	var ts map[string]any
	if err := json.Unmarshal(out, &ts); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	_, gobody := goCLI(t, ws, "config", "language")
	if !reflect.DeepEqual(ts, gobody) {
		t.Fatalf("TS %v\nGo %v", ts, gobody)
	}
}
