package lastro

// Intent kinds (P-025), ported from sdks/typescript/src/kinds.ts: a fixed list Lastro defines, the same in every SDK.
// Each kind requires one type of demonstration; an intent's required demonstrations are the union of what its kinds
// require. How each demonstration is built is the repository's own business, written in its guides folder.

import "slices"

// IntentKinds is the fixed list, in its order.
var IntentKinds = []string{"ui", "flow", "data", "logic", "lifecycle", "integration", "api", "command", "tests"}

// KindRequires is the type of demonstration each intent kind requires.
var KindRequires = map[string]string{
	"ui":          "screenshot",
	"flow":        "recording",
	"data":        "data",
	"logic":       "examples",
	"lifecycle":   "statechart",
	"integration": "sequence",
	"api":         "api",
	"command":     "terminal",
	"tests":       "terminal",
}

// DefaultGuidesFolder is the folder of the repository's demonstration guides when .lastro/config.json names none.
const DefaultGuidesFolder = "docs/demonstrations"

// IsIntentKind says whether k is on the fixed list.
func IsIntentKind(k string) bool { return slices.Contains(IntentKinds, k) }

// orderKinds keeps the known kinds of ks in the list's order, without repeats.
func orderKinds(ks []string) []string {
	out := []string{}
	for _, k := range IntentKinds {
		if slices.Contains(ks, k) {
			out = append(out, k)
		}
	}
	return out
}

// RequiredDemonstrations is the union of what the kinds require, without repeats, in DemonstrationKinds order.
func RequiredDemonstrations(kinds []string) []string {
	want := map[string]bool{}
	for _, k := range kinds {
		if r, ok := KindRequires[k]; ok {
			want[r] = true
		}
	}
	out := []string{}
	for _, k := range DemonstrationKinds {
		if want[k] {
			out = append(out, k)
		}
	}
	return out
}
