package lastro

import (
	"fmt"
	"strings"
)

// Intent artifact: creation, human review and approval.
//
// Extraction is non-deterministic. Review is where a human catches "the AI
// misunderstood". Approve pins the reviewed artifact with a content hash;
// everything downstream is deterministic and bound to that hash.

// IntentDraft is an intent as an extractor proposes it.
type IntentDraft struct {
	Statement         string `json:"statement"`
	Kind              string `json:"kind"`
	Provability       string `json:"provability"`
	BeyondProofReason string `json:"beyondProofReason,omitempty"`
	// Quote is the verbatim excerpt from the prose this intent comes from.
	Quote string `json:"quote"`
}

// DecisionDraft is a decision as an extractor proposes it.
type DecisionDraft struct {
	IntentIDs   []string         `json:"intentIds"`
	Question    string           `json:"question"`
	Options     []DecisionOption `json:"options"`
	Recommended int              `json:"recommended"`
}

// ArtifactError lists the problems that make an artifact invalid or block approval.
type ArtifactError struct{ Problems []string }

func (e *ArtifactError) Error() string {
	return "Invalid intent artifact:\n - " + strings.Join(e.Problems, "\n - ")
}

// CreateArtifact builds an artifact from extractor output. Quotes are anchored to the prose (intent map).
func CreateArtifact(prose string, drafts []IntentDraft, decisions []DecisionDraft, notPromised []string) (IntentArtifact, error) {
	return call[IntentArtifact]("createArtifact", prose, nonNil(drafts), nonNil(decisions), nonNil(notPromised))
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

// Review is one person's review of an artifact. Chain Approve/Amend/Reject/Answer, then Done.
// The first error (unknown intent, option out of range...) is kept and returned by Done.
type Review struct {
	a        IntentArtifact
	reviewer string
	err      error
}

// NewReview starts a review. reviewer names who is reviewing; it is required when the policy asks for several approvals.
func NewReview(a IntentArtifact, reviewer string) *Review {
	_, err := call[any]("openReview", a)
	return &Review{a: a, reviewer: reviewer, err: err}
}

func (r *Review) fail(format string, args ...any) *Review {
	if r.err == nil {
		r.err = fmt.Errorf(format, args...)
	}
	return r
}

func (r *Review) intent(id string) *Intent {
	for i := range r.a.Intents {
		if r.a.Intents[i].ID == id {
			return &r.a.Intents[i]
		}
	}
	r.fail("unknown intent %s", id)
	return nil
}

// Approve approves intents. An amended intent stays amended (amended intents count as approved).
func (r *Review) Approve(ids ...string) *Review {
	return r.act(obj{{"type", "approve"}, {"intents", ids}})
}

// ApproveAll approves every intent this reviewer has not signed yet (rejected ones stay rejected).
func (r *Review) ApproveAll() *Review {
	return r.act(obj{{"type", "approve-all"}})
}

// Reject marks an intent the AI got wrong: it must not be built at all.
func (r *Review) Reject(id, note string) *Review {
	return r.act(obj{{"type", "reject"}, {"intent", id}, {"note", note}})
}

// IntentPatch changes an intent's classification while amending it. Empty fields are kept.
type IntentPatch struct {
	Kind              string `json:"kind,omitempty"`
	Provability       string `json:"provability,omitempty"`
	BeyondProofReason string `json:"beyondProofReason,omitempty"`
}

// Amend rewrites a statement the AI got partially wrong. Amended intents count as approved,
// and everyone else must approve the new wording.
func (r *Review) Amend(id, statement string) *Review {
	return r.AmendWith(id, statement, IntentPatch{}, "")
}

// AmendWith is Amend with a classification patch and a note.
func (r *Review) AmendWith(id, statement string, patch IntentPatch, note string) *Review {
	if note == "" {
		note = "amended by reviewer"
	}
	return r.act(obj{{"type", "amend"}, {"intent", id}, {"statement", statement}, {"patch", patch}, {"note", note}})
}

// Add adds an intent the extractor missed (the "unstated" requirement made explicit).
func (r *Review) Add(d IntentDraft) *Review {
	return r.act(obj{{"type", "add"}, {"draft", d}})
}

// Answer picks an option of a decision. A decision raised after extraction (a contradiction in
// the spec) changes what is promised: its answer becomes an intent the team approves like any other.
func (r *Review) Answer(decisionID string, option int) *Review {
	return r.act(obj{{"type", "answer"}, {"decision", decisionID}, {"option", option}})
}

// NotPromised records things the change explicitly does not promise.
func (r *Review) NotPromised(items ...string) *Review {
	return r.act(obj{{"type", "not-promised"}, {"items", items}})
}

// Done returns the reviewed artifact, or the first error the review hit.
func (r *Review) Done() (IntentArtifact, error) {
	return r.a, r.err
}

// RequiredApprovals is the artifact's policy, at least 1.
func RequiredApprovals(a IntentArtifact) int {
	return rust[int]("requiredApprovals", a)
}

// ApprovalCount is the approvals an intent has collected (a legacy approval without names counts as one).
func ApprovalCount(it Intent) int {
	return rust[int]("approvalCount", it)
}

// PendingReview lists what blocks approval: intents without enough approvals and unanswered decisions.
func PendingReview(a IntentArtifact) []string {
	return rust[[]string]("pendingReview", a)
}

// Approve pins a fully reviewed artifact with its canonical hash.
func Approve(a IntentArtifact) (IntentArtifact, error) {
	return call[IntentArtifact]("approve", a)
}

// Reopen returns a reopened copy, ready for another review.
func Reopen(a IntentArtifact) IntentArtifact {
	return rust[IntentArtifact]("reopen", a)
}

// IsApproved re-computes the hash: true when the artifact was not modified after Approve.
func IsApproved(a IntentArtifact) bool {
	return rust[bool]("isApproved", a)
}

// ApprovedIntents are the intents with enough approvals for the policy.
func ApprovedIntents(a IntentArtifact) []Intent {
	return rust[[]Intent]("approvedIntents", a)
}

// RaiseDecisions sends spec problems back to the team: contradictions become unanswered
// decision cards on a reopened copy, so the artifact cannot be approved until someone answers them.
func RaiseDecisions(a IntentArtifact, cards []DecisionCard) IntentArtifact {
	return rust[IntentArtifact]("raiseDecisions", a, nonNil(cards))
}

// CarryReview carries a previous review over to a fresh extraction of edited prose. An intent
// whose statement matches one already approved or rejected keeps that verdict; an amendment is
// reapplied when the AI repeats its old reading of the same quote; decisions with the same
// question keep their answer. Everything else stays proposed.
func CarryReview(previous, next IntentArtifact) IntentArtifact {
	return rust[IntentArtifact]("carryReview", previous, next)
}
