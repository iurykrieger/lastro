package lastro_test

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// The summary's Markdown is the TS SDK's, byte for byte (sdks/typescript/test/summary.fixture.json).
func TestSummaryMatchesTheTypeScriptFixture(t *testing.T) {
	var fixture struct {
		Features []lastro.Feature `json:"features"`
		Cases    []struct {
			Name     string          `json:"name"`
			Proposal lastro.Proposal `json:"proposal"`
			Language string          `json:"language"`
			Markdown string          `json:"markdown"`
		} `json:"cases"`
	}
	raw, err := os.ReadFile("../typescript/test/summary.fixture.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	if len(fixture.Cases) == 0 {
		t.Fatal("no cases")
	}
	for _, c := range fixture.Cases {
		if got := lastro.RenderProposalSummary(c.Proposal, fixture.Features, c.Language); got != c.Markdown {
			t.Errorf("%s differs:\nTS\n%s\nGo\n%s", c.Name, c.Markdown, got)
		}
	}
}

func TestCorrectingTheProblemKeepsTheReview(t *testing.T) {
	p := lastro.Proposal{ID: "P-x", Status: "applied", Hash: "h", Problem: &lastro.ProblemStatement{Text: "It was long."}}
	next, err := lastro.CorrectProblem(p, "ana", " Nobody read it. ")
	if err != nil {
		t.Fatal(err)
	}
	if *next.Problem != (lastro.ProblemStatement{Text: "Nobody read it.", Original: "It was long.", By: "ana"}) || next.Hash != "h" || next.Status != "applied" {
		t.Fatalf("%+v", next)
	}
	unread, err := lastro.CorrectProblem(lastro.Proposal{ID: "P-x"}, "ana", "Mine.")
	if err != nil {
		t.Fatal(err)
	}
	if again, err := lastro.CorrectProblem(unread, "ana", "Mine again."); err != nil || again.Problem.Original != "" {
		t.Fatalf("a person's sentence became the original: %+v %v", again.Problem, err)
	}
	if prompt := lastro.ProposeUserPrompt("x", nil, &next, nil); !strings.Contains(prompt, lastro.PreviousProblemRule+"\n\n<previous-problem>\nIt was long.\n</previous-problem>") {
		t.Fatal("the extraction is not asked to repeat the reading it corrected")
	}
	for _, reading := range []struct{ text, want string }{{"it  WAS long.", "Nobody read it."}, {"", "Nobody read it."}, {"Another.", "Another."}} {
		fresh := lastro.Proposal{ID: "P-x", Status: "open"}
		if reading.text != "" {
			fresh.Problem = &lastro.ProblemStatement{Text: reading.text}
		}
		if got := lastro.CarryProposalReview(next, fresh).Problem.Text; got != reading.want {
			t.Errorf("reading %q: %q, want %q", reading.text, got, reading.want)
		}
	}
	if _, err := lastro.CorrectProblem(p, "ana", " "); err == nil {
		t.Fatal("a blank text was accepted")
	}
}
