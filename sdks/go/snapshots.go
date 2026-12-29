package lastro

import (
	"encoding/json"
)

// Before and after snapshots, and what a reviewer must still do before a proposal is proved. A port of the TS
// SDK's snapshots.ts and of the io part of evidence.ts: the same files, byte for byte, so their SHA-256 match.
//
// Every intent gets a before snapshot of each feature it touches, taken when the proposal is extracted, and the
// same snapshot on the new code at the proof run (the after). This port takes the contract and examples snapshots
// of io models; screens and data need the TS SDK's drivers.

// SnapshotRecord is one snapshot file, as the proposal records it.
type SnapshotRecord struct {
	// Intent changed the feature, or is "repository" for a whole-repository snapshot.
	Intent  string `json:"intent"`
	Feature string `json:"feature,omitempty"`
	Kind    string `json:"kind"` // screen | contract | data | examples
	Side    string `json:"side"` // before | after
	// Path is relative to the workspace folder: docs/<proposal>/<feature>/<intent>/<side>/<file>.
	Path   string `json:"path"`
	Sha256 string `json:"sha256"`
}

// FieldChange is a field or column added, removed or changed in type; a removal or a type change is breaking.
type FieldChange struct {
	Path     string `json:"path"`
	Change   string `json:"change"` // added | removed | type
	Before   string `json:"before,omitempty"`
	After    string `json:"after,omitempty"`
	Breaking bool   `json:"breaking"`
}

// ExampleRow is one example input with its before and after outputs (an output object or {"error": ...}).
// Values keep the key order they were written in, as the TS SDK does.
type ExampleRow struct {
	Input  json.RawMessage `json:"input"`
	Before json.RawMessage `json:"before,omitempty"`
	After  json.RawMessage `json:"after,omitempty"`
}

// Comparison pairs an after snapshot with its before.
type Comparison struct {
	Intent      string        `json:"intent"`
	Feature     string        `json:"feature,omitempty"`
	Kind        string        `json:"kind"`
	Name        string        `json:"name"`
	PixelShare  *float64      `json:"pixelShare,omitempty"`
	Diff        []FieldChange `json:"diff,omitempty"`
	Breaking    *bool         `json:"breaking,omitempty"`
	ChangedRows []ExampleRow  `json:"changedRows,omitempty"`
}

// UnexpectedChange is an example whose output changed although no approved clause applies to its input.
type UnexpectedChange struct {
	ID         string          `json:"id"` // "U1"
	Intent     string          `json:"intent"`
	Feature    string          `json:"feature,omitempty"`
	Input      json.RawMessage `json:"input"`
	Before     json.RawMessage `json:"before,omitempty"`
	After      json.RawMessage `json:"after,omitempty"`
	AcceptedBy []string        `json:"acceptedBy"`
}

// SignOff is a reviewer's look at an intent beyond proof for human judgment, after the proof run.
type SignOff struct {
	Intent  string `json:"intent"`
	By      string `json:"by"`
	Verdict string `json:"verdict"` // signed-off | changes-requested
	Note    string `json:"note,omitempty"`
	// References are screenshots the sign-off makes the reference of their scenario step.
	References []string `json:"references,omitempty"`
}

// SnapshotKinds are the kinds of snapshot a feature gets, from its surfaces, its model and its data.
func SnapshotKinds(surfaces []Surface, hasModel, hasData bool) []string {
	return rust[[]string]("snapshotKinds", obj{{"surfaces", surfaces}, {"hasModel", hasModel}, {"hasData", hasData}})
}

// SnapshotPath is where a snapshot file lives, relative to the workspace folder; feature and intent are empty for
// a repository snapshot.
func SnapshotPath(proposal, side, file, feature, intent string) string {
	var of any
	if feature != "" {
		of = obj{{"feature", feature}, {"intent", intent}}
	}
	return rust[string]("snapshotPath", proposal, side, file, of)
}

