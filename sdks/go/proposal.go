package lastro

// Features, proposals, intents and proofs (proposal/v1), field for field the TS
// SDK's (sdks/typescript/src/proposal.ts), so the CLIs share a .lastro/ workspace
// and compute the same hashes.
//
//	prose ─▶ PROPOSAL ─extract─▶ INTENTS (add / modify / remove one feature) ─▶ review ─▶ approve
//	      ─derive─▶ PROOFS (pending) ─▶ code (anyone) ─▶ prove (+ every feature's proofs) ─▶ apply
//
// Everything here is deterministic: the LLM answers come in through
// ProposalFromExtraction and ProofsFromDerivation, which check them before
// anything is kept. Proofs run on the existing engine: each (model, subject)
// group becomes a ProofPlan over a synthetic approved artifact.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
)

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

// ChangeKinds are what an intent does to its feature.
var ChangeKinds = []string{"add", "modify", "remove"}

// ProposalPolicy is how proposals are reviewed (the `review` block of .lastro.yaml).
type ProposalPolicy struct {
	// Approvals is how many distinct reviewers must approve each intent. Default 1.
	Approvals int `json:"approvals"`
	// SubmitterCanApprove says whether the person who submitted the prose counts as a reviewer. Default true.
	SubmitterCanApprove bool `json:"submitterCanApprove"`
}

// DefaultPolicy is one approval, and the submitter counts.
var DefaultPolicy = ProposalPolicy{Approvals: 1, SubmitterCanApprove: true}

// ProofCheck is a clause ("requires ⇒ ensures" for every input), a scenario (one input and an expectation), a
// state-machine clause (machine), a scenario driven through a surface (driven) or a property over action sequences.
type ProofCheck struct {
	Kind        string   `json:"kind"` // clause | scenario | machine | driven | property
	Requires    *Expr    `json:"requires,omitempty"`
	Ensures     *Expr    `json:"ensures,omitempty"`
	Assumptions []string `json:"assumptions,omitempty"`
	// Input keeps the key order it was written in, as the TS SDK does.
	Input  json.RawMessage `json:"input,omitempty"`
	Expect *Expr           `json:"expect,omitempty"`
	// Clause is the machine clause: invariant, step or reach.
	Clause string `json:"clause,omitempty"`
	// Surface ({kind, locator}), Steps ([{input, expect, reference?}]) and Actions are kept as written.
	Surface   json.RawMessage `json:"surface,omitempty"`
	Steps     json.RawMessage `json:"steps,omitempty"`
	Tolerance float64         `json:"tolerance,omitempty"`
	Actions   json.RawMessage `json:"actions,omitempty"`
	Invariant *Expr           `json:"invariant,omitempty"`
	Machine   string          `json:"machine,omitempty"`
	Events    []string        `json:"events,omitempty"`
}

func (c ProofCheck) MarshalJSON() ([]byte, error) {
	switch c.Kind {
	case "scenario":
		input := c.Input
		if len(input) == 0 {
			input = json.RawMessage("{}")
		}
		return json.Marshal(obj{{"kind", c.Kind}, {"input", input}, {"expect", c.Expect}})
	case "machine":
		o := obj{{"kind", c.Kind}, {"clause", c.Clause}}
		if c.Requires != nil {
			o = append(o, kv{"requires", c.Requires})
		}
		return json.Marshal(append(o, kv{"ensures", c.Ensures}))
	case "driven":
		o := obj{{"kind", c.Kind}, {"surface", c.Surface}, {"steps", c.Steps}}
		if c.Tolerance != 0 {
			o = append(o, kv{"tolerance", c.Tolerance})
		}
		return json.Marshal(o)
	case "property":
		o := obj{{"kind", c.Kind}, {"surface", c.Surface}, {"actions", c.Actions}, {"invariant", c.Invariant}}
		if c.Machine != "" {
			o = append(o, kv{"machine", c.Machine})
		}
		if len(c.Events) > 0 {
			o = append(o, kv{"events", c.Events})
		}
		return json.Marshal(o)
	}
	o := obj{{"kind", c.Kind}}
	if c.Requires != nil {
		o = append(o, kv{"requires", c.Requires})
	}
	return json.Marshal(append(o, kv{"ensures", c.Ensures}, kv{"assumptions", nonNil(c.Assumptions)}))
}

// MachineClause is the state-machine clause a machine proof checks, named by the proof's id.
func (pr ProofEntry) MachineClause() MachineClause {
	c := pr.Check
	switch c.Clause {
	case "invariant":
		return MachineClause{ID: pr.ID, Kind: "invariant", Holds: c.Ensures}
	case "reach":
		return MachineClause{ID: pr.ID, Kind: "reach", Condition: c.Ensures}
	}
	return MachineClause{ID: pr.ID, Kind: "step", Requires: c.Requires, Ensures: c.Ensures}
}

// InputEnv is the scenario's input as an Env.
func (c ProofCheck) InputEnv() Env {
	var e Env
	dec := json.NewDecoder(bytes.NewReader(c.Input))
	dec.UseNumber()
	_ = dec.Decode(&e)
	return NormalizeEnv(e)
}

