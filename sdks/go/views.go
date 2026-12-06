package lastro

import (
	"fmt"
	"strings"
)

// Behavior views: pictures extracted with an intent (P-009, UC-073). A port of the TS SDK's views.ts:
// the same catalog, checks, warnings and stored shape, so hashes match.
//
// A view is a JSON document naming one picture from a fixed catalog and the fields it shows; it is never
// code and never an expression to evaluate. Views decide no verdict and change no proof.

// ViewKinds is the catalog of pictures.
var ViewKinds = []string{"layout", "table", "heatmap", "line", "bar", "statechart", "flow", "graph"}

// LayoutBlocks are the kit's blocks a layout wireframe is composed from.
var LayoutBlocks = []string{"page", "sidebar", "header", "card", "table", "form", "button", "chart", "graph", "text"}

// BlockMarks say what the intent does to a block.
var BlockMarks = []string{"add", "change", "remove", "same"}

var tabularKinds = []string{"table", "heatmap", "line", "bar"}
var nodalKinds = []string{"statechart", "flow", "graph"}

// LayoutBlock is one block of a layout wireframe.
type LayoutBlock struct {
	ID    string `json:"id"`
	Block string `json:"block"`
	Label string `json:"label"`
	Mark  string `json:"mark"`
	// Parent is the id of the enclosing block; empty for a top-level block.
	Parent string `json:"parent"`
}

// ViewNode is a state or a node.
type ViewNode struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// ViewEdge is a transition or an edge.
type ViewEdge struct {
	From  string `json:"from"`
	To    string `json:"to"`
	Label string `json:"label"`
}

// IntentView is a view as stored on its intent: only the parts its kind uses (see MarshalJSON).
type IntentView struct {
	Kind   string        `json:"kind"`
	Title  string        `json:"title"`
	Model  string        `json:"model,omitempty"`
	Fields []string      `json:"fields,omitempty"`
	Rows   [][]string    `json:"rows,omitempty"`
	Blocks []LayoutBlock `json:"blocks,omitempty"`
	Nodes  []ViewNode    `json:"nodes,omitempty"`
	Edges  []ViewEdge    `json:"edges,omitempty"`
}

// MarshalJSON writes the keys the TS SDK writes for the view's kind, in its order (empty arrays included).
func (v IntentView) MarshalJSON() ([]byte, error) {
	o := obj{{"kind", v.Kind}, {"title", v.Title}}
	switch {
	case v.Kind == "layout":
		o = append(o, kv{"blocks", nonNil(v.Blocks)})
	case contains(tabularKinds, v.Kind):
		if v.Model != "" {
			o = append(o, kv{"model", v.Model})
		}
		rows := [][]string{}
		for _, r := range v.Rows {
			rows = append(rows, nonNil(r))
		}
		o = append(o, kv{"fields", nonNil(v.Fields)}, kv{"rows", rows})
	case contains(nodalKinds, v.Kind):
		if v.Model != "" {
			o = append(o, kv{"model", v.Model})
		}
		o = append(o, kv{"nodes", nonNil(v.Nodes)}, kv{"edges", nonNil(v.Edges)})
	}
	return o.MarshalJSON()
}

// ViewOut is a view as the extraction answers it: every key present, unused ones empty.
type ViewOut struct {
	Kind   string        `json:"kind"`
	Title  string        `json:"title"`
	Model  string        `json:"model"`
	Fields []string      `json:"fields"`
	Rows   [][]string    `json:"rows"`
	Blocks []LayoutBlock `json:"blocks"`
	Nodes  []ViewNode    `json:"nodes"`
	Edges  []ViewEdge    `json:"edges"`
}

