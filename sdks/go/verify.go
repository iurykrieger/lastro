package lastro

import (
	"encoding/json"
)

// Checks a ProofPlan against the program's final output (a decision function and/or recorded traces). The verdicts are
// the engine's (crates/lastro-core/src/verify.rs); this file asks it and adds what a report names.

// VerifyOptions tunes the engine. Zero values mean the TS SDK's defaults.
type VerifyOptions struct {
	Subject Subject
	Traces  []Trace
	// ExhaustiveLimit is the max input-space size enumerated exhaustively (default 100000).
	ExhaustiveLimit int
	// Samples is how many inputs are sampled when the space is larger (default 2000).
	Samples int
	// Seed of the sampler (default 42).
	Seed *uint32
	// NoMutation turns the mutation check off.
	NoMutation bool
	// ConsistencyLimit is the max output-space size for the consistency check (default 4096).
	ConsistencyLimit int
	// Cases are inputs your own tests use. In a space too large to enumerate they are checked before the samples.
	Cases []Env
	// OnlyCases checks the cases and nothing else: the clauses are at most evidenced, never proved.
	OnlyCases bool
}

// ---------------------------------------------------------------------------
// Single-run explanation
// ---------------------------------------------------------------------------

// ClauseExplanation says what one clause made of one run.
type ClauseExplanation struct {
	ClauseID string `json:"clauseId"`
	Status   string `json:"status"` // if-part-false | holds | fails | error
	Error    string `json:"error,omitempty"`
}

// ExplainRun classifies each clause for a single input/output pair.
func ExplainRun(plan ProofPlan, input, output Env) []ClauseExplanation {
	return rust[[]ClauseExplanation]("explainRun", plan, input, output)
}

// engineOptions are the options as the engine reads them; it has the defaults.
func (o VerifyOptions) engineOptions() obj {
	out := obj{{"mutation", !o.NoMutation}}
	add := func(k string, n int) {
		if n > 0 {
			out = append(out, kv{k, n})
		}
	}
	add("exhaustiveLimit", o.ExhaustiveLimit)
	add("samples", o.Samples)
	add("consistencyLimit", o.ConsistencyLimit)
	if o.Seed != nil {
		out = append(out, kv{"seed", *o.Seed})
	}
	if len(o.Cases) > 0 {
		out = append(out, kv{"cases", o.Cases})
	}
	if o.OnlyCases {
		out = append(out, kv{"onlyCases", true})
	}
	return out
}

// CheckConsistency asks, for every input, whether at least one output satisfies all applicable
// clauses. If not, the spec contradicts itself and the team must decide: one card per set of clashing clauses.
func CheckConsistency(plan ProofPlan, o VerifyOptions) ([]DecisionCard, error) {
	cards := []DecisionCard{}
	err := runEngine(obj{{"consistency", obj{{"plan", plan}, {"options", o.engineOptions()}}}}, nil, &cards)
	return cards, err
}

// Verify checks the plan against the subject (every input of a finite space, or seeded samples)
// and against the traces, and rolls the results up per intent.
func Verify(artifact IntentArtifact, plan ProofPlan, o VerifyOptions) (VerificationReport, error) {
	check := CheckPlan(artifact, plan)
	if len(check.Errors) > 0 {
		return VerificationReport{}, &PlanError{Errors: check.Errors}
	}
	source := "none"
	if o.Subject != nil {
		source = "code"
	}
	request := obj{{"plan", plan}, {"intents", ApprovedIntents(artifact)}, {"uncovered", nonNil(check.Uncovered)}, {"traces", nonNil(o.Traces)}, {"source", source}, {"options", o.engineOptions()}}
	var decided json.RawMessage
	if err := runEngine(obj{{"verify", request}}, o.Subject, &decided); err != nil {
		return VerificationReport{}, err
	}
	return call[VerificationReport]("verificationReport", artifact, plan, decided)
}
