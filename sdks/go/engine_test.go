package lastro

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

// With nothing in LASTRO_PROGRAM, the engine is the one cargo built in a directory above, under the name this
// system gives programs (lastro.exe on Windows).
func TestEnginePathFindsTheCargoBuild(t *testing.T) {
	name := "lastro"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	for _, profile := range []string{"release", "debug"} {
		t.Run(profile, func(t *testing.T) {
			t.Setenv("LASTRO_PROGRAM", "")
			root := t.TempDir()
			below := filepath.Join(root, "sdks", "go")
			if err := os.MkdirAll(below, 0o755); err != nil {
				t.Fatal(err)
			}
			t.Chdir(below)
			if p, err := EnginePath(); !errors.Is(err, ErrEngineMissing) {
				t.Fatalf("found %q before it was built (%v)", p, err)
			}
			built := filepath.Join(root, "target", profile, name)
			if err := os.MkdirAll(filepath.Dir(built), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(built, nil, 0o755); err != nil {
				t.Fatal(err)
			}
			p, err := EnginePath()
			if err != nil {
				t.Fatal(err)
			}
			got, _ := os.Stat(p)
			want, _ := os.Stat(built)
			if !os.SameFile(got, want) {
				t.Fatalf("found %s, want %s", p, built)
			}
		})
	}
}
