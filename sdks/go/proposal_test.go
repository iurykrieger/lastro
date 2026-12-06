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
	if p := ProposeUserPrompt("x", nil, &reviewed); len(p) < len(ReviewedIntentsRule) || p[:len(ReviewedIntentsRule)] != ReviewedIntentsRule {
		t.Fatal("a re-extraction request starts with the reviewed-intents rule")
	}
	if ProposeUserPrompt("x", nil) != ProposeUserPrompt("x", nil, nil) {
		t.Fatal("a first extraction asks what it asked before")
	}
}
