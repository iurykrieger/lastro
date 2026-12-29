package lastro

import (
	"context"
)

// DrivenOutcome is the result of one driven scenario or property.
type DrivenOutcome struct {
	Verdict        string               `json:"verdict"`
	Passed         bool                 `json:"passed"`
	Counterexample *ProofCounterexample `json:"counterexample,omitempty"`
	Note           string               `json:"note,omitempty"`
}

// DriveRunner runs driven scenarios and properties (see Drivers in drive.go).
type DriveRunner interface {
	Run(ctx context.Context, pr ProofEntry) (DrivenOutcome, error)
}
