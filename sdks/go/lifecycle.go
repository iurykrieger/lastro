package lastro

// A proposal's life around its review (P-iterate-on-drafts-and-amend-until-merged), as the TS SDK's lifecycle.ts: a
// draft iterated without review, the pull requests that carry its work, the seal they put on it once merged, the
// revisions every extraction adds, and taking back an apply so an applied proposal can still be amended. None of it is
// reviewed content: it stays outside the approval hash.

import (
	"fmt"
	"regexp"
	"sort"
	"strings"
)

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

// AppliedFrom is what apply replaced: the features as they were, and the ids of those it added.
type AppliedFrom struct {
	Features []Feature `json:"features"`
	Added    []string  `json:"added"`
}

var pullRequestStates = map[string]bool{"open": true, "merged": true, "closed": true}

var draftFile = regexp.MustCompile(`^P-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$`)
var headingRe = regexp.MustCompile(`(?m)^#+\s*(.+)$`)
var nonSlug = regexp.MustCompile(`[^a-z0-9]+`)

// ponytail: folds the Latin accents of the shipped languages only, as NFD does in the TS SDK; x/text if others matter.
var foldAccents = strings.NewReplacer("á", "a", "à", "a", "â", "a", "ã", "a", "ä", "a", "é", "e", "è", "e", "ê", "e", "ë", "e", "í", "i", "ì", "i", "î", "i", "ï", "i",
	"ó", "o", "ò", "o", "ô", "o", "õ", "o", "ö", "o", "ú", "u", "ù", "u", "û", "u", "ü", "u", "ç", "c", "ñ", "n")

func headingOf(prose string) string {
	if m := headingRe.FindStringSubmatch(prose); m != nil {
		return strings.TrimSpace(m[1])
	}
	return strings.TrimSpace(strings.SplitN(strings.TrimSpace(prose), "\n", 2)[0])
}

// DraftSlug is a draft's slug: the file's own name (P-<slug>.md), else its first heading.
func DraftSlug(prose, fileName string) string {
	if m := draftFile.FindStringSubmatch(fileName); m != nil {
		return m[1]
	}
	s := strings.Trim(nonSlug.ReplaceAllString(foldAccents.Replace(strings.ToLower(headingOf(prose))), "-"), "-")
	if len(s) > 60 {
		s = strings.TrimRight(s[:60], "-")
	}
	if s == "" {
		return "draft"
	}
	return s
}

// DraftProposal is `lastro draft`: the prose as a proposal with status draft and nothing else; again on the same draft,
// only its prose (and the name its heading gives) changes. A proposal out of draft is never turned back into one.
func DraftProposal(prose, slug, submittedBy string, features []Feature, policy ProposalPolicy, previous *Proposal) (Proposal, error) {
	if previous != nil {
		if previous.Status != "draft" {
			return Proposal{}, &ProposalError{[]string{fmt.Sprintf("%s is %s, not a draft: amend it with `lastro propose`", previous.ID, previous.Status)}}
		}
		p := clone(*previous)
		p.Prose = prose
		if h := headingOf(prose); h != "" {
			p.Name = h
		}
		return p, nil
	}
	name := headingOf(prose)
	if name == "" {
		name = slug
	}
	return Proposal{Lastro: "proposal/v1", ID: ProposalIDOf(slug), Slug: slug, Name: name, Status: "draft", SubmittedBy: submittedBy, Prose: prose, Baseline: BaselineOf(features), Policy: policy}, nil
}

// LinkPullRequests is `lastro link`: appends each pull request not linked yet, in the order given; one already linked
// keeps its place. state (open by default for a new link) is set on every pull request named.
func LinkPullRequests(p Proposal, urls []string, state string) (Proposal, error) {
	if len(urls) == 0 {
		return Proposal{}, &ProposalError{[]string{"link needs at least one pull request url"}}
	}
	if state != "" && !pullRequestStates[state] {
		return Proposal{}, &ProposalError{[]string{fmt.Sprintf("unknown state %s: open, merged or closed", state)}}
	}
	next := clone(p)
	for _, url := range urls {
		found := false
		for k := range next.PullRequests {
			if next.PullRequests[k].URL == url {
				found = true
				if state != "" {
					next.PullRequests[k].State = state
				}
			}
		}
		if !found {
			s := state
			if s == "" {
				s = "open"
			}
			next.PullRequests = append(next.PullRequests, PullRequestLink{URL: url, State: s})
		}
	}
	return next, nil
}

