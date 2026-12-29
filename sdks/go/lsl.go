package lastro

import (
	"bytes"
	"encoding/json"

	"slices"
)

// LSL, the Lastro Spec Language: a JSON expression AST shared by every engine.
// It is never eval'ed: the engine interprets it.
//
// Variables are namespaced: in.<name> for model inputs, out.<name> for
// outputs. Inside a def body, parameters are referenced by bare name.

// Expr is one LSL node: {"var"}, {"const"}, {"op","args"}, {"call","args"}, {"forall","in","body"} or {"exists","in","body"}.
type Expr struct {
	Kind  string // "var" | "const" | "op" | "call" | "forall" | "exists"
	Name  string // variable name (of the item, in a quantifier), operator or def name
	Value any    // the constant, for "const"
	Args  []Expr // of a quantifier: its list and its body
	// raw is a node this SDK has no fields for (JSON that is no expression), kept as it was read.
	raw json.RawMessage
}

// Ops lists the LSL operators in the TS SDK's order.
var Ops = []string{"and", "or", "not", "implies", "iff", "eq", "neq", "lt", "le", "gt", "ge", "add", "sub", "mul", "ite", "in",
	"div", "mod", "length", "concat", "substring", "startsWith", "endsWith", "contains", "item"}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

func lit(v any) Expr {
	if e, ok := v.(Expr); ok {
		return e
	}
	return C(v)
}

// In is the model input in.<name>.
func In(name string) Expr { return Expr{Kind: "var", Name: "in." + name} }

// Out is the model output out.<name>.
func Out(name string) Expr { return Expr{Kind: "var", Name: "out." + name} }

// V is a bare variable (a def parameter).
func V(name string) Expr { return Expr{Kind: "var", Name: name} }

// C is a constant: a bool, a number or a string.
func C(v any) Expr { return Expr{Kind: "const", Value: Normalize(v)} }

func op(name string, args ...Expr) Expr { return Expr{Kind: "op", Name: name, Args: args} }

func And(args ...Expr) Expr     { return op("and", args...) }
func Or(args ...Expr) Expr      { return op("or", args...) }
func Not(a Expr) Expr           { return op("not", a) }
func Implies(a, b Expr) Expr    { return op("implies", a, b) }
func Iff(a, b Expr) Expr        { return op("iff", a, b) }
func Eq(a, b any) Expr          { return op("eq", lit(a), lit(b)) }
func Neq(a, b any) Expr         { return op("neq", lit(a), lit(b)) }
func Lt(a, b any) Expr          { return op("lt", lit(a), lit(b)) }
func Le(a, b any) Expr          { return op("le", lit(a), lit(b)) }
func Gt(a, b any) Expr          { return op("gt", lit(a), lit(b)) }
func Ge(a, b any) Expr          { return op("ge", lit(a), lit(b)) }
func Add(args ...any) Expr      { return op("add", lits(args)...) }
func Sub(a, b any) Expr         { return op("sub", lit(a), lit(b)) }
func Mul(args ...any) Expr      { return op("mul", lits(args)...) }
func Ite(c Expr, a, b any) Expr { return op("ite", c, lit(a), lit(b)) }

// Div is a whole division: the rest, Mod, is never negative, and dividing by zero is an error.
func Div(a, b any) Expr { return op("div", lit(a), lit(b)) }
func Mod(a, b any) Expr { return op("mod", lit(a), lit(b)) }

// Length of a text, in characters, or of a list.
func Length(a any) Expr { return op("length", lit(a)) }

// Concat joins texts, or lists.
func Concat(args ...any) Expr { return op("concat", lits(args)...) }

// Substring is what lies inside the text from start, length characters long.
func Substring(text, start, length any) Expr {
	return op("substring", lit(text), lit(start), lit(length))
}
func StartsWith(text, prefix any) Expr { return op("startsWith", lit(text), lit(prefix)) }
func EndsWith(text, suffix any) Expr   { return op("endsWith", lit(text), lit(suffix)) }

// Contains is a text inside a text, or an item inside a list.
func Contains(in, what any) Expr { return op("contains", lit(in), lit(what)) }

// Item is the item of a list at a position, from 0; a position outside the list is an error.
func Item(list, position any) Expr { return op("item", lit(list), lit(position)) }

// ForAll holds when the body holds for every item of the list, which it reads as V(item).
func ForAll(item string, list, body Expr) Expr {
	return Expr{Kind: "forall", Name: item, Args: []Expr{list, body}}
}

// Exists holds when the body holds for some item of the list, which it reads as V(item).
func Exists(item string, list, body Expr) Expr {
	return Expr{Kind: "exists", Name: item, Args: []Expr{list, body}}
}

// OneOf is a ∈ {values...}.
func OneOf(a Expr, values ...any) Expr { return op("in", append([]Expr{a}, lits(values)...)...) }

