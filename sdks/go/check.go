package lastro

import (
	"context"
	"encoding/json"
)

// ProofError is a proof checked in a test of the application that did not pass. The message has the counterexample, or
// why it did not run.
type ProofError struct {
	Message  string
	Outcomes []ProofOutcome
}

func (e *ProofError) Error() string { return e.Message }

// CheckProof checks a proof (PRF412 or its slug), or every proof of a feature (F81 or its slug), against code, in a test of
// the application. The error is a *ProofError unless each one is proved or evidenced. dir is the workspace (.lastro);
// empty is the one of the nearest folder above with a .lastro.yaml. No file of the workspace changes.
func CheckProof(ctx context.Context, id string, code Subject, dir string, o VerifyOptions) ([]ProofOutcome, error) {
	asked, err := call[struct {
		Proofs   []RoleProof
		Models   map[string]Model
		Machines map[string]MachineModel
		Drivers  json.RawMessage
		Dir      string
	}]("proofsAsked", id, dir)
	if err != nil {
		return nil, err
	}
	subjects := map[string]Subject{}
	for _, x := range asked.Proofs {
		subjects[x.Proof.Subject] = code
	}
	outcomes, err := RunProofs(ctx, asked.Proofs, RunOptions{Subjects: subjects, Models: asked.Models, Machines: asked.Machines, Drive: Drivers{Config: asked.Drivers, Dir: asked.Dir}, Verify: o})
	if err != nil {
		return nil, err
	}
	failure, err := call[string]("proofFailure", outcomes)
	if err != nil {
		return nil, err
	}
	if failure != "" {
		return outcomes, &ProofError{failure, outcomes}
	}
	return outcomes, nil
}