// IsSealed: at least one linked pull request, none still open, at least one merged. A sealed proposal is never amended.
func IsSealed(p Proposal) bool {
	merged := false
	for _, x := range p.PullRequests {
		if x.State == "open" {
			return false
		}
		merged = merged || x.State == "merged"
	}
	return merged
}

// RevisionOf is the current revision's number, 0 for a draft or a proposal written before revisions existed.
func RevisionOf(p Proposal) int {
	if len(p.Revisions) == 0 {
		return 0
	}
	return p.Revisions[len(p.Revisions)-1].N
}

// WithRevision adds to next the revision its extraction makes, compared with the last one of previous.
func WithRevision(previous *Proposal, next Proposal, at string) Proposal {
	var revisions []Revision
	if previous != nil {
		revisions = clone(previous.Revisions)
	}
	var last *Revision
	if len(revisions) > 0 {
		last = &revisions[len(revisions)-1]
	}
	normText := func(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }
	before := map[string]RevisionIntent{}
	var lastIntents []RevisionIntent
	n := 1
	if last != nil {
		lastIntents = last.Intents
		n = last.N + 1
		for _, i := range last.Intents {
			before[i.Slug] = i
		}
	}
	r := Revision{N: n, At: at, By: next.SubmittedBy, Prose: next.Prose, Intents: []RevisionIntent{}, Added: []string{}, Changed: []string{}, Removed: []string{}}
	now := map[string]bool{}
	for _, i := range next.Intents {
		ri := RevisionIntent{ID: i.ID, Slug: i.Slug, Name: i.Name, Description: i.Description}
		r.Intents = append(r.Intents, ri)
		now[i.Slug] = true
		if b, ok := before[i.Slug]; !ok {
			r.Added = append(r.Added, i.ID)
		} else if normText(b.Description) != normText(i.Description) {
			r.Changed = append(r.Changed, i.ID)
		}
	}
	for _, i := range lastIntents {
		if !now[i.Slug] {
			r.Removed = append(r.Removed, i.ID)
		}
	}
	next.Revisions = append(revisions, r)
	return next
}

// UnapplyProposal takes back the apply of an applied proposal: the features it changed or removed return to what they
// were, those it added go, and the proposal goes back to open for its re-extraction.
func UnapplyProposal(p Proposal, features []Feature) (Proposal, []Feature, []string, []string, error) {
	if p.Status != "applied" {
		return Proposal{}, nil, nil, nil, &ProposalError{[]string{fmt.Sprintf("%s is %s, not applied", p.ID, p.Status)}}
	}
	out := clone(features)
	written, removed := []string{}, []string{}
	drop := func(id string) {
		for k := range out {
			if out[k].ID == id {
				out = append(out[:k], out[k+1:]...)
				return
			}
		}
	}
	if from := p.AppliedFrom; from != nil {
		for _, id := range from.Added {
			drop(id)
			removed = append(removed, id)
		}
		for _, u := range from.Features {
			drop(u.ID)
			out = append(out, clone(u))
			written = append(written, u.ID)
		}
	} else {
		// Applied before apply recorded what it replaced: the descriptions come back from each change's "before".
		for _, c := range p.Features {
			switch c.Change {
			case "add":
				drop(c.Feature)
				removed = append(removed, c.Feature)
			case "modify":
				for k := range out {
					if out[k].ID == c.Feature {
						if c.Before != "" {
							out[k].Description = c.Before
						}
						h := []string{}
						for _, x := range out[k].History {
							if x != p.ID {
								h = append(h, x)
							}
						}
						out[k].History = h
						written = append(written, c.Feature)
					}
				}
			case "remove":
				return Proposal{}, nil, nil, nil, &ProposalError{[]string{fmt.Sprintf("%s removed %s before apply kept what it replaced: restore it from git before amending", p.ID, c.Feature)}}
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	next := clone(p)
	next.Status = "open"
	next.AppliedFrom = nil
	return next, out, written, removed, nil
}

// appliedFromOf is what an apply that wrote and removed these features replaced.
func appliedFromOf(features []Feature, written, removed []string) *AppliedFrom {
	from := &AppliedFrom{Features: []Feature{}, Added: []string{}}
	for _, u := range features {
		if contains(written, u.ID) || contains(removed, u.ID) {
			from.Features = append(from.Features, clone(u))
		}
	}
	for _, id := range written {
		had := false
		for _, u := range features {
			had = had || u.ID == id
		}
		if !had {
			from.Added = append(from.Added, id)
		}
	}
	return from
}
