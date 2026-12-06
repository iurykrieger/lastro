package lastro

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// Quotes for established proofs (lastro derive --quotes, P-010): link every proof with no quotes
// to the words it checks. Only Because changes; checks and verdicts stay.

// QuoteTarget is an established proof with no quotes, and the text its quotes must come from.
type QuoteTarget struct {
	Proof ProofEntry
	Text  string
}

// QuoteProofsOut is the derive step's answer for quotes.
type QuoteProofsOut struct {
	Proofs []struct {
		Proof   string   `json:"proof"`
		Because []string `json:"because"`
	} `json:"proofs"`
}

// QuoteBackfill is the use cases whose proofs gained quotes, and the proofs quoted.
type QuoteBackfill struct {
	UseCases []UseCase `json:"useCases"`
	Quoted   []string  `json:"quoted"`
}

// ConditionLines returns a proof's condition lines in the readable notation, in the order its
// quotes follow.
func ConditionLines(p ProofEntry, model *Model) []string {
	c := p.Check
	// A prompt, so the one-line symbol notation (Show) the other prompts use, not the readable notation.
	if c.Kind == "scenario" {
		keys, env := scenarioInputs(c)
		parts := make([]string, len(keys))
		for i, k := range keys {
			parts[i] = "in." + k + " = " + NotationValue(env[k])
		}
		return []string{"given " + strings.Join(parts, ", ") + "; expect " + Show(*c.Expect)}
	}
	if c.Kind == "driven" {
		steps := drivenSteps(c)
		out := make([]string, len(steps))
		for i, s := range steps {
			in, _ := CanonicalJSON(rawObject(s.Input))
			ex, _ := CanonicalJSON(rawObject(s.Expect))
			out[i] = "step " + strconv.Itoa(i+1) + ": given " + in + "; expect " + ex
		}
		return out
	}
	conds := []Expr{}
	if c.Kind == "property" && c.Invariant != nil {
		conds = append(conds, ConditionsOf(*c.Invariant)...)
	}
	if c.Requires != nil {
		conds = append(conds, ConditionsOf(*c.Requires)...)
	}
	if c.Ensures != nil {
		conds = append(conds, ConditionsOf(*c.Ensures)...)
	}
	out := make([]string, len(conds))
	for i, e := range conds {
		out[i] = Show(e)
	}
	return out
}

// QuoteTargets lists every proof of the use cases with no quotes, with its text: the description of
// the intent it checks (from the proposal that derived it), or else its use case's.
func QuoteTargets(useCases []UseCase, proposals []Proposal) []QuoteTarget {
	intents := map[string]string{}
	for _, p := range proposals {
		for _, i := range p.Intents {
			intents[i.ID] = i.Description
		}
	}
	out := []QuoteTarget{}
	for _, u := range useCases {
		for _, pr := range u.Proofs {
			if len(pr.Because) > 0 {
				continue
			}
			text := u.Description
			if d, ok := intents[pr.Intent]; ok && pr.Intent != "" && d != "" {
				text = d
			}
			out = append(out, QuoteTarget{Proof: pr, Text: text})
		}
	}
	return out
}

// QuotesFromAnswer checks the quotes and attaches them. The checks themselves never change.
func QuotesFromAnswer(useCases []UseCase, targets []QuoteTarget, out QuoteProofsOut) (QuoteBackfill, error) {
	problems := []string{}
	byID := map[string]QuoteTarget{}
	for _, t := range targets {
		byID[t.Proof.ID] = t
	}
	got := map[string][]string{}
	answered := map[string]bool{}
	for _, x := range out.Proofs {
		answered[x.Proof] = true
		t, ok := byID[x.Proof]
		if !ok {
			problems = append(problems, fmt.Sprintf("%s: not one of the proofs to quote", x.Proof))
			continue
		}
		if len(x.Because) == 0 {
			problems = append(problems, fmt.Sprintf("%s.because: needs %d quote(s), got 0", x.Proof, ConditionCount(t.Proof.Check)))
			continue
		}
		if b := BecauseFromAnswer(x.Proof, x.Because, t.Proof.Check, t.Text, &problems); b != nil {
			got[x.Proof] = b
		}
	}
	for _, t := range targets {
		if !answered[t.Proof.ID] {
			problems = append(problems, fmt.Sprintf("%s: no quotes returned", t.Proof.ID))
		}
	}
	if len(problems) > 0 {
		return QuoteBackfill{}, &ProposalError{Problems: problems}
	}
	changed := []UseCase{}
	for _, u := range useCases {
		touched := false
		v := u
		v.Proofs = make([]ProofEntry, len(u.Proofs))
		for i, pr := range u.Proofs {
			if b, ok := got[pr.ID]; ok {
				pr.Because = b
				touched = true
			}
			v.Proofs[i] = pr
		}
		if touched {
			changed = append(changed, v)
		}
	}
	// Report in the order the targets were listed, as the TS SDK does.
	ordered := []string{}
	for _, t := range targets {
		if _, ok := got[t.Proof.ID]; ok {
			ordered = append(ordered, t.Proof.ID)
		}
	}
	return QuoteBackfill{UseCases: changed, Quoted: ordered}, nil
}

// QuoteProofsUserPrompt is the user prompt of the quotes step.
func QuoteProofsUserPrompt(targets []QuoteTarget, models map[string]Model) string {
	list := []obj{}
	for _, t := range targets {
		var m *Model
		if x, ok := models[t.Proof.Model]; ok {
			m = &x
		}
		list = append(list, obj{{"proof", t.Proof.ID}, {"text", t.Text}, {"conditions", ConditionLines(t.Proof, m)}})
	}
	return StringifyIndent(obj{{"proofs", list}})
}

// QuoteProofs asks the LLM (step "derive") for the quotes of every established proof with none.
func QuoteProofs(ctx context.Context, ask AskJSON, useCases []UseCase, proposals []Proposal, models map[string]Model) (QuoteBackfill, error) {
	targets := QuoteTargets(useCases, proposals)
	if len(targets) == 0 {
		return QuoteBackfill{UseCases: []UseCase{}, Quoted: []string{}}, nil
	}
	var out QuoteProofsOut
	if err := askInto(ctx, ask, AskRequest{Step: "derive", System: QuoteProofsSystem, User: QuoteProofsUserPrompt(targets, models), Schema: json.RawMessage(QuoteProofsSchema)}, &out); err != nil {
		return QuoteBackfill{}, err
	}
	return QuotesFromAnswer(useCases, targets, out)
}

// rawObject keeps an empty object as {} rather than null.
func rawObject(o map[string]json.RawMessage) map[string]json.RawMessage {
	if o == nil {
		return map[string]json.RawMessage{}
	}
	return o
}
