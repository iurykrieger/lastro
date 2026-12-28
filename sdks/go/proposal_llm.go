package lastro

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
)

// The LLM steps of proposal/v1: extract (a proposal from prose, and the recombination of a feature's
// description) and derive (proofs for the approved intents). Prompts and schemas are
// generated from the TS SDK (prompts.go), and the user turns are built byte for byte like the
// TS SDK's, so both CLIs ask the same questions and find each other's handoff answers.

func proofView(u Feature) []obj {
	out := []obj{}
	for _, p := range u.Proofs {
		formal := ""
		if p.Check.Kind == "clause" {
			if p.Check.Requires != nil {
				formal = Show(*p.Check.Requires) + " => "
			}
			formal += Show(*p.Check.Ensures)
		} else {
			formal = Stringify(p.Check.Input) + " => " + Show(*p.Check.Expect)
		}
		out = append(out, obj{{"id", p.ID}, {"name", p.Name}, {"description", p.Description}, {"formal", formal}})
	}
	return out
}

// ProposeUserPrompt is the user turn of the propose step: the features and the prose.
func ProposeUserPrompt(prose string, features []Feature, previous *Proposal, models map[string]Model) string {
	cases := []obj{}
	for _, u := range features {
		o := obj{{"slug", u.Slug}, {"name", u.Name}, {"description", u.Description}}
		if len(u.Proofs) > 0 {
			o = append(o, kv{"proofs", proofView(u)})
		}
		cases = append(cases, o)
	}
	head := ""
	if previous != nil {
		if reviewed := PreviousReviewedIntents(*previous); len(reviewed) > 0 {
			head = ReviewedIntentsRule + "\n\n<reviewed-intents>\n" + StringifyIndent(reviewed) + "\n</reviewed-intents>\n\n"
		}
	}
	if previous != nil && previous.Problem != nil && previous.Problem.By != "" {
		reading := previous.Problem.Original
		if reading == "" {
			reading = previous.Problem.Text
		}
		head += PreviousProblemRule + "\n\n<previous-problem>\n" + reading + "\n</previous-problem>\n\n"
	}
	tail := ""
	if fields := ViewModels(models); len(fields) > 0 {
		tail = "\n\n<models>\n" + StringifyIndent(fields) + "\n</models>"
	}
	return head + "<features>\n" + StringifyIndent(cases) + "\n</features>" + tail + "\n\n<prose>\n" + prose + "\n</prose>"
}

// ViewModels are the models a view may name, with their input and output fields, sorted by name.
func ViewModels(models map[string]Model) []obj {
	names := make([]string, 0, len(models))
	for n := range models {
		names = append(names, n)
	}
	sort.Strings(names)
	out := []obj{}
	for _, n := range names {
		out = append(out, obj{{"name", n}, {"inputs", nonNil(models[n].Inputs.Names())}, {"outputs", nonNil(models[n].Outputs.Names())}})
	}
	return out
}

// PreviousReviewedIntents are the reviewed (not merely proposed) intents of a proposal, as a re-extraction
// request shows them. Same keys and order as the TS SDK.
func PreviousReviewedIntents(p Proposal) []obj {
	out := []obj{}
	for _, i := range p.Intents {
		if i.Status == "proposed" {
			continue
		}
		affects := []obj{}
		for _, a := range i.Affects() {
			x := obj{{"change", a.Change}, {"feature", FeatureSlugOf(p, a.Feature)}}
			if a.Sentence != nil {
				x = append(x, kv{"sentenceBefore", a.Sentence.Before}, kv{"sentenceAfter", a.Sentence.After})
			}
			affects = append(affects, x)
		}
		o := obj{{"slug", i.Slug}, {"status", i.Status}, {"description", i.Description}, {"affects", affects}, {"quote", i.Source.Quote}}
		if len(i.Kinds) > 0 {
			o = append(o, kv{"kinds", i.Kinds})
		}
		if len(i.Views) > 0 {
			o = append(o, kv{"views", i.Views})
		}
		out = append(out, o)
	}
	return out
}

func askInto(ctx context.Context, ask AskJSON, req AskRequest, out any) error {
	raw, err := ask(ctx, req)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("%s: unreadable answer: %w", req.Step, err)
	}
	return nil
}

// ExtractProposal asks the LLM for a proposal and checks its answer.
func ExtractProposal(ctx context.Context, ask AskJSON, in ProposeInput) (Proposal, error) {
	var out ProposeOut
	if err := askInto(ctx, ask, AskRequest{Step: "extract", System: ProposeSystem, User: ProposeUserPrompt(in.Prose, in.Features, in.Previous, in.Models), Schema: json.RawMessage(ProposeSchema)}, &out); err != nil {
		return Proposal{}, err
	}
	return ProposalFromExtraction(in, out)
}

// RecombineUserPrompt is the user turn of a recombination: the feature, its remaining intents and the reviewer's instructions.
func RecombineUserPrompt(p Proposal, feature, instructions string) (string, error) {
	for _, c := range p.Features {
		if c.Feature != feature && c.Slug != feature {
			continue
		}
		intents := []obj{}
		for _, i := range p.Intents {
			if contains(c.Intents, i.ID) && i.Status != "rejected" {
				change := i.Change
				if a := i.Affect(c.Feature); a != nil {
					change = a.Change
				}
				intents = append(intents, obj{{"id", i.ID}, {"change", change}, {"description", i.Description}})
			}
		}
		o := obj{{"feature", c.Feature}, {"name", c.Name}, {"before", c.Before}, {"intents", intents}}
		if instructions != "" {
			o = append(o, kv{"instructions", instructions})
		}
		return StringifyIndent(o), nil
	}
	return "", fmt.Errorf("%s is not touched by %s", feature, p.ID)
}

