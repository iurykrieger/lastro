package lastro

// The summary of a proposal: the problem it solves, what changed (its intents, each with the proofs that hold it) and
// whether it was proved. A port of the TS SDK's summary.ts: test/summary.fixture.json holds the same text for both.

// SummaryProof is one proof of the summary. Mark is proved (every case), sampled (examples or samples), beyond, failed
// or not-run.
type SummaryProof struct {
	Slug           string               `json:"slug"`
	Name           string               `json:"name"`
	Mark           string               `json:"mark"`
	Counterexample *ProofCounterexample `json:"counterexample,omitempty"`
	// Reason is why it failed (when it has no counterexample), did not run, or was waived.
	Reason   string `json:"reason,omitempty"`
	WaivedBy string `json:"waivedBy,omitempty"`
}

// SummaryBeyond says why an intent has no proof, and who signed it off.
type SummaryBeyond struct {
	Reason   string   `json:"reason"`
	SignedBy []string `json:"signedBy"`
}

// SummaryIntent is an intent with its proofs.
type SummaryIntent struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Mark is the worst of its proofs' marks; empty before the first proof run.
	Mark   string         `json:"mark,omitempty"`
	Proofs []SummaryProof `json:"proofs"`
	// Shown is what a list shows: the first three proofs, and every one that is not proved. More counts the rest.
	Shown  []SummaryProof `json:"shown"`
	More   int            `json:"more"`
	Beyond *SummaryBeyond `json:"beyond,omitempty"`
}

// ProposalSummary is what the summary says, as data.
type ProposalSummary struct {
	Name    string `json:"name"`
	Problem string `json:"problem,omitempty"`
	// Ran says whether the proofs ran at least once.
	Ran bool `json:"ran"`
	// Status is proved, partial, failed or unproved.
	Status string `json:"status"`
	// Intents leaves out the rejected ones.
	Intents []SummaryIntent `json:"intents"`
	// Regressions are other changes' proofs that broke, did not run here or were waived.
	Regressions []SummaryProof `json:"regressions"`
}

// SummarizeProposal is the summary as data. features gives other changes' proofs their names.
func SummarizeProposal(p Proposal, features []Feature) ProposalSummary {
	return rust[ProposalSummary]("summarizeProposal", p, features)
}

// RenderProposalSummary is the summary as Markdown, in the project's language (en-US for a language Lastro does not ship).
func RenderProposalSummary(p Proposal, features []Feature, language string) string {
	return rust[string]("renderProposalSummary", p, features, language)
}