// CheckView checks one extracted view against the catalog and the models. It returns the view as stored,
// or the problems that make the SDK drop it.
func CheckView(v ViewOut, models map[string]Model) (*IntentView, []string) {
	problems := []string{}
	if !contains(ViewKinds, v.Kind) {
		return nil, []string{fmt.Sprintf("unknown kind %s", jsonQuote(v.Kind))}
	}
	title := strings.TrimSpace(v.Title)
	if title == "" {
		problems = append(problems, "a view needs a title")
	}
	view := IntentView{Kind: v.Kind, Title: title}
	modelName := strings.TrimSpace(v.Model)
	model, hasModel := models[modelName]
	if modelName != "" && !hasModel {
		problems = append(problems, fmt.Sprintf("unknown model %s", jsonQuote(modelName)))
	}
	hasModel = modelName != "" && hasModel

	switch {
	case v.Kind == "layout":
		if len(v.Blocks) == 0 {
			problems = append(problems, "a layout needs blocks")
		}
		ids := map[string]bool{}
		for _, b := range v.Blocks {
			if b.ID == "" {
				problems = append(problems, "a block needs an id")
			} else if ids[b.ID] {
				problems = append(problems, fmt.Sprintf("duplicate block id %s", jsonQuote(b.ID)))
			}
			ids[b.ID] = true
			if !contains(LayoutBlocks, b.Block) {
				problems = append(problems, fmt.Sprintf("unknown block %s", jsonQuote(b.Block)))
			}
			if !contains(BlockMarks, b.Mark) {
				problems = append(problems, fmt.Sprintf("unknown mark %s", jsonQuote(b.Mark)))
			}
		}
		for _, b := range v.Blocks {
			if b.Parent != "" && (!ids[b.Parent] || b.Parent == b.ID) {
				problems = append(problems, fmt.Sprintf("block %s names unknown parent %s", jsonQuote(b.ID), jsonQuote(b.Parent)))
			}
		}
		view.Blocks = append([]LayoutBlock{}, v.Blocks...)
	case contains(tabularKinds, v.Kind):
		need := 2
		if v.Kind == "table" {
			need = 1
		} else if v.Kind == "heatmap" {
			need = 3
		}
		if v.Kind == "heatmap" && len(v.Fields) != 3 {
			problems = append(problems, "a heatmap needs exactly 3 fields")
		} else if v.Kind != "heatmap" && len(v.Fields) < need {
			plural := ""
			if need > 1 {
				plural = "s"
			}
			problems = append(problems, fmt.Sprintf("a %s needs at least %d field%s", v.Kind, need, plural))
		}
		seen := map[string]bool{}
		dup := false
		for _, f := range v.Fields {
			dup = dup || seen[f]
			seen[f] = true
		}
		if dup {
			problems = append(problems, "duplicate field")
		}
		for _, f := range v.Fields {
			if strings.TrimSpace(f) == "" {
				problems = append(problems, "a field needs a name")
			} else if hasModel && !model.Inputs.Has(f) && !model.Outputs.Has(f) {
				problems = append(problems, fmt.Sprintf("unknown field %s in model %s", jsonQuote(f), jsonQuote(modelName)))
			}
		}
		for k, r := range v.Rows {
			if len(r) != len(v.Fields) {
				problems = append(problems, fmt.Sprintf("row %d has %d values for %d fields", k+1, len(r), len(v.Fields)))
			}
		}
		if hasModel {
			view.Model = modelName
		}
		view.Fields = append([]string{}, v.Fields...)
		view.Rows = [][]string{}
		for _, r := range v.Rows {
			view.Rows = append(view.Rows, append([]string{}, r...))
		}
	case contains(nodalKinds, v.Kind):
		if len(v.Nodes) == 0 {
			problems = append(problems, fmt.Sprintf("a %s needs nodes", v.Kind))
		}
		ids := map[string]bool{}
		for _, n := range v.Nodes {
			if n.ID == "" {
				problems = append(problems, "a node needs an id")
			} else if ids[n.ID] {
				problems = append(problems, fmt.Sprintf("duplicate node id %s", jsonQuote(n.ID)))
			}
			ids[n.ID] = true
		}
		for _, e := range v.Edges {
			for _, end := range []string{e.From, e.To} {
				if !ids[end] {
					problems = append(problems, fmt.Sprintf("edge %s -> %s names unknown node %s", e.From, e.To, jsonQuote(end)))
				}
			}
		}
		if hasModel {
			view.Model = modelName
		}
		view.Nodes = append([]ViewNode{}, v.Nodes...)
		view.Edges = append([]ViewEdge{}, v.Edges...)
	}
	if len(problems) > 0 {
		return nil, problems
	}
	return &view, problems
}

// CheckViews checks an intent's extracted views: it keeps the valid ones, and says why each other one was dropped.
func CheckViews(where string, views []ViewOut, models map[string]Model) ([]IntentView, []string) {
	out, warnings := []IntentView{}, []string{}
	for k, v := range views {
		view, problems := CheckView(v, models)
		if view != nil {
			out = append(out, *view)
			continue
		}
		title := ""
		if v.Title != "" {
			title = " (" + jsonQuote(v.Title) + ")"
		}
		warnings = append(warnings, fmt.Sprintf("%s: dropped view %d%s: %s", where, k+1, title, strings.Join(problems, "; ")))
	}
	return out, warnings
}

// jsonQuote quotes like a JS template literal around "${x}": plain double quotes, nothing escaped.
func jsonQuote(s string) string { return `"` + s + `"` }
