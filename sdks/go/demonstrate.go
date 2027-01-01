package lastro

// Demonstrations (P-024, decision D1 "Agent handoff now"), ported from sdks/typescript/src/demonstrate.ts: pictures,
// recordings, diagrams and tables that show a reviewer each intent's behavior before and after. Lastro does not
// build them and adds no AI step of its own: `lastro demonstrate` hands the work to the calling agent, which builds
// the evidence with the repository's own means and answers with what it built and every step it tried. Lastro
// checks the answer and keeps it under .lastro/:
//
//	.lastro/proposals/<id>-<slug>.demonstrations.json   the proposal's demonstrations and the steps tried
//	.lastro/demonstrations/setup.json                   the repository's demonstration tools and their status
//	.lastro/demonstrations/<P>/...                      the files the agent built

import (
	"context"
	"encoding/json"
)

// DemonstrationKinds, DemonstrationStatuses and ToolStatuses are the values the answer may use.
var (
	DemonstrationKinds    = []string{"screenshot", "recording", "flowchart", "sequence", "statechart", "data", "examples", "terminal", "api"}
	DemonstrationStatuses = []string{"built", "failed", "skipped"}
	ToolStatuses          = []string{"ready", "missing", "unknown"}
)

// DemonstrationStep is one step the agent tried; Missing names what it lacked ("" when it worked).
type DemonstrationStep struct {
	Step    string `json:"step"`
	OK      bool   `json:"ok"`
	Missing string `json:"missing"`
}

// DemonstrationExampleRow is one example input whose output the change may alter.
type DemonstrationExampleRow struct {
	Input   string `json:"input"`
	Before  string `json:"before"`
	After   string `json:"after"`
	Changed bool   `json:"changed"`
}

// Demonstration shows one intent (or, with Intent "", a feature's global demonstration).
type Demonstration struct {
	Intent  string `json:"intent"`
	Feature string `json:"feature"`
	Kind    string `json:"kind"`
	Title   string `json:"title"`
	Status  string `json:"status"`
	// Captions say what happens on each side; nil in demonstrations built before the sentences.
	Captions *DemonstrationCaptions    `json:"captions,omitempty"`
	Before   []string                  `json:"before"`
	After    []string                  `json:"after"`
	Rows     []DemonstrationExampleRow `json:"rows"`
	Tools    []string                  `json:"tools"`
	Steps    []DemonstrationStep       `json:"steps"`
	Stale    bool                      `json:"stale,omitempty"`
}

// DemonstrationCaptions is one short sentence for each side of a demonstration.
type DemonstrationCaptions struct {
	Before string `json:"before"`
	After  string `json:"after"`
}

// DemonstrationTool is one of the repository's demonstration tools.
type DemonstrationTool struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Status string `json:"status"`
	Note   string `json:"note"`
}

// DemonstrationSet is a proposal's <id>-<slug>.demonstrations.json.
type DemonstrationSet struct {
	Proposal       string          `json:"proposal"`
	Demonstrations []Demonstration `json:"demonstrations"`
}

// DemonstrationSetup is .lastro/demonstrations/setup.json.
type DemonstrationSetup struct {
	Tools []DemonstrationTool `json:"tools"`
}

// DemonstrateOut is the agent's answer.
type DemonstrateOut struct {
	Demonstrations []Demonstration     `json:"demonstrations"`
	Tools          []DemonstrationTool `json:"tools"`
}

// DemonstrateTarget is one demonstration to build: an intent's, or with Intent "" a feature's global one. Kinds and
// Required are set for an intent that has kinds (P-025).
type DemonstrateTarget struct {
	Intent   string   `json:"intent"`
	Feature  string   `json:"feature"`
	Also     []string `json:"also,omitempty"` // the other features the intent affects
	Kinds    []string `json:"kinds,omitempty"`
	Required []string `json:"required,omitempty"`
}

// DemonstrationGuide is the repository's guide for building one type of demonstration: <guides folder>/D-<kind>.md.
type DemonstrationGuide struct {
	Kind    string `json:"kind"`
	Path    string `json:"path"`
	Content string `json:"content"`
	Missing bool   `json:"missing,omitempty"`
}

