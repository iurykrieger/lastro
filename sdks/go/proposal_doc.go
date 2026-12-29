package lastro

// GeneratedMark is the line that starts the generated part of a proposal's Markdown (docs/proposals/P-<slug>.md).
// Everything above it is the prose, as written.
const GeneratedMark = "<!-- lastro: generated below from the proposal; edit the prose above -->"

// ProseOf is the prose of a proposal's Markdown: the text above the generated part.
func ProseOf(md string) string {
	return rust[string]("proseOf", md)
}

// ProposalMarkdown is the Markdown kept for a proposal: its prose, its intents and, once applied, the ids of the
// features it changed and the proofs it produced. The proposal never copies a feature.
func ProposalMarkdown(p Proposal) string {
	return rust[string]("proposalMarkdown", p)
}
