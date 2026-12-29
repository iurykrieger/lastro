package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestFilesMatching(t *testing.T) {
	root := t.TempDir()
	for _, f := range []string{"src/a.ts", "src/deep/b.ts", "src/a.md", "src/node_modules/p/c.ts", "rules.txt"} {
		if err := os.MkdirAll(filepath.Join(root, filepath.Dir(f)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, f), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for pattern, want := range map[string]string{
		"src/**": "src/a.md src/a.ts src/deep/b.ts", "src/**/*.ts": "src/a.ts src/deep/b.ts", "src/*.ts": "src/a.ts", "./rules.txt": "rules.txt",
		"src/?.md": "src/a.md", "src/node_modules/**": "src/node_modules/p/c.ts", "nothing/*": "", "../**": "", "C:/x": "", "/x": "", "src": "",
	} {
		if got := strings.Join(filesMatching(root, pattern), " "); got != want {
			t.Errorf("%s: got %q, want %q", pattern, got, want)
		}
	}
}