// ProofEntry is a deterministic check of one intent. Once it passes and its proposal is applied,
// it belongs to its feature as a regression test.
type ProofEntry struct {
	ID          string     `json:"id"` // "P-007.PF-05"
	Slug        string     `json:"slug"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Intent      string     `json:"intent,omitempty"` // "P-007.I-03"; empty on a proof derived from its feature
	Feature     string     `json:"feature"`          // "F-012"
	Model       string     `json:"model"`
	Subject     string     `json:"subject"`
	Check       ProofCheck `json:"check"`
	// Because holds the words each condition comes from: one quote per condition line of the
	// readable notation (requires, then ensures; one for a scenario). Display-only.
	Because []string `json:"because,omitempty"`
	// Replaces lists the superseded proofs this one takes the place of.
	Replaces []string `json:"replaces,omitempty"`
	Status   string   `json:"status"` // pending | passed | failed
	Verdict  string   `json:"verdict,omitempty"`
	Evidence string   `json:"evidence,omitempty"`
	// Language is what its name and description were written in (P-022); empty means en-US.
	Language string `json:"language,omitempty"`
}

// Feature is one thing the application does, as the code implements it, with the proofs that keep it working.
type Feature struct {
	ID          string       `json:"id"` // "F-012"
	Slug        string       `json:"slug"`
	Name        string       `json:"name"`
	Description string       `json:"description"`
	Proofs      []ProofEntry `json:"proofs"`
	// History lists the applied proposals that added or changed it.
	History []string `json:"history"`
	// Surfaces are how a user or client reaches it (see features.go); optional, so older files stay valid.
	Surfaces []Surface `json:"surfaces,omitempty"`
	// DependsOn lists the ids of the features it needs to work.
	DependsOn []string `json:"dependsOn,omitempty"`
	// Language is what its name and description were written in (P-022); empty means en-US.
	Language string `json:"language,omitempty"`
}

func (u Feature) MarshalJSON() ([]byte, error) {
	type alias Feature
	u.Proofs, u.History = nonNil(u.Proofs), nonNil(u.History)
	return json.Marshal(alias(u))
}

// ProofReplacement is an existing proof an intent retires on purpose, and why.
type ProofReplacement struct {
	Proof  string `json:"proof"`
	Reason string `json:"reason"`
}

// ProposalIntent adds, modifies or removes one feature, in natural language.
//
// An intent is one decision of the change. Its own Change, Feature, Replaces and Sentence are the first feature it
// affects and Also holds the others, so an intent on one feature keeps the format and the hash it always had. Read
// them all with Affects.
type ProposalIntent struct {
	ID                  string             `json:"id"` // "P-007.I-03"
	Slug                string             `json:"slug"`
	Name                string             `json:"name"`
	Description         string             `json:"description"`
	Change              string             `json:"change"` // add | modify | remove
	Feature             string             `json:"feature"`
	Provability         string             `json:"provability"`
	BeyondProofReason   string             `json:"beyondProofReason,omitempty"`
	Source              SourceSpan         `json:"source"`
	Replaces            []ProofReplacement `json:"replaces"`
	Status              string             `json:"status"` // proposed | approved | amended | rejected
	Approvals           []string           `json:"approvals"`
	ReviewNote          string             `json:"reviewNote,omitempty"`
	OriginalDescription string             `json:"originalDescription,omitempty"`
	// Grounds is kept as written (set by the TS SDK's bootstrap), so hashes match.
	Grounds json.RawMessage `json:"grounds,omitempty"`
	// Views are the pictures extracted with the intent (P-009). The proposal's hash covers them.
	Views []IntentView `json:"views,omitempty"`
	// Sentence is the sentence of its feature's description the intent changes, before and after, copied verbatim
	// ("" for a sentence it adds or removes). Covered by the proposal's hash. Nil on intents extracted before
	// P-024 (D5).
	Sentence *IntentSentence `json:"sentence,omitempty"`
	// Kinds say what the intent changes, from Lastro's fixed list (P-025); they decide its required demonstrations.
	// Covered by the proposal's hash. Nil on intents extracted before P-025, which require none.
	Kinds []string `json:"kinds,omitempty"`
	// Previous is set when an approved or amended intent came back to review after a re-extraction: what the
	// reviewer had approved. The next review of the intent clears it.
	Previous *PreviousWording `json:"previous,omitempty"`
	// Also are the other features the decision affects; nil when there is only one.
	Also []IntentAffect `json:"also,omitempty"`
	// Dropped are the features a reviewer took off the list when amending.
	Dropped []IntentAffect `json:"dropped,omitempty"`
}

// IntentAffect is one feature an intent affects: how, the sentence it changes there, and the proofs of that feature
// it replaces.
type IntentAffect struct {
	Change   string             `json:"change"`
	Feature  string             `json:"feature"`
	Replaces []ProofReplacement `json:"replaces"`
	Sentence *IntentSentence    `json:"sentence,omitempty"`
}

func (a IntentAffect) MarshalJSON() ([]byte, error) {
	type alias IntentAffect
	a.Replaces = nonNil(a.Replaces)
	return json.Marshal(alias(a))
}

// Affects lists every feature the intent affects, the first one first.
func (i ProposalIntent) Affects() []IntentAffect {
	return append([]IntentAffect{{i.Change, i.Feature, i.Replaces, i.Sentence}}, i.Also...)
}

// Affect is how the intent affects one feature; nil when it does not.
func (i ProposalIntent) Affect(feature string) *IntentAffect {
	for _, a := range i.Affects() {
		if a.Feature == feature {
			return &a
		}
	}
	return nil
}

func (i *ProposalIntent) setAffects(all []IntentAffect) {
	i.Change, i.Feature, i.Replaces, i.Sentence, i.Also = all[0].Change, all[0].Feature, all[0].Replaces, all[0].Sentence, nil
	if len(all) > 1 {
		i.Also = append([]IntentAffect{}, all[1:]...)
	}
}

// takeOff takes features off an intent's list, in the proposal too: the feature's text is stale while other intents
// change it, and the proposal no longer changes a feature no intent is left on.
func takeOff(p *Proposal, it *ProposalIntent, features []string) error {
	kept, gone := []IntentAffect{}, []IntentAffect{}
	for _, f := range features {
		if it.Affect(f) == nil {
			return fmt.Errorf("%s does not affect %s", it.ID, f)
		}
	}
	for _, a := range it.Affects() {
		if contains(features, a.Feature) {
			gone = append(gone, a)
		} else {
			kept = append(kept, a)
		}
	}
	if len(kept) == 0 {
		return fmt.Errorf("%s: an intent affects at least one feature; reject it instead", it.ID)
	}
	it.setAffects(kept)
	if len(gone) > 0 {
		it.Dropped = append(append([]IntentAffect{}, it.Dropped...), gone...)
	}
	changes := []FeatureChange{}
	for _, c := range p.Features {
		if contains(features, c.Feature) {
			left, live := []string{}, false
			for _, id := range c.Intents {
				if id == it.ID {
					continue
				}
				left = append(left, id)
				if x := p.intentByID(id); x == nil || x.Status != "rejected" {
					live = true
				}
			}
			c.Intents, c.Stale = left, nil
			if live {
				c.Stale = &live
			}
		}
		if len(c.Intents) > 0 {
			changes = append(changes, c)
		}
	}
	p.Features = changes
	return nil
}

// IntentSentence is an intent's sentence of its feature, before and after.
type IntentSentence struct {
	Before string `json:"before"`
	After  string `json:"after"`
}

// PreviousWording is the wording a reviewer approved before a re-extraction sent the intent back to review.
type PreviousWording struct {
	Description string `json:"description"`
	// Feature is the slug of the (first) feature the approved intent changed.
	Feature string `json:"feature"`
	// Features are the slugs of every feature it affected, when there were several.
	Features  []string `json:"features,omitempty"`
	Approvals []string `json:"approvals"`
	// Views are the views the reviewer approved, when the approved intent had any.
	Views []IntentView `json:"views,omitempty"`
}

func (i ProposalIntent) MarshalJSON() ([]byte, error) {
	type alias ProposalIntent
	i.Replaces, i.Approvals = nonNil(i.Replaces), nonNil(i.Approvals)
	return json.Marshal(alias(i))
}

// FeatureChange is what a proposal does to one feature.
type FeatureChange struct {
	Feature string `json:"feature"`
	Slug    string `json:"slug"`
	Change  string `json:"change"`
	Name    string `json:"name"`
	// RenamedFrom is the feature's name before a modify that renames it; empty (and omitted, so hashes stay) otherwise.
	RenamedFrom string `json:"renamedFrom,omitempty"`
	// Before is copied from the feature by the SDK (modify and remove), never by the LLM.
	Before string `json:"before,omitempty"`
	// After is the complete new description, every intent combined (add and modify).
	After   *string  `json:"after,omitempty"`
	Intents []string `json:"intents"`
	// Stale is set when an intent of this feature was amended or rejected: After must be rewritten.
	Stale *bool `json:"stale,omitempty"`
	// Surfaces and DependsOn are the feature's after the change (add and modify; a modify keeps what it does not remove).
	Surfaces  []Surface `json:"surfaces,omitempty"`
	DependsOn []string  `json:"dependsOn,omitempty"`
}

func (c FeatureChange) MarshalJSON() ([]byte, error) {
	type alias FeatureChange
	c.Intents = nonNil(c.Intents)
	return json.Marshal(alias(c))
}

func (c FeatureChange) isStale() bool { return c.Stale != nil && *c.Stale }

func (c FeatureChange) after() string {
	if c.After == nil {
		return ""
	}
	return *c.After
}

// ProposalDecision is a question the team answers: an ambiguity in the prose, or a problem derivation found.
type ProposalDecision struct {
	ID          string           `json:"id"` // "D1"
	Slug        string           `json:"slug"`
	Name        string           `json:"name"`
	Origin      string           `json:"origin"` // extraction | derivation | consistency-check
	Question    string           `json:"question"`
	Options     []DecisionOption `json:"options"`
	Recommended int              `json:"recommended"`
	Intents     []string         `json:"intents"`
	Chosen      *int             `json:"chosen,omitempty"`
	AnsweredBy  string           `json:"answeredBy,omitempty"`
}

func (d ProposalDecision) MarshalJSON() ([]byte, error) {
	type alias ProposalDecision
	d.Options, d.Intents = nonNil(d.Options), nonNil(d.Intents)
	return json.Marshal(alias(d))
}

// ThreadComment is one comment in a review thread.
type ThreadComment struct {
	By   string `json:"by"`
	Text string `json:"text"`
}

// Thread is a review conversation on an intent, a proof, a feature or the prose.
type Thread struct {
	ID         string          `json:"id"` // "T1"
	On         string          `json:"on"`
	By         string          `json:"by"`
	Comments   []ThreadComment `json:"comments"`
	Resolved   bool            `json:"resolved"`
	ResolvedBy string          `json:"resolvedBy,omitempty"`
}

func (t Thread) MarshalJSON() ([]byte, error) {
	type alias Thread
	t.Comments = nonNil(t.Comments)
	return json.Marshal(alias(t))
}

// ProofCounterexample is the input that breaks a proof and what the code returned. Both keep their key order.
type ProofCounterexample struct {
	Input  json.RawMessage `json:"input"`
	Output json.RawMessage `json:"output"`
}

// ProofOutcome is one proof's result in a run.
type ProofOutcome struct {
	Proof   string `json:"proof"`
	Feature string `json:"feature"`
	Intent  string `json:"intent,omitempty"`
	// Role is "proposal" (derived for this proposal), "regression" (a feature's passed proof), "superseded" (replaced
	// by it) or "feature" (a feature's pending or failed proof, derived from its description).
	Role           string               `json:"role"`
	Verdict        string               `json:"verdict"`
	Passed         bool                 `json:"passed"`
	Counterexample *ProofCounterexample `json:"counterexample,omitempty"`
	Note           string               `json:"note,omitempty"`
	// ReusedFrom is when the run this result was reused from happened (ISO 8601); empty when the proof ran now.
	ReusedFrom string `json:"reusedFrom,omitempty"`
}

// Waiver is a reviewer's waiver of a regression that could not run on this machine.
type Waiver struct {
	Proof  string `json:"proof"`
	By     string `json:"by"`
	Reason string `json:"reason"`
	At     string `json:"at"`
}

// SetupError is returned (or wrapped) by a subject or a driver that cannot run on this machine (a missing toolchain,
// file or build): every proof it backs ends as not-run, never as violated (the TS SDK's SetupError).
type SetupError struct{ Msg string }

func (e *SetupError) Error() string { return e.Msg }

// setupErrorOf is the setup error err is or wraps, if any.
func setupErrorOf(err error) *SetupError {
	var se *SetupError
	if errors.As(err, &se) {
		return se
	}
	return nil
}

// guarded wraps a subject and keeps the first setup error it returned.
type guarded struct {
	subject Subject
	err     *SetupError
}

func guard(f Subject) *guarded {
	g := &guarded{}
	g.subject = func(in Env) (Env, error) {
		out, err := f(in)
		if se := setupErrorOf(err); se != nil && g.err == nil {
			g.err = se
		}
		return out, err
	}
	return g
}

// notRunOf is the proofs, of any role, that could not run on this machine.
func notRunOf(outcomes []ProofOutcome) []string {
	out := []string{}
	for _, x := range outcomes {
		if x.Verdict == "not-run" {
			out = append(out, x.Proof)
		}
	}
	return out
}

// ProposalRun is the result of proving a proposal (or of `regress`).
type ProposalRun struct {
	OK       bool           `json:"ok"`
	Outcomes []ProofOutcome `json:"outcomes"`
	// Regressions are feature proofs (not superseded) that failed.
	Regressions []string `json:"regressions"`
	// NotRun are proofs of any role that could not run on this machine (verdict not-run). Nil in runs recorded before it existed.
	NotRun []string `json:"notRun,omitzero"`
	// ReplacedStillPass are superseded proofs that still pass: the behavior they guarded may not have changed.
	ReplacedStillPass []string `json:"replacedStillPass"`
	// Unproved are features that would have no proofs after apply. Reported, never blocking.
	Unproved     []string `json:"unproved"`
	EnginesAgree *bool    `json:"enginesAgree,omitempty"`
}

func (r ProposalRun) MarshalJSON() ([]byte, error) {
	type alias ProposalRun
	r.Outcomes, r.Regressions, r.ReplacedStillPass, r.Unproved = nonNil(r.Outcomes), nonNil(r.Regressions), nonNil(r.ReplacedStillPass), nonNil(r.Unproved)
	return json.Marshal(alias(r))
}

// Proposal is one change: its prose, the intents extracted from it, its review and its proofs.
type Proposal struct {
	Lastro      string             `json:"lastro"` // "proposal/v1"
	ID          string             `json:"id"`     // "P-007"
	Slug        string             `json:"slug"`
	Name        string             `json:"name"`
	Description string             `json:"description"`
	Status      string             `json:"status"` // open | changes-requested | approved | proving | proved | applied | closed
	SubmittedBy string             `json:"submittedBy"`
	Prose       string             `json:"prose"`
	Baseline    string             `json:"baseline"`
	Intents     []ProposalIntent   `json:"intents"`
	Features    []FeatureChange    `json:"features"`
	Decisions   []ProposalDecision `json:"decisions"`
	Threads     []Thread           `json:"threads"`
	NotPromised []string           `json:"notPromised"`
	Policy      ProposalPolicy     `json:"policy"`
	Proofs      []ProofEntry       `json:"proofs"`
	Supersedes  []string           `json:"supersedes"`
	LastRun     *ProposalRun       `json:"lastRun,omitempty"`
	// Waivers are regressions a reviewer waived because they could not run here (not-run in the last run). Outside the approval hash.
	Waivers []Waiver `json:"waivers,omitempty"`
	Hash    string   `json:"hash,omitempty"`
	// Origin and Setup are kept as written (set by the TS SDK's bootstrap); approval binds them when present.
	Origin json.RawMessage `json:"origin,omitempty"`
	Setup  json.RawMessage `json:"setup,omitempty"`
	// Snapshots are the before and after snapshots kept under .lastro/docs/, with their SHA-256 (see snapshots.go).
	Snapshots []SnapshotRecord `json:"snapshots,omitempty"`
	// Comparisons pair each after snapshot with its before.
	Comparisons []Comparison `json:"comparisons,omitempty"`
	// Unexpected are example changes no approved clause explains; each waits for the policy's acceptances.
	Unexpected []UnexpectedChange `json:"unexpected,omitempty"`
	// Signoffs are reviewers' looks at intents beyond proof for human judgment, after the proof run.
	Signoffs []SignOff `json:"signoffs,omitempty"`
	// Statecharts are the Mermaid drawings of the state-machine models the proofs use, by model name.
	Statecharts map[string]string `json:"statecharts,omitempty"`
	// Language is what its texts were written in (P-022); empty means en-US. Outside the reviewed core.
	Language string `json:"language,omitempty"`
	// ReadInTranslation lists the reviewers who read it in translation (P-022). Outside the reviewed core.
	ReadInTranslation []TranslatedRead `json:"readInTranslation,omitempty"`
	// PullRequests carry its work, in stack order (`lastro link`). Outside the reviewed core.
	PullRequests []PullRequestLink `json:"pullRequests,omitempty"`
	// Revisions are every extraction since it left draft, oldest first. Outside the reviewed core.
	Revisions []Revision `json:"revisions,omitempty"`
	// AppliedFrom is set by apply: what it replaced, so an amendment can take the apply back. Outside the reviewed core.
	AppliedFrom *AppliedFrom `json:"appliedFrom,omitempty"`
	// AppliedWith is set when it was applied with proofs that had not passed: the enforcement level then and those proofs.
	AppliedWith *AppliedWith `json:"appliedWith,omitempty"`
}

// AppliedWith is the enforcement level an apply ran under and the proofs, new and regression, that had not passed.
type AppliedWith struct {
	Enforcement string   `json:"enforcement"`
	Unpassed    []string `json:"unpassed"`
}

// AppliedWithLines is how the Markdown and the receipt record an apply with proofs that had not passed.
func AppliedWithLines(a AppliedWith) []string {
	out := []string{"Applied under enforcement `" + a.Enforcement + "` with proofs that had not passed:", ""}
	for _, id := range a.Unpassed {
		out = append(out, "- `"+id+"`")
	}
	return out
}

func (p Proposal) MarshalJSON() ([]byte, error) {
	type alias Proposal
	p.Intents, p.Features, p.Decisions, p.Threads = nonNil(p.Intents), nonNil(p.Features), nonNil(p.Decisions), nonNil(p.Threads)
	p.NotPromised, p.Proofs, p.Supersedes = nonNil(p.NotPromised), nonNil(p.Proofs), nonNil(p.Supersedes)
	return json.Marshal(alias(p))
}

// ProposalError lists every problem found in an LLM answer or a refused step.
type ProposalError struct{ Problems []string }

func (e *ProposalError) Error() string {
	return "Invalid proposal:\n - " + strings.Join(e.Problems, "\n - ")
}

// ---------------------------------------------------------------------------
// Ids, slugs, baseline
// ---------------------------------------------------------------------------

// SlugPattern is kebab-case.
var SlugPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

func pad(n, width int) string {
	s := strconv.Itoa(n)
	for len(s) < width {
		s = "0" + s
	}
	return s
}

// FeatureIDOf is a feature's id: its type prefix and its slug ("F-extract-intents"). Ids carry no number.
func FeatureIDOf(slug string) string { return "F-" + slug }

// ProposalIDOf is a proposal's id, "P-<proposal-slug>".
func ProposalIDOf(slug string) string { return "P-" + slug }

// ProofIDOf is a proof's id: its slug and the feature it guards, "P-<proof-slug>.F-<feature-slug>".
func ProofIDOf(slug, feature string) string { return "P-" + slug + "." + feature }

// SlugOfID is the slug inside a prefixed id ("F-extract-intents" -> "extract-intents").
func SlugOfID(id string) string {
	if len(id) > 2 && id[1] == '-' && id[0] >= 'A' && id[0] <= 'Z' {
		return id[2:]
	}
	return id
}

// FileNameOf is a proof's file name in its feature's proofs/: "<proof-id>.json".
func FileNameOf(id string) string { return id + ".json" }

// BaselineOf is the sha256 over the canonical features without their proofs: what the prose was read against.
func BaselineOf(features []Feature) string {
	type core struct {
		ID          string `json:"id"`
		Slug        string `json:"slug"`
		Name        string `json:"name"`
		Description string `json:"description"`
	}
	cs := []core{}
	for _, u := range features {
		cs = append(cs, core{u.ID, u.Slug, u.Name, u.Description})
	}
	sort.SliceStable(cs, func(i, j int) bool { return cs[i].ID < cs[j].ID })
	return mustHash(cs)
}

// ReadPolicy reads the review policy of a config, including the v0 requiredApprovals key.
func ReadPolicy(review *struct {
	Approvals           *int  `json:"approvals"`
	SubmitterCanApprove *bool `json:"submitterCanApprove"`
}, requiredApprovals *int) ProposalPolicy {
	p := DefaultPolicy
	if review != nil && review.Approvals != nil {
		p.Approvals = *review.Approvals
	} else if requiredApprovals != nil {
		p.Approvals = *requiredApprovals
	}
	if p.Approvals < 1 {
		p.Approvals = 1
	}
	if review != nil && review.SubmitterCanApprove != nil {
		p.SubmitterCanApprove = *review.SubmitterCanApprove
	}
	return p
}

// Anchor finds quote in prose, ignoring case and whitespace differences, and returns the
// prose's own words with UTF-16 offsets. Nil when absent.
func Anchor(prose, quote string) *SourceSpan {
	if quote != "" {
		if i := indexUnits(utf16Units(prose), utf16Units(quote)); i >= 0 {
			return &SourceSpan{Quote: quote, Start: i, End: i + len(utf16Units(quote))}
		}
	}
	words := strings.Fields(quote)
	if len(words) == 0 {
		return nil
	}
	for i, w := range words {
		words[i] = regexp.QuoteMeta(w)
	}
	re, err := regexp.Compile(`(?i)` + strings.Join(words, `\s+`))
	if err != nil {
		return nil
	}
	loc := re.FindStringIndex(prose)
	if loc == nil {
		return nil
	}
	start := len(utf16Units(prose[:loc[0]]))
	m := prose[loc[0]:loc[1]]
	return &SourceSpan{Quote: m, Start: start, End: start + len(utf16Units(m))}
}

// ---------------------------------------------------------------------------
// Extraction: the LLM's answer, checked
// ---------------------------------------------------------------------------

// AffectOut is one feature an extracted intent affects, by slug: existing for modify/remove, new for add.
type AffectOut struct {
	Change  string `json:"change"`
	Feature string `json:"feature"`
	// SentenceBefore and SentenceAfter are the feature's sentence before and after, verbatim; optional so that
	// answers without them (bootstrap, older handoffs) still read.
	SentenceBefore *string            `json:"sentenceBefore"`
	SentenceAfter  *string            `json:"sentenceAfter"`
	Replaces       []ProofReplacement `json:"replaces"`
}

// ProposeOut is what the extract step returns. Features are named by slug; the SDK assigns ids.
type ProposeOut struct {
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	Intents     []struct {
		Slug        string `json:"slug"`
		Name        string `json:"name"`
		Description string `json:"description"`
		// Affects lists the features the intent affects. An answer written before it existed names its only one
		// directly, in the fields of AffectOut.
		Affects []AffectOut `json:"affects"`
		AffectOut
		Provability       string `json:"provability"`
		BeyondProofReason string `json:"beyondProofReason"`
		Quote             string `json:"quote"`
		// Kinds are the intent's kinds (P-025); nil when the answer has none (bootstrap, older handoffs).
		Kinds []string `json:"kinds"`
		// Views are optional so that answers without them (bootstrap) still read.
		Views []ViewOut `json:"views"`
	} `json:"intents"`
	Features []struct {
		Slug   string `json:"slug"`
		Change string `json:"change"`
		Name   string `json:"name"`
		After  string `json:"after"`
		// Links are the surfaces and dependencies (by slug) the change adds or removes.
		Links *LinksChange `json:"links,omitempty"`
	} `json:"features"`
	Decisions []struct {
		Slug        string           `json:"slug"`
		Name        string           `json:"name"`
		Question    string           `json:"question"`
		Options     []DecisionOption `json:"options"`
		Recommended int              `json:"recommended"`
		Intents     []string         `json:"intents"`
	} `json:"decisions"`
	NotPromised []string `json:"notPromised"`
}

// ProposeInput is what a proposal is extracted from.
type ProposeInput struct {
	// ID is the proposal's id; empty, it is "P-<slug>" from the answer's slug.
	ID          string
	Prose       string
	SubmittedBy string
	Features    []Feature
	Policy      ProposalPolicy
	// Previous is, on a re-extraction, the proposal as reviewed so far: its reviewed intents go into the request.
	Previous *Proposal
	// Models are the models views may name; a view naming another model or an unknown field is dropped.
	Models map[string]Model
	// Warnings, when set, receives one line per dropped view.
	Warnings *[]string
}

func findFeature(features []Feature, pred func(Feature) bool) *Feature {
	for i := range features {
		if pred(features[i]) {
			return &features[i]
		}
	}
	return nil
}

func changeWord(k string) string {
	switch k {
	case "add":
		return "added"
	case "modify":
		return "modified"
	}
	return "removed"
}

// ProposalFromExtraction builds a proposal from the extract step's answer. It returns a *ProposalError with every problem found.
func ProposalFromExtraction(in ProposeInput, out ProposeOut) (Proposal, error) {
	id, prose, features := in.ID, in.Prose, in.Features
	if id == "" {
		id = ProposalIDOf(out.Slug)
	}
	problems := []string{}
	bySlug := func(s string) *Feature { return findFeature(features, func(u Feature) bool { return u.Slug == s }) }
	reserved, reservedOrder := map[string]string{}, []string{}
	ucID := func(slug, change string) string {
		if e := bySlug(slug); e != nil {
			return e.ID
		}
		if change != "add" {
			return ""
		}
		if _, ok := reserved[slug]; !ok {
			reserved[slug] = FeatureIDOf(slug)
			reservedOrder = append(reservedOrder, slug)
		}
		return reserved[slug]
	}

	if !SlugPattern.MatchString(out.Slug) {
		problems = append(problems, fmt.Sprintf("proposal slug %q is not kebab-case", out.Slug))
	}
	affectFrom := func(iid string, a AffectOut) IntentAffect {
		if !contains(ChangeKinds, a.Change) {
			problems = append(problems, fmt.Sprintf("%s: unknown change %q", iid, a.Change))
		}
		existing := bySlug(a.Feature)
		if a.Change == "add" && existing != nil {
			problems = append(problems, fmt.Sprintf("%s: add names existing feature %s (%s); an add names a new slug", iid, existing.ID, a.Feature))
		}
		if a.Change != "add" && existing == nil {
			problems = append(problems, fmt.Sprintf("%s: %s names unknown feature %q", iid, a.Change, a.Feature))
		}
		if a.Change == "add" && !SlugPattern.MatchString(a.Feature) {
			problems = append(problems, fmt.Sprintf("%s: new feature slug %q is not kebab-case", iid, a.Feature))
		}
		feature := ucID(a.Feature, a.Change)
		if feature == "" {
			feature = a.Feature
		}
		replaces := nonNil(a.Replaces)
		if a.Change == "remove" && existing != nil {
			replaces = []ProofReplacement{}
			for _, p := range existing.Proofs {
				replaces = append(replaces, ProofReplacement{Proof: p.ID, Reason: "the feature is removed"})
			}
		} else if a.Change == "add" && len(replaces) > 0 {
			problems = append(problems, iid+": an add cannot replace proofs")
		} else {
			for _, r := range replaces {
				owner := findFeature(features, func(u Feature) bool { return findProof(u.Proofs, r.Proof) != nil })
				if owner == nil {
					problems = append(problems, fmt.Sprintf("%s: replaces unknown proof %s", iid, r.Proof))
				} else if owner.ID != feature {
					problems = append(problems, fmt.Sprintf("%s: replaces %s, which belongs to %s, not %s", iid, r.Proof, owner.ID, feature))
				}
			}
		}
		var sentence *IntentSentence
		if a.SentenceBefore != nil || a.SentenceAfter != nil {
			sentence = &IntentSentence{}
			if a.SentenceBefore != nil {
				sentence.Before = *a.SentenceBefore
			}
			if a.SentenceAfter != nil {
				sentence.After = *a.SentenceAfter
			}
		}
		return IntentAffect{Change: a.Change, Feature: feature, Replaces: replaces, Sentence: sentence}
	}
	seen := map[string]bool{}
	intents := []ProposalIntent{}
	for n, d := range out.Intents {
		iid := id + ".I-" + pad(n+1, 2)
		if !SlugPattern.MatchString(d.Slug) {
			problems = append(problems, fmt.Sprintf("%s: slug %q is not kebab-case", iid, d.Slug))
		}
		if seen[d.Slug] {
			problems = append(problems, fmt.Sprintf("%s: duplicate intent slug %q", iid, d.Slug))
		}
		seen[d.Slug] = true
		source := Anchor(prose, d.Quote)
		if source == nil {
			problems = append(problems, fmt.Sprintf("%s: quote not found in prose: %q", iid, d.Quote))
		}
		reason := ""
		if d.BeyondProofReason != "" && d.BeyondProofReason != "none" {
			reason = d.BeyondProofReason
		}
		if d.Provability == "beyond-proof" && reason == "" {
			problems = append(problems, iid+": beyond-proof intent needs a beyondProofReason")
		}
		if reason != "" && !isReason(reason) {
			problems = append(problems, fmt.Sprintf("%s: unknown beyondProofReason %q", iid, reason))
		}
		listed := d.Affects
		if listed == nil {
			listed = []AffectOut{d.AffectOut}
		}
		if len(listed) == 0 {
			problems = append(problems, iid+": an intent affects at least one feature")
			listed = []AffectOut{{Change: "modify"}}
		}
		affects := []IntentAffect{}
		for k, a := range listed {
			if slices.ContainsFunc(listed[:k], func(x AffectOut) bool { return x.Feature == a.Feature }) {
				problems = append(problems, fmt.Sprintf("%s: lists %s twice", iid, a.Feature))
			}
			affects = append(affects, affectFrom(iid, a))
		}
		src := SourceSpan{Quote: d.Quote}
		if source != nil {
			src = *source
		}
		views, warnings := CheckViews(iid, d.Views, in.Models)
		if in.Warnings != nil {
			*in.Warnings = append(*in.Warnings, warnings...)
		}
		if len(views) == 0 {
			views = nil
		}
		var kinds []string
		if d.Kinds != nil {
			if len(d.Kinds) == 0 {
				problems = append(problems, iid+": an intent has at least one kind")
			}
			for _, k := range d.Kinds {
				if !IsIntentKind(k) {
					problems = append(problems, fmt.Sprintf("%s: unknown kind %q (kinds: %s)", iid, k, strings.Join(IntentKinds, ", ")))
				}
			}
			if kinds = orderKinds(d.Kinds); len(kinds) == 0 {
				kinds = nil
			}
		}
		it := ProposalIntent{ID: iid, Slug: d.Slug, Name: d.Name, Description: d.Description,
			Provability: d.Provability, BeyondProofReason: reason, Source: src, Status: "proposed", Approvals: []string{}, Views: views, Kinds: kinds}
		it.setAffects(affects)
		intents = append(intents, it)
	}

	// Exactly one FeatureChange per touched feature; kinds must fit together.
	decisions := []ProposalDecision{}
	changes := []FeatureChange{}
	touched := []string{}
	for _, i := range intents {
		for _, a := range i.Affects() {
			if !contains(touched, a.Feature) {
				touched = append(touched, a.Feature)
			}
		}
	}
	for _, uc := range touched {
		its := []ProposalIntent{}
		for _, i := range intents {
			// Each intent as it affects this feature.
			if a := i.Affect(uc); a != nil {
				i.setAffects([]IntentAffect{*a})
				its = append(its, i)
			}
		}
		slug := ""
		for _, s := range reservedOrder {
			if reserved[s] == uc {
				slug = s
				break
			}
		}
		if slug == "" {
			if u := findFeature(features, func(u Feature) bool { return u.ID == uc }); u != nil {
				slug = u.Slug
			} else {
				slug = uc
			}
		}
		var entries []int
		for k, c := range out.Features {
			if c.Slug == slug {
				entries = append(entries, k)
			}
		}
		if len(entries) != 1 {
			problems = append(problems, fmt.Sprintf("%s (%s): expected exactly one feature change, got %d", uc, slug, len(entries)))
			continue
		}
		entry := out.Features[entries[0]]
		kinds := []string{}
		iids := []string{}
		for _, i := range its {
			if !contains(kinds, i.Change) {
				kinds = append(kinds, i.Change)
			}
			iids = append(iids, i.ID)
		}
		if len(kinds) > 1 {
			options := []DecisionOption{}
			for _, k := range kinds {
				options = append(options, DecisionOption{Label: k, Consequence: fmt.Sprintf("%s is %s; reject the intents that say otherwise.", uc, changeWord(k))})
			}
			decisions = append(decisions, ProposalDecision{Slug: "change-kind-" + slug, Name: "How " + slug + " changes", Origin: "extraction",
				Question: fmt.Sprintf("The intents on %s (%s) disagree on whether it is added, modified or removed. Which one is meant?", uc, slug),
				Options:  options, Recommended: 0, Intents: iids})
		} else if entry.Change != kinds[0] {
			problems = append(problems, fmt.Sprintf("%s (%s): the feature change says %s but its intents say %s", uc, slug, entry.Change, kinds[0]))
		}
		existing := findFeature(features, func(u Feature) bool { return u.ID == uc })
		if entry.Change != "remove" && strings.TrimSpace(entry.After) == "" {
			problems = append(problems, fmt.Sprintf("%s (%s): %s needs the complete after description", uc, slug, entry.Change))
		}
		for k, i := range its {
			if i.Sentence == nil {
				continue
			}
			before, after := i.Sentence.Before, i.Sentence.After
			description := ""
			if existing != nil {
				description = existing.Description
			}
			if before != "" && !strings.Contains(description, before) {
				problems = append(problems, fmt.Sprintf("%s: sentenceBefore is not in %s's description: \"%s\"", i.ID, uc, before))
			}
			if after != "" && !strings.Contains(entry.After, after) {
				problems = append(problems, fmt.Sprintf("%s: sentenceAfter is not in %s's after: \"%s\"", i.ID, uc, after))
			}
			if before == "" && after == "" {
				problems = append(problems, fmt.Sprintf("%s: sentenceBefore and sentenceAfter are both empty", i.ID))
			}
			for _, x := range its[:k] {
				if x.Sentence != nil && (before != "" && x.Sentence.Before == before || after != "" && x.Sentence.After == after) {
					problems = append(problems, fmt.Sprintf("%s and %s change the same sentence of %s: they are one decision, so write one intent", x.ID, i.ID, uc))
					break
				}
			}
		}
		renaming := entry.Change == "modify" && existing != nil
		name := entry.Name
		if renaming && strings.TrimSpace(name) == existing.Name || name == "" && existing != nil {
			name = existing.Name
		}
		if name == "" {
			name = slug
		}
		c := FeatureChange{Feature: uc, Slug: slug, Change: entry.Change, Name: name, Intents: iids}
		if renaming && name != existing.Name {
			c.RenamedFrom = existing.Name
		}
		if existing != nil && entry.Change != "add" {
			c.Before = existing.Description
		}
		if entry.Change != "remove" {
			after := entry.After
			c.After = &after
		}
		idOf := func(slug string) string {
			if id, ok := reserved[slug]; ok {
				return id
			}
			if u := bySlug(slug); u != nil {
				return u.ID
			}
			return ""
		}
		c.Surfaces, c.DependsOn = linksOf(entry.Change, entry.Links, existing, idOf, &problems, fmt.Sprintf("%s (%s)", uc, slug))
		changes = append(changes, c)
	}
	for _, c := range out.Features {
		has := false
		for _, x := range changes {
			if x.Slug == c.Slug {
				has = true
			}
		}
		mentioned := false
		for _, p := range problems {
			if strings.Contains(p, "("+c.Slug+")") {
				mentioned = true
			}
		}
		if !has && !mentioned {
			problems = append(problems, fmt.Sprintf("feature change %q has no intent", c.Slug))
		}
	}

	intentBySlug := map[string]string{}
	for _, i := range intents {
		intentBySlug[i.Slug] = i.ID
	}
	for _, d := range out.Decisions {
		dslug := d.Slug
		if dslug == "" {
			dslug = fmt.Sprintf("decision-%d", len(decisions)+1)
		}
		if len(d.Options) < 2 {
			problems = append(problems, fmt.Sprintf("decision %q needs at least two options", dslug))
		}
		if d.Recommended < 0 || d.Recommended >= len(d.Options) {
			problems = append(problems, fmt.Sprintf("decision %q: recommended out of range", dslug))
		}
		refs := []string{}
		for _, s := range d.Intents {
			if id, ok := intentBySlug[s]; ok {
				refs = append(refs, id)
				continue
			}
			found := false
			for _, i := range intents {
				if i.ID == s {
					found = true
				}
			}
			if found {
				refs = append(refs, s)
			} else {
				problems = append(problems, fmt.Sprintf("decision %q: unknown intent %q", dslug, s))
			}
		}
		name := d.Name
		if name == "" {
			name = d.Question
		}
		decisions = append([]ProposalDecision{{Slug: dslug, Name: name, Origin: "extraction", Question: d.Question, Options: nonNil(d.Options), Recommended: d.Recommended, Intents: refs}}, decisions...)
	}
	if len(intents) == 0 {
		problems = append(problems, "the extraction found no intent")
	}
	if len(problems) > 0 {
		return Proposal{}, &ProposalError{problems}
	}
	for k := range decisions {
		decisions[k].ID = fmt.Sprintf("D%d", k+1)
	}
	return Proposal{
		Lastro: "proposal/v1", ID: id, Slug: out.Slug, Name: out.Name, Description: out.Description, Status: "open",
		SubmittedBy: in.SubmittedBy, Prose: prose, Baseline: BaselineOf(features), Intents: intents, Features: changes,
		Decisions: decisions, Threads: []Thread{}, NotPromised: nonNil(out.NotPromised), Policy: in.Policy, Proofs: []ProofEntry{}, Supersedes: []string{},
	}, nil
}

// FeatureSlugOf is the slug of the feature an intent changes (ids of added features are reserved again on every
// extraction; slugs are stable).
func FeatureSlugOf(p Proposal, feature string) string {
	for _, c := range p.Features {
		if c.Feature == feature {
			return c.Slug
		}
	}
	return SlugOfID(feature)
}

// CarryProposalReview carries a previous review over to a fresh extraction of edited prose, like a
// pull request keeps the approvals of untouched files. Same rules as the TS SDK's carryProposalReview:
// intents match on the features they affect and how (in any order), description and views; an approved or amended intent that comes back
// keeps the approved wording as Previous.
func CarryProposalReview(previous, next Proposal) Proposal {
	out := clone(next)
	keyIn := func(p Proposal, i ProposalIntent, d string, dropped ...IntentAffect) string {
		views, _ := CanonicalJSON(nonNil(i.Views))
		kinds, _ := CanonicalJSON(nonNil(i.Kinds))
		affects := []string{}
		for _, a := range append(i.Affects(), dropped...) {
			affects = append(affects, a.Change+"|"+FeatureSlugOf(p, a.Feature))
		}
		sort.Strings(affects)
		return strings.Join(affects, ",") + "|" + normWS(d) + "|" + views + "|" + kinds
	}
	reviewed := []ProposalIntent{}
	for _, i := range previous.Intents {
		if i.Status != "proposed" || len(i.Approvals) > 0 {
			reviewed = append(reviewed, i)
		}
	}
	for k := range out.Intents {
		it := &out.Intents[k]
		var same, amended *ProposalIntent
		for j := range reviewed {
			p := &reviewed[j]
			if same == nil && keyIn(previous, *p, p.Description) == keyIn(out, *it, it.Description) {
				same = p
			}
			if amended == nil && p.Status == "amended" && p.OriginalDescription != "" && keyIn(previous, *p, p.OriginalDescription, p.Dropped...) == keyIn(out, *it, it.Description) && normWS(p.Source.Quote) == normWS(it.Source.Quote) {
				amended = p
			}
		}
		from := same
		if from == nil {
			from = amended
		}
		if from == nil {
			var before *ProposalIntent
			for j := range previous.Intents {
				if previous.Intents[j].Slug == it.Slug {
					before = &previous.Intents[j]
					break
				}
			}
			if before == nil {
				for j := range previous.Intents {
					if normWS(previous.Intents[j].Source.Quote) == normWS(it.Source.Quote) {
						before = &previous.Intents[j]
						break
					}
				}
			}
			if before != nil && (before.Status == "approved" || before.Status == "amended") {
				it.Previous = &PreviousWording{Description: before.Description, Feature: FeatureSlugOf(previous, before.Feature), Approvals: append([]string{}, before.Approvals...)}
				if before.Also != nil {
					for _, a := range before.Affects() {
						it.Previous.Features = append(it.Previous.Features, FeatureSlugOf(previous, a.Feature))
					}
				}
				if len(before.Views) > 0 {
					it.Previous.Views = clone(before.Views)
				}
			} else if before != nil && before.Previous != nil && before.Status == "proposed" {
				pw := *before.Previous
				pw.Approvals = append([]string{}, pw.Approvals...)
				it.Previous = &pw
			}
			continue
		}
		if amended != nil && same == nil {
			it.OriginalDescription = it.Description
			it.Description = amended.Description
			gone := []string{}
			for _, a := range it.Affects() {
				if slices.ContainsFunc(amended.Dropped, func(x IntentAffect) bool { return FeatureSlugOf(previous, x.Feature) == FeatureSlugOf(out, a.Feature) }) {
					gone = append(gone, a.Feature)
				}
			}
			slugs := map[string]string{}
			for _, a := range it.Affects() {
				slugs[a.Feature] = FeatureSlugOf(out, a.Feature)
			}
			if len(gone) > 0 {
				// The match above means the kept features are the amended intent's, so at least one stays.
				_ = takeOff(&out, it, gone)
			}
			all := it.Affects()
			for k := range all {
				for _, b := range amended.Affects() {
					if FeatureSlugOf(previous, b.Feature) == slugs[all[k].Feature] {
						all[k].Replaces = clone(b.Replaces)
					}
				}
			}
			it.setAffects(all)
		} else {
			if same.OriginalDescription != "" {
				it.OriginalDescription = same.OriginalDescription
			}
			if same.Dropped != nil {
				it.Dropped = clone(same.Dropped)
			}
		}
		it.Status = from.Status
		it.Approvals = append([]string{}, from.Approvals...)
		if from.ReviewNote != "" {
			it.ReviewNote = from.ReviewNote
		}
	}
	for k := range out.Decisions {
		d := &out.Decisions[k]
		for _, p := range previous.Decisions {
			if normWS(p.Question) == normWS(d.Question) {
				if p.Chosen != nil && *p.Chosen < len(d.Options) {
					c := *p.Chosen
					d.Chosen = &c
					if p.AnsweredBy != "" {
						d.AnsweredBy = p.AnsweredBy
					}
				}
				break
			}
		}
	}
	out.Threads = clone(nonNil(previous.Threads))
	out.Policy = previous.Policy
	out.SubmittedBy = previous.SubmittedBy
	return WithStatus(out)
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

func counted(it ProposalIntent) bool { return it.Status == "approved" || it.Status == "amended" }

// CountedApprovals are the approvals that count under the proposal's policy.
func CountedApprovals(p Proposal, it ProposalIntent) []string {
	out := []string{}
	if !counted(it) {
		return out
	}
	for _, a := range it.Approvals {
		if p.Policy.SubmitterCanApprove || a != p.SubmittedBy {
			out = append(out, a)
		}
	}
	return out
}

// ForwardIntents are the intents that go forward to derivation and implementation.
func ForwardIntents(p Proposal) []ProposalIntent {
	out := []ProposalIntent{}
	for _, i := range p.Intents {
		if counted(i) {
			out = append(out, i)
		}
	}
	return out
}

// LiveChanges are the feature changes that still apply (at least one intent not rejected).
func LiveChanges(p Proposal) []FeatureChange {
	live := map[string]bool{}
	for _, i := range ForwardIntents(p) {
		live[i.ID] = true
	}
	out := []FeatureChange{}
	for _, c := range p.Features {
		for _, i := range c.Intents {
			if live[i] {
				out = append(out, c)
				break
			}
		}
	}
	return out
}

func (p Proposal) intentByID(id string) *ProposalIntent {
	for k := range p.Intents {
		if p.Intents[k].ID == id {
			return &p.Intents[k]
		}
	}
	return nil
}

// PendingProposal lists what blocks approval: unreviewed intents, missing approvals, stale features, open decisions and threads.
func PendingProposal(p Proposal) []string {
	out := []string{}
	need := p.Policy.Approvals
	if need < 1 {
		need = 1
	}
	for _, it := range p.Intents {
		if it.Status == "rejected" {
			continue
		}
		n := len(CountedApprovals(p, it))
		if it.Status == "proposed" && len(it.Approvals) == 0 {
			out = append(out, it.ID+" not reviewed")
		} else if n < need {
			extra := ""
			if !p.Policy.SubmitterCanApprove {
				extra = " from someone other than the submitter"
			}
			out = append(out, fmt.Sprintf("%s needs %d more approval(s)%s", it.ID, need-n, extra))
		}
	}
	for _, c := range p.Features {
		if !c.isStale() {
			continue
		}
		for _, i := range c.Intents {
			if it := p.intentByID(i); it == nil || it.Status != "rejected" {
				out = append(out, c.Feature+" after is stale: rewrite it or recombine it")
				break
			}
		}
	}
	for _, d := range p.Decisions {
		if d.Chosen == nil {
			out = append(out, d.ID+" unanswered: "+d.Question)
		}
	}
	for _, t := range p.Threads {
		if !t.Resolved {
			out = append(out, t.ID+" open thread on "+t.On)
		}
	}
	return out
}

// reviewCore is the part of a proposal that approval binds.
func reviewCore(p Proposal) any {
	o := obj{{"lastro", p.Lastro}, {"id", p.ID}, {"slug", p.Slug}, {"name", p.Name}, {"description", p.Description}, {"submittedBy", p.SubmittedBy},
		{"prose", p.Prose}, {"baseline", p.Baseline}, {"intents", nonNil(p.Intents)}, {"features", nonNil(p.Features)}, {"decisions", nonNil(p.Decisions)},
		{"threads", nonNil(p.Threads)}, {"notPromised", nonNil(p.NotPromised)}, {"policy", p.Policy}, {"supersedes", nonNil(p.Supersedes)}}
	if len(p.Origin) > 0 {
		o = append(o, kv{"origin", p.Origin})
	}
	if len(p.Setup) > 0 {
		o = append(o, kv{"setup", p.Setup})
	}
	return o
}

// SupersedesOf lists the proofs the forward intents replace, sorted.
func SupersedesOf(p Proposal) []string {
	out := []string{}
	for _, i := range ForwardIntents(p) {
		for _, a := range i.Affects() {
			for _, r := range a.Replaces {
				if !contains(out, r.Proof) {
					out = append(out, r.Proof)
				}
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return utf16Less(out[i], out[j]) })
	return out
}

// IsProposalApproved is true when the reviewed part has not changed since approval.
func IsProposalApproved(p Proposal) bool {
	return p.Hash != "" && mustHash(reviewCore(p)) == p.Hash
}

// WithStatus sets the status that follows from the proposal's content (applied and closed are kept).
func WithStatus(p Proposal) Proposal {
	if p.Status == "applied" || p.Status == "closed" || p.Status == "draft" {
		return p
	}
	if IsProposalApproved(p) {
		due := DueOf(p)
		switch {
		case len(due.ChangesRequested) > 0:
			p.Status = "changes-requested"
		case len(p.Proofs) == 0:
			p.Status = "approved"
		case p.LastRun != nil && p.LastRun.OK && allPassed(p.Proofs) && len(due.Signoffs) == 0 && len(due.Unexpected) == 0:
			p.Status = "proved"
		default:
			p.Status = "proving"
		}
		return p
	}
	p.Hash = ""
	stale, raised := false, false
	for _, c := range p.Features {
		stale = stale || c.isStale()
	}
	for _, d := range p.Decisions {
		raised = raised || (d.Origin != "extraction" && d.Chosen == nil)
	}
	if stale || raised {
		p.Status = "changes-requested"
	} else {
		p.Status = "open"
	}
	return p
}

func allPassed(ps []ProofEntry) bool {
	for _, x := range ps {
		if x.Status != "passed" {
			return false
		}
	}
	return true
}

// ProposalReview is one person's review of a proposal. Chain the actions, then call Done.
// The first error is kept and returned by Done.
type ProposalReview struct {
	p        Proposal
	reviewer string
	err      error
}

// ReviewProposal starts one person's review.
func ReviewProposal(p Proposal, reviewer string) *ProposalReview {
	r := &ProposalReview{p: clone(p), reviewer: reviewer}
	if p.Status == "applied" || p.Status == "closed" {
		r.err = fmt.Errorf("%s is %s", p.ID, p.Status)
	} else if p.Status == "draft" {
		r.err = fmt.Errorf("%s is a draft: nothing to review until `lastro propose` extracts it", p.ID)
	} else if reviewer == "" {
		r.err = fmt.Errorf("review needs the reviewer's name")
	}
	return r
}

func (r *ProposalReview) fail(format string, a ...any) *ProposalReview {
	if r.err == nil {
		r.err = fmt.Errorf(format, a...)
	}
	return r
}

func (r *ProposalReview) intent(id string) *ProposalIntent {
	for k := range r.p.Intents {
		it := &r.p.Intents[k]
		if it.ID == id || it.ID == r.p.ID+"."+id || it.Slug == id {
			return it
		}
	}
	r.fail("Unknown intent %s", id)
	return nil
}

func (r *ProposalReview) change(feature string) *FeatureChange {
	for k := range r.p.Features {
		c := &r.p.Features[k]
		if c.Feature == feature || c.Slug == feature {
			return c
		}
	}
	r.fail("%s is not touched by %s", feature, r.p.ID)
	return nil
}

// Approve signs intents. Approving an intent accepts the replacement of the proofs it lists.
func (r *ProposalReview) Approve(ids ...string) *ProposalReview {
	if r.err != nil {
		return r
	}
	if r.reviewer == r.p.SubmittedBy && !r.p.Policy.SubmitterCanApprove {
		return r.fail("%s submitted %s; under this policy the submitter can amend but not approve", r.reviewer, r.p.ID)
	}
	for _, id := range ids {
		it := r.intent(id)
		if it == nil {
			return r
		}
		if it.Status == "rejected" {
			return r.fail("%s is rejected; amend it to bring it back", it.ID)
		}
		if it.Status == "proposed" {
			it.Status = "approved"
		}
		if !contains(it.Approvals, r.reviewer) {
			it.Approvals = append(it.Approvals, r.reviewer)
		}
		it.Previous = nil
	}
	return r
}

// ApproveAll approves every intent that is not rejected.
func (r *ProposalReview) ApproveAll() *ProposalReview {
	ids := []string{}
	for _, i := range r.p.Intents {
		if i.Status != "rejected" {
			ids = append(ids, i.ID)
		}
	}
	return r.Approve(ids...)
}

// Amend rewrites an intent, and its kinds when any are given (P-025, D1). It needs approval again; the after of every
// feature it affects becomes stale.
func (r *ProposalReview) Amend(id, description string, kinds ...string) *ProposalReview {
	return r.AmendDropping(id, description, nil, kinds...)
}

// AmendDropping is Amend that also takes features (ids or slugs) off the intent's list.
func (r *ProposalReview) AmendDropping(id, description string, drop []string, kinds ...string) *ProposalReview {
	it := r.intent(id)
	if r.err != nil {
		return r
	}
	bad := []string{}
	for _, k := range kinds {
		if !IsIntentKind(k) {
			bad = append(bad, fmt.Sprintf("%q", k))
		}
	}
	if len(bad) > 0 {
		r.err = fmt.Errorf("unknown kind %s (kinds: %s)", strings.Join(bad, ", "), strings.Join(IntentKinds, ", "))
		return r
	}
	gone := []string{}
	for _, f := range drop {
		c := r.change(f)
		if c == nil {
			return r
		}
		gone = append(gone, c.Feature)
	}
	if len(gone) > 0 {
		if r.err = takeOff(&r.p, it, gone); r.err != nil {
			return r
		}
	}
	if len(kinds) > 0 {
		it.Kinds = orderKinds(kinds)
	}
	if it.OriginalDescription == "" {
		it.OriginalDescription = it.Description
	}
	it.Description = description
	it.Status = "amended"
	it.ReviewNote = "amended by reviewer (" + r.reviewer + ")"
	it.Approvals = []string{r.reviewer}
	it.Previous = nil
	for _, a := range it.Affects() {
		if c := r.change(a.Feature); c != nil {
			t := true
			c.Stale = &t
		}
	}
	return r
}

// Reject says the intent should not be built, in any feature. Their afters become stale.
func (r *ProposalReview) Reject(id, note string) *ProposalReview {
	it := r.intent(id)
	if r.err != nil {
		return r
	}
	it.Status = "rejected"
	it.ReviewNote = note + " (" + r.reviewer + ")"
	it.Approvals = []string{}
	it.Previous = nil
	for _, a := range it.Affects() {
		c := r.change(a.Feature)
		if c == nil {
			break
		}
		s := false
		for _, i := range c.Intents {
			if x := r.p.intentByID(i); x == nil || x.Status != "rejected" {
				s = true
			}
		}
		c.Stale = &s
	}
	return r
}

// RewriteAfter writes a feature's after by hand (or the LLM's recombination). Its intents need review again.
func (r *ProposalReview) RewriteAfter(feature, after, name string) *ProposalReview {
	c := r.change(feature)
	if r.err != nil {
		return r
	}
	if c.Change == "remove" {
		return r.fail("%s is removed; it has no after", c.Feature)
	}
	c.After = &after
	if name != "" {
		original := c.RenamedFrom
		if original == "" {
			original = c.Name
		}
		c.Name = name
		if strings.TrimSpace(name) == original {
			c.Name = original
		}
		c.RenamedFrom = ""
		if c.Change == "modify" && c.Name != original {
			c.RenamedFrom = original
		}
	}
	c.Stale = nil
	for _, i := range c.Intents {
		it := r.intent(i)
		if it == nil || it.Status == "rejected" {
			continue
		}
		it.Approvals = []string{}
		if it.Status == "approved" {
			it.Status = "proposed"
		}
	}
	return r
}

// Answer answers a decision.
func (r *ProposalReview) Answer(decisionID string, option int) *ProposalReview {
	if r.err != nil {
		return r
	}
	for k := range r.p.Decisions {
		d := &r.p.Decisions[k]
		if d.ID == decisionID || d.Slug == decisionID {
			if option < 0 || option >= len(d.Options) {
				return r.fail("Option %d out of range for %s", option, d.ID)
			}
			c := option
			d.Chosen, d.AnsweredBy = &c, r.reviewer
			return r
		}
	}
	return r.fail("Unknown decision %s", decisionID)
}

// Comment starts a thread on an intent, a proof, a feature or the prose.
func (r *ProposalReview) Comment(on, text string) *ProposalReview {
	if r.err != nil {
		return r
	}
	full := r.p.ID + "." + on
	target := ""
	if on == "prose" {
		target = on
	}
	for _, i := range r.p.Intents {
		if target == "" && (i.ID == on || i.ID == full || i.Slug == on) {
			target = i.ID
		}
	}
	for _, x := range r.p.Proofs {
		if target == "" && (x.ID == on || x.ID == full || x.Slug == on) {
			target = x.ID
		}
	}
	for _, c := range r.p.Features {
		if target == "" && (c.Feature == on || c.Slug == on) {
			target = c.Feature
		}
	}
	if target == "" {
		return r.fail("Nothing called %s in %s", on, r.p.ID)
	}
	r.p.Threads = append(r.p.Threads, Thread{ID: fmt.Sprintf("T%d", len(r.p.Threads)+1), On: target, By: r.reviewer, Comments: []ThreadComment{{r.reviewer, text}}})
	return r
}

func (r *ProposalReview) thread(id string) *Thread {
	for k := range r.p.Threads {
		if r.p.Threads[k].ID == id {
			return &r.p.Threads[k]
		}
	}
	r.fail("Unknown thread %s", id)
	return nil
}

// Reply adds a comment to a thread.
func (r *ProposalReview) Reply(threadID, text string) *ProposalReview {
	if r.err != nil {
		return r
	}
	if t := r.thread(threadID); t != nil {
		t.Comments = append(t.Comments, ThreadComment{r.reviewer, text})
	}
	return r
}

// Resolve closes a thread. Threads are resolved by whoever started them or by the submitter.
func (r *ProposalReview) Resolve(threadID string) *ProposalReview {
	if r.err != nil {
		return r
	}
	t := r.thread(threadID)
	if t == nil {
		return r
	}
	if r.reviewer != t.By && r.reviewer != r.p.SubmittedBy {
		return r.fail("%s can be resolved by %s or %s", t.ID, t.By, r.p.SubmittedBy)
	}
	t.Resolved, t.ResolvedBy = true, r.reviewer
	return r
}

// Current is the proposal as reviewed so far (for a recombination prompt).
func (r *ProposalReview) Current() Proposal { return clone(r.p) }

// Done ends the review. Any change after approval withdraws it: derived proofs and runs go with it.
func (r *ProposalReview) Done() (Proposal, error) {
	if r.err != nil {
		return Proposal{}, r.err
	}
	out := clone(r.p)
	out.Supersedes = SupersedesOf(out)
	if out.Hash != "" && !IsProposalApproved(out) {
		out.Hash = ""
		out.Proofs = []ProofEntry{}
		out.LastRun = nil
	}
	return WithStatus(out), nil
}

// ApproveProposal approves a fully reviewed proposal. The hash binds the baseline: if the features
// changed since extraction, the approval is refused and the prose must be extracted again.
func ApproveProposal(p Proposal, features []Feature) (Proposal, error) {
	if IsProposalApproved(p) {
		return p, nil
	}
	pending := PendingProposal(p)
	if BaselineOf(features) != p.Baseline {
		pending = append(pending, fmt.Sprintf("the features changed since %s was extracted: run propose again", p.ID))
	}
	if len(pending) > 0 {
		return Proposal{}, &ProposalError{pending}
	}
	out := clone(p)
	out.Hash = ""
	out.Supersedes = SupersedesOf(out)
	out.Proofs = []ProofEntry{}
	out.LastRun = nil
	out.Hash = mustHash(reviewCore(out))
	return WithStatus(out), nil
}

// ---------------------------------------------------------------------------
// Derivation: the LLM's proofs, checked
// ---------------------------------------------------------------------------

// DeriveV1Out is what the derive step returns. Expressions are JSON strings.
type DeriveV1Out struct {
	Proofs []struct {
		Intent string `json:"intent"`
		// Feature is the feature the proof is kept in, one its intent affects; "" when the intent affects only one.
		Feature     string          `json:"feature"`
		Slug        string          `json:"slug"`
		Name        string          `json:"name"`
		Description string          `json:"description"`
		Model       string          `json:"model"`
		Subject     string          `json:"subject"`
		Kind        string          `json:"kind"`
		Requires    json.RawMessage `json:"requires"`
		Ensures     json.RawMessage `json:"ensures"`
		Assumptions []string        `json:"assumptions"`
		InputJSON   json.RawMessage `json:"inputJson"`
		Expect      json.RawMessage `json:"expect"`
		Because     []string        `json:"because"`
		Replaces    []string        `json:"replaces"`
		ProofExtras
	} `json:"proofs"`
	Decisions []struct {
		Slug        string           `json:"slug"`
		Name        string           `json:"name"`
		Question    string           `json:"question"`
		Options     []DecisionOption `json:"options"`
		Recommended int              `json:"recommended"`
		Intents     []string         `json:"intents"`
		Breaks      string           `json:"breaks"`
	} `json:"decisions"`
}

// ProofExtras are the derive answer's fields for machine, driven and property proofs.
type ProofExtras struct {
	// ClauseKind is the machine clause: invariant, step or reach.
	ClauseKind  string          `json:"clauseKind,omitempty"`
	SurfaceJSON json.RawMessage `json:"surfaceJson,omitempty"`
	StepsJSON   json.RawMessage `json:"stepsJson,omitempty"`
	ActionsJSON json.RawMessage `json:"actionsJson,omitempty"`
	Tolerance   *float64        `json:"tolerance,omitempty"`
}

// ProofSetup is what proofs may name: the declared models and subjects.
type ProofSetup struct {
	// Machines are the declared state-machine models.
	Machines map[string]MachineModel
	Models   map[string]Model
	// ModelOrder keeps the config's order (for prompts and messages).
	ModelOrder []string
	Subjects   []string
}

// jsonText returns the JSON a string field holds (the LLM writes expressions as JSON strings), or the raw value itself.
func jsonText(raw json.RawMessage) (text string, isString bool) {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return s, true
	}
	return string(raw), false
}

// checkFromAnswer parses and validates the check of one derived proof (clause or scenario) against its model,
// appending every problem.
// BecauseFromAnswer checks the derive step's quotes for one proof: one per condition line, each found
// in text (verbatim, or ignoring case and runs of whitespace). It returns the quotes as found in the
// text, or nil (with problems) when they do not fit. An answer with no quotes gives nil and no problem.
func BecauseFromAnswer(pid string, because []string, check ProofCheck, text string, problems *[]string) []string {
	if len(because) == 0 {
		return nil
	}
	want := ConditionCount(check)
	if len(because) != want {
		plural := "s"
		if want == 1 {
			plural = ""
		}
		*problems = append(*problems, fmt.Sprintf("%s.because: needs %d quote%s (one per condition), got %d", pid, want, plural, len(because)))
		return nil
	}
	out := []string{}
	for i, q := range because {
		found := Anchor(text, q)
		if found == nil || strings.TrimSpace(q) == "" {
			*problems = append(*problems, fmt.Sprintf("%s.because[%d]: \"%s\" is not in the text it should quote", pid, i, q))
			continue
		}
		out = append(out, found.Quote)
	}
	if len(out) != want {
		return nil
	}
	return out
}

func checkFromAnswer(pid, kind string, requiresRaw, ensuresRaw json.RawMessage, assumptions []string, inputRaw, expectRaw json.RawMessage, model Model, problems *[]string, more ...checkMore) *ProofCheck {
	var ex checkMore
	if len(more) > 0 {
		ex = more[0]
	}
	if check, done := otherCheck(pid, kind, ensuresRaw, requiresRaw, ex, problems); done {
		return check
	}
	parse := func(where string, raw json.RawMessage) *Expr {
		text, _ := jsonText(raw)
		var e Expr
		if err := json.Unmarshal([]byte(text), &e); err != nil {
			*problems = append(*problems, fmt.Sprintf("%s.%s: not valid JSON: %s", pid, where, text))
			return nil
		}
		if errs := ValidateExpr(e, model, nil, pid+"."+where); len(errs) > 0 {
			*problems = append(*problems, errs...)
			return nil
		}
		return &e
	}
	var check *ProofCheck
	switch kind {
	case "clause":
		var requires *Expr
		if text, _ := jsonText(requiresRaw); len(requiresRaw) > 0 && strings.TrimSpace(text) != "" && text != "null" {
			requires = parse("requires", requiresRaw)
		}
		if ensures := parse("ensures", ensuresRaw); ensures != nil {
			check = &ProofCheck{Kind: "clause", Requires: requires, Ensures: ensures, Assumptions: nonNil(assumptions)}
		}
	case "scenario":
		text, _ := jsonText(inputRaw)
		var input json.RawMessage
		var probe map[string]any
		if err := json.Unmarshal([]byte(text), &probe); err != nil || probe == nil {
			*problems = append(*problems, pid+".input: not valid JSON")
		} else {
			var buf bytes.Buffer
			_ = json.Compact(&buf, []byte(text))
			input = buf.Bytes()
			for _, k := range model.Inputs.Names() {
				if _, ok := probe[k]; !ok {
					*problems = append(*problems, fmt.Sprintf("%s.input: missing model input %s", pid, k))
				}
			}
		}
		if expect := parse("expect", expectRaw); input != nil && expect != nil {
			check = &ProofCheck{Kind: "scenario", Input: input, Expect: expect}
		}
	default:
		*problems = append(*problems, fmt.Sprintf("%s: unknown kind %q", pid, kind))
	}
	return check
}

// ProofsFromDerivation checks the derive step's answer and attaches the pending proofs. When derivation
// returns decisions, the proposal goes back to review (see the TS SDK's proofsFromDerivation).
func ProofsFromDerivation(p Proposal, features []Feature, setup ProofSetup, out DeriveV1Out, opts VerifyOptions) (Proposal, error) {
	if !IsProposalApproved(p) {
		return Proposal{}, &ProposalError{[]string{p.ID + " is not approved"}}
	}
	problems := []string{}
	forward := ForwardIntents(p)
	byID := map[string]ProposalIntent{}
	for _, i := range forward {
		byID[i.ID] = i
	}
	ids := map[string]bool{}
	proofs := []ProofEntry{}
	for n, d := range out.Proofs {
		it, hasIt := byID[d.Intent]
		pid := fmt.Sprintf("%s.proof-%d", p.ID, n+1)
		var at *IntentAffect
		if hasIt {
			for _, a := range it.Affects() {
				if d.Feature == "" && it.Also == nil || d.Feature != "" && (a.Feature == d.Feature || FeatureSlugOf(p, a.Feature) == d.Feature) {
					at = &a
					break
				}
			}
		}
		atFeature := ""
		if at != nil {
			atFeature = at.Feature
			pid = ProofIDOf(d.Slug, atFeature)
		}
		if !hasIt {
			problems = append(problems, fmt.Sprintf("%s: intent %s is not an approved or amended intent of %s", pid, d.Intent, p.ID))
		} else if at == nil && d.Feature != "" {
			problems = append(problems, fmt.Sprintf("%s: %s does not affect %s", pid, it.ID, d.Feature))
		} else if at == nil {
			names := []string{}
			for _, a := range it.Affects() {
				names = append(names, a.Feature)
			}
			problems = append(problems, fmt.Sprintf("%s: name the feature it proves; %s affects %s", pid, it.ID, strings.Join(names, ", ")))
		}
		if !SlugPattern.MatchString(d.Slug) {
			problems = append(problems, fmt.Sprintf("%s: slug %q is not kebab-case", pid, d.Slug))
		}
		if ids[pid] {
			problems = append(problems, fmt.Sprintf("%s: duplicate proof slug %q on %s", pid, d.Slug, atFeature))
		}
		ids[pid] = true
		// A proof's slug is unique inside its feature: it may only take the slug of a proof this proposal replaces.
		if at != nil {
			if owner := findFeature(features, func(u Feature) bool { return u.ID == at.Feature }); owner != nil {
				taken := false
				for _, x := range owner.Proofs {
					taken = taken || x.ID == pid
				}
				listed := false
				for _, r := range at.Replaces {
					listed = listed || r.Proof == pid
				}
				for _, r := range d.Replaces {
					listed = listed || r == pid
				}
				if taken && !listed {
					problems = append(problems, fmt.Sprintf("%s: %s already has a proof with slug %q", pid, owner.ID, d.Slug))
				}
			}
		}
		model, hasModel := setup.Models[d.Model]
		if _, isMachine := setup.Machines[d.Model]; isMachine {
			hasModel = true
		}
		if !hasModel {
			declared := strings.Join(setup.ModelOrder, ", ")
			if declared == "" {
				declared = "none"
			}
			problems = append(problems, fmt.Sprintf("%s: unknown model %q (declared: %s)", pid, d.Model, declared))
		}
		if !contains(setup.Subjects, d.Subject) {
			declared := strings.Join(setup.Subjects, ", ")
			if declared == "" {
				declared = "none"
			}
			problems = append(problems, fmt.Sprintf("%s: unknown subject %q (declared: %s)", pid, d.Subject, declared))
		}
		for _, r := range d.Replaces {
			listed := false
			if hasIt {
				for _, a := range it.Affects() {
					for _, x := range a.Replaces {
						listed = listed || x.Proof == r
					}
				}
			}
			if !listed {
				problems = append(problems, fmt.Sprintf("%s: replaces %s, which its intent does not list", pid, r))
			}
		}
		if !hasModel {
			continue
		}
		check := checkFromAnswer(pid, d.Kind, d.Requires, d.Ensures, d.Assumptions, d.InputJSON, d.Expect, model, &problems, checkMore{d.ProofExtras, machineOf(setup, d.Model)})
		if check == nil || at == nil {
			continue
		}
		pr := ProofEntry{ID: pid, Slug: d.Slug, Name: d.Name, Description: d.Description, Intent: it.ID, Feature: at.Feature, Model: d.Model, Subject: d.Subject, Check: *check, Status: "pending"}
		pr.Because = BecauseFromAnswer(pid, d.Because, *check, it.Description, &problems)
		if len(d.Replaces) > 0 {
			pr.Replaces = append([]string{}, d.Replaces...)
		}
		proofs = append(proofs, pr)
	}

	type raisedDecision struct {
		ProposalDecision
		breaks string
	}
	decided := []raisedDecision{}
	for _, d := range out.Decisions {
		kept := []string{}
		for _, x := range d.Intents {
			if _, ok := byID[x]; ok {
				kept = append(kept, x)
			} else {
				problems = append(problems, fmt.Sprintf("decision %q: unknown or rejected intent %s", d.Slug, x))
			}
		}
		if len(d.Options) < 2 {
			problems = append(problems, fmt.Sprintf("decision %q needs at least two options", d.Slug))
		}
		if d.Breaks != "" {
			owner := findFeature(features, func(u Feature) bool {
				for _, x := range u.Proofs {
					if x.ID == d.Breaks {
						return true
					}
				}
				return false
			})
			if owner == nil {
				problems = append(problems, fmt.Sprintf("decision %q: breaks unknown proof %s", d.Slug, d.Breaks))
			}
		}
		decided = append(decided, raisedDecision{ProposalDecision{Slug: d.Slug, Name: d.Name, Origin: "derivation", Question: d.Question, Options: nonNil(d.Options), Recommended: d.Recommended, Intents: kept}, d.Breaks})
	}
	// Coverage: every forward intent has a proof in each feature it affects, unless it is beyond proof or a decision
	// covers it.
	for _, it := range forward {
		if slices.ContainsFunc(decided, func(d raisedDecision) bool { return contains(d.Intents, it.ID) }) {
			continue
		}
		for _, a := range it.Affects() {
			if slices.ContainsFunc(proofs, func(x ProofEntry) bool { return x.Intent == it.ID && x.Feature == a.Feature }) {
				continue
			}
			on := ""
			if it.Also != nil {
				on = " on " + a.Feature
			}
			if a.Change == "remove" {
				problems = append(problems, it.ID+": a remove needs a proof that the old behavior is gone"+on+", or a decision")
			} else if it.Provability != "beyond-proof" {
				problems = append(problems, it.ID+": no proof derived"+on)
			}
		}
	}
	if len(problems) > 0 {
		return Proposal{}, &ProposalError{problems}
	}

	// Contradictions between the new clauses of one model come back as decisions.
	contradictions := []raisedDecision{}
	for _, g := range plansByGroup(proofs, setup.Models, func(x ProofEntry) string { return x.Model }) {
		cards, err := CheckConsistency(g.plan, opts)
		if err != nil {
			return Proposal{}, err
		}
		for _, c := range cards {
			contradictions = append(contradictions, raisedDecision{ProposalDecision{Slug: fmt.Sprintf("contradiction-%s-%d", g.key, len(contradictions)+1), Name: "Contradiction in " + g.key,
				Origin: "consistency-check", Question: c.Question, Options: c.Options, Recommended: c.Recommended, Intents: nonNil(c.IntentIDs)}, ""})
		}
	}

	next := clone(p)
	raised := append(decided, contradictions...)
	if len(raised) == 0 {
		next.Proofs = proofs
		next.LastRun = nil
		return WithStatus(next), nil
	}
	// Back to review: the approval is withdrawn and no proof is kept.
	for _, d := range raised {
		dup := false
		for _, x := range next.Decisions {
			dup = dup || x.Question == d.Question
		}
		if dup {
			continue
		}
		card := d.ProposalDecision
		card.ID = fmt.Sprintf("D%d", len(next.Decisions)+1)
		next.Decisions = append(next.Decisions, card)
		if d.breaks == "" {
			continue
		}
		for _, iid := range d.Intents {
			it := next.intentByID(iid)
			owner := findFeature(features, func(u Feature) bool { return findProof(u.Proofs, d.breaks) != nil }).ID
			all, at := it.Affects(), 0
			for k := range all {
				if all[k].Feature == owner {
					at = k
				}
			}
			if !slices.ContainsFunc(all[at].Replaces, func(r ProofReplacement) bool { return r.Proof == d.breaks }) {
				all[at].Replaces = append(all[at].Replaces, ProofReplacement{Proof: d.breaks, Reason: d.Question})
				it.setAffects(all)
			}
			it.Status = "proposed"
			it.Approvals = []string{}
		}
	}
	next.Hash = ""
	next.Proofs = []ProofEntry{}
	next.LastRun = nil
	next.Supersedes = SupersedesOf(next)
	return WithStatus(next), nil
}

// ---------------------------------------------------------------------------
// Proving: the proposal's proofs plus every feature's (regression)
// ---------------------------------------------------------------------------

type planGroup struct {
	key  string
	plan ProofPlan
}

func plansByGroup(proofs []ProofEntry, models map[string]Model, key func(ProofEntry) string) []planGroup {
	out := []planGroup{}
	index := map[string]int{}
	for _, pr := range proofs {
		model, ok := models[pr.Model]
		if !ok {
			continue
		}
		k := key(pr)
		i, seen := index[k]
		if !seen {
			i = len(out)
			index[k] = i
			out = append(out, planGroup{k, ProofPlan{Lastro: "proof-plan/v0", Model: model, Clauses: []Clause{}, Assumptions: []Assumption{}, Scenarios: []Scenario{}, BeyondProof: []BeyondProofItem{}}})
		}
		plan := &out[i].plan
		if pr.Check.Kind == "clause" {
			plan.Clauses = append(plan.Clauses, Clause{ID: pr.ID, IntentIDs: []string{pr.ID}, Description: pr.Description, Requires: pr.Check.Requires, Ensures: *pr.Check.Ensures})
		} else {
			plan.Scenarios = append(plan.Scenarios, Scenario{ID: pr.ID, IntentIDs: []string{pr.ID}, Given: pr.Description, When: "the subject runs", Then: Show(*pr.Check.Expect), Input: pr.Check.InputEnv(), Expect: *pr.Check.Expect})
		}
	}
	return out
}

// artifactFor is a synthetic approved artifact, so the engine can run proofs that are not tied to a v0 artifact.
func artifactFor(plan ProofPlan) IntentArtifact {
	a := IntentArtifact{Lastro: "intent-artifact/v0", Prose: "", Decisions: []DecisionCard{}, NotPromised: []string{}}
	for _, c := range plan.Clauses {
		a.Intents = append(a.Intents, Intent{ID: c.ID, Statement: c.ID, Kind: "behavior", Provability: "formal", Status: "approved"})
	}
	for _, s := range plan.Scenarios {
		a.Intents = append(a.Intents, Intent{ID: s.ID, Statement: s.ID, Kind: "behavior", Provability: "formal", Status: "approved"})
	}
	a.Hash = mustHash(a)
	return a
}

// RunOptions is what proving needs: the code under proof by subject name, the models, and optionally the Rust prover.
type RunOptions struct {
	Subjects map[string]Subject
	Models   map[string]Model
	// Machines are the state-machine models; their proofs explore every interleaving of the actors.
	Machines map[string]MachineModel
	// Drive runs driven scenarios and properties through the application's surfaces (see Drivers).
	Drive  DriveRunner
	Rust   RustProver
	Verify VerifyOptions
	// Jobs is how many pairs of model and subject run at once (1 when it is not set); with more, the subjects are
	// called by several goroutines at the same time.
	Jobs int
	// Exclusive names the subjects that run alone, with no other at the same time.
	Exclusive map[string]bool
	// Reuse gives back the results of the pairs in which nothing changed.
	Reuse PairReuse
}

// RoleProof is a proof and its role in a run.
type RoleProof struct {
	Proof ProofEntry
	Role  string
}

func envJSON(e Env, order []string) json.RawMessage {
	if e == nil {
		return json.RawMessage("null")
	}
	o := obj{}
	used := map[string]bool{}
	for _, k := range order {
		if v, ok := e[k]; ok {
			o = append(o, kv{k, v})
			used[k] = true
		}
	}
	rest := []string{}
	for k := range e {
		if !used[k] {
			rest = append(rest, k)
		}
	}
	sort.Strings(rest)
	for _, k := range rest {
		o = append(o, kv{k, e[k]})
	}
	b, _ := json.Marshal(o)
	return b
}

// RunProofs runs proofs, grouped in pairs of model and subject, on the engine (and the Rust prover, if given). The code
// runs once per distinct input, and that table serves every clause, every scenario and the Rust prover. The order of
// the outcomes is the order of the proofs, wherever and whenever each pair ran.
func RunProofs(ctx context.Context, proofs []RoleProof, o RunOptions) ([]ProofOutcome, *bool, error) {
	o = withTables(o)
	outcomes := []ProofOutcome{}
	var agree *bool
	role := map[string]string{}
	all := []ProofEntry{}
	for _, x := range proofs {
		role[x.Proof.ID] = x.Role
		all = append(all, x.Proof)
	}
	runnable := []ProofEntry{}
	machines := map[string][]ProofEntry{}
	machineKeys := []string{}
	for _, pr := range all {
		_, hasModel := o.Models[pr.Model]
		_, isMachine := o.Machines[pr.Model]
		hasModel = hasModel || isMachine
		_, hasSubject := o.Subjects[pr.Subject]
		switch {
		case pr.Check.Kind == "driven" || pr.Check.Kind == "property":
			if o.Drive == nil {
				outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "no driver runner: driven scenarios and properties run from the CLI or with lastro/drive"})
			} else if r, err := o.Drive.Run(ctx, pr); err != nil {
				if se := setupErrorOf(err); se != nil {
					outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "setup: " + se.Error()})
				} else {
					outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "violated", Note: err.Error()})
				}
			} else {
				outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: r.Verdict, Passed: r.Passed, Counterexample: r.Counterexample, Note: r.Note})
			}
		case !hasModel:
			outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "model " + pr.Model + " is not declared"})
		case !hasSubject:
			outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "subject " + pr.Subject + " is not available"})
		case pr.Check.Kind == "machine":
			k := pr.Model + "\x00" + pr.Subject
			if _, seen := machines[k]; !seen {
				machineKeys = append(machineKeys, k)
			}
			machines[k] = append(machines[k], pr)
		case isMachine:
			outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "model " + pr.Model + " is a state machine: its proofs are machine clauses"})
		default:
			runnable = append(runnable, pr)
		}
	}
	// State-machine clauses: every interleaving of the actors, breadth first.
	machinePair := func(p ProofPair) (PairResult, error) {
		prs, outcomes := p.Proofs, []ProofOutcome{}
		m, ok := o.Machines[p.Model]
		if !ok {
			for _, pr := range prs {
				outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "model " + p.Model + " is not a state machine"})
			}
			return PairResult{Outcomes: outcomes}, nil
		}
		clauses := make([]MachineClause, len(prs))
		for i, pr := range prs {
			clauses[i] = pr.MachineClause()
		}
		g := guard(o.Subjects[p.Subject])
		report := ExploreMachine(m, MachineStep(g.subject), clauses, MachineOptions{})
		if g.err != nil {
			for _, pr := range prs {
				outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "setup: " + g.err.Error()})
			}
			return PairResult{Outcomes: outcomes}, nil
		}
		for _, r := range report.Clauses {
			var pr ProofEntry
			for _, x := range prs {
				if x.ID == r.ClauseID {
					pr = x
				}
			}
			oc := ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: r.Verdict, Passed: r.Verdict == "proved" || r.Verdict == "evidenced"}
			if r.Path != nil && r.Verdict == "violated" {
				oc.Counterexample = &ProofCounterexample{Input: mustJSON(obj{{"path", pathText(r.Path)}}), Output: envJSON(r.State, machineStateOrder(m))}
			}
			unit := "states"
			if r.Method == "random-walk" {
				unit = "steps"
			} else if r.Kind == "step" {
				unit = "steps checked"
			}
			notes := []string{fmt.Sprintf("%s: %d %s", r.Method, r.Checked, unit)}
			if r.Note != "" {
				notes = append(notes, r.Note)
			}
			if len(report.Errors) > 0 {
				notes = append(notes, report.Errors[0])
			}
			oc.Note = strings.Join(notes, "; ")
			outcomes = append(outcomes, oc)
		}
		return PairResult{Outcomes: outcomes}, nil
	}
	clausePair := func(p ProofPair) (PairResult, error) {
		outcomes := []ProofOutcome{}
		var agree *bool
		find := func(id string) ProofEntry {
			for _, x := range p.Proofs {
				if x.ID == id {
					return x
				}
			}
			return ProofEntry{}
		}
		gs := guard(o.Subjects[p.Subject])
		subject := gs.subject
		plan := plansByGroup(p.Proofs, o.Models, func(ProofEntry) string { return "" })[0].plan
		artifact := artifactFor(plan)
		plan.ArtifactHash = artifact.Hash
		vo := o.Verify
		vo.Subject, vo.Traces = subject, nil
		report, err := Verify(artifact, plan, vo)
		if err != nil {
			return PairResult{}, err
		}
		if gs.err != nil {
			// The subject cannot run here: every clause and scenario of the group is not-run, none violated.
			ids := []string{}
			for _, c := range plan.Clauses {
				ids = append(ids, c.ID)
			}
			for _, x := range plan.Scenarios {
				ids = append(ids, x.ID)
			}
			for _, id := range ids {
				pr := find(id)
				outcomes = append(outcomes, ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "not-run", Note: "setup: " + gs.err.Error()})
			}
			return PairResult{Outcomes: outcomes}, nil
		}
		if o.Rust != nil && len(plan.Clauses) > 0 {
			table, err := Tabulate(plan.Model, subject, 0)
			if err != nil {
				return PairResult{}, err
			}
			rust, err := o.Rust.Prove(ctx, plan.Model, plan.Clauses, table)
			if err != nil {
				return PairResult{}, err
			}
			same := rustAgrees(report.Clauses, rust)
			agree = &same
		}
		outputs := plan.Model.Outputs.Names()
		for _, r := range report.Clauses {
			pr := find(r.ClauseID)
			oc := ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: r.Verdict, Passed: r.Verdict == "proved" || r.Verdict == "evidenced", Note: r.Note}
			if r.Counterexample != nil {
				oc.Counterexample = &ProofCounterexample{Input: envJSON(r.Counterexample.Input, nil), Output: envJSON(r.Counterexample.Output, outputs)}
			}
			outcomes = append(outcomes, oc)
		}
		for _, r := range report.Scenarios {
			pr := find(r.ScenarioID)
			oc := ProofOutcome{Proof: pr.ID, Feature: pr.Feature, Intent: pr.Intent, Role: role[pr.ID], Verdict: "violated", Passed: r.Status == "passed", Note: r.Error}
			if oc.Passed {
				oc.Verdict = "evidenced"
			} else {
				oc.Counterexample = &ProofCounterexample{Input: pr.Check.Input, Output: envJSON(r.Output, outputs)}
			}
			outcomes = append(outcomes, oc)
		}
		return PairResult{Outcomes: outcomes, EnginesAgree: agree}, nil
	}
	pairs, index := []ProofPair{}, map[string]int{}
	add := func(k string, prs ...ProofEntry) {
		i, seen := index[k]
		if !seen {
			i = len(pairs)
			index[k] = i
			pairs = append(pairs, ProofPair{Model: prs[0].Model, Subject: prs[0].Subject})
		}
		pairs[i].Proofs = append(pairs[i].Proofs, prs...)
	}
	for _, k := range machineKeys {
		add("machine\x00"+k, machines[k]...)
	}
	for _, pr := range runnable {
		add(pr.Model+"\x00"+pr.Subject, pr)
	}
	results, err := runPairs(ctx, pairs, o, func(p ProofPair) (PairResult, error) {
		if p.Proofs[0].Check.Kind == "machine" {
			return machinePair(p)
		}
		return clausePair(p)
	})
	if err != nil {
		return nil, nil, err
	}
	for i, r := range results {
		if r.EnginesAgree != nil {
			a := (agree == nil || *agree) && *r.EnginesAgree
			agree = &a
		}
		for _, x := range r.Outcomes {
			for _, pr := range pairs[i].Proofs {
				if pr.ID == x.Proof {
					x.Feature, x.Intent, x.Role, x.ReusedFrom = pr.Feature, pr.Intent, role[pr.ID], r.ReusedFrom
				}
			}
			outcomes = append(outcomes, x)
		}
	}
	order := map[string]int{}
	for i, x := range all {
		order[x.ID] = i
	}
	sort.SliceStable(outcomes, func(i, j int) bool { return order[outcomes[i].Proof] < order[outcomes[j].Proof] })
	return outcomes, agree, nil
}

type resultingFeature struct {
	id     string
	proofs int
}

func resultingFeatures(p Proposal, features []Feature) []resultingFeature {
	sup := map[string]bool{}
	for _, s := range p.Supersedes {
		sup[s] = true
	}
	changes := LiveChanges(p)
	own := func(id string) int {
		n := 0
		for _, x := range p.Proofs {
			if x.Feature == id {
				n++
			}
		}
		return n
	}
	out := []resultingFeature{}
	for _, u := range features {
		removed := false
		for _, c := range changes {
			removed = removed || (c.Feature == u.ID && c.Change == "remove")
		}
		if removed {
			continue
		}
		n := own(u.ID)
		for _, x := range PassedProofs(u) {
			if !sup[x.ID] {
				n++
			}
		}
		out = append(out, resultingFeature{u.ID, n})
	}
	for _, c := range changes {
		if c.Change == "add" {
			out = append(out, resultingFeature{c.Feature, own(c.Feature)})
		}
	}
	return out
}

// ProveProposal runs the proposal's proofs and every feature's proofs except the superseded ones (a
// failing one is a regression). Superseded proofs run too, only to note the ones that still pass.
func ProveProposal(ctx context.Context, p Proposal, features []Feature, o RunOptions) (Proposal, ProposalRun, error) {
	if !IsProposalApproved(p) {
		return Proposal{}, ProposalRun{}, &ProposalError{[]string{p.ID + " is not approved"}}
	}
	if len(p.Proofs) == 0 {
		for _, i := range ForwardIntents(p) {
			if i.Provability != "beyond-proof" {
				return Proposal{}, ProposalRun{}, &ProposalError{[]string{p.ID + " has no proofs: run derive first"}}
			}
		}
	}
	sup := map[string]bool{}
	for _, s := range p.Supersedes {
		sup[s] = true
	}
	removed := map[string]bool{}
	for _, c := range LiveChanges(p) {
		if c.Change == "remove" {
			removed[c.Feature] = true
		}
	}
	set := []RoleProof{}
	for _, x := range p.Proofs {
		set = append(set, RoleProof{x, "proposal"})
	}
	for _, u := range features {
		for _, x := range PassedProofs(u) {
			if !sup[x.ID] && !removed[x.Feature] {
				set = append(set, RoleProof{x, "regression"})
			}
		}
	}
	for _, u := range features {
		for _, x := range PassedProofs(u) {
			if sup[x.ID] {
				set = append(set, RoleProof{x, "superseded"})
			}
		}
	}
	outcomes, agree, err := RunProofs(ctx, set, o)
	if err != nil {
		return Proposal{}, ProposalRun{}, err
	}
	run := ProposalRun{Outcomes: outcomes, Regressions: []string{}, NotRun: notRunOf(outcomes), ReplacedStillPass: []string{}, Unproved: []string{}, EnginesAgree: agree}
	ok := true
	for _, x := range outcomes {
		switch {
		case x.Role == "regression" && !x.Passed:
			run.Regressions = append(run.Regressions, x.Proof)
		case x.Role == "superseded" && x.Passed:
			run.ReplacedStillPass = append(run.ReplacedStillPass, x.Proof)
		case x.Role == "proposal" && !x.Passed:
			ok = false
		}
	}
	for _, u := range resultingFeatures(p, features) {
		if u.proofs == 0 {
			run.Unproved = append(run.Unproved, u.id)
		}
	}
	run.OK = ok && len(run.Regressions) == 0 && (agree == nil || *agree)
	next := clone(p)
	for k := range next.Proofs {
		pr := &next.Proofs[k]
		for _, r := range outcomes {
			if r.Role == "proposal" && r.Proof == pr.ID {
				pr.Status = "failed"
				if r.Passed {
					pr.Status = "passed"
				}
				pr.Verdict = r.Verdict
				switch r.Verdict {
				case "proved":
					pr.Evidence = "formal"
				case "not-run":
					pr.Evidence = "none"
				default:
					pr.Evidence = "empirical"
				}
				break
			}
		}
	}
	next.LastRun = &run
	// A waiver holds only while its regression still cannot run here.
	if len(next.Waivers) > 0 {
		still := map[string]bool{}
		for _, x := range outcomes {
			if x.Role == "regression" && x.Verdict == "not-run" {
				still[x.Proof] = true
			}
		}
		kept := []Waiver{}
		for _, w := range next.Waivers {
			if still[w.Proof] {
				kept = append(kept, w)
			}
		}
		next.Waivers = nil
		if len(kept) > 0 {
			next.Waivers = kept
		}
	}
	next.Statecharts = statechartsOf(p, run, o)
	return WithStatus(next), run, nil
}

// statechartsOf draws each state-machine model the proposal's proofs use, with the first counterexample path.
func statechartsOf(p Proposal, run ProposalRun, o RunOptions) map[string]string {
	charts := map[string]string{}
	for _, pr := range p.Proofs {
		m, ok := o.Machines[pr.Model]
		step, hasStep := o.Subjects[pr.Subject]
		if pr.Check.Kind != "machine" || !ok || !hasStep || charts[pr.Model] != "" {
			continue
		}
		clauses := []MachineClause{}
		for _, x := range p.Proofs {
			if x.Model == pr.Model && x.Check.Kind == "machine" {
				clauses = append(clauses, x.MachineClause())
			}
		}
		path := []MachineEvent{}
		for _, oc := range run.Outcomes {
			mine := false
			for _, c := range clauses {
				mine = mine || c.ID == oc.Proof
			}
			if mine && oc.Verdict == "violated" && oc.Counterexample != nil {
				var in struct {
					Path string `json:"path"`
				}
				_ = json.Unmarshal(oc.Counterexample.Input, &in)
				path = parsePath(in.Path)
				break
			}
		}
		charts[pr.Model] = MermaidStatechart(MachineStatechart(m, MachineStep(step), clauses, path, 0))
	}
	if len(charts) == 0 {
		return nil
	}
	return charts
}

// Regress runs every feature's passed proofs alone (`regress`).
func Regress(ctx context.Context, features []Feature, o RunOptions) (ProposalRun, error) {
	set := []RoleProof{}
	for _, u := range features {
		for _, x := range PassedProofs(u) {
			set = append(set, RoleProof{x, "regression"})
		}
	}
	outcomes, agree, err := RunProofs(ctx, set, o)
	if err != nil {
		return ProposalRun{}, err
	}
	run := ProposalRun{Outcomes: outcomes, Regressions: []string{}, NotRun: notRunOf(outcomes), ReplacedStillPass: []string{}, Unproved: []string{}, EnginesAgree: agree}
	for _, x := range outcomes {
		if !x.Passed {
			run.Regressions = append(run.Regressions, x.Proof)
		}
	}
	for _, u := range features {
		if len(PassedProofs(u)) == 0 {
			run.Unproved = append(run.Unproved, u.ID)
		}
	}
	run.OK = len(run.Regressions) == 0 && (agree == nil || *agree)
	return run, nil
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

// Applied is the result of ApplyProposal.
type Applied struct {
	Proposal Proposal
	// Features is the whole catalog after the change.
	Features []Feature
	// Written are features whose files must be written; Removed, ids whose files must be deleted.
	Written  []string
	Removed  []string
	Baseline string
	// Unpassed are the proofs, new and regression, that had not passed (only under warn or none).
	Unpassed []string
}

// linksOfChange is the surfaces and dependencies a feature has after the change (none when empty).
func linksOfChange(c FeatureChange) ([]Surface, []string) {
	var s []Surface
	var d []string
	if len(c.Surfaces) > 0 {
		s = append([]Surface{}, c.Surfaces...)
	}
	if len(c.DependsOn) > 0 {
		d = append([]string{}, c.DependsOn...)
	}
	return s, d
}

// BlockingOf is the last run's failures that block apply: every failing proposal proof or regression, except a waived
// not-run regression.
func BlockingOf(p Proposal) []ProofOutcome {
	out := []ProofOutcome{}
	if p.LastRun == nil {
		return out
	}
	waived := map[string]bool{}
	for _, w := range p.Waivers {
		waived[w.Proof] = true
	}
	for _, x := range p.LastRun.Outcomes {
		if (x.Role == "proposal" || x.Role == "regression") && !x.Passed && !(x.Role == "regression" && x.Verdict == "not-run" && waived[x.Proof]) {
			out = append(out, x)
		}
	}
	return out
}

// lastRunProblem says why the last run blocks apply: the violated proofs apart from the ones that did not run here.
func lastRunProblem(p Proposal, blocking []ProofOutcome) string {
	violated, notRun, parts := []string{}, []string{}, []string{}
	for _, x := range blocking {
		if x.Verdict != "not-run" {
			violated = append(violated, x.Proof)
		} else if x.Note != "" {
			notRun = append(notRun, x.Proof+" ("+x.Note+")")
		} else {
			notRun = append(notRun, x.Proof)
		}
	}
	if len(violated) > 0 {
		parts = append(parts, "violated: "+strings.Join(violated, ", "))
	}
	if len(notRun) > 0 {
		parts = append(parts, "not run here: "+strings.Join(notRun, ", ")+"; a reviewer can waive a regression that cannot run here (lastro waive)")
	}
	if p.LastRun != nil && p.LastRun.EnginesAgree != nil && !*p.LastRun.EnginesAgree {
		parts = append(parts, "the engines disagree")
	}
	return fmt.Sprintf("%s's last run failed: %s", p.ID, strings.Join(parts, "; "))
}

// Waivable is a regression of the last run that could not run here, with its waiver if given.
type Waivable struct {
	Outcome ProofOutcome
	Waiver  *Waiver
}

// WaivableOf is the regressions of the last run that could not run here: the ones a reviewer can waive.
func WaivableOf(p Proposal) []Waivable {
	out := []Waivable{}
	if p.LastRun == nil {
		return out
	}
	for _, x := range p.LastRun.Outcomes {
		if x.Role == "regression" && x.Verdict == "not-run" {
			w := Waivable{Outcome: x}
			for k := range p.Waivers {
				if p.Waivers[k].Proof == x.Proof {
					w.Waiver = &p.Waivers[k]
				}
			}
			out = append(out, w)
		}
	}
	return out
}

// WaiveNotRun records a reviewer's waiver of a regression that could not run on this machine. Only a regression whose
// verdict in the last run is not-run can be waived; the submitter only when the policy lets the submitter approve;
// never an agent. A waived proof stays not-run: it is never proved or evidenced. An empty at means now.
func WaiveNotRun(p Proposal, proof, by, reason, at string) (Proposal, error) {
	problems := []string{}
	var o *ProofOutcome
	if p.LastRun != nil {
		for k := range p.LastRun.Outcomes {
			if p.LastRun.Outcomes[k].Proof == proof {
				o = &p.LastRun.Outcomes[k]
				break
			}
		}
	}
	switch {
	case p.LastRun == nil:
		problems = append(problems, p.ID+" has not been proved: run prove first")
	case o == nil:
		problems = append(problems, fmt.Sprintf("%s is not in %s's last run", proof, p.ID))
	case o.Role != "regression":
		problems = append(problems, fmt.Sprintf("%s is one of %s's own proofs: it must run here", proof, p.ID))
	case o.Verdict != "not-run":
		state := "is " + o.Verdict
		if o.Passed {
			state = "passed"
		}
		problems = append(problems, fmt.Sprintf("%s %s: only a regression that could not run here can be waived", proof, state))
	}
	if strings.TrimSpace(by) == "" || IsAgentName(by) {
		problems = append(problems, fmt.Sprintf("a waiver needs a person's name, not %q", by))
	} else if by == p.SubmittedBy && !p.Policy.SubmitterCanApprove {
		problems = append(problems, fmt.Sprintf("%s submitted %s, and the policy does not let the submitter approve", by, p.ID))
	}
	if strings.TrimSpace(reason) == "" {
		problems = append(problems, "a waiver needs a reason")
	}
	if len(problems) > 0 {
		return Proposal{}, &ProposalError{problems}
	}
	if at == "" {
		at = time.Now().UTC().Format("2006-01-02T15:04:05.000Z")
	}
	next := clone(p)
	ws := []Waiver{}
	for _, w := range p.Waivers {
		if w.Proof != proof {
			ws = append(ws, w)
		}
	}
	next.Waivers = append(ws, Waiver{Proof: proof, By: by, Reason: strings.TrimSpace(reason), At: at})
	return next, nil
}

// ApplyProposal attaches the proofs and syncs the features. It refuses unless the proposal is approved,
// its baseline still matches and its last run passed every proof, new and regression, and nothing waits for review.
// ApplyProposal applies p under an enforcement level (required when none is given): required needs every proof
// passed; warn needs a run but lets failures through; none needs no proofs. A proof that had not passed joins its
// feature as pending.
func ApplyProposal(p Proposal, features []Feature, enforcement ...string) (Applied, error) {
	level := "required"
	if len(enforcement) > 0 && enforcement[0] != "" {
		level = enforcement[0]
	}
	problems := []string{}
	if !IsProposalApproved(p) {
		problems = append(problems, p.ID+" is not approved")
	}
	if BaselineOf(features) != p.Baseline {
		problems = append(problems, fmt.Sprintf("the features changed since %s was extracted: run propose again", p.ID))
	}
	unpassed := []string{}
	for _, x := range p.Proofs {
		if x.Status != "passed" {
			unpassed = append(unpassed, x.ID)
		}
	}
	if p.LastRun != nil {
		unpassed = append(unpassed, p.LastRun.Regressions...)
	}
	if level != "none" && p.LastRun == nil {
		problems = append(problems, p.ID+" has not been proved: run prove first")
	} else if level == "required" && p.LastRun != nil {
		if blocking := BlockingOf(p); len(blocking) > 0 || (p.LastRun.EnginesAgree != nil && !*p.LastRun.EnginesAgree) {
			problems = append(problems, lastRunProblem(p, blocking))
		}
	}
	for _, pr := range p.Proofs {
		if level == "required" && pr.Status != "passed" {
			problems = append(problems, pr.ID+" is "+pr.Status)
		}
	}
	if p.LastRun != nil {
		if reused := ReusedOf(p.LastRun.Outcomes); len(reused) > 0 {
			problems = append(problems, fmt.Sprintf("%s's last run reused %d result(s) from earlier runs: run prove --fresh first", p.ID, len(reused)))
		}
	}
	due := DueOf(p)
	for _, i := range due.ChangesRequested {
		problems = append(problems, i+": a reviewer requested changes after looking at its snapshots")
	}
	for _, i := range due.Signoffs {
		problems = append(problems, i+" waits for its sign-off")
	}
	for _, u := range due.Unexpected {
		problems = append(problems, "unexpected change "+u+" is not accepted")
	}
	if len(problems) > 0 {
		return Applied{}, &ProposalError{problems}
	}
	sup := map[string]bool{}
	for _, s := range p.Supersedes {
		sup[s] = true
	}
	out := clone(nonNil(features))
	written, removed := []string{}, []string{}
	attach := func(u *Feature) {
		kept := []ProofEntry{}
		for _, x := range u.Proofs {
			if !sup[x.ID] {
				kept = append(kept, x)
			}
		}
		for _, x := range p.Proofs {
			if x.Feature == u.ID {
				// A proof that had not passed joins as pending: not proved and not a regression until
				// `prove --features` passes it.
				c := clone(x)
				if c.Status != "passed" {
					c.Status, c.Verdict, c.Evidence = "pending", "", ""
				}
				kept = append(kept, c)
			}
		}
		u.Proofs = kept
		if !contains(u.History, p.ID) {
			u.History = append(nonNil(u.History), p.ID)
		}
		written = append(written, u.ID)
	}
	for _, c := range LiveChanges(p) {
		i := -1
		for k, u := range out {
			if u.ID == c.Feature {
				i = k
			}
		}
		switch c.Change {
		case "remove":
			if i >= 0 {
				out = append(out[:i], out[i+1:]...)
			}
			removed = append(removed, c.Feature)
		case "add":
			u := Feature{ID: c.Feature, Slug: c.Slug, Name: c.Name, Description: c.after(), Proofs: []ProofEntry{}, History: []string{}}
			u.Surfaces, u.DependsOn = linksOfChange(c)
			u.Language = RecordedLanguage(p.Language)
			attach(&u)
			out = append(out, u)
		default:
			out[i].Name = c.Name
			out[i].Description = c.after()
			out[i].Surfaces, out[i].DependsOn = linksOfChange(c)
			out[i].Language = RecordedLanguage(p.Language)
			attach(&out[i])
		}
	}
	// A superseded proof of a feature the proposal does not otherwise change is deleted too (F-050).
	for k := range out {
		u := &out[k]
		has := false
		for _, x := range u.Proofs {
			has = has || sup[x.ID]
		}
		if contains(written, u.ID) || !has {
			continue
		}
		kept := []ProofEntry{}
		for _, x := range u.Proofs {
			if !sup[x.ID] {
				kept = append(kept, x)
			}
		}
		u.Proofs = kept
		if !contains(u.History, p.ID) {
			u.History = append(u.History, p.ID)
		}
		written = append(written, u.ID)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	if _, err := BuildFeatureMap(LinkedOf(out), nil); err != nil {
		return Applied{}, &ProposalError{[]string{fmt.Sprintf("the feature map after %s is invalid: %s", p.ID, err.Error())}}
	}
	next := clone(p)
	next.Status = "applied"
	if len(unpassed) > 0 {
		next.AppliedWith = &AppliedWith{level, unpassed}
	}
	next.AppliedFrom = appliedFromOf(features, written, removed)
	return Applied{Proposal: next, Features: out, Written: written, Removed: removed, Baseline: BaselineOf(out), Unpassed: unpassed}, nil
}

// ---------------------------------------------------------------------------
// Feedback and receipt
// ---------------------------------------------------------------------------

func formalOf(pr ProofEntry) string {
	if pr.Check.Kind == "clause" {
		s := ""
		if pr.Check.Requires != nil {
			s = "requires " + Show(*pr.Check.Requires) + "; "
		}
		return s + "ensures " + Show(*pr.Check.Ensures)
	}
	return "input " + Stringify(pr.Check.Input) + "; expect " + Show(*pr.Check.Expect)
}

func findProof(all []ProofEntry, id string) *ProofEntry {
	for k := range all {
		if all[k].ID == id {
			return &all[k]
		}
	}
	return nil
}

func allProofs(p Proposal, features []Feature) []ProofEntry {
	all := append([]ProofEntry{}, p.Proofs...)
	for _, u := range features {
		all = append(all, u.Proofs...)
	}
	return all
}

// ProposalFeedback renders the last run's failures as a brief for whoever writes the code.
func ProposalFeedback(p Proposal, features []Feature) string {
	run := p.LastRun
	if run == nil {
		return p.ID + " has not been proved yet."
	}
	all := allProofs(p, features)
	failing, notRun := []ProofOutcome{}, []ProofOutcome{}
	for _, x := range run.Outcomes {
		if x.Role != "superseded" && x.Verdict == "not-run" {
			notRun = append(notRun, x)
		} else if x.Role != "superseded" && !x.Passed {
			failing = append(failing, x)
		}
	}
	notRunSection := []string{}
	if len(notRun) > 0 {
		notRunSection = append(notRunSection, "", "These proofs did not run on this machine (not a failure of the code; a reviewer can waive a regression with lastro waive):")
		for _, x := range notRun {
			line := "- " + x.Proof
			if x.Note != "" {
				line += ": " + x.Note
			}
			notRunSection = append(notRunSection, line)
		}
	}
	if len(failing) == 0 {
		s := "Every proof passes."
		if len(notRun) > 0 {
			s = "No proof is violated."
		}
		if len(run.Unproved) > 0 {
			s += " Features with no proofs yet: " + strings.Join(run.Unproved, ", ") + "."
		}
		return strings.Join(append([]string{s}, notRunSection...), "\n")
	}
	lines := []string{"The implementation breaks these proofs. Fix the code so each holds, without breaking the others:"}
	for _, f := range failing {
		pr := findProof(all, f.Proof)
		what := f.Intent
		if f.Role == "regression" {
			what = "regression in " + f.Feature
		}
		desc, formal := "", ""
		if pr != nil {
			desc, formal = pr.Description, formalOf(*pr)
		}
		line := fmt.Sprintf("- %s (%s): %s\n  %s", f.Proof, what, desc, formal)
		if f.Counterexample != nil {
			line += fmt.Sprintf("\n  counterexample: %s returned %s", Stringify(f.Counterexample.Input), Stringify(f.Counterexample.Output))
		} else if f.Note != "" {
			line += "\n  " + f.Note
		}
		lines = append(lines, line)
	}
	return strings.Join(append(lines, notRunSection...), "\n")
}

var verdictMark = map[string]string{"proved": "✅ proved", "evidenced": "🟡 evidenced", "violated": "❌ violated", "vacuous": "⚠️ vacuous", "weak": "⚠️ weak", "not-run": "⏸ not run"}

// RenderProposalReceipt is the Markdown receipt: the feature diff, proofs gained and replaced, regressions.
// Same text as the TS SDK's renderProposalReceipt.
// RenderProposalReceipt renders the receipt; models (optional) give the proofs' labels.
// receiptLifecycle is the receipt's lines on the revision the proofs ran on and the pull requests, in stack order.
func receiptLifecycle(p Proposal) []string {
	L := []string{fmt.Sprintf("Revision: **%d**", RevisionOf(p))}
	if len(p.PullRequests) > 0 {
		prs := []string{}
		for k, x := range p.PullRequests {
			prs = append(prs, fmt.Sprintf("%d. %s (%s)", k+1, x.URL, x.State))
		}
		L = append(L, "Pull requests: "+strings.Join(prs, " · "))
	}
	return append(L, "")
}

func RenderProposalReceipt(p Proposal, features []Feature, models ...map[string]Model) string {
	var known map[string]Model
	if len(models) > 0 {
		known = models[0]
	}
	approval := ""
	if p.Hash != "" {
		approval = " · approval `" + p.Hash + "`"
	}
	L := []string{"# Receipt: " + p.ID + " " + p.Name, "", fmt.Sprintf("Status: **%s** · submitted by %s · baseline `%s`%s", p.Status, p.SubmittedBy, p.Baseline, approval), ""}
	L = append(L, receiptLifecycle(p)...)
	L = append(L, p.Description, "")
	if p.AppliedWith != nil {
		L = append(append(L, AppliedWithLines(*p.AppliedWith)...), "")
	}
	run := p.LastRun
	all := allProofs(p, features)
	L = append(L, "## Features", "")
	for _, c := range p.Features {
		its := []ProposalIntent{}
		live := 0
		for _, i := range p.Intents {
			if contains(c.Intents, i.ID) {
				its = append(its, i)
				if i.Status != "rejected" {
					live++
				}
			}
		}
		mark := "✏️"
		if c.Change == "add" {
			mark = "➕"
		} else if c.Change == "remove" {
			mark = "➖"
		}
		rejected := ""
		if live == 0 {
			rejected = ", every intent rejected"
		}
		L = append(L, fmt.Sprintf("### %s %s %s (%s%s)", mark, c.Feature, c.Name, c.Change, rejected), "")
		if c.Before != "" {
			L = append(L, "- Before: "+c.Before)
		}
		if c.After != nil && *c.After != "" && c.Change != "remove" {
			L = append(L, "- After: "+*c.After)
		}
		for _, i := range its {
			L = append(L, fmt.Sprintf("- **%s** `%s` %s", i.ID, i.Status, i.Description))
			replaces := []ProofReplacement{}
			if a := i.Affect(c.Feature); a != nil {
				replaces = a.Replaces
			}
			for _, r := range replaces {
				old := ""
				if o := findProof(all, r.Proof); o != nil {
					old = " (" + o.Description + ")"
				}
				by := []string{}
				for _, x := range p.Proofs {
					if contains(x.Replaces, r.Proof) {
						by = append(by, x.ID)
					}
				}
				guarded := ""
				if len(by) > 0 {
					guarded = "; now guarded by " + strings.Join(by, ", ")
				}
				L = append(L, fmt.Sprintf("  - replaces %s%s: %s%s", r.Proof, old, r.Reason, guarded))
			}
		}
		gained := []string{}
		for _, x := range p.Proofs {
			if x.Feature == c.Feature {
				gained = append(gained, x.ID)
			}
		}
		if len(gained) > 0 {
			L = append(L, "- Gains: "+strings.Join(gained, ", "))
		}
		L = append(L, "")
	}
	outcome := func(id string) *ProofOutcome {
		if run == nil {
			return nil
		}
		for k := range run.Outcomes {
			if run.Outcomes[k].Proof == id {
				return &run.Outcomes[k]
			}
		}
		return nil
	}
	if len(p.Proofs) > 0 {
		L = append(L, "## Proofs", "")
		for _, pr := range p.Proofs {
			r := outcome(pr.ID)
			v := pr.Status
			if r != nil {
				v = verdictMark[r.Verdict]
			}
			from := ""
			if r != nil && r.ReusedFrom != "" {
				from = ", reused from the run of " + r.ReusedFrom
			}
			L = append(L, fmt.Sprintf("- **%s** %s — %s (%s, %s/%s)%s", pr.ID, v, pr.Description, pr.Intent, pr.Model, pr.Subject, from), "", "  ```")
			var m *Model
			if x, ok := known[pr.Model]; ok {
				m = &x
			}
			for _, line := range strings.Split(pr.Render(m).Text, "\n") {
				L = append(L, "  "+line)
			}
			L = append(L, "  ```", "")
			if r != nil && r.Counterexample != nil {
				L = append(L, fmt.Sprintf("  - Counterexample: `%s` → `%s`", Stringify(r.Counterexample.Input), Stringify(r.Counterexample.Output)))
			}
			if r != nil && r.Note != "" {
				L = append(L, "  - Note: "+r.Note)
			}
		}
		L = append(L, "")
	}
	if run != nil {
		reg := 0
		for _, x := range run.Outcomes {
			if x.Role == "regression" {
				reg++
			}
		}
		engines := ""
		if run.EnginesAgree != nil {
			engines = " Engines agree: NO."
			if *run.EnginesAgree {
				engines = " Engines agree: yes."
			}
		}
		L = append(L, "## Regression", "", fmt.Sprintf("%d feature proof(s) ran; %d failed.%s", reg, len(run.Regressions), engines), "")
		for _, id := range run.Regressions {
			r := outcome(id)
			if r.Verdict == "not-run" {
				continue
			}
			detail := ""
			if r.Counterexample != nil {
				detail = fmt.Sprintf(": `%s` → `%s`", Stringify(r.Counterexample.Input), Stringify(r.Counterexample.Output))
			} else if r.Note != "" {
				detail = ": " + r.Note
			}
			L = append(L, fmt.Sprintf("- ❌ **%s** (%s)%s", id, r.Feature, detail))
		}
		for _, id := range run.ReplacedStillPass {
			L = append(L, fmt.Sprintf("- ⚠️ **%s** is superseded but still passes: the behavior it guarded may not have changed.", id))
		}
		for _, x := range run.Outcomes {
			if x.Role == "regression" && x.ReusedFrom != "" {
				L = append(L, fmt.Sprintf("- **%s** reused from the run of %s", x.Proof, x.ReusedFrom))
			}
		}
		if len(run.Unproved) > 0 {
			L = append(L, "- Unproved features (no proofs yet): "+strings.Join(run.Unproved, ", "))
		}
		L = append(L, "")
		notRun := []ProofOutcome{}
		for _, x := range run.Outcomes {
			if x.Role != "superseded" && x.Verdict == "not-run" {
				notRun = append(notRun, x)
			}
		}
		if len(notRun) > 0 {
			L = append(L, "## Not run on this machine", "", "These proofs could not run here. They are neither proved nor evidenced.", "")
			for _, r := range notRun {
				line := fmt.Sprintf("- ⏸ **%s** (%s)", r.Proof, r.Feature)
				if r.Note != "" {
					line += ": " + r.Note
				}
				for _, w := range p.Waivers {
					if w.Proof == r.Proof {
						line += fmt.Sprintf(" · not run here, waived by %s: %s", w.By, w.Reason)
					}
				}
				L = append(L, line)
			}
			L = append(L, "")
		}
	}
	if run != nil && run.OK {
		// Counted on a passing run: a failing one has no coverage to report yet.
		L = append(L, coverageSection(p, *run)...)
	}
	L = append(L, featureMapSection(p, features)...)
	L = append(L, evidenceSections(p)...)
	if len(p.Decisions) > 0 {
		L = append(L, "## Decisions", "")
		for _, d := range p.Decisions {
			answer := "unanswered"
			if d.Chosen != nil {
				answer = d.Options[*d.Chosen].Label
				if d.AnsweredBy != "" {
					answer += " (" + d.AnsweredBy + ")"
				}
			}
			L = append(L, fmt.Sprintf("- **%s** %s → %s", d.ID, d.Question, answer))
		}
		L = append(L, "")
	}
	if len(p.NotPromised) > 0 {
		L = append(L, "## Not promised", "")
		for _, n := range p.NotPromised {
			L = append(L, "- "+n)
		}
		L = append(L, "")
	}
	return strings.Join(L, "\n")
}

