package lastro

// Proofs derived straight from the established features (`lastro-go derive --features`), ported from the TS
// SDK's feature-proofs.ts. A feature's description was already reviewed: these proofs need no proposal and no
// intents. Each is named by its slug and its feature (P-<proof-slug>.F-<feature-slug>), starts pending, and becomes a regression test once
// they pass. A failing one goes to the user, never back to the code.

import (
	"context"
	"encoding/json"
	"slices"
)

// FeatureFeedbackNote is printed with every failing feature proof.
const FeatureFeedbackNote = "These proofs come from the features' own descriptions, and the code is the reference: a failing one means the description is wrong (change it with a proposal) or the code has a bug the user decides about. Do not change the code to make it pass."

// PassedProofs is a feature's passed proofs: its regression tests. Pending and failed ones are not.
func PassedProofs(u Feature) []ProofEntry {
	out := []ProofEntry{}
	for _, x := range u.Proofs {
		if x.Status == "passed" {
			out = append(out, x)
		}
	}
	return out
}

// IsFeatureList reports whether s is a comma-separated list of feature ids ("F-cart,F-checkout").
func IsFeatureList(s string) bool {
	return rust[bool]("isFeatureList", s)
}

// FeatureTargets is the features derive --features works on: without ids, every feature with no passed proof;
// with ids, those, refusing any that already has passed proofs.
func FeatureTargets(features []Feature, ids []string) ([]Feature, error) {
	chosen, err := call[[]string]("featureTargets", features, ids)
	out := make([]Feature, 0, len(chosen))
	for _, id := range chosen {
		out = append(out, features[slices.IndexFunc(features, func(f Feature) bool { return f.ID == id })])
	}
	return out, err
}

// FeatureDeriveOut is the derive step's answer for features.
type FeatureDeriveOut struct {
	Proofs []struct {
		Feature     string          `json:"feature"`
		Slug        string          `json:"slug"`
		Name        string          `json:"name"`
		Description string          `json:"description"`
		Model       string          `json:"model"`
		Subject     string          `json:"subject"`
		Kind        string          `json:"kind"`
		Requires    json.RawMessage `json:"requires"`
		Ensures     json.RawMessage `json:"ensures"`
		Assumptions []string        `json:"assumptions"`
		InputJSON   json.RawMessage `json:"inputJson"`
		Expect      json.RawMessage `json:"expect"`
		Because     []string        `json:"because"`
		ProofExtras
	} `json:"proofs"`
	Unprovable []Unprovable `json:"unprovable"`
}

// Unprovable is a target feature the declared models cannot express, with the reason.
type Unprovable struct {
	Feature string `json:"feature"`
	Reason  string `json:"reason"`
}

// FeatureDerivation is the result of deriving proofs for features.
type FeatureDerivation struct {
	// Features are the targets with their new pending proofs (earlier pending or failed ones are replaced).
	Features   []Feature
	Derived    []ProofEntry
	Unprovable []Unprovable
}

// ProofsFromFeatures checks the derive step's answer for targets and attaches the pending proofs (see the TS SDK's
// proofsFromFeatures).
func ProofsFromFeatures(features []Feature, targets []string, setup ProofSetup, out FeatureDeriveOut) (FeatureDerivation, error) {
	return call[FeatureDerivation]("proofsFromFeatures", features, targets, setup.json(), out)
}

// FeatureRun is the result of proving the features' proofs (`prove --features`).
type FeatureRun struct {
	OK          bool           `json:"ok"`
	Outcomes    []ProofOutcome `json:"outcomes"`
	Failed      []string       `json:"failed"`
	Regressions []string       `json:"regressions"`
	NotRun      []string       `json:"notRun"`
	Unproved    []string       `json:"unproved"`
	Note        string         `json:"note,omitempty"`
}

// ProveFeatures runs every feature's pending and failed proofs (role "feature") together with every passed proof
// (role "regression"). A feature proof that passes becomes passed; one that fails becomes failed. Returns the features
// whose proofs changed.
func ProveFeatures(ctx context.Context, features []Feature, o RunOptions) ([]Feature, FeatureRun, error) {
	outcomes, _, err := runWork(o, false, "featuresRun", features)
	if err != nil {
		return nil, FeatureRun{}, err
	}
	r, err := call[struct {
		Features []Feature
		Run      FeatureRun
	}]("afterFeaturesRun", features, outcomes)
	return r.Features, r.Run, err
}