// StructuralDiff lists every field added, removed or changed in type, in path order.
func StructuralDiff(before, after map[string]string) []FieldChange {
	return rust[[]FieldChange]("structuralDiff", before, after)
}

// ModelContract is a model's inputs and outputs with their domains, as a contract (ordered by field path).
func ModelContract(m Model) json.RawMessage {
	return rust[json.RawMessage]("modelContract", m)
}

// ExamplesLimit: the whole space is used when it has at most this many points; otherwise a fixed-seed sample.
const ExamplesLimit = 1000

// ExampleInputs are the scenarios' inputs (as written), then the model's whole space (up to 1,000 points) or a
// fixed-seed sample of 1,000, without repeats.
func ExampleInputs(m Model, scenarioInputs []json.RawMessage) ([]json.RawMessage, bool, error) {
	r, err := call[struct {
		Inputs     []json.RawMessage
		WholeSpace bool
	}]("exampleInputs", m, scenarioInputs)
	return r.Inputs, r.WholeSpace, err
}

// ChangedRows are the rows whose output changed between the before and the after code.
func ChangedRows(rows []ExampleRow) []ExampleRow {
	return rust[[]ExampleRow]("changedRows", rows)
}

// UnexpectedChanges are the changed rows no clause explains: none of the clauses has an if-part that holds for
// the input (a clause with no if-part applies to every input). Ids start at U<start>.
func UnexpectedChanges(rows []ExampleRow, requires []*Expr, intent, feature string, start int) []UnexpectedChange {
	clauses := make([]obj, len(requires))
	for i, r := range requires {
		clauses[i] = obj{{"requires", r}}
	}
	return rust[[]UnexpectedChange]("unexpectedChanges", rows, clauses, intent, orNull(feature), start)
}

// ReviewDue lists the sign-offs due, the unexpected changes not accepted yet and the intents a reviewer requested
// changes on. Each needs the policy's number of distinct reviewers.
func ReviewDue(judgment []string, signoffs []SignOff, unexpected []UnexpectedChange, required int) (due, open, changesRequested []string) {
	d := rust[Due]("reviewDue", judgment, signoffs, unexpected, required)
	return d.Signoffs, d.Unexpected, d.ChangesRequested
}

// JudgmentIntents are the forward intents beyond proof for human judgment, which wait for a sign-off.
func JudgmentIntents(p Proposal) []string {
	return rust[[]string]("judgmentIntents", p)
}

// Due is what still blocks "proved" after a run: sign-offs, unexpected changes, intents with changes requested.
type Due struct {
	Signoffs, Unexpected, ChangesRequested []string
}

// DueOf is empty before the first run.
func DueOf(p Proposal) Due {
	return rust[Due]("dueOf", p)
}

// TakeSnapshots takes one side's snapshots for every forward intent (at extraction: every intent) with the models and
// subjects of the workspace in dir (.lastro/), writes them there and records them; the after side is compared with the
// before.
func TakeSnapshots(dir string, p Proposal, side string) (Proposal, error) {
	return call[Proposal]("takeSnapshots", dir, p, side)
}

// SignOff signs off an intent beyond proof for human judgment after the proof run, having looked at its before and
// after snapshots.
func (r *ProposalReview) SignOff(intentID string, references ...string) *ProposalReview {
	return r.act(obj{{"type", "signoff"}, {"intent", intentID}, {"references", references}})
}

// RequestChanges asks for changes on an intent beyond proof for human judgment, after the proof run.
func (r *ProposalReview) RequestChanges(intentID, note string) *ProposalReview {
	return r.act(obj{{"type", "request-changes"}, {"intent", intentID}, {"note", note}})
}

// Accept accepts an unexpected change (U1, U2...): its new output is intended.
func (r *ProposalReview) Accept(changeID string) *ProposalReview {
	return r.act(obj{{"type", "accept"}, {"change", changeID}})
}

// Reference makes an after screenshot the reference of its driven scenario step.
func (r *ProposalReview) Reference(ref string) *ProposalReview {
	return r.act(obj{{"type", "reference"}, {"reference", ref}})
}
