package lastro

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestAddsNumberAfterReservedUseCaseIDs(t *testing.T) {
	var out ProposeOut
	b, err := os.ReadFile(filepath.Join("..", "..", "apps", "docs", "examples", "shipping", "answers", "propose.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatal(err)
	}
	prose, _ := os.ReadFile(filepath.Join("..", "..", "apps", "docs", "examples", "shipping", "prose.md"))
	in := ProposeInput{ID: "P-001", Prose: string(prose), SubmittedBy: "ana", Policy: DefaultPolicy}
	first, err := ProposalFromExtraction(in, out)
	if err != nil {
		t.Fatal(err)
	}
	if got := ReservedUseCaseIDs([]Proposal{first}, ""); !reflect.DeepEqual(got, []string{"UC-001"}) {
		t.Fatal(got)
	}
	if got := ReservedUseCaseIDs([]Proposal{first}, "P-001"); len(got) != 0 {
		t.Fatal("a proposal does not reserve against itself", got)
	}
	in.ID, in.Reserved = "P-002", ReservedUseCaseIDs([]Proposal{first}, "P-002")
	second, err := ProposalFromExtraction(in, out)
	if err != nil {
		t.Fatal(err)
	}
	if second.UseCases[0].UseCase != "UC-002" {
		t.Fatal(second.UseCases)
	}
}

func shippingExtraction(t *testing.T) (ProposeInput, ProposeOut) {
	t.Helper()
	var out ProposeOut
	b, err := os.ReadFile(filepath.Join("..", "..", "apps", "docs", "examples", "shipping", "answers", "propose.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatal(err)
	}
	prose, _ := os.ReadFile(filepath.Join("..", "..", "apps", "docs", "examples", "shipping", "prose.md"))
	return ProposeInput{ID: "P-001", Prose: string(prose), SubmittedBy: "ana", Policy: DefaultPolicy}, out
}

// P-011: a renumbered added use case keeps the review (matched by slug), and an approved intent whose text
// changed comes back with the approved wording as Previous, cleared by the next review.
func TestCarryReviewBySlugAndPrevious(t *testing.T) {
	in, out := shippingExtraction(t)
	first, err := ProposalFromExtraction(in, out)
	if err != nil {
		t.Fatal(err)
	}
	reviewed, err := ReviewProposal(first, "ana").ApproveAll().Done()
	if err != nil {
		t.Fatal(err)
	}
	in.Reserved = []string{"UC-001"}
	renumbered, err := ProposalFromExtraction(in, out)
	if err != nil {
		t.Fatal(err)
	}
	again := CarryProposalReview(reviewed, renumbered)
	if again.UseCases[0].UseCase != "UC-002" {
		t.Fatal(again.UseCases[0].UseCase)
	}
	for _, i := range again.Intents {
		if i.Status != "approved" || i.Previous != nil {
			t.Fatalf("%s: %s %v", i.ID, i.Status, i.Previous)
		}
	}
	var edited ProposeOut
	raw, _ := json.Marshal(out)
	_ = json.Unmarshal(raw, &edited)
	old := edited.Intents[0].Description
	edited.Intents[0].Description = old + " Always."
	in.Reserved = nil
	changed, err := ProposalFromExtraction(in, edited)
	if err != nil {
		t.Fatal(err)
	}
	back := CarryProposalReview(reviewed, changed)
	pw := back.Intents[0].Previous
	if back.Intents[0].Status != "proposed" || pw == nil || pw.Description != old || pw.UseCase != reviewed.UseCases[0].Slug || !reflect.DeepEqual(pw.Approvals, []string{"ana"}) {
		t.Fatalf("%s %+v", back.Intents[0].Status, pw)
	}
	if back.Intents[1].Previous != nil {
		t.Fatal("an unchanged intent has no previous wording")
	}
	cleared, err := ReviewProposal(back, "ana").Approve(back.Intents[0].ID).Done()
	if err != nil {
		t.Fatal(err)
	}
	if cleared.Intents[0].Previous != nil {
		t.Fatal("approving clears the previous wording")
	}
	if p := ProposeUserPrompt("x", nil, &reviewed, nil); len(p) < len(ReviewedIntentsRule) || p[:len(ReviewedIntentsRule)] != ReviewedIntentsRule {
		t.Fatal("a re-extraction request starts with the reviewed-intents rule")
	}
	if ProposeUserPrompt("x", nil, nil, nil) != ProposeUserPrompt("x", nil, nil, map[string]Model{}) {
		t.Fatal("a first extraction asks what it asked before")
	}
}

// P-009: the views fixture the TS SDK writes and checks: same kept views, same warnings, same hash.
func TestViewsFixture(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("..", "typescript", "test", "views.fixture.json"))
	if err != nil {
		t.Fatal(err)
	}
	var fx struct {
		Models   map[string]Model `json:"models"`
		Views    []ViewOut        `json:"views"`
		Expected struct {
			Views    json.RawMessage `json:"views"`
			Warnings []string        `json:"warnings"`
			Hash     string          `json:"hash"`
		} `json:"expected"`
	}
	if err := json.Unmarshal(b, &fx); err != nil {
		t.Fatal(err)
	}
	views, warnings := CheckViews("P-001.I-01", fx.Views, fx.Models)
	if !reflect.DeepEqual(warnings, fx.Expected.Warnings) {
		t.Fatalf("warnings:\n%q\nwant\n%q", warnings, fx.Expected.Warnings)
	}
	got, _ := json.Marshal(views)
	var want any
	_ = json.Unmarshal(fx.Expected.Views, &want)
	if g, w := string(got), mustCanon(want); mustCanon(json.RawMessage(got)) != w {
		t.Fatalf("views:\n%s\nwant\n%s", g, w)
	}
	if h, _ := HashOf(views); h != fx.Expected.Hash {
		t.Fatalf("hash %s, want %s", h, fx.Expected.Hash)
	}
	// Changed views send an approved intent back to review, with the approved views as Previous.
	in, out := shippingExtraction(t)
	in.Models = fx.Models
	out.Intents[0].Views = fx.Views[:1]
	first, err := ProposalFromExtraction(in, out)
	if err != nil {
		t.Fatal(err)
	}
	if len(first.Intents[0].Views) != 1 {
		t.Fatal(first.Intents[0].Views)
	}
	if first, err = ReviewProposal(first, "ana").ApproveAll().Done(); err != nil {
		t.Fatal(err)
	}
	out.Intents[0].Views = fx.Views[1:2]
	next, _ := ProposalFromExtraction(in, out)
	again := CarryProposalReview(first, next)
	if again.Intents[0].Status != "proposed" || again.Intents[0].Previous == nil || len(again.Intents[0].Previous.Views) != 1 || again.Intents[0].Previous.Views[0].Kind != "table" {
		t.Fatal(again.Intents[0])
	}
}

func mustCanon(v any) string {
	if raw, ok := v.(json.RawMessage); ok {
		var x any
		_ = json.Unmarshal(raw, &x)
		v = x
	}
	s, _ := CanonicalJSON(v)
	return s
}

// P-017: the stages fixture the TS SDK writes and checks: same stage, same line and same stage records.
func TestStagesFixture(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("..", "typescript", "test", "stages.fixture.json"))
	if err != nil {
		t.Fatal(err)
	}
	var fx struct {
		Cases []struct {
			Name     string        `json:"name"`
			Proposal Proposal      `json:"proposal"`
			Stage    ProposalStage `json:"stage"`
			Line     string        `json:"line"`
		} `json:"cases"`
		Steps []struct {
			Before int          `json:"before"`
			After  int          `json:"after"`
			Record *StageRecord `json:"record"`
		} `json:"steps"`
	}
	if err := json.Unmarshal(b, &fx); err != nil {
		t.Fatal(err)
	}
	for _, c := range fx.Cases {
		status := c.Proposal.Status
		if got := ProposalStageOf(c.Proposal); got != c.Stage {
			t.Errorf("%s: stage %+v, want %+v", c.Name, got, c.Stage)
		}
		if c.Proposal.Status != status {
			t.Errorf("%s: the status changed", c.Name)
		}
		if got := StageLine(c.Stage); got != c.Line {
			t.Errorf("%s: line %q, want %q", c.Name, got, c.Line)
		}
	}
	for _, s := range fx.Steps {
		var before *Proposal
		if s.Before >= 0 {
			before = &fx.Cases[s.Before].Proposal
		}
		got := StageRecordOf(before, fx.Cases[s.After].Proposal, "T")
		if !reflect.DeepEqual(got, s.Record) {
			t.Errorf("step %d→%d: record %+v, want %+v", s.Before, s.After, got, s.Record)
		}
	}
}
