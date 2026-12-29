// Package lastro is the Go SDK of Lastro: prose -> reviewable intents -> derived
// proofs -> verification against what the code actually does.
//
//	You ──plan──▶ intents ──review (policy)──▶ spec ──prove──▶ proof + receipt
//	                 ▲                          │                │
//	                 └─ contradictions: decisions┘                └─ failures ──▶ whoever writes the code
//
// Lastro's only AI steps are extracting intents from prose and deriving the
// proofs. It never writes the implementation: any coding agent or person does,
// and Prove judges it. Every stage takes and returns plain JSON-able values in
// the same format as the TypeScript SDK and the `lastro` CLI, so the SDKs share
// a .lastro/ workspace and hashes.
package lastro

//go:generate node internal/gen-prompts.mjs

import (
	"context"
	"fmt"
)

// Options configures New.
type Options struct {
	// Model is the vocabulary of the proofs: inputs, outputs and helper definitions.
	Model Model
	// Ask is one LLM transport for every AI step. Each step can also be replaced below.
	Ask       AskJSON
	Extractor IntentExtractor
	Deriver   ProofDeriver
	// RequiredApprovals is how many distinct reviewers must approve each intent (your team's policy). Default 1.
	RequiredApprovals int
	// Verify tunes the engine (sampling, limits). Its Subject and Traces are ignored.
	Verify VerifyOptions
}

// Spec is stage 2: the formal spec derived from an approved, fully reviewed artifact.
type Spec struct {
	Artifact IntentArtifact `json:"artifact"`
	Plan     ProofPlan      `json:"plan"`
	// Contradictions are clauses that cannot all hold together. Send them back with ReturnDecisions.
	Contradictions []DecisionCard `json:"contradictions"`
	OK             bool           `json:"ok"`
}

// Proof is stage 3: the code checked against the spec.
type Proof struct {
	OK     bool               `json:"ok"`
	Report VerificationReport `json:"report"`
	// Failures are code problems, with counterexamples: what the coding agent (or person) must fix.
	Failures []ProofFailure `json:"failures"`
	// SpecGaps are spec problems (vacuous or weak clauses, intents with no obligation): what the team must fix.
	SpecGaps []string `json:"specGaps"`
	Receipt  string   `json:"receipt"`
}

// ProofFailure is one clause or scenario the code broke, with the input that shows it.
type ProofFailure struct {
	Kind        string   `json:"kind"` // clause | scenario
	ID          string   `json:"id"`
	IntentIDs   []string `json:"intentIds"`
	Description string   `json:"description"`
	// Formal is the obligation in LSL notation.
	Formal string         `json:"formal"`
	Input  map[string]any `json:"input"`
	Output map[string]any `json:"output"`
	// Error is what the code failed with.
	Error *string `json:"error,omitempty"`
}

// FailuresOf lists the violated clauses (with counterexamples) and failed scenarios.
func FailuresOf(plan ProofPlan, report VerificationReport) []ProofFailure {
	return rust[[]ProofFailure]("failuresOf", plan, report)
}

// SpecGapsOf lists vacuous and weak clauses, intents with no obligation, and contradictions.
func SpecGapsOf(report VerificationReport) []string {
	return rust[[]string]("specGapsOf", report)
}

// AgentFeedback renders failures as a prompt-ready brief for whatever writes the code
// (a coding agent or a person). Same text as the TS SDK's agentFeedback.
func AgentFeedback(failures []ProofFailure, specGaps []string) string {
	return rust[string]("agentFeedback", obj{{"failures", nonNil(failures)}, {"specGaps", nonNil(specGaps)}})
}

// Lastro is the pipeline behind one small interface. Create it with New.
type Lastro struct {
	o         Options
	extractor IntentExtractor
	deriver   ProofDeriver
	gaps      *LLMGapReviewer
	policy    ReviewPolicy
}

