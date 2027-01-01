package lastro_test

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"reflect"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// one-intent-per-decision: an intent lists every feature the decision affects. The Go SDK must build, refuse,
// review and carry the same proposals as the TS SDK, with the same texts and hashes, LEGACY_HASH included: the hash
// of an intent on one feature recorded before the list existed.
type decisionsCase struct {
	Input struct {
		Prose       string                `json:"prose"`
		Features    []lastro.Feature      `json:"features"`
		SubmittedBy string                `json:"submittedBy"`
		Policy      lastro.ProposalPolicy `json:"policy"`
	} `json:"input"`
	Out          lastro.ProposeOut `json:"out"`
	Open         json.RawMessage   `json:"open"`
	Dropped      json.RawMessage   `json:"dropped"`
	Carried      json.RawMessage   `json:"carried"`
	More         json.RawMessage   `json:"more"`
	MoreFrom     lastro.Proposal   `json:"moreFrom"`
	MoreOut      lastro.ProposeOut `json:"moreOut"`
	ApprovedHash string            `json:"approvedHash"`
	Legacy       json.RawMessage   `json:"legacy"`
	LegacyHash   string            `json:"legacyHash"`
	Model        lastro.Model      `json:"model"`
	Refused      []struct {
		Out      lastro.ProposeOut `json:"out"`
		Problems []string          `json:"problems"`
	} `json:"refused"`
	Partial struct {
		Out      lastro.DeriveV1Out `json:"out"`
		Problems []string           `json:"problems"`
	} `json:"partial"`
	Texts struct{ Markdown, Derive, Previous, Targets string } `json:"texts"`
}

func TestDecisionsMatchTS(t *testing.T) {
	cmd := exec.Command("node", "--input-type=module", "-e", `import { parityCase } from "./subjects/decisions.mjs"; process.stdout.write(JSON.stringify(parityCase()));`)
	cmd.Dir, cmd.Stderr = sdkDir(t), os.Stderr
	raw, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var c decisionsCase
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	in := lastro.ProposeInput{Prose: c.Input.Prose, Features: c.Input.Features, SubmittedBy: c.Input.SubmittedBy, Policy: c.Input.Policy}
	extract := func(out lastro.ProposeOut) lastro.Proposal { return must(lastro.ProposalFromExtraction(in, out)) }
	canonical := func(raw []byte) string {
		var v any
		if err := json.Unmarshal(raw, &v); err != nil {
			t.Fatal(err)
		}
		return must(lastro.CanonicalJSON(v))
	}
	same := func(what string, got lastro.Proposal, want json.RawMessage) {
		t.Helper()
		if g, w := canonical(must(json.Marshal(got))), canonical(want); g != w {
			t.Fatalf("%s:\nGo %s\nTS %s", what, g, w)
		}
	}
	text := func(what, got, want string) {
		t.Helper()
		if got != want {
			t.Fatalf("%s:\nGo %s\nTS %s", what, got, want)
		}
	}
	problems := func(what string, err error, want []string) {
		t.Helper()
		var pe *lastro.ProposalError
		if !errors.As(err, &pe) || !reflect.DeepEqual(pe.Problems, want) {
			t.Fatalf("%s:\nGo %v\nTS %v", what, err, want)
		}
	}

	open := extract(c.Out)
	same("extracted", open, c.Open)
	dropped := must(lastro.ReviewProposal(open, "bia").AmendDropping("I1", "Prices show two decimals.", []string{"receipt"}).Approve("I2").Done())
	same("dropped", dropped, c.Dropped)
	same("carried", lastro.CarryProposalReview(dropped, extract(c.Out)), c.Carried)
	same("one more feature", lastro.CarryProposalReview(c.MoreFrom, extract(c.MoreOut)), c.More)
	for _, r := range c.Refused {
		_, err := lastro.ProposalFromExtraction(in, r.Out)
		problems("refused", err, r.Problems)
	}

	approve := func(p lastro.Proposal) lastro.Proposal {
		return must(lastro.ApproveProposal(must(lastro.ReviewProposal(p, "bia").ApproveAll().Done()), in.Features))
	}
	frozen := approve(open)
	text("approved hash", frozen.Hash, c.ApprovedHash)
	legacy := lastro.ModernProposal(c.Legacy)
	text("legacy hash", legacy.Hash, c.LegacyHash)
	if !lastro.IsProposalApproved(legacy) {
		t.Fatal("an approval signed before ids had numbers stays valid")
	}

	setup := lastro.ProofSetup{Models: map[string]lastro.Model{"toy": c.Model}, ModelOrder: []string{"toy"}, Subjects: []string{"toy"}}
	_, err = lastro.ProofsFromDerivation(frozen, in.Features, setup, c.Partial.Out, lastro.VerifyOptions{})
	problems("partial derivation", err, c.Partial.Problems)
	text("markdown", lastro.ProposalMarkdown(dropped), c.Texts.Markdown)
	text("derive prompt", lastro.DeriveProofsUserPrompt(frozen, in.Features, setup), c.Texts.Derive)
	text("demonstration targets", string(must(json.Marshal(lastro.DemonstrateTargets(open, lastro.DemonstrationSet{}, nil)))), c.Texts.Targets)
}
