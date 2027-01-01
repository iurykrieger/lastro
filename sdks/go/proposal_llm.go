package lastro

import (
	"context"
	"encoding/json"
)

// The LLM steps of proposal/v1: extract (a proposal from prose, and the recombination of a feature's
// description) and derive (proofs for the approved intents). Prompts and schemas are
// generated from the TS SDK (prompts.go), and the user turns are built byte for byte like the
// TS SDK's, so both CLIs ask the same questions and find each other's handoff answers.

// ProposeUserPrompt is the user turn of the propose step: the features and the prose.
func ProposeUserPrompt(prose string, features []Feature, previous *Proposal, models map[string]Model) string {
	return rust[AskRequest]("proposeAsk", prose, features, previous, models).User
}

// ExtractProposal asks the LLM for a proposal and checks its answer.
func ExtractProposal(ctx context.Context, ask AskJSON, in ProposeInput) (Proposal, error) {
	raw, err := answer[json.RawMessage](ctx, ask, "proposeAsk", in.Prose, in.Features, in.Previous, in.Models)
	if err != nil {
		return Proposal{}, err
	}
	return fromExtraction(in, raw)
}

// RecombineUserPrompt is the user turn of a recombination: the feature, its remaining intents and the reviewer's instructions.
func RecombineUserPrompt(p Proposal, feature, instructions string) (string, error) {
	r, err := call[AskRequest]("recombineAsk", p, feature, instructions)
	return r.User, err
}

// Recombined is a feature's new name and description.
type Recombined struct {
	Name  string `json:"name"`
	After string `json:"after"`
}

// RecombineAfter asks the LLM to rewrite a feature's description from its remaining intents.
func RecombineAfter(ctx context.Context, ask AskJSON, p Proposal, feature, instructions string) (Recombined, error) {
	return answer[Recombined](ctx, ask, "recombineAsk", p, feature, instructions)
}

// DeriveProofsUserPrompt is the user turn of the derive step: models, subjects, the approved intents,
// the features they touch with their proofs, the decisions and what is not promised.
func DeriveProofsUserPrompt(p Proposal, features []Feature, setup ProofSetup) string {
	return rust[AskRequest]("deriveProofsAsk", p, features, setup.models(), nonNil(setup.Subjects)).User
}

// DeriveProofs asks the LLM for the proofs of the approved intents and checks its answer.
func DeriveProofs(ctx context.Context, ask AskJSON, p Proposal, features []Feature, setup ProofSetup, opts VerifyOptions) (Proposal, error) {
	raw, err := answer[json.RawMessage](ctx, ask, "deriveProofsAsk", p, features, setup.models(), nonNil(setup.Subjects))
	if err != nil {
		return Proposal{}, err
	}
	return call[Proposal]("proofsFromDerivation", p, features, setup.json(), raw, opts.engineOptions())
}

// DeriveFeatureProofsUserPrompt is the user turn of the derive step for established features, built like the TS
// SDK's deriveFeatureProofsUserPrompt.
func DeriveFeatureProofsUserPrompt(targets []Feature, features []Feature, setup ProofSetup) string {
	return rust[AskRequest]("deriveFeatureProofsAsk", slugsOf(targets), features, setup.models(), nonNil(setup.Subjects)).User
}

// DeriveFeatureProofs asks the LLM for proofs of established features (every one with no passed proof, or ids)
// and checks its answer.
func DeriveFeatureProofs(ctx context.Context, ask AskJSON, features []Feature, ids []string, setup ProofSetup) (FeatureDerivation, error) {
	targets, err := call[[]string]("featureTargets", features, ids)
	if err != nil || len(targets) == 0 {
		return FeatureDerivation{}, err
	}
	raw, err := answer[json.RawMessage](ctx, ask, "deriveFeatureProofsAsk", targets, features, setup.models(), nonNil(setup.Subjects))
	if err != nil {
		return FeatureDerivation{}, err
	}
	return call[FeatureDerivation]("proofsFromFeatures", features, targets, setup.json(), raw)
}