// New creates the pipeline. The approval policy is fixed here (default 1).
func New(o Options) *Lastro {
	l := &Lastro{o: o, extractor: o.Extractor, deriver: o.Deriver, policy: ReviewPolicy{RequiredApprovals: o.RequiredApprovals}}
	if l.policy.RequiredApprovals <= 0 {
		l.policy.RequiredApprovals = 1
	}
	if o.Ask != nil {
		if l.extractor == nil {
			l.extractor = LLMExtractor{Ask: o.Ask}
		}
		if l.deriver == nil {
			l.deriver = LLMDeriver{Ask: o.Ask}
		}
		l.gaps = &LLMGapReviewer{Ask: o.Ask}
	}
	return l
}

func (l *Lastro) withPolicy(a IntentArtifact) IntentArtifact {
	if a.Policy == nil {
		p := l.policy
		a.Policy = &p
	}
	return a
}

// Plan is stage 1: extract reviewable intents from prose. Pass the previous artifact to keep its review.
func (l *Lastro) Plan(ctx context.Context, prose string, previous *IntentArtifact) (IntentArtifact, error) {
	if l.extractor == nil {
		return IntentArtifact{}, fmt.Errorf("Extractor needs an LLM: pass Ask or a custom Extractor to lastro.New()")
	}
	fresh, err := l.extractor.Extract(ctx, prose)
	if err != nil {
		return IntentArtifact{}, err
	}
	p := l.policy
	fresh.Policy = &p
	if previous != nil {
		return CarryReview(*previous, fresh), nil
	}
	return fresh, nil
}

// Review starts one person's review. Chain Approve/Amend/Reject/Answer, then Done.
func (l *Lastro) Review(a IntentArtifact, reviewer string) *Review {
	if a.Hash != "" {
		a = Reopen(a)
	}
	return NewReview(l.withPolicy(a), reviewer)
}

// Pending lists what still blocks the spec: missing approvals and unanswered decisions.
func (l *Lastro) Pending(a IntentArtifact) []string { return PendingReview(l.withPolicy(a)) }

// Spec is stage 2: approve the reviewed intents, derive clauses, validate, look for contradictions.
func (l *Lastro) Spec(ctx context.Context, a IntentArtifact) (Spec, error) {
	approved, err := Approve(l.withPolicy(a))
	if err != nil {
		return Spec{}, err
	}
	if l.deriver == nil {
		return Spec{}, fmt.Errorf("Deriver needs an LLM: pass Ask or a custom Deriver to lastro.New()")
	}
	plan, err := l.deriver.Derive(ctx, approved, l.o.Model)
	if err != nil {
		return Spec{}, err
	}
	if _, err := ValidatePlan(approved, plan); err != nil {
		return Spec{}, err
	}
	contradictions, err := CheckConsistency(plan, l.o.Verify)
	if err != nil {
		return Spec{}, err
	}
	return Spec{Artifact: approved, Plan: plan, Contradictions: contradictions, OK: len(contradictions) == 0}, nil
}

// ReturnDecisions sends contradictions back to the team as decision cards; the artifact must be reviewed again.
func (l *Lastro) ReturnDecisions(s Spec) IntentArtifact {
	return RaiseDecisions(s.Artifact, s.Contradictions)
}

// Prove is stage 3: check the code against every clause.
func (l *Lastro) Prove(ctx context.Context, s Spec, subject Subject, traces []Trace) (Proof, error) {
	vo := l.o.Verify
	vo.Subject, vo.Traces = subject, traces
	report, err := Verify(s.Artifact, s.Plan, vo)
	if err != nil {
		return Proof{}, err
	}
	plan := s.Plan
	return Proof{OK: report.OK, Report: report, Failures: FailuresOf(plan, report), SpecGaps: SpecGapsOf(report), Receipt: RenderReceipt(report, &plan)}, nil
}

// GapReview asks the LLM what the proofs cannot see. Evidence for humans, never proof.
func (l *Lastro) GapReview(ctx context.Context, s Spec, source string) ([]Gap, error) {
	if l.gaps == nil {
		return nil, fmt.Errorf("Gap reviewer needs an LLM: pass Ask to lastro.New()")
	}
	return l.gaps.Review(ctx, s.Artifact, s.Plan, source)
}
