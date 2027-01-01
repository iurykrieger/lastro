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

	"regexp"

	"strings"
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
	return rust[MachineClause]("machineClauseOf", pr)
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
	// ID is a letter and a number ("PRF412"), given when it is first written; no reference and no hash has it.
	ID          string     `json:"id,omitempty"`
	Slug        string     `json:"slug"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Intent      string     `json:"intent,omitempty"` // "review-from-the-chat.I3"; empty on a proof derived from its feature
	Feature     string     `json:"feature"`          // its feature's slug
	Model       string     `json:"model"`
	Subject     string     `json:"subject"`
	Check       ProofCheck `json:"check"`
	// Lean is the proof in Lean 4 (tactics) the derivation wrote, kept even when the kernel refuses it.
	Lean string `json:"lean,omitempty"`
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
	ID          string       `json:"id,omitempty"` // "F81", given when it is first written
	Slug        string       `json:"slug"`
	Name        string       `json:"name"`
	Description string       `json:"description"`
	Proofs      []ProofEntry `json:"proofs"`
	// History lists the applied proposals that added or changed it.
	History []string `json:"history"`
	// Surfaces are how a user or client reaches it (see features.go); optional, so older files stay valid.
	Surfaces []Surface `json:"surfaces,omitempty"`
	// DependsOn lists the slugs of the features it needs to work.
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
	ID                  string             `json:"id"` // "review-from-the-chat.I3"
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
	// Change is, in an agent's reply, the pieces of the intent's text it changed since the thread started.
	Change []WordingChange `json:"change,omitempty"`
}

// WordingChange is one piece of an intent's text before and after an agent changed it.
type WordingChange struct {
	Before string `json:"before"`
	After  string `json:"after"`
}

// Thread is a review conversation on an intent, a proof, a feature or the prose.
type Thread struct {
	ID         string          `json:"id"` // "T1"
	On         string          `json:"on"`
	By         string          `json:"by"`
	Comments   []ThreadComment `json:"comments"`
	Resolved   bool            `json:"resolved"`
	ResolvedBy string          `json:"resolvedBy,omitempty"`
	// Type is "question", which changes nothing, or "change"; empty in threads started before types, which count as change requests.
	Type string `json:"type,omitempty"`
	// Wording is what the intent said when the thread started: its description, then its sentence in each feature.
	Wording []string `json:"wording,omitempty"`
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
	// Error is what the code failed with.
	Error *string `json:"error,omitempty"`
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
	Unproved []string `json:"unproved"`
}

func (r ProposalRun) MarshalJSON() ([]byte, error) {
	type alias ProposalRun
	r.Outcomes, r.Regressions, r.ReplacedStillPass, r.Unproved = nonNil(r.Outcomes), nonNil(r.Regressions), nonNil(r.ReplacedStillPass), nonNil(r.Unproved)
	return json.Marshal(alias(r))
}

// ProblemStatement is the problem a proposal solves, and who corrected the extraction's reading of it.
type ProblemStatement struct {
	Text string `json:"text"`
	// Original is what the extraction wrote, once a reviewer corrected it.
	Original string `json:"original,omitempty"`
	By       string `json:"by,omitempty"`
}

// Proposal is one change: its prose, the intents extracted from it, its review and its proofs.
type Proposal struct {
	Lastro      string `json:"lastro"`       // "proposal/v1"
	ID          string `json:"id,omitempty"` // "P12", given when it is first written; no hash has it
	Slug        string `json:"slug"`
	Name        string `json:"name"`
	Description string `json:"description"`
	// Problem is written by the extraction and corrected by a reviewer. Outside the reviewed core; absent before it existed.
	Problem     *ProblemStatement  `json:"problem,omitempty"`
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
	// ChatAnswers are reviews given in the chat, each with the reviewer's exact phrase (chat.go). Outside the reviewed core.
	ChatAnswers []ChatAnswer `json:"chatAnswers,omitempty"`
	// Document is where `lastro share` had it published, to update it there. Outside the reviewed core.
	Document *PublishedDocument `json:"document,omitempty"`
	// Branch is where it is worked on, when it is not the main one. Outside the approval hash.
	Branch string `json:"branch,omitempty"`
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

// AppliedWithLines is how the Markdown records an apply with proofs that had not passed.
func AppliedWithLines(a AppliedWith) []string {
	return rust[[]string]("appliedWithLines", a)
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

// IsID reports whether the text is an id: "P12", "F81", "PRF412".
func IsID(text string) bool { return rust[bool]("isId", text) }

// ItemOf is the proposal, feature or proof (the kind) a person names by its slug, its id in any case, or its old
// prefixed id ("P-<slug>", "F-<slug>"); nil when there is none.
func ItemOf[T Proposal | Feature | ProofEntry](items []T, kind, text string) *T {
	return rust[*T]("itemOf", nonNil(items), kind, text)
}

// ModernProposal is a proposal written before ids had numbers, as it is written now, its approval as valid as it was.
func ModernProposal(p json.RawMessage) Proposal { return rust[Proposal]("modernProposal", p) }

// FileNameOf is a proof's file name in its feature's proofs/: "<slug>.json".
func FileNameOf(slug string) string { return slug + ".json" }

// BaselineOf is the sha256 over the canonical features without their proofs: what the prose was read against.
func BaselineOf(features []Feature) string {
	return rust[string]("baselineOf", features)
}

// Anchor finds quote in prose, ignoring case and whitespace differences, and returns the
// prose's own words with UTF-16 offsets. Nil when absent.
func Anchor(prose, quote string) *SourceSpan {
	return rust[*SourceSpan]("anchor", prose, quote)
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
	SentenceBefore *string            `json:"sentenceBefore,omitempty"`
	SentenceAfter  *string            `json:"sentenceAfter,omitempty"`
	Replaces       []ProofReplacement `json:"replaces"`
}

// ProposeOut is what the extract step returns. Features are named by slug; the SDK assigns ids.
type ProposeOut struct {
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	// Problem is what was wrong or missing before the change; optional so that older answers still read.
	Problem string `json:"problem"`
	Intents []struct {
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
		Kinds []string `json:"kinds,omitzero"`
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
	// Slug is the proposal's; empty, it is the answer's.
	Slug        string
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

// ProposalFromExtraction builds a proposal from the extract step's answer. It returns a *ProposalError with every problem found.
func ProposalFromExtraction(in ProposeInput, out ProposeOut) (Proposal, error) {
	return fromExtraction(in, out)
}

// CarryProposalReview carries a previous review over to a fresh extraction of edited prose, like a
// pull request keeps the approvals of untouched files. Same rules as the TS SDK's carryProposalReview:
// intents match on the features they affect and how (in any order), description and views; an approved or amended intent that comes back
// keeps the approved wording as Previous.
func CarryProposalReview(previous, next Proposal) Proposal {
	return rust[Proposal]("carryProposalReview", previous, next)
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

// CountedApprovals are the approvals that count under the proposal's policy.
func CountedApprovals(p Proposal, it ProposalIntent) []string {
	return rust[[]string]("countedApprovals", p, it)
}

// ForwardIntents are the intents that go forward to derivation and implementation.
func ForwardIntents(p Proposal) []ProposalIntent {
	return rust[[]ProposalIntent]("forwardIntents", p)
}

// LiveChanges are the feature changes that still apply (at least one intent not rejected).
func LiveChanges(p Proposal) []FeatureChange {
	return rust[[]FeatureChange]("liveChanges", p)
}

// PendingProposal lists what blocks approval: unreviewed intents, missing approvals, stale features, open decisions and threads.
func PendingProposal(p Proposal) []string {
	return rust[[]string]("pendingProposal", p)
}

// SupersedesOf lists the proofs the forward intents replace, sorted.
func SupersedesOf(p Proposal) []string {
	return rust[[]string]("supersedesOf", p)
}

// IsProposalApproved is true when the reviewed part has not changed since approval.
func IsProposalApproved(p Proposal) bool {
	return rust[bool]("isProposalApproved", p)
}

// WithStatus sets the status that follows from the proposal's content (applied and closed are kept).
func WithStatus(p Proposal) Proposal {
	return rust[Proposal]("withStatus", p)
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
	return (&ProposalReview{p: p, reviewer: reviewer}).act(obj{})
}

// Approve signs intents. Approving an intent accepts the replacement of the proofs it lists.
func (r *ProposalReview) Approve(ids ...string) *ProposalReview {
	return r.act(obj{{"type", "approve"}, {"intents", ids}})
}

// ApproveAll approves every intent that is not rejected.
func (r *ProposalReview) ApproveAll() *ProposalReview {
	return r.act(obj{{"type", "approve-all"}})
}

// Amend rewrites an intent, and its kinds when any are given (P-025, D1). It needs approval again; the after of every
// feature it affects becomes stale.
func (r *ProposalReview) Amend(id, description string, kinds ...string) *ProposalReview {
	return r.AmendDropping(id, description, nil, kinds...)
}

// AmendDropping is Amend that also takes features (ids or slugs) off the intent's list.
func (r *ProposalReview) AmendDropping(id, description string, drop []string, kinds ...string) *ProposalReview {
	a := obj{{"type", "amend"}, {"intent", id}, {"description", description}, {"drop", drop}}
	if len(kinds) > 0 {
		a = append(a, kv{"kinds", kinds})
	}
	return r.act(a)
}

// Reject says the intent should not be built, in any feature. Their afters become stale.
func (r *ProposalReview) Reject(id, note string) *ProposalReview {
	return r.act(obj{{"type", "reject"}, {"intent", id}, {"note", note}})
}

// RewriteAfter writes a feature's after by hand (or the LLM's recombination). Its intents need review again.
func (r *ProposalReview) RewriteAfter(feature, after, name string) *ProposalReview {
	return r.act(obj{{"type", "rewrite"}, {"feature", feature}, {"after", after}, {"name", orNull(name)}})
}

// Answer answers a decision.
func (r *ProposalReview) Answer(decisionID string, option int) *ProposalReview {
	return r.act(obj{{"type", "answer"}, {"decision", decisionID}, {"option", option}})
}

// Comment starts a thread on an intent, a proof, a feature or the prose.
func (r *ProposalReview) Comment(on, text string) *ProposalReview {
	return r.act(obj{{"type", "comment"}, {"on", on}, {"text", text}})
}

// Ask starts a thread that only asks: nothing changes, and it is resolved like any other.
func (r *ProposalReview) Ask(on, text string) *ProposalReview {
	return r.act(obj{{"type", "comment"}, {"on", on}, {"text", text}, {"kind", "question"}})
}

// RequestChange starts a thread that asks for a change.
func (r *ProposalReview) RequestChange(on, text string) *ProposalReview {
	return r.act(obj{{"type", "comment"}, {"on", on}, {"text", text}, {"kind", "change"}})
}

// Reply adds a comment to a thread. It is the one action an agent may take under its own name.
func (r *ProposalReview) Reply(threadID, text string) *ProposalReview {
	return r.act(obj{{"type", "reply"}, {"thread", threadID}, {"text", text}})
}

// Resolve closes a thread. Threads are resolved by whoever started them or by the submitter.
func (r *ProposalReview) Resolve(threadID string) *ProposalReview {
	return r.act(obj{{"type", "resolve"}, {"thread", threadID}})
}

// Current is the proposal as reviewed so far (for a recombination prompt).
func (r *ProposalReview) Current() Proposal {
	return r.p
}

// Done ends the review. Any change after approval withdraws it: derived proofs and runs go with it.
func (r *ProposalReview) Done() (Proposal, error) {
	if r.err != nil {
		return Proposal{}, r.err
	}
	return call[Proposal]("reviewed", r.p)
}

// ApproveProposal approves a fully reviewed proposal. The hash binds the baseline: if the features
// changed since extraction, the approval is refused and the prose must be extracted again.
func ApproveProposal(p Proposal, features []Feature) (Proposal, error) {
	return call[Proposal]("approveProposal", p, features)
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
	// Lean is the proof in Lean 4 (tactics), when the space is too large to enumerate.
	Lean string `json:"lean,omitempty"`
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

// ProofsFromDerivation checks the derive step's answer and attaches the pending proofs. When derivation
// returns decisions, the proposal goes back to review (see the TS SDK's proofsFromDerivation).
func ProofsFromDerivation(p Proposal, features []Feature, setup ProofSetup, out DeriveV1Out, opts VerifyOptions) (Proposal, error) {
	return call[Proposal]("proofsFromDerivation", p, features, setup.json(), out, opts.engineOptions())
}

// ---------------------------------------------------------------------------
// Proving: the proposal's proofs plus every feature's (regression)
// ---------------------------------------------------------------------------

// RunOptions is what proving needs: the code under proof by subject name, and the models.
type RunOptions struct {
	Subjects map[string]Subject
	Models   map[string]Model
	// Machines are the state-machine models; their proofs explore every interleaving of the actors.
	Machines map[string]MachineModel
	// Drive runs driven scenarios and properties through the application's surfaces (see Drivers).
	Drive  DriveRunner
	Verify VerifyOptions
}

// RoleProof is a proof and its role in a run.
type RoleProof struct {
	Proof ProofEntry `json:"proof"`
	Role  string     `json:"role"`
}

// RunProofs runs proofs, grouped in pairs of model and subject, on the engine. The code runs once per
// distinct input, and that table serves every clause and every scenario. The outcomes keep the proofs' order.
func RunProofs(ctx context.Context, proofs []RoleProof, o RunOptions) ([]ProofOutcome, error) {
	outcomes, _, err := runWork(o, false, "listedRun", proofs)
	return outcomes, err
}

// ProveProposal runs the proposal's proofs and every feature's proofs except the superseded ones (a
// failing one is a regression). Superseded proofs run too, only to note the ones that still pass.
func ProveProposal(ctx context.Context, p Proposal, features []Feature, o RunOptions) (Proposal, ProposalRun, error) {
	outcomes, charts, err := runWork(o, true, "proposalRun", p, features)
	if err != nil {
		return Proposal{}, ProposalRun{}, err
	}
	next, err := call[Proposal]("afterProposalRun", p, features, outcomes, charts)
	if err != nil {
		return Proposal{}, ProposalRun{}, err
	}
	return next, *next.LastRun, nil
}

// Regress runs every feature's passed proofs alone (`regress`).
func Regress(ctx context.Context, features []Feature, o RunOptions) (ProposalRun, error) {
	outcomes, _, err := runWork(o, false, "regressRun", features)
	if err != nil {
		return ProposalRun{}, err
	}
	return call[ProposalRun]("afterRegressRun", features, outcomes)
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

// BlockingOf is the last run's failures that block apply: every failing proposal proof or regression, except a waived
// not-run regression.
func BlockingOf(p Proposal) []ProofOutcome {
	return rust[[]ProofOutcome]("blockingOf", p)
}

// Waivable is a regression of the last run that could not run here, with its waiver if given.
type Waivable struct {
	Outcome ProofOutcome
	Waiver  *Waiver
}

// WaivableOf is the regressions of the last run that could not run here: the ones a reviewer can waive.
func WaivableOf(p Proposal) []Waivable {
	return rust[[]Waivable]("waivableOf", p)
}

// CorrectProblem corrects the problem the proposal solves, at any stage after the draft. It is outside what approval
// binds: the hash, the status and every approval stay as they are.
func CorrectProblem(p Proposal, by, text string) (Proposal, error) {
	return call[Proposal]("correctProblem", p, by, text)
}

// WaiveNotRun records a reviewer's waiver of a regression that could not run on this machine. Only a regression whose
// verdict in the last run is not-run can be waived; the submitter only when the policy lets the submitter approve;
// never an agent. A waived proof stays not-run: it is never proved or evidenced. An empty at means now.
func WaiveNotRun(p Proposal, proof, by, reason, at string) (Proposal, error) {
	return call[Proposal]("waiveNotRun", p, proof, by, reason, at)
}

// ApplyProposal attaches the proofs and syncs the features. It refuses unless the proposal is approved,
// its baseline still matches and nothing waits for review.
// ApplyProposal applies p under an enforcement level (required when none is given): required needs every proof
// passed; warn needs a run but lets failures through; none needs no proofs. A proof that had not passed joins its
// feature as pending.
func ApplyProposal(p Proposal, features []Feature, enforcement ...string) (Applied, error) {
	return call[Applied]("applyProposal", p, features, strings.Join(enforcement, ""))
}

// ---------------------------------------------------------------------------
// Feedback and coverage
// ---------------------------------------------------------------------------

// ProposalFeedback renders the last run's failures as a brief for whoever writes the code.
func ProposalFeedback(p Proposal, features []Feature) string {
	return rust[string]("proposalFeedback", p, features)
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
	return rust[Coverage]("formalCoverage", p, run)
}
