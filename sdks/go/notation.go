package lastro

import (
	"regexp"
	"sort"
	"strings"
)

// The readable notation (P-010): a deterministic, multi-line view of one proof for people,
// generated from LSL and never parsed back. It is byte for byte the TS SDK's renderProof.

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

var notationPrec = map[string]float64{
	"implies": 1, "iff": 1, "or": 2, "and": 3, "not": 4,
	"eq": 5, "neq": 5, "lt": 5, "le": 5, "gt": 5, "ge": 5, "in": 5,
	"add": 6, "sub": 6, "mul": 7,
}

var notationWord = map[string]string{
	"implies": "implies", "iff": "exactly when", "or": "or", "and": "and",
	"eq": "=", "neq": "!=", "lt": "<", "le": "<=", "gt": ">", "ge": ">=",
	"add": "+", "sub": "-", "mul": "*",
}

var notationAssoc = map[string]bool{"and": true, "or": true, "add": true, "mul": true}

func notationStr(s string) string {
	return `"` + strings.ReplaceAll(strings.ReplaceAll(s, `\`, `\\`), `"`, `\"`) + `"`
}

// NotationValue prints a constant: strings quoted, numbers and booleans as written.
func NotationValue(v any) string {
	switch x := v.(type) {
	case string:
		return notationStr(x)
	case bool:
		if x {
			return "true"
		}
		return "false"
	case nil:
		return "null"
	}
	if f, ok := Normalize(v).(float64); ok {
		return jsNumber(f)
	}
	return Stringify(v)
}

// NotationVar prints an input or output by its label, when the model gives one, else by its name.
func NotationVar(name string, model *Model) string {
	ns, rest := "", name
	if strings.HasPrefix(name, "in.") {
		ns, rest = "input", name[3:]
	} else if strings.HasPrefix(name, "out.") {
		ns, rest = "output", name[4:]
	}
	if ns == "" {
		return name
	}
	if model != nil {
		fs := model.Inputs
		if ns == "output" {
			fs = model.Outputs
		}
		if d, ok := fs.Get(rest); ok && d.Label != "" {
			return ns + " " + notationStr(d.Label)
		}
	}
	return ns + "." + rest
}

func notationPrecOf(e Expr) float64 {
	if e.Kind == "op" {
		if e.Name == "ite" {
			return 0
		}
		return notationPrec[e.Name]
	}
	return 9
}

// NotationExpr prints one expression on one line. parent is the precedence of the operator it
// sits in (0 at the top).
func NotationExpr(e Expr, model *Model) string { return notationExpr(e, model, 0, "") }

func notationExpr(e Expr, model *Model, parent float64, parentOp string) string {
	text := notationBare(e, model)
	if e.Kind != "op" {
		return text
	}
	p := notationPrecOf(e)
	mixed := e.Name == "and" && parentOp == "or"
	wrap := parent > 0 && (p < parent || (p == parent && !(e.Name == parentOp && notationAssoc[e.Name])) || e.Name == "ite" || mixed)
	if wrap {
		return "(" + text + ")"
	}
	return text
}

func notationBare(e Expr, model *Model) string {
	switch e.Kind {
	case "const":
		return NotationValue(e.Value)
	case "var":
		return NotationVar(e.Name, model)
	case "call":
		parts := make([]string, len(e.Args))
		for i, a := range e.Args {
			parts[i] = notationExpr(a, model, 0, "")
		}
		return e.Name + "(" + strings.Join(parts, ", ") + ")"
	}
	a := e.Args
	p := notationPrecOf(e)
	switch e.Name {
	case "not":
		return "not " + notationExpr(a[0], model, p, e.Name)
	case "ite":
		return "if " + notationExpr(a[0], model, 0, "") + " then " + notationExpr(a[1], model, 0, "") + " else " + notationExpr(a[2], model, 0, "")
	case "in":
		parts := make([]string, len(a)-1)
		for i, x := range a[1:] {
			parts[i] = notationExpr(x, model, 0, "")
		}
		return notationExpr(a[0], model, p+0.5, e.Name) + " is one of {" + strings.Join(parts, ", ") + "}"
	}
	tight := p + 0.5
	if notationAssoc[e.Name] {
		tight = p
	}
	parts := make([]string, len(a))
	for i, x := range a {
		par := tight
		if i == 0 && e.Name == "sub" {
			par = p - 0.5
		}
		parts[i] = notationExpr(x, model, par, e.Name)
	}
	return strings.Join(parts, " "+notationWord[e.Name]+" ")
}

// ConditionsOf returns the condition lines of one block: each top-level "and" on its own line.
func ConditionsOf(e Expr) []Expr {
	if e.Kind == "op" && e.Name == "and" {
		return e.Args
	}
	return []Expr{e}
}

// ConditionCount is how many condition lines a proof has: the number of quotes its Because holds.
func ConditionCount(c ProofCheck) int {
	if c.Kind == "scenario" {
		return 1
	}
	n := 0
	if c.Requires != nil {
		n += len(ConditionsOf(*c.Requires))
	}
	if c.Ensures != nil {
		n += len(ConditionsOf(*c.Ensures))
	}
	return n
}

var notationSpace = regexp.MustCompile(`\s+`)

func notationQuote(q string) string {
	return `-- "` + strings.TrimSpace(notationSpace.ReplaceAllString(q, " ")) + `"`
}

func scenarioInputs(c ProofCheck) ([]string, Env) {
	env := c.InputEnv()
	keys := make([]string, 0, len(env))
	for k := range env {
		keys = append(keys, k)
	}
	sort.SliceStable(keys, func(i, j int) bool { return utf16Less(keys[i], keys[j]) })
	return keys, env
}

// ScenarioLine prints a scenario on one line: its input, then its expectation.
func ScenarioLine(c ProofCheck, model *Model) string {
	keys, env := scenarioInputs(c)
	parts := make([]string, len(keys))
	for i, k := range keys {
		parts[i] = NotationVar("in."+k, model) + " = " + NotationValue(env[k])
	}
	return "given " + strings.Join(parts, ", ") + " expect " + NotationExpr(*c.Expect, model)
}

// RenderProof renders one proof in the readable notation.
func RenderProof(id, modelName string, check ProofCheck, because []string, model *Model) RenderedProof {
	out := []string{"proof " + id + " on " + modelName}
	lines := []QuotedLine{}
	n := 0
	quoteAt := func(i int) string {
		if i < len(because) && strings.TrimSpace(because[i]) != "" {
			return because[i]
		}
		return ""
	}
	cond := func(text string) {
		q := quoteAt(n)
		n++
		if q != "" {
			out = append(out, "  "+notationQuote(q))
		}
		out = append(out, text)
		if q != "" {
			lines = append(lines, QuotedLine{Line: len(out), Quote: q})
		}
	}
	// With several conditions, each one is an operand of the block's `and`: an `or`, an implication or an `if` is
	// parenthesized so the line cannot be misread. A single condition needs no parentheses.
	block := func(head string, e Expr) {
		out = append(out, head)
		conds := ConditionsOf(e)
		parent, parentOp := 0.0, ""
		if len(conds) > 1 {
			parent, parentOp = notationPrec["and"], "and"
		}
		for i, c := range conds {
			prefix := "  "
			if i > 0 {
				prefix = "  and "
			}
			cond(prefix + notationExpr(c, model, parent, parentOp))
		}
	}
	if check.Kind == "clause" {
		if check.Requires != nil {
			block("when", *check.Requires)
		}
		if check.Ensures != nil {
			block("ensures", *check.Ensures)
		}
	} else {
		q := quoteAt(0)
		if q != "" {
			out = append(out, notationQuote(q))
		}
		out = append(out, "given")
		if q != "" {
			lines = append(lines, QuotedLine{Line: len(out), Quote: q})
		}
		keys, env := scenarioInputs(check)
		for _, k := range keys {
			out = append(out, "  "+NotationVar("in."+k, model)+" = "+NotationValue(env[k]))
		}
		out = append(out, "expect", "  "+NotationExpr(*check.Expect, model))
	}
	return RenderedProof{Text: strings.Join(out, "\n"), Lines: lines}
}

// Render renders the proof in the readable notation.
func (p ProofEntry) Render(model *Model) RenderedProof {
	return RenderProof(p.ID, p.Model, p.Check, p.Because, model)
}