// Call applies a def of the model.
func Call(name string, args ...Expr) Expr { return Expr{Kind: "call", Name: name, Args: args} }

func lits(vs []any) []Expr {
	out := make([]Expr, len(vs))
	for i, v := range vs {
		out[i] = lit(v)
	}
	return out
}

// ---------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------

func (e Expr) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	switch e.Kind {
	case "var":
		b.WriteString(`{"var":` + jsString(e.Name) + `}`)
	case "const":
		v, err := json.Marshal(e.Value)
		if err != nil {
			return nil, err
		}
		b.WriteString(`{"const":`)
		b.Write(v)
		b.WriteByte('}')
	case "op", "call":
		b.WriteString(`{"` + e.Kind + `":` + jsString(e.Name) + `,"args":`)
		args, err := json.Marshal(nonNil(e.Args))
		if err != nil {
			return nil, err
		}
		b.Write(args)
		b.WriteByte('}')
	case "forall", "exists":
		return json.Marshal(obj{{e.Kind, e.Name}, {"in", e.Args[0]}, {"body", e.Args[1]}})
	default:
		if e.raw == nil {
			return []byte("null"), nil
		}
		return e.raw, nil
	}
	return b.Bytes(), nil
}

// UnmarshalJSON never refuses a node: ValidateExpr reports what is wrong with it.
func (e *Expr) UnmarshalJSON(data []byte) error {
	*e = Expr{raw: slices.Clone(data)}
	var n struct {
		Var, Op, Call, Forall, Exists *string
		In, Body                      *Expr
		Const                         json.RawMessage
		Args                          *[]Expr
	}
	var keys map[string]json.RawMessage
	if json.Unmarshal(data, &keys) != nil || json.Unmarshal(data, &n) != nil {
		return nil
	}
	switch {
	case len(keys) == 1 && n.Var != nil:
		*e = Expr{Kind: "var", Name: *n.Var}
	case len(keys) == 1 && n.Const != nil:
		var v any
		_ = json.Unmarshal(n.Const, &v)
		*e = Expr{Kind: "const", Value: v}
	case len(keys) == 2 && n.Op != nil && n.Args != nil:
		*e = Expr{Kind: "op", Name: *n.Op, Args: *n.Args}
	case len(keys) == 2 && n.Call != nil && n.Args != nil:
		*e = Expr{Kind: "call", Name: *n.Call, Args: *n.Args}
	case len(keys) == 3 && n.Forall != nil && n.In != nil && n.Body != nil:
		*e = ForAll(*n.Forall, *n.In, *n.Body)
	case len(keys) == 3 && n.Exists != nil && n.In != nil && n.Body != nil:
		*e = Exists(*n.Exists, *n.In, *n.Body)
	}
	return nil
}

// ParseExpr reads an LSL expression from JSON text.
func ParseExpr(text string) (Expr, error) {
	var e Expr
	if err := json.Unmarshal([]byte(text), &e); err != nil {
		return Expr{}, err
	}
	return e, nil
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

// LslError is an evaluation error (unbound variable, wrong type...).
type LslError struct{ Msg string }

func (e *LslError) Error() string { return e.Msg }

// EvalContext is what an expression is evaluated against.
type EvalContext struct {
	Input  Env  `json:"input"`
	Output Env  `json:"output"`
	Defs   Defs `json:"defs,omitempty"`
}

// Evaluate computes the value of e.
func Evaluate(e Expr, ctx EvalContext) (any, error) {
	return call[any]("evaluate", e, ctx)
}

// Holds evaluates e and requires a boolean.
func Holds(e Expr, ctx EvalContext) (bool, error) {
	return call[bool]("holds", e, ctx)
}

// ---------------------------------------------------------------------------
// Static validation
// ---------------------------------------------------------------------------

// ValidateExpr returns the problems that make e ill-formed for the model; empty means well-formed.
func ValidateExpr(e Expr, model Model, locals []string, path string) []string {
	return rust[[]string]("validateExpr", e, model, locals, path)
}

// FreeVars lists the variables an expression mentions, sorted.
func FreeVars(e Expr) []string {
	return rust[[]string]("freeVars", e)
}

func contains(xs []string, x string) bool {
	for _, y := range xs {
		if y == x {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------------------
// Pretty printing
// ---------------------------------------------------------------------------

// Show renders e in the notation of the TS SDK's show(): in.password = "right" ⇒ out.token.
func Show(e Expr) string {
	return rust[string]("show", e)
}

// ---------------------------------------------------------------------------
// SMT-LIB2 export
// ---------------------------------------------------------------------------

// ToSmtLib compiles requires ⇒ ensures into an SMT-LIB2 script asserting its negation; `unsat`
// means the clause holds for every input/output the domains allow.
func ToSmtLib(model Model, requires *Expr, ensures Expr) (string, error) {
	return call[string]("toSmtLib", model, obj{{"requires", requires}, {"ensures", ensures}})
}
