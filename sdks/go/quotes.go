package lastro

import (
	"context"
	"encoding/json"
)

// Quotes for established proofs (lastro derive --quotes, P-010): link every proof with no quotes
// to the words it checks. Only Because changes; checks and verdicts stay.

// QuoteTarget is an established proof with no quotes, and the text its quotes must come from.
type QuoteTarget struct {
	Proof ProofEntry `json:"proof"`
	Text  string     `json:"text"`
}

// QuoteProofsOut is the derive step's answer for quotes.
type QuoteProofsOut struct {
	Proofs []struct {
		Proof   string   `json:"proof"`
		Because []string `json:"because"`
	} `json:"proofs"`
}

// QuoteBackfill is the features whose proofs gained quotes, and the proofs quoted.
type QuoteBackfill struct {
	Features []Feature `json:"features"`
	Quoted   []string  `json:"quoted"`
}

// ConditionLines returns a proof's condition lines in the readable notation, in the order its
// quotes follow.
func ConditionLines(p ProofEntry, model *Model) []string {
	return rust[[]string]("conditionLines", p, model)
}

// QuoteTargets lists every proof of the features with no quotes, with its text: the description of
// the intent it checks (from the proposal that derived it), or else its feature's.
func QuoteTargets(features []Feature, proposals []Proposal) []QuoteTarget {
	return rust[[]QuoteTarget]("quoteTargets", features, proposals)
}

// QuotesFromAnswer checks the quotes and attaches them. The checks themselves never change.
func QuotesFromAnswer(features []Feature, targets []QuoteTarget, out QuoteProofsOut) (QuoteBackfill, error) {
	return call[QuoteBackfill]("quotesFromAnswer", features, targets, out)
}

// QuoteProofsUserPrompt is the user prompt of the quotes step.
func QuoteProofsUserPrompt(targets []QuoteTarget, models map[string]Model) string {
	return rust[AskRequest]("quoteProofsAsk", targets).User
}

// QuoteProofs asks the LLM (step "derive") for the quotes of every established proof with none.
func QuoteProofs(ctx context.Context, ask AskJSON, features []Feature, proposals []Proposal, models map[string]Model) (QuoteBackfill, error) {
	targets := QuoteTargets(features, proposals)
	if len(targets) == 0 {
		return QuoteBackfill{Features: []Feature{}, Quoted: []string{}}, nil
	}
	raw, err := answer[json.RawMessage](ctx, ask, "quoteProofsAsk", targets)
	if err != nil {
		return QuoteBackfill{}, err
	}
	return call[QuoteBackfill]("quotesFromAnswer", features, targets, raw)
}
