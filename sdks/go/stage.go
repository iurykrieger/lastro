package lastro

import "strings"

// ProposalStages are the five stages every proposal goes through, in order (P-017).
var ProposalStages = []string{"proposed", "in-review", "implementing", "testing", "done"}

// StageLabels name the stages for people.
var StageLabels = map[string]string{"draft": "Draft, iterating", "proposed": "Proposed", "in-review": "In review", "implementing": "Implementing", "testing": "Testing", "done": "Done"}

// ProposalStage is where a proposal is: its stage, how a Done proposal ended ("proved" or "applied"), and whether it
// was closed at that stage.
type ProposalStage struct {
	Stage   string `json:"stage"`
	Outcome string `json:"outcome,omitempty"`
	Closed  bool   `json:"closed"`
}

// StageRecord is one line of <id>-<slug>.stages.jsonl: the proposal entered a stage.
type StageRecord struct {
	Stage   string `json:"stage"`
	Outcome string `json:"outcome,omitempty"`
	Closed  bool   `json:"closed"`
	At      string `json:"at"`
	Back    bool   `json:"back,omitempty"`
}

// IsReviewStarted is true once anyone reviewed the proposal: an intent reviewed (or sent back after a review), a
// decision answered, a thread started.
func IsReviewStarted(p Proposal) bool {
	for _, i := range p.Intents {
		if i.Status != "proposed" || len(i.Approvals) > 0 || i.Previous != nil {
			return true
		}
	}
	for _, d := range p.Decisions {
		if d.Chosen != nil {
			return true
		}
	}
	return len(p.Threads) > 0
}

// ProposalStageOf is the stage of a proposal, from its status, its review and its proof runs (the TS SDK's
// proposalStage); the status itself does not change. A closed proposal keeps the stage its content reached.
func ProposalStageOf(p Proposal) ProposalStage {
	closed := p.Status == "closed"
	status := p.Status
	if closed {
		q := p
		q.Status = "open"
		status = WithStatus(q).Status
	}
	at := func(stage, outcome string) ProposalStage {
		return ProposalStage{Stage: stage, Outcome: outcome, Closed: closed}
	}
	switch status {
	case "draft":
		return at("draft", "")
	case "applied":
		return at("done", "applied")
	case "proved":
		return at("done", "proved")
	case "proving":
		if p.LastRun != nil {
			return at("testing", "")
		}
		return at("implementing", "")
	case "approved":
		return at("implementing", "")
	case "changes-requested":
		return at("in-review", "")
	}
	if IsReviewStarted(p) {
		return at("in-review", "")
	}
	return at("proposed", "")
}

func stageIndex(s string) int {
	for i, x := range ProposalStages {
		if x == s {
			return i
		}
	}
	return -1
}

// StageLine is the stage as one line of text, the current stage marked.
func StageLine(s ProposalStage) string {
	if s.Stage == "draft" {
		return "● " + StageLabels["draft"] + " · not ready for review"
	}
	k := stageIndex(s.Stage)
	parts := make([]string, len(ProposalStages))
	for i, x := range ProposalStages {
		mark := "○"
		if i < k {
			mark = "✓"
		} else if i == k {
			mark = "●"
		}
		parts[i] = mark + " " + StageLabels[x]
		if i == k && s.Outcome != "" {
			parts[i] += " (" + s.Outcome + ")"
		}
	}
	line := strings.Join(parts, " › ")
	if s.Closed {
		line += " · closed"
	}
	return line
}

// StageRecordOf is the record to append when a proposal is written: one for a new proposal (before nil) and one for
// each change of stage, nil when the stage is the same.
func StageRecordOf(before *Proposal, after Proposal, at string) *StageRecord {
	next := ProposalStageOf(after)
	rec := &StageRecord{Stage: next.Stage, Outcome: next.Outcome, Closed: next.Closed, At: at}
	if before != nil {
		prev := ProposalStageOf(*before)
		if prev == next {
			return nil
		}
		if stageIndex(next.Stage) < stageIndex(prev.Stage) {
			rec.Back = true
		}
	}
	return rec
}