// CoverageEntry is an intent that is not proved formally, with the reason.
type CoverageEntry struct {
	Intent string `json:"intent"`
	Reason string `json:"reason"`
}

// Coverage counts the intents proved formally, evidenced and beyond proof.
type Coverage struct {
	Formal    []string        `json:"formal"`
	Evidenced []CoverageEntry `json:"evidenced"`
	Beyond    []CoverageEntry `json:"beyond"`
}

// FormalCoverage sorts a proposal's forward intents by how their proofs came out in a run.
func FormalCoverage(p Proposal, run ProposalRun) Coverage {
	out := Coverage{Formal: []string{}, Evidenced: []CoverageEntry{}, Beyond: []CoverageEntry{}}
	for _, it := range ForwardIntents(p) {
		var proofs []ProofEntry
		for _, x := range p.Proofs {
			if x.Intent == it.ID {
				proofs = append(proofs, x)
			}
		}
		if len(proofs) == 0 {
			reason := it.BeyondProofReason
			if reason == "" {
				reason = "no proof derived"
				if it.Provability == "beyond-proof" {
					reason = "unstated"
				}
			}
			out.Beyond = append(out.Beyond, CoverageEntry{it.ID, reason})
			continue
		}
		var outcomes, informal []ProofOutcome
		for _, x := range run.Outcomes {
			if x.Role == "proposal" && x.Intent == it.ID {
				outcomes = append(outcomes, x)
				if x.Verdict != "proved" {
					informal = append(informal, x)
				}
			}
		}
		if len(informal) == 0 && len(outcomes) == len(proofs) {
			out.Formal = append(out.Formal, it.ID)
			continue
		}
		var reasons []string
		for _, x := range informal {
			why := x.Note
			if why == "" {
				kind := ""
				for _, pr := range proofs {
					if pr.ID == x.Proof {
						kind = pr.Check.Kind
					}
				}
				why = informalReason(kind, x.Verdict)
			}
			reasons = append(reasons, x.Proof+": "+why)
		}
		reason := strings.Join(reasons, "; ")
		if reason == "" {
			reason = "not every proof ran"
		}
		out.Evidenced = append(out.Evidenced, CoverageEntry{it.ID, reason})
	}
	return out
}

func informalReason(kind, verdict string) string {
	if verdict != "evidenced" {
		return verdict
	}
	switch kind {
	case "scenario", "driven":
		return "a scenario: empirical evidence"
	case "property":
		return "a property with no model: action sequences only"
	}
	return "sampled: the domain is too large to enumerate"
}

func coverageSection(p Proposal, run ProposalRun) []string {
	c := FormalCoverage(p, run)
	L := []string{"## Formal coverage", "", fmt.Sprintf("%d intent(s) proved formally, %d evidenced, %d beyond proof.", len(c.Formal), len(c.Evidenced), len(c.Beyond)), ""}
	for _, e := range c.Evidenced {
		L = append(L, fmt.Sprintf("- %s evidenced: %s", e.Intent, e.Reason))
	}
	for _, b := range c.Beyond {
		L = append(L, fmt.Sprintf("- %s beyond proof: %s", b.Intent, b.Reason))
	}
	if len(c.Evidenced) > 0 || len(c.Beyond) > 0 {
		L = append(L, "")
	}
	return L
}
