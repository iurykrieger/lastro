package lastro

import (
	"strings"
)

// Deterministic checks on a derived ProofPlan. The deriver may be an LLM; this
// is what keeps its output honest before anything is verified.

// PlanCheck is the result of CheckPlan.
type PlanCheck struct {
	Errors []string
	// Uncovered lists approved intents with no obligation at all. They become `gap` in the report.
	Uncovered []string
}

// PlanError lists the structural problems of a plan.
type PlanError struct{ Errors []string }

func (e *PlanError) Error() string {
	return "Invalid proof plan:\n - " + strings.Join(e.Errors, "\n - ")
}

// CheckPlan checks that only approved intents are cited, every expression uses only model
// variables, ids are unique and scenario inputs are in their domains.
func CheckPlan(artifact IntentArtifact, plan ProofPlan) PlanCheck {
	return rust[PlanCheck]("checkPlan", artifact, plan)
}

// ValidatePlan fails on structural errors and returns the uncovered intents (reported as gaps).
func ValidatePlan(artifact IntentArtifact, plan ProofPlan) ([]string, error) {
	return call[[]string]("validatePlan", artifact, plan)
}