// Recombined is a feature's new name and description.
type Recombined struct {
	Name  string `json:"name"`
	After string `json:"after"`
}

// RecombineAfter asks the LLM to rewrite a feature's description from its remaining intents.
func RecombineAfter(ctx context.Context, ask AskJSON, p Proposal, feature, instructions string) (Recombined, error) {
	user, err := RecombineUserPrompt(p, feature, instructions)
	if err != nil {
		return Recombined{}, err
	}
	var out Recombined
	err = askInto(ctx, ask, AskRequest{Step: "extract", System: RecombineSystem, User: user, Schema: json.RawMessage(RecombineSchema)}, &out)
	return out, err
}

// DeriveProofsUserPrompt is the user turn of the derive step: models, subjects, the approved intents,
// the features they touch with their proofs, the decisions and what is not promised.
func DeriveProofsUserPrompt(p Proposal, features []Feature, setup ProofSetup) string {
	forward := ForwardIntents(p)
	touched := map[string]bool{}
	approved := []obj{}
	for _, i := range forward {
		affects := []obj{}
		for _, a := range i.Affects() {
			touched[a.Feature] = true
			affects = append(affects, obj{{"change", a.Change}, {"feature", a.Feature}, {"replaces", nonNil(a.Replaces)}})
		}
		o := obj{{"id", i.ID}, {"description", i.Description}, {"provability", i.Provability}}
		if i.BeyondProofReason != "" {
			o = append(o, kv{"beyondProofReason", i.BeyondProofReason})
		}
		approved = append(approved, append(o, kv{"affects", affects}))
	}
	cases := []obj{}
	for _, c := range p.Features {
		if !touched[c.Feature] {
			continue
		}
		var u Feature
		if x := findFeature(features, func(x Feature) bool { return x.ID == c.Feature }); x != nil {
			u = *x
		}
		cases = append(cases, obj{{"id", c.Feature}, {"change", c.Change}, {"name", c.Name}, {"before", c.Before}, {"after", c.after()}, {"proofs", proofView(u)}})
	}
	decisions := []obj{}
	for _, d := range p.Decisions {
		o := obj{{"question", d.Question}}
		k := d.Recommended
		if d.Chosen != nil {
			k = *d.Chosen
		}
		if k >= 0 && k < len(d.Options) {
			o = append(o, kv{"answer", d.Options[k].Label})
		}
		decisions = append(decisions, o)
	}
	models := obj{}
	for _, name := range setup.ModelOrder {
		models = append(models, kv{name, setup.Models[name]})
	}
	return StringifyIndent(obj{{"models", models}, {"subjects", nonNil(setup.Subjects)}, {"approvedIntents", approved}, {"features", cases}, {"decisions", decisions}, {"notPromised", nonNil(p.NotPromised)}})
}

// DeriveProofs asks the LLM for the proofs of the approved intents and checks its answer.
func DeriveProofs(ctx context.Context, ask AskJSON, p Proposal, features []Feature, setup ProofSetup, opts VerifyOptions) (Proposal, error) {
	var out DeriveV1Out
	if err := askInto(ctx, ask, AskRequest{Step: "derive", System: DeriveProofsSystem, User: DeriveProofsUserPrompt(p, features, setup), Schema: json.RawMessage(DeriveProofsSchema)}, &out); err != nil {
		return Proposal{}, err
	}
	return ProofsFromDerivation(p, features, setup, out, opts)
}

// DeriveFeatureProofsUserPrompt is the user turn of the derive step for established features, built like the TS
// SDK's deriveFeatureProofsUserPrompt.
func DeriveFeatureProofsUserPrompt(targets []Feature, features []Feature, setup ProofSetup) string {
	wanted := map[string]bool{}
	toProve := []obj{}
	for _, u := range targets {
		wanted[u.ID] = true
		toProve = append(toProve, obj{{"id", u.ID}, {"name", u.Name}, {"description", u.Description}})
	}
	proven := []obj{}
	for _, u := range features {
		if wanted[u.ID] || len(PassedProofs(u)) == 0 {
			continue
		}
		v := u
		v.Proofs = PassedProofs(u)
		proven = append(proven, obj{{"id", u.ID}, {"name", u.Name}, {"proofs", proofView(v)}})
	}
	models := obj{}
	for _, name := range setup.ModelOrder {
		models = append(models, kv{name, setup.Models[name]})
	}
	return StringifyIndent(obj{{"models", models}, {"subjects", nonNil(setup.Subjects)}, {"featuresToProve", toProve}, {"provenFeatures", proven}})
}

// DeriveFeatureProofs asks the LLM for proofs of established features (every one with no passed proof, or ids)
// and checks its answer.
func DeriveFeatureProofs(ctx context.Context, ask AskJSON, features []Feature, ids []string, setup ProofSetup) (FeatureDerivation, error) {
	targets, err := FeatureTargets(features, ids)
	if err != nil {
		return FeatureDerivation{}, err
	}
	if len(targets) == 0 {
		return FeatureDerivation{Features: []Feature{}, Derived: []ProofEntry{}, Unprovable: []Unprovable{}}, nil
	}
	var out FeatureDeriveOut
	if err := askInto(ctx, ask, AskRequest{Step: "derive", System: DeriveFeatureProofsSystem, User: DeriveFeatureProofsUserPrompt(targets, features, setup), Schema: json.RawMessage(DeriveFeatureProofsSchema)}, &out); err != nil {
		return FeatureDerivation{}, err
	}
	ids = []string{}
	for _, u := range targets {
		ids = append(ids, u.ID)
	}
	return ProofsFromFeatures(features, ids, setup, out)
}
