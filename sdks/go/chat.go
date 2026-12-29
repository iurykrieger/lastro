package lastro

// A review given in the chat (P-review-from-the-chat): the reviewer's exact phrase, kept beside the action it recorded.
// A phrase counts only when it cites what the action is about, or when it says it approves everything. Nothing here
// proves who wrote the phrase.

// PublishedDocument is where the proposal's document was published.
type PublishedDocument struct {
	URL string `json:"url"`
}

// ChatAnswer is one review action a reviewer gave in the chat. Outside the reviewed core.
type ChatAnswer struct {
	By     string   `json:"by"`
	Action string   `json:"action"`
	On     []string `json:"on"`
	Phrase string   `json:"phrase"`
	At     string   `json:"at"`
}

// ApprovesEverything reports whether the phrase says, with no reservation and naming no id, that it approves everything.
func ApprovesEverything(phrase string) bool {
	return rust[bool]("approvesEverything", phrase)
}

// CitesItem reports whether the phrase cites this item of the proposal, by its id or by its whole name (two words or more).
func CitesItem(p Proposal, phrase, ref string) bool {
	return rust[bool]("citesItem", p, phrase, ref)
}

// RecordChatAnswer is the proposal, just reviewed with action, with the phrase that asked for it. targets are the
// action's arguments naming what it reviews (approve: every intent; the others: the first one). A phrase that does not
// cite them is refused.
func RecordChatAnswer(p Proposal, by, action string, targets []string, phrase, at string) (Proposal, error) {
	return call[Proposal]("recordChatAnswer", p, obj{{"by", by}, {"action", action}, {"targets", targets}, {"phrase", phrase}, {"at", at}})
}
