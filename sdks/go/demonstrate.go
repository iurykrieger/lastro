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
	"fmt"
	"slices"
	"sort"
	"strings"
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
	Intent  string                    `json:"intent"`
	Feature string                    `json:"feature"`
	Kind    string                    `json:"kind"`
	Title   string                    `json:"title"`
	Status  string                    `json:"status"`
	Before  []string                  `json:"before"`
	After   []string                  `json:"after"`
	Rows    []DemonstrationExampleRow `json:"rows"`
	Tools   []string                  `json:"tools"`
	Steps   []DemonstrationStep       `json:"steps"`
	Stale   bool                      `json:"stale,omitempty"`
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

func targetOf(i ProposalIntent) DemonstrateTarget {
	t := DemonstrateTarget{Intent: i.ID, Feature: i.Feature, Also: alsoOf(i)}
	if len(i.Kinds) > 0 {
		t.Kinds, t.Required = append([]string{}, i.Kinds...), RequiredDemonstrations(i.Kinds)
	}
	return t
}

// alsoOf lists the other features an intent affects, by id; nil when there is only one.
func alsoOf(i ProposalIntent) []string {
	var out []string
	for _, a := range i.Also {
		out = append(out, a.Feature)
	}
	return out
}

// DemonstrationGuides are the repository's guides for the demonstrations the targets require, one per type in
// DemonstrationKinds order: <folder>/D-<kind>.md, read through read (ok false when the file does not exist, which
// marks the guide missing).
func DemonstrationGuides(targets []DemonstrateTarget, folder string, read func(path string) (string, bool)) []DemonstrationGuide {
	want := map[string]bool{}
	for _, t := range targets {
		for _, k := range t.Required {
			want[k] = true
		}
	}
	dir := strings.TrimRight(strings.ReplaceAll(folder, "\\", "/"), "/")
	out := []DemonstrationGuide{}
	for _, kind := range DemonstrationKinds {
		if !want[kind] {
			continue
		}
		path := dir + "/D-" + kind + ".md"
		if content, ok := read(path); ok {
			out = append(out, DemonstrationGuide{Kind: kind, Path: path, Content: content})
		} else {
			out = append(out, DemonstrationGuide{Kind: kind, Path: path, Content: "", Missing: true})
		}
	}
	return out
}

// DemonstrationFolder is where the agent writes a proposal's files, relative to the repository root.
func DemonstrationFolder(p Proposal) string { return ".lastro/demonstrations/" + p.ID }

func qualify(p Proposal, x string) string {
	if x == "" || strings.Contains(x, ".") {
		return x
	}
	return p.ID + "." + x
}

func liveIntents(p Proposal) []ProposalIntent {
	out := []ProposalIntent{}
	for _, i := range p.Intents {
		if i.Status != "rejected" {
			out = append(out, i)
		}
	}
	return out
}

// DemonstrateTargets lists what still needs demonstrating: each live intent with no demonstration yet (or those
// named in only, to try them again), then each feature's global demonstration once every intent of the feature has
// a built one and the global is missing or stale.
func DemonstrateTargets(p Proposal, set DemonstrationSet, only []string) []DemonstrateTarget {
	live := liveIntents(p)
	has := func(intent string, built bool) bool {
		for _, d := range set.Demonstrations {
			if d.Intent == intent && (!built || d.Status == "built") {
				return true
			}
		}
		return false
	}
	targets := []DemonstrateTarget{}
	var ids []string
	if only != nil {
		for _, x := range only {
			if strings.Contains(x, ".") {
				ids = append(ids, x)
			} else {
				ids = append(ids, p.ID+"."+x)
			}
		}
	}
	for _, i := range live {
		if (only != nil && slices.Contains(ids, i.ID)) || (only == nil && !has(i.ID, false)) {
			targets = append(targets, targetOf(i))
		}
	}
	if only != nil {
		return targets
	}
	for _, c := range p.Features {
		if c.Change == "remove" {
			continue
		}
		mine, all := 0, true
		for _, i := range live {
			if i.Affect(c.Feature) != nil {
				mine++
				all = all && has(i.ID, true)
				for _, k := range RequiredDemonstrations(i.Kinds) {
					all = all && slices.ContainsFunc(set.Demonstrations, func(d Demonstration) bool { return d.Intent == i.ID && d.Kind == k && d.Status == "built" })
				}
			}
		}
		if mine == 0 || !all {
			continue
		}
		globals, stale := 0, false
		for _, d := range set.Demonstrations {
			if d.Intent == "" && d.Feature == c.Feature {
				globals++
				stale = stale || d.Stale
			}
		}
		if globals == 0 || stale {
			targets = append(targets, DemonstrateTarget{Intent: "", Feature: c.Feature})
		}
	}
	return targets
}

func hasTarget(targets []DemonstrateTarget, intent, feature string) bool {
	for _, t := range targets {
		if t.Intent == intent && t.Feature == feature {
			return true
		}
	}
	return false
}

