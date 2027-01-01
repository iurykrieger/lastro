package lastro

// A proposal's life around its review (P-iterate-on-drafts-and-amend-until-merged), as the TS SDK's lifecycle.ts: a
// draft iterated without review, the pull requests that carry its work, the seal they put on it once merged, the
// revisions every extraction adds, and taking back an apply so an applied proposal can still be amended. None of it is
// reviewed content: it stays outside the approval hash.

// PullRequestLink is one pull request that carries the proposal's work, in stack order.
type PullRequestLink struct {
	URL   string `json:"url"`
	State string `json:"state"` // open | merged | closed
}

// RevisionIntent is an intent as one revision had it.
type RevisionIntent struct {
	ID          string `json:"id"`
	Slug        string `json:"slug"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

// Revision is one extraction of a proposal that left draft.
type Revision struct {
	N       int              `json:"n"`
	At      string           `json:"at"`
	By      string           `json:"by"`
	Prose   string           `json:"prose"`
	Intents []RevisionIntent `json:"intents"`
	Added   []string         `json:"added"`
	Changed []string         `json:"changed"`
	Removed []string         `json:"removed"`
}

// AppliedFrom is what apply replaced: the features as they were, and the slugs of those it added.
type AppliedFrom struct {
	Features []Feature `json:"features"`
	Added    []string  `json:"added"`
}

// DraftSlug is a draft's slug: the file's own name (<slug>.md), else its first heading.
func DraftSlug(prose, fileName string) string {
	return rust[string]("draftSlug", prose, fileName)
}

// DraftProposal is `lastro draft`: the prose as a proposal with status draft and nothing else; again on the same draft,
// only its prose (and the name its heading gives) changes. A proposal out of draft is never turned back into one.
func DraftProposal(prose, slug, submittedBy string, features []Feature, policy ProposalPolicy, previous *Proposal) (Proposal, error) {
	return call[Proposal]("draftProposal", obj{{"prose", prose}, {"slug", slug}, {"submittedBy", submittedBy}, {"features", features}, {"policy", policy}, {"previous", previous}})
}

// LinkPullRequests is `lastro link`: appends each pull request not linked yet, in the order given; one already linked
// keeps its place. state (open by default for a new link) is set on every pull request named.
func LinkPullRequests(p Proposal, urls []string, state string) (Proposal, error) {
	return call[Proposal]("linkPullRequests", p, urls, orNull(state))
}

// IsSealed: at least one linked pull request, none still open, at least one merged. A sealed proposal is never amended.
func IsSealed(p Proposal) bool {
	return rust[bool]("isSealed", p)
}

// RevisionOf is the current revision's number, 0 for a draft or a proposal written before revisions existed.
func RevisionOf(p Proposal) int {
	return rust[int]("revisionOf", p)
}

// WithRevision adds to next the revision its extraction makes, compared with the last one of previous.
func WithRevision(previous *Proposal, next Proposal, at string) Proposal {
	return rust[Proposal]("withRevision", previous, next, at)
}

// UnapplyProposal takes back the apply of an applied proposal: the features it changed or removed return to what they
// were, those it added go, and the proposal goes back to open for its re-extraction.
func UnapplyProposal(p Proposal, features []Feature) (Proposal, []Feature, []string, []string, error) {
	r, err := call[struct {
		Proposal         Proposal
		Features         []Feature
		Written, Removed []string
	}]("unapplyProposal", p, features)
	return r.Proposal, r.Features, r.Written, r.Removed, err
}
