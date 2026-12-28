package lastro

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

// A proposal's bundle (P-carry-proposal-between-machines), as the TS bundle.ts: every local file of one open proposal
// (record, runs, stages, summary, snapshots) in one canonical JSON file that checks itself, so a proposal reviewed on
// one machine can be proved and applied on another. It proves integrity, not who approved.

// BundleFormat is the bundle's "lastro" field.
const BundleFormat = "bundle/1"

// BundleFile is one file of a bundle: its path inside the workspace folder (with /), its sha256 and its bytes in base64.
type BundleFile struct {
	Path   string `json:"path"`
	Sha256 string `json:"sha256"`
	Base64 string `json:"base64"`
}

// ProposalBundle is the whole bundle; Sha256 covers the canonical JSON of every other field.
type ProposalBundle struct {
	Lastro   string       `json:"lastro"`
	Proposal string       `json:"proposal"`
	Baseline string       `json:"baseline"`
	Files    []BundleFile `json:"files"`
	Sha256   string       `json:"sha256"`
}

// LocalFile is one of a proposal's files, by its path inside the workspace folder.
type LocalFile struct {
	Path  string
	Bytes []byte
}

var recordFiles = []string{".json", ".runs.jsonl", ".stages.jsonl", ".summary.md"}

// BundleFileName is P-<slug>.lastro-bundle.json.
func BundleFileName(id string) string { return id + ".lastro-bundle.json" }

// ProposalRecordFiles are the extensions of a proposal's files in proposals/.
func ProposalRecordFiles() []string { return append([]string(nil), recordFiles...) }

// IsProposalFile says whether a path inside the workspace folder is one of the proposal's files.
func IsProposalFile(id, path string) bool {
	for _, ext := range recordFiles {
		if path == "proposals/"+id+ext {
			return true
		}
	}
	return strings.HasPrefix(path, "docs/"+id+"/")
}

// isOldReceipt is the receipt that bundles exported before the summary existed carry: accepted, and not written.
func isOldReceipt(id, path string) bool { return path == "proposals/"+id+".receipt.md" }

func bytesHex(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

// BundleHash is the sha256 over the canonical JSON of every field but sha256.
func BundleHash(b ProposalBundle) string {
	files := b.Files
	if files == nil {
		files = []BundleFile{}
	}
	s, err := CanonicalJSON(map[string]any{"lastro": b.Lastro, "proposal": b.Proposal, "baseline": b.Baseline, "files": files})
	if err != nil {
		panic(err)
	}
	return sha256Hex(s)
}

// BundleText is the bundle as written to disk: canonical JSON and a newline, the same bytes in every SDK.
func BundleText(b ProposalBundle) string {
	s, err := CanonicalJSON(b)
	if err != nil {
		panic(err)
	}
	return s + "\n"
}

// BuildBundle bundles a proposal's files; it refuses a recorded snapshot that is missing or does not match its sha256.
func BuildBundle(p Proposal, files []LocalFile) (ProposalBundle, error) {
	byPath := map[string]LocalFile{}
	for _, f := range files {
		byPath[f.Path] = f
	}
	problems := []string{}
	for _, s := range p.Snapshots {
		f, ok := byPath[s.Path]
		if !ok {
			problems = append(problems, fmt.Sprintf("snapshot %s is missing", s.Path))
		} else if bytesHex(f.Bytes) != s.Sha256 {
			problems = append(problems, fmt.Sprintf("snapshot %s does not match its recorded sha256", s.Path))
		}
	}
	if len(problems) > 0 {
		return ProposalBundle{}, &ProposalError{Problems: problems}
	}
	paths := make([]string, 0, len(byPath))
	for k := range byPath {
		paths = append(paths, k)
	}
	sort.Strings(paths)
	out := []BundleFile{}
	for _, k := range paths {
		out = append(out, BundleFile{Path: k, Sha256: bytesHex(byPath[k].Bytes), Base64: base64.StdEncoding.EncodeToString(byPath[k].Bytes)})
	}
	b := ProposalBundle{Lastro: BundleFormat, Proposal: p.ID, Baseline: p.Baseline, Files: out}
	b.Sha256 = BundleHash(b)
	return b, nil
}

var drive = regexp.MustCompile(`^[A-Za-z]:`)

func bundlePathProblem(id, path string) string {
	if strings.Contains(path, `\`) {
		return path + ": a bundle path uses / only"
	}
	if strings.HasPrefix(path, "/") || drive.MatchString(path) {
		return path + ": a bundle path is relative to the workspace"
	}
	for _, s := range strings.Split(path, "/") {
		if s == ".." || s == "." || s == "" {
			return path + ": a bundle path cannot leave the workspace"
		}
	}
	if !IsProposalFile(id, path) && !isOldReceipt(id, path) {
		return fmt.Sprintf("%s is not one of %s's files", path, id)
	}
	return ""
}

// CheckBundle checks a bundle before anything is written: its hash and every file's, the paths, the approval, the
// baseline against the local features, and a different local copy (its record's JSON, nil when there is none) unless
// force. Every problem is reported at once.
func CheckBundle(b ProposalBundle, features []Feature, local []byte, force bool) (Proposal, []LocalFile, error) {
	if b.Lastro != BundleFormat {
		return Proposal{}, nil, &ProposalError{Problems: []string{fmt.Sprintf("not a Lastro bundle (%s)", b.Lastro)}}
	}
	id := b.Proposal
	problems := []string{}
	if BundleHash(b) != b.Sha256 {
		problems = append(problems, "the bundle's sha256 does not match its content")
	}
	files := []LocalFile{}
	for _, f := range b.Files {
		bad := bundlePathProblem(id, f.Path)
		if bad != "" {
			problems = append(problems, bad)
		}
		bytes, err := base64.StdEncoding.DecodeString(f.Base64)
		if err != nil {
			bytes = nil
		}
		if bytesHex(bytes) != f.Sha256 {
			problems = append(problems, f.Path+" does not match its sha256")
		} else if bad == "" && !isOldReceipt(id, f.Path) {
			files = append(files, LocalFile{Path: f.Path, Bytes: bytes})
		}
	}
	var record []byte
	for _, f := range files {
		if f.Path == "proposals/"+id+".json" {
			record = f.Bytes
		}
	}
	var p Proposal
	parsed := false
	if record == nil {
		problems = append(problems, fmt.Sprintf("the bundle has no proposals/%s.json", id))
	} else if err := json.Unmarshal(record, &p); err != nil {
		problems = append(problems, fmt.Sprintf("proposals/%s.json is not JSON", id))
	} else {
		parsed = true
	}
	if parsed {
		if p.ID != id {
			problems = append(problems, fmt.Sprintf("the bundle names %s but holds %s", id, p.ID))
		}
		if p.Hash != "" && !IsProposalApproved(p) {
			problems = append(problems, id+"'s approval does not match its review")
		}
		if p.Baseline != b.Baseline || BaselineOf(features) != b.Baseline {
			problems = append(problems, fmt.Sprintf("the features changed since %s was extracted: check out the commit it was reviewed on", id))
		}
		if local != nil && !force {
			a, errA := CanonicalJSON(json.RawMessage(local))
			c, errC := CanonicalJSON(json.RawMessage(record))
			if errA != nil || errC != nil || a != c {
				problems = append(problems, id+" already exists here with other content: import with --force to replace it")
			}
		}
	}
	if len(problems) > 0 || !parsed {
		return Proposal{}, nil, &ProposalError{Problems: problems}
	}
	return p, files, nil
}
