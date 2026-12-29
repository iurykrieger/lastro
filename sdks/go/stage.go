package lastro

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
	return rust[bool]("isReviewStarted", p)
}

// ProposalStageOf is the stage of a proposal, from its status, its review and its proof runs (the TS SDK's
// proposalStage); the status itself does not change. A closed proposal keeps the stage its content reached.
func ProposalStageOf(p Proposal) ProposalStage {
	return rust[ProposalStage]("proposalStage", p)
}

// StageLine is the stage as one line of text, the current stage marked.
func StageLine(s ProposalStage) string {
	return rust[string]("stageLine", s)
}

// StageRecordOf is the record to append when a proposal is written: one for a new proposal (before nil) and one for
// each change of stage, nil when the stage is the same.
func StageRecordOf(before *Proposal, after Proposal, at string) *StageRecord {
	return rust[*StageRecord]("stageRecord", before, after, at)
}
