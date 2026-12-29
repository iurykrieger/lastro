package lastro

import (
	"encoding/json"
	"fmt"

	"sort"
)

// State-machine proofs: a port of the TS SDK's machine.ts (breadth-first exploration, random walks, statecharts).
//
// A machine model has shared state variables, per-actor (local) variables, an initial state and events with finite
// inputs. Actors are copies of the same process: their events interleave in every possible order. The code under
// proof is a step function from a state and an event, raised by an actor, to the next state (nil when the event is
// not enabled there). Exploration is breadth first in one canonical order (actors ascending, events by name, inputs
// in domain order), so every engine visits the same states and finds the same shortest counterexample. A space of at
// most Limit reachable states is visited completely and proves; a larger one is walked at random with a fixed seed
// and only evidences, unless Z3, cvc5 or Lean proves it from the transitions.

// MachineModel is a state machine: shared and per-actor variables, the initial values and the events.
type MachineModel struct {
	Name    string            `json:"name"`
	Kind    string            `json:"kind"`
	State   Fields            `json:"state"`
	Local   Fields            `json:"local,omitempty"`
	Actors  int               `json:"actors,omitempty"`
	Initial Env               `json:"initial"`
	Events  map[string]Fields `json:"events"`
	// Transitions are kept as written (the engine proves large spaces from them).
	Transitions json.RawMessage `json:"transitions,omitempty"`
}

// IsMachine is true for a model with "kind": "machine".
func IsMachine(raw json.RawMessage) bool {
	var k struct {
		Kind string `json:"kind"`
	}
	return json.Unmarshal(raw, &k) == nil && k.Kind == "machine"
}

// MachineClause is an invariant (Holds), a step clause (Requires, Ensures) or a reachability condition (Condition).
type MachineClause struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"` // invariant | step | reach
	Description string `json:"description,omitempty"`
	Holds       *Expr  `json:"holds,omitempty"`
	Requires    *Expr  `json:"requires,omitempty"`
	Ensures     *Expr  `json:"ensures,omitempty"`
	Condition   *Expr  `json:"condition,omitempty"`
	// Lean is the proof of the clause in Lean 4 (tactics), for when it comes to Lean.
	Lean string `json:"lean,omitempty"`
}

// MachineStep is the code under proof: nil when the event is not enabled in that state.
type MachineStep func(input Env) (Env, error)

// MachineEvent is one event raised by one actor.
type MachineEvent struct {
	Actor int    `json:"actor"`
	Event string `json:"event"`
	Input Env    `json:"input"`
}

// MachineClauseResult is one clause's verdict, with its path when there is one.
type MachineClauseResult struct {
	ClauseID string `json:"clauseId"`
	Kind     string `json:"kind"`
	Verdict  string `json:"verdict"`
	Evidence string `json:"evidence"`
	Method   string `json:"method"` // bfs | z3 | cvc5 | lean | random-walk | conflict
	// Checked is the states visited (bfs) or steps taken (random walks); for a step clause, the steps it applied to.
	Checked                 int            `json:"checked"`
	Path                    []MachineEvent `json:"path,omitempty"`
	State                   Env            `json:"state,omitempty"`
	FailureRateUpperBound95 *float64       `json:"failureRateUpperBound95,omitempty"`
	Note                    string         `json:"note,omitempty"`
	Tried                   []Tried        `json:"tried,omitempty"`
}

// MachineReport is the result of exploring a machine.
type MachineReport struct {
	// Engine decided every verdict: its name and version.
	Engine      string                `json:"engine"`
	Model       string                `json:"model"`
	Method      string                `json:"method"`
	States      int                   `json:"states"`
	Transitions int                   `json:"transitions"`
	Complete    bool                  `json:"complete"`
	Clauses     []MachineClauseResult `json:"clauses"`
	Errors      []string              `json:"errors"`
	// Setup is why the code cannot run on this machine: nothing was run.
	Setup *string `json:"setup,omitempty"`
}

// MachineOptions bound the exploration; zero values take the engine's defaults.
type MachineOptions struct {
	Limit int     `json:"limit,omitempty"`
	Walks int     `json:"walks,omitempty"`
	Depth int     `json:"depth,omitempty"`
	Seed  *uint32 `json:"seed,omitempty"`
}

func (m MachineModel) actors() int {
	if m.Actors < 1 {
		return 1
	}
	return m.Actors
}

func (m MachineModel) eventNames() []string {
	names := make([]string, 0, len(m.Events))
	for k := range m.Events {
		names = append(names, k)
	}
	sort.Strings(names)
	return names
}

