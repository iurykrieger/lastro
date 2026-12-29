package lastro

// The feature map: how a user or client reaches each feature (its surfaces) and which features it needs
// (dependsOn). A port of the TS SDK's features.ts: same checks, same order, same messages.

// SurfaceKinds are the kinds of surface a feature can have.
var SurfaceKinds = []string{"screen", "route", "command", "api"}

// Surface is one way to reach a feature: its kind, a name in the user's words and a locator a driver understands.
type Surface struct {
	Kind    string `json:"kind"`
	Name    string `json:"name"`
	Locator string `json:"locator"`
}

// FeatureMapError is a malformed surface, a dependency on a missing or removed feature, or a dependency cycle.
type FeatureMapError struct {
	Msg string
	// Cycle lists the features of the dependency cycle, from the smallest id; empty when there is none.
	Cycle []string
}

func (e *FeatureMapError) Error() string { return e.Msg }

// Linked is what the map needs of a feature.
type Linked struct {
	ID        string    `json:"id,omitempty"`
	Slug      string    `json:"slug"`
	Name      string    `json:"name"`
	Surfaces  []Surface `json:"surfaces,omitempty"`
	DependsOn []string  `json:"dependsOn,omitempty"`
}

// LinkedOf turns features into map entries.
func LinkedOf(features []Feature) []Linked {
	out := make([]Linked, len(features))
	for i, u := range features {
		out[i] = Linked{ID: u.ID, Slug: u.Slug, Name: u.Name, Surfaces: u.Surfaces, DependsOn: u.DependsOn}
	}
	return out
}

// SurfaceProblems lists the problems with one feature's surfaces.
func SurfaceProblems(slug string, surfaces []Surface) []string {
	return rust[[]string]("surfaceProblems", obj{{"slug", slug}, {"surfaces", surfaces}})
}

// MapEntry is one feature in the map.
type MapEntry struct {
	ID        string    `json:"id,omitempty"`
	Slug      string    `json:"slug"`
	Name      string    `json:"name"`
	Surfaces  []Surface `json:"surfaces"`
	Reachable bool      `json:"reachable"`
	DependsOn []string  `json:"dependsOn"`
	// Dependents are the features that depend on this one directly.
	Dependents []string `json:"dependents"`
}

// FeatureMap lists every feature in slug order.
type FeatureMap struct {
	Features []MapEntry `json:"features"`
}

// BuildFeatureMap checks the features and builds the map; every problem is reported at once.
func BuildFeatureMap(features []Linked, removed []string) (FeatureMap, error) {
	m, err := call[FeatureMap]("featureMap", features, removed)
	return m, mapError(err)
}

// AffectedBy lists every feature that depends, directly or not, on one of changed; the changed ones are left out.
func AffectedBy(m FeatureMap, changed []string) []string {
	return rust[[]string]("affectedBy", m, changed)
}

// RenderFeatureMap is the map as text, the output of `lastro map`.
func RenderFeatureMap(m FeatureMap, affected []string) string {
	return rust[string]("renderFeatureMap", m, affected)
}

// LinksChange is what a modify does to a feature's surfaces and dependencies.
type LinksChange struct {
	AddSurfaces     []Surface `json:"addSurfaces"`
	RemoveSurfaces  []string  `json:"removeSurfaces"`
	AddDependsOn    []string  `json:"addDependsOn"`
	RemoveDependsOn []string  `json:"removeDependsOn"`
}

// MergeLinks applies a change to existing links; removing what the feature does not have is refused.
func MergeLinks(surfaces []Surface, dependsOn []string, c LinksChange) ([]Surface, []string, error) {
	r, err := call[struct {
		Surfaces  []Surface
		DependsOn []string
	}]("mergeLinks", obj{{"surfaces", nonNil(surfaces)}, {"dependsOn", nonNil(dependsOn)}}, c)
	return r.Surfaces, r.DependsOn, mapError(err)
}