// DemonstrateUserPrompt is the request the agent gets, byte for byte the TS SDK's.
func DemonstrateUserPrompt(p Proposal, targets []DemonstrateTarget, setup DemonstrationSetup, task string, guides []DemonstrationGuide) string {
	feats := []obj{}
	for _, c := range p.Features {
		in := false
		for _, t := range targets {
			in = in || t.Feature == c.Feature || contains(t.Also, c.Feature)
		}
		if !in {
			continue
		}
		o := obj{{"feature", c.Feature}, {"name", c.Name}, {"before", c.Before}}
		if c.After != nil {
			o = append(o, kv{"after", *c.After})
		}
		feats = append(feats, o)
	}
	intents := []obj{}
	for _, i := range p.Intents {
		for _, t := range targets {
			if t.Intent == i.ID || (t.Intent == "" && i.Affect(t.Feature) != nil) {
				o := obj{{"id", i.ID}, {"feature", i.Feature}}
				if i.Also != nil {
					o = append(o, kv{"also", alsoOf(i)})
				}
				intents = append(intents, append(o, kv{"change", i.Change}, kv{"name", i.Name}, kv{"description", i.Description}))
				break
			}
		}
	}
	ts := []obj{}
	for _, t := range targets {
		o := obj{{"intent", t.Intent}, {"feature", t.Feature}}
		if t.Also != nil {
			o = append(o, kv{"also", t.Also})
		}
		if len(t.Kinds) > 0 {
			o = append(o, kv{"kinds", t.Kinds}, kv{"required", t.Required})
		}
		ts = append(ts, o)
	}
	tools := []obj{}
	for _, x := range setup.Tools {
		tools = append(tools, obj{{"id", x.ID}, {"name", x.Name}, {"status", x.Status}, {"note", x.Note}})
	}
	missing := []string{}
	gs := []obj{}
	for _, g := range guides {
		o := obj{{"kind", g.Kind}, {"path", g.Path}, {"content", g.Content}}
		if g.Missing {
			missing = append(missing, g.Path)
			o = append(o, kv{"missing", true})
		}
		gs = append(gs, o)
	}
	text := "Build the targets."
	if task == "setup" {
		text = "Set up the repository's demonstration tools that are missing, check each one, then build the targets."
		if len(missing) > 0 {
			text = `Set up the repository's demonstration tools that are missing, write each guide marked missing in "guides" (` + strings.Join(missing, ", ") + `) with how this repository builds that type of demonstration, check each one, then build the targets.`
		}
	}
	o := obj{
		{"task", text},
		{"proposal", obj{{"id", p.ID}, {"name", p.Name}}},
		{"folder", DemonstrationFolder(p)},
		{"targets", ts},
		{"features", feats},
		{"intents", intents},
		{"tools", tools},
	}
	if len(gs) > 0 {
		o = append(o, kv{"guides", gs})
	}
	return StringifyIndent(o)
}

func orEmpty[T any](xs []T) []T {
	if xs == nil {
		return []T{}
	}
	return xs
}

// CheckDemonstrations checks the agent's answer and returns it normalized (qualified ids, forward slashes). The
// error lists every problem found, as the TS SDK's does.
func CheckDemonstrations(p Proposal, targets []DemonstrateTarget, out DemonstrateOut) (DemonstrateOut, error) {
	problems := []string{}
	folder := DemonstrationFolder(p) + "/"
	demos := []Demonstration{}
	for _, d := range out.Demonstrations {
		d.Intent = qualify(p, d.Intent)
		d.Rows, d.Tools, d.Before, d.After, d.Steps = orEmpty(d.Rows), orEmpty(d.Tools), orEmpty(d.Before), orEmpty(d.After), orEmpty(d.Steps)
		demos = append(demos, d)
	}
	for n, d := range demos {
		at := fmt.Sprintf("demonstrations[%d]", n)
		if !hasTarget(targets, d.Intent, d.Feature) {
			who := d.Intent
			if who == "" {
				who = "global"
			}
			problems = append(problems, fmt.Sprintf("%s: %s on %s is not a target", at, who, d.Feature))
		}
		if !slices.Contains(DemonstrationKinds, d.Kind) {
			problems = append(problems, fmt.Sprintf(`%s: unknown kind "%s"`, at, d.Kind))
		}
		if !slices.Contains(DemonstrationStatuses, d.Status) {
			problems = append(problems, fmt.Sprintf(`%s: unknown status "%s"`, at, d.Status))
		}
		for _, f := range append(append([]string{}, d.Before...), d.After...) {
			parts := strings.FieldsFunc(f, func(r rune) bool { return r == '/' || r == '\\' })
			if !strings.HasPrefix(strings.ReplaceAll(f, "\\", "/"), folder) || slices.Contains(parts, "..") {
				problems = append(problems, fmt.Sprintf("%s: %s is not under %s", at, f, folder))
			}
		}
		if d.Status == "built" && len(d.Before) == 0 && len(d.After) == 0 && len(d.Rows) == 0 {
			problems = append(problems, at+": built with no files and no rows")
		}
		if d.Status == "failed" && (len(d.Before) > 0 || len(d.After) > 0) {
			problems = append(problems, at+": failed with files")
		}
		if d.Status == "failed" && !slices.ContainsFunc(d.Steps, func(s DemonstrationStep) bool { return !s.OK }) {
			problems = append(problems, at+": failed with no failing step")
		}
	}
	for _, t := range targets {
		if !slices.ContainsFunc(demos, func(d Demonstration) bool { return d.Intent == t.Intent && d.Feature == t.Feature }) {
			who := t.Intent
			if who == "" {
				who = "the global demonstration of " + t.Feature
			}
			problems = append(problems, "no demonstration for "+who)
		}
	}
	for _, t := range targets {
		for _, kind := range t.Required {
			if !slices.ContainsFunc(demos, func(d Demonstration) bool {
				return d.Intent == t.Intent && d.Feature == t.Feature && d.Kind == kind && (d.Status == "built" || d.Status == "failed")
			}) {
				problems = append(problems, fmt.Sprintf("%s: no %s demonstration, which its kinds require", t.Intent, kind))
			}
		}
	}
	if len(problems) > 0 {
		return DemonstrateOut{}, fmt.Errorf("Invalid demonstrations:\n - %s", strings.Join(problems, "\n - "))
	}
	slash := func(xs []string) []string {
		out := make([]string, len(xs))
		for i, x := range xs {
			out[i] = strings.ReplaceAll(x, "\\", "/")
		}
		return out
	}
	for i := range demos {
		demos[i].Before, demos[i].After = slash(demos[i].Before), slash(demos[i].After)
	}
	return DemonstrateOut{Demonstrations: demos, Tools: orEmpty(out.Tools)}, nil
}

