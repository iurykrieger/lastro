package lastro

import (
	"encoding/json"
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

// BundleFileName is <slug>.lastro-bundle.json.
func BundleFileName(slug string) string { return slug + ".lastro-bundle.json" }

// BundleHash is the sha256 over the canonical JSON of every field but sha256.
func BundleHash(b ProposalBundle) string {
	return rust[string]("bundleHash", b)
}

// BundleText is the bundle as written to disk: canonical JSON and a newline, the same bytes in every SDK.
func BundleText(b ProposalBundle) string {
	return rust[string]("bundleText", b)
}

// BuildBundle bundles a proposal's files; it refuses a recorded snapshot that is missing or does not match its sha256.
func BuildBundle(p Proposal, files []LocalFile) (ProposalBundle, error) {
	return call[ProposalBundle]("buildBundle", p, inBase64(files))
}

// CheckBundle checks a bundle before anything is written: its hash and every file's, the paths, the approval, the
// baseline against the local features, and a different local copy (its record's JSON, nil when there is none) unless
// force. Every problem is reported at once.
func CheckBundle(b ProposalBundle, features []Feature, local []byte, force bool) (Proposal, []LocalFile, error) {
	out, err := call[struct {
		Proposal Proposal
		Files    []encodedFile
	}]("checkBundle", b, features, json.RawMessage(local), force)
	if err != nil {
		return Proposal{}, nil, err
	}
	kept := make([]LocalFile, len(out.Files))
	for i, f := range out.Files {
		kept[i] = LocalFile{Path: f.Path, Bytes: f.Base64}
	}
	return out.Proposal, kept, nil
}
