package lastro

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
)

// What the thin functions of this SDK share: a review's actions, and running the code the proofs are about.

// act does one thing in a review; after a failure nothing more is done, and Done returns the error.
func (r *Review) act(action obj) *Review {
	if r.err == nil {
		var next IntentArtifact
		if next, r.err = call[IntentArtifact]("reviewArtifact", r.a, r.reviewer, action); r.err == nil {
			r.a = next
		}
	}
	return r
}

func (r *ProposalReview) act(action obj) *ProposalReview {
	if r.err == nil {
		var next Proposal
		if next, r.err = call[Proposal]("review", r.p, r.reviewer, action); r.err == nil {
			r.p = next
		}
	}
	return r
}

func fromExtraction(in ProposeInput, out any) (Proposal, error) {
	r, err := call[struct {
		Proposal Proposal
		Warnings []string
	}]("proposalFromExtraction", obj{{"slug", orNull(in.Slug)}, {"prose", in.Prose}, {"submittedBy", in.SubmittedBy}, {"features", nonNil(in.Features)}, {"policy", in.Policy}, {"models", in.Models}}, out)
	if in.Warnings != nil {
		*in.Warnings = append(*in.Warnings, r.Warnings...)
	}
	return r.Proposal, err
}

func slugsOf(features []Feature) []string {
	out := make([]string, len(features))
	for i, f := range features {
		out[i] = f.Slug
	}
	return out
}

func keyOf(e Env) string {
	key, _ := json.Marshal(NormalizeEnv(e))
	return string(key)
}

func tableRows(steps []StepRow) []Row {
	out := make([]Row, len(steps))
	for i, s := range steps {
		out[i] = Row(s)
	}
	return out
}

// models are the models and machines, in ModelOrder and then by name.
func (s ProofSetup) models() obj {
	out := obj{}
	add := func(k string) {
		if slices.ContainsFunc(out, func(x kv) bool { return x.k == k }) {
			return
		}
		if m, ok := s.Models[k]; ok {
			out = append(out, kv{k, m})
		} else if m, ok := s.Machines[k]; ok {
			out = append(out, kv{k, m})
		}
	}
	for _, k := range slices.Concat(s.ModelOrder, slices.Sorted(maps.Keys(s.Models)), slices.Sorted(maps.Keys(s.Machines))) {
		add(k)
	}
	return out
}

func (s ProofSetup) json() obj { return obj{{"models", s.models()}, {"subjects", nonNil(s.Subjects)}} }

// runWork asks the engine what a run needs, runs it with the subjects of o and returns the outcomes in the order of the
// proofs, and the diagrams of the machines when draw asks for them. name is the call that says what to run.
func runWork(o RunOptions, draw bool, name string, args ...any) ([]ProofOutcome, map[string]string, error) {
	models := ProofSetup{Models: o.Models, Machines: o.Machines}.models()
	work, err := call[struct {
		Proofs []RoleProof
		Driven []int
		Pairs  []struct {
			Model, Subject string
			Proofs         []int
		}
		Known [][2]json.RawMessage
	}](name, append(args, models, slices.Sorted(maps.Keys(o.Subjects)))...)
	if err != nil {
		return nil, nil, err
	}
	outcomes, charts := make([]ProofOutcome, len(work.Proofs)), map[string]string{}
	keep := func(i int, r any) (err error) {
		outcomes[i], err = call[ProofOutcome]("outcome", work.Proofs[i], r)
		return err
	}
	for _, k := range work.Known {
		var i int
		if err := json.Unmarshal(k[0], &i); err != nil {
			return nil, nil, err
		}
		if err := keep(i, k[1]); err != nil {
			return nil, nil, err
		}
	}
	for _, i := range work.Driven {
		r := DrivenOutcome{Verdict: "not-run", Note: "no driver runner: driven scenarios and properties run with Drivers"}
		if o.Drive != nil {
			r, err = o.Drive.Run(context.Background(), work.Proofs[i].Proof)
			if se := setupErrorOf(err); se != nil {
				r = DrivenOutcome{Verdict: "not-run", Note: "setup: " + se.Error()}
			} else if err != nil {
				r = DrivenOutcome{Verdict: "violated", Note: err.Error()}
			}
		}
		if err := keep(i, r); err != nil {
			return nil, nil, err
		}
	}
	for _, pair := range work.Pairs {
		proofs, drawn := []ProofEntry{}, []string{}
		for _, i := range pair.Proofs {
			x := work.Proofs[i]
			proofs = append(proofs, x.Proof)
			if draw && x.Role == "proposal" && x.Proof.Check.Kind == "machine" {
				drawn = append(drawn, x.Proof.Slug)
			}
		}
		m := slices.IndexFunc(models, func(x kv) bool { return x.k == pair.Model })
		if m < 0 {
			return nil, nil, fmt.Errorf("no model %s", pair.Model)
		}
		var r struct {
			Outcomes []json.RawMessage
			Chart    string
		}
		request := obj{{"model", models[m].v}, {"proofs", proofs}, {"drawn", drawn}, {"options", o.Verify.engineOptions()}}
		if err := runEngine(obj{{"pair", request}}, o.Subjects[pair.Subject], &r); err != nil {
			return nil, nil, err
		}
		for _, x := range r.Outcomes {
			var of struct{ Proof string }
			if err := json.Unmarshal(x, &of); err != nil {
				return nil, nil, err
			}
			i := slices.IndexFunc(proofs, func(p ProofEntry) bool { return p.Slug == of.Proof })
			if err := keep(pair.Proofs[i], x); err != nil {
				return nil, nil, err
			}
		}
		if r.Chart != "" && charts[pair.Model] == "" {
			charts[pair.Model] = r.Chart
		}
	}
	return outcomes, charts, nil
}