// DemonstrationGuides are the repository's guides for the demonstrations the targets require, one per type in
// DemonstrationKinds order: <folder>/D-<kind>.md, read through read (ok false when the file does not exist, which
// marks the guide missing).
func DemonstrationGuides(targets []DemonstrateTarget, folder string, read func(path string) (string, bool)) []DemonstrationGuide {
	guides := rust[[]DemonstrationGuide]("demonstrationGuides", targets, folder)
	texts := map[string]string{}
	for _, g := range guides {
		if text, ok := read(g.Path); ok {
			texts[g.Path] = text
		}
	}
	return rust[[]DemonstrationGuide]("demonstrationGuides", targets, folder, texts)
}

// DemonstrationFolder is where the agent writes a proposal's files, relative to the repository root.
func DemonstrationFolder(p Proposal) string { return ".lastro/demonstrations/" + p.Slug }

// DemonstrateTargets lists what still needs demonstrating: each live intent with no demonstration yet (or those
// named in only, to try them again), then each feature's global demonstration once every intent of the feature has
// a built one and the global is missing or stale.
func DemonstrateTargets(p Proposal, set DemonstrationSet, only []string) []DemonstrateTarget {
	return rust[[]DemonstrateTarget]("demonstrateTargets", p, set, only)
}

// DemonstrateUserPrompt is the request the agent gets, byte for byte the TS SDK's.
func DemonstrateUserPrompt(p Proposal, targets []DemonstrateTarget, setup DemonstrationSetup, task string, guides []DemonstrationGuide) string {
	return rust[AskRequest]("demonstrateAsk", p, targets, nonNil(setup.Tools), task, guides).User
}

// CheckDemonstrations checks the agent's answer and returns it normalized (qualified ids, forward slashes). The
// error lists every problem found, as the TS SDK's does.
func CheckDemonstrations(p Proposal, targets []DemonstrateTarget, out DemonstrateOut) (DemonstrateOut, error) {
	return call[DemonstrateOut]("checkDemonstrations", p, targets, out)
}

// MergeDemonstrations replaces the targets' demonstrations with the answer's; a feature whose intents changed gets
// its global demonstration marked stale. Tools are merged by id and sorted.
func MergeDemonstrations(set DemonstrationSet, setup DemonstrationSetup, targets []DemonstrateTarget, out DemonstrateOut) (DemonstrationSet, DemonstrationSetup) {
	r := rust[struct {
		Set   DemonstrationSet
		Setup DemonstrationSetup
	}]("mergeDemonstrations", set, setup, targets, out)
	return r.Set, r.Setup
}

// SkipDemonstrations marks the failed demonstrations of these intents as skipped: they are reviewed without one.
func SkipDemonstrations(p Proposal, set DemonstrationSet, intents []string) DemonstrationSet {
	return rust[DemonstrationSet]("skipDemonstrations", p, set, intents)
}

// Demonstrate runs one round: it asks the agent for the targets and merges its answer. The repository's guides are
// read from guidesFolder through readGuide (nil reads none: every guide is missing).
func Demonstrate(ctx context.Context, ask AskJSON, p Proposal, set DemonstrationSet, setup DemonstrationSetup, only []string, task string, guidesFolder string, readGuide func(string) (string, bool)) ([]DemonstrateTarget, DemonstrationSet, DemonstrationSetup, error) {
	targets := DemonstrateTargets(p, set, only)
	if len(targets) == 0 && task != "setup" {
		return targets, set, setup, nil
	}
	if guidesFolder == "" {
		guidesFolder = DefaultGuidesFolder
	}
	if readGuide == nil {
		readGuide = func(string) (string, bool) { return "", false }
	}
	guides := DemonstrationGuides(targets, guidesFolder, readGuide)
	raw, err := answer[json.RawMessage](ctx, ask, "demonstrateAsk", p, targets, nonNil(setup.Tools), task, guides)
	if err != nil {
		return targets, set, setup, err
	}
	out, err := call[DemonstrateOut]("checkDemonstrations", p, targets, raw)
	if err != nil {
		return targets, set, setup, err
	}
	s, u := MergeDemonstrations(set, setup, targets, out)
	return targets, s, u, nil
}
