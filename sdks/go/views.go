package lastro

// Behavior views: pictures extracted with an intent (P-009, F-073). A port of the TS SDK's views.ts:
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
	r := rust[struct {
		View     *IntentView
		Problems []string
	}]("checkView", v, models)
	return r.View, r.Problems
}

// CheckViews checks an intent's extracted views: it keeps the valid ones, and says why each other one was dropped.
func CheckViews(where string, views []ViewOut, models map[string]Model) ([]IntentView, []string) {
	r := rust[struct {
		Views    []IntentView
		Warnings []string
	}]("checkViews", where, views, models)
	return r.Views, r.Warnings
}
