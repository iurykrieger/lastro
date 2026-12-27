package lastro

import "strings"

// GeneratedMark is the line that starts the generated part of a proposal's Markdown (docs/proposals/P-<slug>.md).
// Everything above it is the prose, as written.
const GeneratedMark = "<!-- lastro: generated below from the proposal; edit the prose above -->"

// ProseOf is the prose of a proposal's Markdown: the text above the generated part.
func ProseOf(md string) string {
	if at := strings.Index(md, GeneratedMark); at >= 0 {
		md = md[:at]
	}
	return strings.TrimSpace(md)
}

// ProposalMarkdown is the Markdown kept for a proposal: its prose, its intents and, once applied, the ids of the
// features it changed and the proofs it produced. The proposal never copies a feature.
func ProposalMarkdown(p Proposal) string {
	lines := []string{strings.TrimSpace(p.Prose), "", GeneratedMark, "", "## Intents", ""}
	for _, i := range p.Intents {
		short := i.ID[strings.LastIndex(i.ID, ".")+1:]
		affects := []string{}
		for _, a := range i.Affects() {
			affects = append(affects, a.Change+" `"+a.Feature+"`")
		}
		lines = append(lines, "- **"+short+"** "+strings.Join(affects, ", ")+" ("+i.Status+"): "+i.Description)
	}
	if p.Status == "applied" {
		lines = append(lines, "", "## Applied", "")
		for _, c := range p.Features {
			lines = append(lines, "- "+c.Change+" `"+c.Feature+"`")
		}
		proofs := []string{}
		for _, x := range p.Proofs {
			if x.Status == "passed" {
				proofs = append(proofs, "- `"+x.ID+"`")
			}
		}
		if len(proofs) > 0 {
			lines = append(append(lines, "", "Proofs:", ""), proofs...)
		}
		if len(p.Supersedes) > 0 {
			lines = append(lines, "", "Replaced:", "")
			for _, id := range p.Supersedes {
				lines = append(lines, "- `"+id+"`")
			}
		}
		if p.AppliedWith != nil {
			lines = append(append(lines, ""), AppliedWithLines(*p.AppliedWith)...)
		}
	}
	return strings.Join(lines, "\n") + "\n"
}
