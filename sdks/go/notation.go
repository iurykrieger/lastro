package lastro

// The readable notation (P-010): a deterministic, multi-line view of one proof for people,
// generated from LSL and never parsed back.

// RenderedProof is a proof in the readable notation, with each condition line's quote.
type RenderedProof struct {
	Text  string       `json:"text"`
	Lines []QuotedLine `json:"lines"`
}

// QuotedLine is one condition line (1-based, in Text) and the words it comes from.
type QuotedLine struct {
	Line  int    `json:"line"`
	Quote string `json:"quote"`
}

// NotationValue prints a constant: strings quoted, numbers and booleans as written.
func NotationValue(v any) string {
	return rust[string]("notationValue", Normalize(v))
}

// NotationVar prints an input or output by its label, when the model gives one, else by its name.
func NotationVar(name string, model *Model) string {
	return rust[string]("notationVar", name, model)
}

// NotationExpr prints one expression on one line. parent is the precedence of the operator it
// sits in (0 at the top).
func NotationExpr(e Expr, model *Model) string {
	return rust[string]("notationExpr", e, model)
}

// ConditionsOf returns the condition lines of one block: each top-level "and" on its own line.
func ConditionsOf(e Expr) []Expr {
	return rust[[]Expr]("conditionsOf", e)
}

// ConditionCount is how many condition lines a proof has: the number of quotes its Because holds.
func ConditionCount(c ProofCheck) int {
	return rust[int]("conditionCount", c)
}

// ScenarioLine prints a scenario on one line: its input, then its expectation.
func ScenarioLine(c ProofCheck, model *Model) string {
	return rust[string]("scenarioLine", c.Input, c.Expect, model)
}

// RenderProof renders one proof in the readable notation.
func RenderProof(slug, modelName string, check ProofCheck, because []string, model *Model) RenderedProof {
	return rust[RenderedProof]("renderProof", obj{{"slug", slug}, {"model", modelName}, {"check", check}, {"because", because}}, model)
}

// Render renders the proof in the readable notation.
func (p ProofEntry) Render(model *Model) RenderedProof {
	return rust[RenderedProof]("renderProof", p, model)
}
