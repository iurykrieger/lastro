package lastro_test

import (
	"encoding/json"
	"fmt"
	"os"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// dropTimes leaves out when each thing was made.
func dropTimes(v any) any {
	switch v := v.(type) {
	case map[string]any:
		delete(v, "at")
		for _, x := range v {
			dropTimes(x)
		}
	case []any:
		for _, x := range v {
			dropTimes(x)
		}
	}
	return v
}

// Every piece this SDK takes from the engine comes out as in the TypeScript SDK (its subjects/pieces.mjs).
func TestPieces(t *testing.T) {
	raw, err := os.ReadFile("../typescript/test/pieces.fixture.json")
	if err != nil {
		t.Skip("the TypeScript SDK is not here")
	}
	var f struct {
		Prose, YAML string
		Policy      lastro.ProposalPolicy
		Model       lastro.Model
		Extraction  json.RawMessage
		Derivation  lastro.DeriveV1Out
		Report      lastro.VerificationReport
		Proof       lastro.ProofEntry
		Constructs  map[string]struct {
			Model lastro.Model
			Check lastro.ProofCheck
		}
		Expected struct{ Pieces, Notation map[string]any }
	}
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	var out lastro.ProposeOut
	if err := json.Unmarshal(f.Extraction, &out); err != nil {
		t.Fatal(err)
	}
	pieces, notation := map[string]any{}, map[string]any{}
	attempt := func(into map[string]any, name string, run func() (any, error)) {
		defer func() {
			if e := recover(); e != nil {
				into[name] = map[string]any{"error": fmt.Sprint(e)}
			}
		}()
		v, err := run()
		if err != nil {
			v = map[string]any{"error": err.Error()}
		}
		into[name] = v
	}
	var extracted, approved lastro.Proposal
	attempt(pieces, "proposals", func() (_ any, err error) {
		extracted, err = lastro.ProposalFromExtraction(lastro.ProposeInput{Prose: f.Prose, SubmittedBy: "ana", Policy: f.Policy}, out)
		return extracted, err
	})
	attempt(pieces, "review", func() (_ any, err error) {
		approved, err = lastro.ReviewProposal(extracted, "bruno").ApproveAll().Done()
		return approved, err
	})
	attempt(pieces, "derivation", func() (any, error) {
		p, err := lastro.ApproveProposal(approved, nil)
		if err != nil {
			return nil, err
		}
		return lastro.ProofsFromDerivation(p, nil, lastro.ProofSetup{Models: map[string]lastro.Model{"echo": f.Model}, Subjects: []string{"echo"}}, f.Derivation, lastro.VerifyOptions{})
	})
	attempt(pieces, "hashes", func() (any, error) { return lastro.HashOf(f.Extraction) })
	attempt(pieces, "receipts", func() (any, error) { return lastro.RenderReceipt(f.Report, nil), nil })
	attempt(pieces, "config", func() (any, error) {
		c, w, err := lastro.ReadProjectConfig(f.YAML)
		return map[string]any{"config": c, "warnings": w}, err
	})
	attempt(pieces, "notation", func() (any, error) { return f.Proof.Render(&f.Model).Text, nil })
	attempt(pieces, "instructions", func() (any, error) { return lastro.Instructions("derive") })
	for name, c := range f.Constructs {
		attempt(notation, name, func() (any, error) { return lastro.RenderProof("P-"+name, "lsl", c.Check, nil, &c.Model).Text, nil })
	}
	seen, err := json.Marshal(map[string]any{"pieces": pieces, "notation": notation})
	if err != nil {
		t.Fatal(err)
	}
	if to := os.Getenv("LASTRO_OBSERVE"); to != "" {
		if err := os.WriteFile(to, seen, 0o644); err != nil {
			t.Fatal(err)
		}
		return // whoever asked compares
	}
	var got struct{ Pieces, Notation map[string]any }
	if err := json.Unmarshal(seen, &got); err != nil {
		t.Fatal(err)
	}
	compare := func(want, got map[string]any) {
		for name, w := range want {
			if a, b := canonOf(t, dropTimes(w)), canonOf(t, dropTimes(got[name])); a != b {
				t.Errorf("%s:\n want %s\n got  %s", name, a, b)
			}
		}
	}
	compare(f.Expected.Pieces, got.Pieces)
	compare(f.Expected.Notation, got.Notation)
}