// MergeDemonstrations replaces the targets' demonstrations with the answer's; a feature whose intents changed gets
// its global demonstration marked stale. Tools are merged by id and sorted.
func MergeDemonstrations(set DemonstrationSet, setup DemonstrationSetup, targets []DemonstrateTarget, out DemonstrateOut) (DemonstrationSet, DemonstrationSetup) {
	changed := map[string]bool{}
	for _, t := range targets {
		if t.Intent != "" {
			changed[t.Feature] = true
			for _, f := range t.Also {
				changed[f] = true
			}
		}
	}
	kept := []Demonstration{}
	for _, d := range set.Demonstrations {
		if hasTarget(targets, d.Intent, d.Feature) {
			continue
		}
		if d.Intent == "" && changed[d.Feature] {
			d.Stale = true
		}
		kept = append(kept, d)
	}
	tools := []DemonstrationTool{}
	for _, x := range setup.Tools {
		if !slices.ContainsFunc(out.Tools, func(y DemonstrationTool) bool { return y.ID == x.ID }) {
			tools = append(tools, x)
		}
	}
	tools = append(tools, out.Tools...)
	sort.SliceStable(tools, func(i, j int) bool { return localeLess(tools[i].ID, tools[j].ID) })
	return DemonstrationSet{Proposal: set.Proposal, Demonstrations: append(kept, out.Demonstrations...)}, DemonstrationSetup{Tools: tools}
}

// localeLess orders ids as the TS SDK's localeCompare does for ASCII: punctuation, then digits, then letters,
// case-insensitive first and lowercase first on a tie (the ICU root collation).
func localeLess(a, b string) bool {
	ka, kb := collationKey(a), collationKey(b)
	if ka != kb {
		return ka < kb
	}
	return a > b
}

// icuPunctuation is the ICU root order of ASCII punctuation and symbols, all before digits and letters.
const icuPunctuation = "\t\n\v\f\r _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$"

func collationKey(s string) string {
	var k strings.Builder
	for _, r := range strings.ToLower(s) {
		if i := strings.IndexRune(icuPunctuation, r); i >= 0 {
			k.WriteRune(rune(1 + i))
		} else {
			k.WriteRune(r)
		}
	}
	return k.String()
}

// SkipDemonstrations marks the failed demonstrations of these intents as skipped: they are reviewed without one.
func SkipDemonstrations(p Proposal, set DemonstrationSet, intents []string) DemonstrationSet {
	ids := []string{}
	for _, x := range intents {
		ids = append(ids, qualify(p, x))
	}
	out := DemonstrationSet{Proposal: set.Proposal, Demonstrations: []Demonstration{}}
	for _, d := range set.Demonstrations {
		if slices.Contains(ids, d.Intent) && d.Status == "failed" {
			d.Status = "skipped"
		}
		out.Demonstrations = append(out.Demonstrations, d)
	}
	return out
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
	raw, err := ask(ctx, AskRequest{Step: "demonstrate", System: DemonstrateSystem, User: DemonstrateUserPrompt(p, targets, setup, task, guides), Schema: json.RawMessage(DemonstrateSchema)})
	if err != nil {
		return targets, set, setup, err
	}
	var out DemonstrateOut
	if err := json.Unmarshal(raw, &out); err != nil {
		return targets, set, setup, err
	}
	checked, err := CheckDemonstrations(p, targets, out)
	if err != nil {
		return targets, set, setup, err
	}
	s, u := MergeDemonstrations(set, setup, targets, checked)
	return targets, s, u, nil
}