// MachineProblems lists what is wrong with a model: infinite domains, no events, an initial value out of its domain.
func MachineProblems(m MachineModel) []string {
	return rust[[]string]("machineProblems", m)
}

// ExploreMachine explores a machine against its clauses with the code's step function.
func ExploreMachine(m MachineModel, step MachineStep, clauses []MachineClause, opts MachineOptions) (MachineReport, error) {
	var report MachineReport
	err := runEngine(obj{{"machine", obj{{"machine", m}, {"clauses", nonNil(clauses)}, {"options", opts}}}}, Subject(step), &report)
	return report, err
}

// TableStep answers from a recorded step table (each step input with the next state, or nil when not enabled).
func TableStep(rows []StepRow) MachineStep {
	return MachineStep(TableSubject(tableRows(rows)))
}

// StepRow is one step the code was asked about: the step input and the next state it returned (nil: not enabled).
type StepRow struct {
	Input  Env `json:"input"`
	Output Env `json:"output"`
}

// ---------------------------------------------------------------------------
// Statechart
// ---------------------------------------------------------------------------

// StatechartState is one valuation of a region's variables.
type StatechartState struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	Initial   bool   `json:"initial"`
	Forbidden bool   `json:"forbidden"`
}

// StatechartTransition is one transition of a region, labelled with its event.
type StatechartTransition struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Event  string `json:"event"`
	OnPath bool   `json:"onPath"`
}

// StatechartRegion is the shared state ("shared") or one actor's own variables ("actor <k>").
type StatechartRegion struct {
	Name        string                 `json:"name"`
	States      []StatechartState      `json:"states"`
	Transitions []StatechartTransition `json:"transitions"`
}

// Statechart is the machine as the user sees it, one region for the shared state and one per actor.
type Statechart struct {
	Model   string             `json:"model"`
	Regions []StatechartRegion `json:"regions"`
}

// MachineStatechart draws the machine: states forbidden by an invariant are marked and the path's edges flagged.
func MachineStatechart(m MachineModel, step MachineStep, clauses []MachineClause, path []MachineEvent) (Statechart, error) {
	var r struct{ Chart Statechart }
	err := runEngine(obj{{"chart", obj{{"machine", m}, {"clauses", nonNil(clauses)}, {"path", nonNil(path)}}}}, Subject(step), &r)
	return r.Chart, err
}

// MermaidStatechart is the statechart in Mermaid (stateDiagram-v2), one concurrent region per actor.
func MermaidStatechart(c Statechart) string {
	return rust[string]("mermaidStatechart", c)
}

// StepModel is the model a step clause is written against: in.* the state, the actor's locals, the actor, the event
// and its inputs; out.* the next state and the actor's locals.
func StepModel(m MachineModel) Model {
	set := func(fs Fields, name string, d Domain) Fields {
		for i := range fs {
			if fs[i].Name == name {
				fs[i].Domain = d
				return fs
			}
		}
		return append(fs, Field{Name: name, Domain: d})
	}
	in := Fields{}
	for _, f := range append(append(Fields{}, m.State...), m.Local...) {
		in = set(in, f.Name, f.Domain)
	}
	lo, hi := 1.0, float64(m.actors())
	in = set(in, "actor", Domain{Type: "int", Min: &lo, Max: &hi})
	events := []any{}
	for _, e := range m.eventNames() {
		events = append(events, e)
	}
	in = set(in, "event", Domain{Type: "enum", Values: events})
	for _, e := range m.eventNames() {
		for _, f := range m.Events[e] {
			in = set(in, f.Name, f.Domain)
		}
	}
	out := Fields{}
	for _, f := range append(append(Fields{}, m.State...), m.Local...) {
		out = set(out, f.Name, f.Domain)
	}
	return Model{Name: m.Name, Inputs: in, Outputs: out}
}

// StateModel is the model an invariant or a reachability condition is written against (in.* = the whole state).
func StateModel(m MachineModel) Model {
	in := append(Fields{}, m.State...)
	for k := 1; k <= m.actors(); k++ {
		for _, f := range m.Local {
			in = append(in, Field{Name: fmt.Sprintf("%s_%d", f.Name, k), Domain: f.Domain})
		}
	}
	return Model{Name: m.Name, Inputs: in, Outputs: Fields{}}
}

// MachineClauseProblems validates a clause's expressions against the machine.
func MachineClauseProblems(m MachineModel, c MachineClause) []string {
	return rust[[]string]("machineClauseProblems", m, c)
}
