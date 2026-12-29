package lastro

// Reused is a result a run took from an earlier one, with the date of that run.
type Reused struct {
	Proof string `json:"proof"`
	At    string `json:"at"`
}

// ReusedOf is the results a run reused from earlier runs.
func ReusedOf(outcomes []ProofOutcome) []Reused {
	return rust[[]Reused]("reusedOf", outcomes)
}
