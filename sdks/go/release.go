package lastro

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
)

// A Go module brings only source, so the program comes from the release this version of the SDK pins: the zip of the
// platform, with the program and the review app, checked against its SHA-256.

var (
	releasesURL = "https://github.com/iurykrieger/lastro/releases/download"
	platforms   = []string{"win32-x64", "linux-x64", "linux-arm64", "darwin-x64", "darwin-arm64"}
	platform    = strings.NewReplacer("windows", "win32", "amd64", "x64").Replace(runtime.GOOS + "-" + runtime.GOARCH)
)

// released is the path of the released program, downloaded when it is not on this machine yet.
func released(name string) (string, error) {
	if !slices.Contains(platforms, platform) {
		return "", fmt.Errorf("Lastro has no engine for %s: it runs on %s.", platform, strings.Join(platforms, ", "))
	}
	if engineVersion == "" {
		return "", ErrEngineMissing
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	folder := filepath.Join(home, ".lastro", "program", engineVersion)
	program := filepath.Join(folder, name)
	if _, err := os.Stat(program); err == nil {
		return program, nil
	}
	url := fmt.Sprintf("%s/engine-v%s/lastro-%s.zip", releasesURL, engineVersion, platform)
	if err := download(url, engineSums[platform], folder); err != nil {
		return "", fmt.Errorf("the Lastro engine was not installed: nothing was proved. %w", err)
	}
	return program, nil
}

func download(url, sum, folder string) error {
	res, err := http.Get(url)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("%s answered %s", url, res.Status)
	}
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		return err
	}
	if got := sha256.Sum256(raw); hex.EncodeToString(got[:]) != sum {
		return fmt.Errorf("the file at %s is not the one this SDK pins", url)
	}
	files, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(folder), 0o755); err != nil {
		return err
	}
	work, err := os.MkdirTemp(filepath.Dir(folder), ".new-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	if err := os.CopyFS(work, files); err != nil {
		return err
	}
	for _, name := range []string{"lastro", "lastro.exe"} {
		if err := os.Chmod(filepath.Join(work, name), 0o755); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	// In place at once: a folder with this name is always complete. Another process may have won.
	if err := os.Rename(work, folder); err != nil {
		if _, there := os.Stat(folder); there != nil {
			return err
		}
	}
	return nil
}
