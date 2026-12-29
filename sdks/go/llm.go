package lastro

import (
	"context"
	"encoding/json"
)

// Transport-free LLM steps: prompts, JSON schemas, and the deterministic checks
// that turn an LLM answer into Lastro objects. They are Lastro's only AI steps:
// extracting intents from prose and deriving the proofs. Nothing an LLM returns
// is trusted as is: quotes are anchored by CreateArtifact, plans are parsed and
// validated as LSL, and the code is only judged through the proofs.
//
// The prompts and schemas are generated from the TS SDK (prompts.go), so a
// request is byte-identical in both SDKs.

// AskRequest asks an LLM for one JSON value matching Schema.
type AskRequest struct {
	Step   string          `json:"step"` // extract | derive | gap-review
	System string          `json:"system"`
	User   string          `json:"user"`
	Schema json.RawMessage `json:"schema"`
}

// AskJSON is any LLM transport: the Anthropic API (package claude), the calling agent's own
// model (the CLI's handoff), or a test double.
type AskJSON func(ctx context.Context, req AskRequest) (json.RawMessage, error)

// IntentExtractor turns prose into proposed intents (non-deterministic; reviewed by a human afterwards).
type IntentExtractor interface {
	Extract(ctx context.Context, prose string) (IntentArtifact, error)
}

// ProofDeriver turns approved intents and the model vocabulary into a proof plan (checked by ValidatePlan).
type ProofDeriver interface {
	Derive(ctx context.Context, artifact IntentArtifact, model Model) (ProofPlan, error)
}

// ExtractorFunc adapts a function (for example a deterministic stand-in in tests) to IntentExtractor.
type ExtractorFunc func(ctx context.Context, prose string) (IntentArtifact, error)

func (f ExtractorFunc) Extract(ctx context.Context, prose string) (IntentArtifact, error) {
	return f(ctx, prose)
}

// DeriverFunc adapts a function to ProofDeriver.
type DeriverFunc func(ctx context.Context, artifact IntentArtifact, model Model) (ProofPlan, error)

func (f DeriverFunc) Derive(ctx context.Context, a IntentArtifact, m Model) (ProofPlan, error) {
	return f(ctx, a, m)
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

// ExtractOut is the extractor's answer (matches ExtractSchema).
type ExtractOut struct {
	Intents []struct {
		Statement         string `json:"statement"`
		Kind              string `json:"kind"`
		Provability       string `json:"provability"`
		BeyondProofReason string `json:"beyondProofReason"`
		Quote             string `json:"quote"`
	} `json:"intents"`
	Decisions []struct {
		IntentIndexes []int            `json:"intentIndexes"`
		Question      string           `json:"question"`
		Options       []DecisionOption `json:"options"`
		Recommended   int              `json:"recommended"`
	} `json:"decisions"`
	NotPromised []string `json:"notPromised"`
}

// ExtractUserPrompt is the user turn of the extract step.
func ExtractUserPrompt(prose, context string) string {
	return rust[AskRequest]("extractAsk", prose, context).User
}

// ArtifactFromExtraction anchors and checks the extractor's answer.
func ArtifactFromExtraction(prose string, out ExtractOut) (IntentArtifact, error) {
	return call[IntentArtifact]("artifactFromExtraction", prose, out)
}

// LLMExtractor is the extract step over any AskJSON transport.
type LLMExtractor struct {
	Ask AskJSON
	// Context is optional background for the extractor (glossary, system description).
	Context string
}

func (x LLMExtractor) Extract(ctx context.Context, prose string) (IntentArtifact, error) {
	raw, err := answer[json.RawMessage](ctx, x.Ask, "extractAsk", prose, x.Context)
	if err != nil {
		return IntentArtifact{}, err
	}
	return call[IntentArtifact]("artifactFromExtraction", prose, raw)
}

// ---------------------------------------------------------------------------
// Derivation
// ---------------------------------------------------------------------------

// DeriveOut is the deriver's answer (matches DeriveSchema). LSL expressions arrive as JSON
// strings; an object is accepted too.
type DeriveOut struct {
	Clauses []struct {
		ID          string          `json:"id"`
		IntentIDs   []string        `json:"intentIds"`
		Description string          `json:"description"`
		Requires    json.RawMessage `json:"requires"`
		Ensures     json.RawMessage `json:"ensures"`
		Assumes     []string        `json:"assumes"`
		Lean        string          `json:"lean,omitempty"`
	} `json:"clauses"`
	Assumptions []Assumption `json:"assumptions"`
	Scenarios   []struct {
		ID        string          `json:"id"`
		IntentIDs []string        `json:"intentIds"`
		Given     string          `json:"given"`
		When      string          `json:"when"`
		Then      string          `json:"then"`
		InputJSON json.RawMessage `json:"inputJson"`
		Expect    json.RawMessage `json:"expect"`
	} `json:"scenarios"`
	BeyondProof []BeyondProofItem `json:"beyondProof"`
}

// DeriveUserPrompt is the user turn of the derive step: the model, the approved intents and the
// answered decisions, as JSON.stringify(..., null, 2) would print them.
func DeriveUserPrompt(artifact IntentArtifact, model Model) (string, error) {
	r, err := call[AskRequest]("deriveAsk", artifact, model)
	return r.User, err
}

// PlanFromDerivation parses and validates the deriver's answer, reporting every problem found.
func PlanFromDerivation(artifact IntentArtifact, model Model, out DeriveOut) (ProofPlan, error) {
	return call[ProofPlan]("planFromDerivation", artifact, model, out)
}

// LLMDeriver is the derive step over any AskJSON transport.
type LLMDeriver struct{ Ask AskJSON }

func (x LLMDeriver) Derive(ctx context.Context, artifact IntentArtifact, model Model) (ProofPlan, error) {
	raw, err := answer[json.RawMessage](ctx, x.Ask, "deriveAsk", artifact, model)
	if err != nil {
		return ProofPlan{}, err
	}
	return call[ProofPlan]("planFromDerivation", artifact, model, raw)
}

// ---------------------------------------------------------------------------
// LLM gap review (evidence for humans, never proof)
// ---------------------------------------------------------------------------

// Gap is something the proofs cannot see, tied to an intent.
type Gap struct {
	IntentID   string `json:"intentId"`
	Gap        string `json:"gap"`
	Suggestion string `json:"suggestion"`
	Severity   string `json:"severity"` // low | medium | high
}

// GapReviewUserPrompt is the user turn of the gap-review step.
func GapReviewUserPrompt(artifact IntentArtifact, plan ProofPlan, source string) string {
	return rust[AskRequest]("gapReviewAsk", artifact, plan, source).User
}

// LLMGapReviewer asks an LLM what the proofs cannot see.
type LLMGapReviewer struct{ Ask AskJSON }

func (x LLMGapReviewer) Review(ctx context.Context, artifact IntentArtifact, plan ProofPlan, source string) ([]Gap, error) {
	out, err := answer[struct{ Gaps []Gap }](ctx, x.Ask, "gapReviewAsk", artifact, plan, source)
	return nonNil(out.Gaps), err
}
