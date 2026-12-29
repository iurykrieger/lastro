package lastro

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The released program is installed whole, only when it is the pinned file; a platform without one is named.
func TestReleasedProgram(t *testing.T) {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for _, name := range []string{"lastro", "review/index.html"} {
		w, _ := z.Create(name)
		_, _ = w.Write([]byte(name))
	}
	_ = z.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(b.Bytes()) }))
	defer srv.Close()
	sum := sha256.Sum256(b.Bytes())
	folder := filepath.Join(t.TempDir(), "program", "1.0.0")

	if err := download(srv.URL, strings.Repeat("0", 64), folder); err == nil || !strings.Contains(err.Error(), "not the one this SDK pins") {
		t.Fatal(err)
	}
	if _, err := os.Stat(folder); !os.IsNotExist(err) {
		t.Fatal("an altered file left something behind")
	}
	for range 2 { // the second is the process that lost the race
		if err := download(srv.URL, hex.EncodeToString(sum[:]), folder); err != nil {
			t.Fatal(err)
		}
	}
	if raw, err := os.ReadFile(filepath.Join(folder, "review", "index.html")); err != nil || string(raw) != "review/index.html" {
		t.Fatal(string(raw), err)
	}

	here := platform
	defer func() { platform = here }()
	platform = "plan9-x64"
	if _, err := released("lastro"); err == nil || !strings.Contains(err.Error(), "no engine for plan9-x64") {
		t.Fatal(err)
	}
}
