package lastro

import (
	"regexp"
	"strconv"
	"strings"
)

// A review given in the chat (P-review-from-the-chat): the reviewer's exact phrase, kept beside the action it recorded.
// A phrase counts only when it cites what the action is about, or when it says it approves everything. Nothing here
// proves who wrote the phrase. The words and the rules are the TypeScript SDK's (chat.ts).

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

var (
	chatWord = regexp.MustCompile(`[\p{L}\p{N}]+`)
	// "aprova a 2" cites I-02: only the number right after the verb.
	chatBare   = regexp.MustCompile(`(?i)\b((?:aprov|approv|rejeit|reject)[a-z]* +a +)([0-9]+)\b`)
	chatDigits = regexp.MustCompile(`^[0-9]+$`)
	chatID     = regexp.MustCompile(`^[idtu][0-9]+$`)
	chatRef    = regexp.MustCompile(`(?:^|\.)([IDTU])-?([0-9]+)$`)
	chatThread = regexp.MustCompile(`^T[0-9]+$`)
	// chatLabels are the words that may stand before a number to cite an intent, a decision, a thread or an unexpected change.
	chatLabels = map[string][]string{"I": {"i", "intent", "intents"}, "D": {"d", "decision", "decisão", "decisao"}, "T": {"t", "thread"}, "U": {"u"}}
	chatAll    = []string{"tudo", "todas", "todos", "all", "everything"}
	// A phrase with one of chatLimits is not a plain "approve everything": the reviewer names what they approve.
	chatLimits = []string{"não", "nao", "not", "don", "dont", "nem", "sem", "menos", "exceto", "salvo", "mas", "except", "but", "unless", "without"}
)

func wordsOf(s string) []string { return chatWord.FindAllString(strings.ToLower(s), -1) }

// phraseWords are the words of a reviewer's phrase, where "aprova a 2" cites I-02.
func phraseWords(s string) []string { return wordsOf(chatBare.ReplaceAllString(s, "${1}I-${2}")) }

func oneOf(xs []string, x string) bool {
	for _, y := range xs {
		if x == y {
			return true
		}
	}
	return false
}

func sameNumber(s string, n int) bool {
	k, err := strconv.Atoi(s)
	return err == nil && chatDigits.MatchString(s) && k == n
}

func wordAt(w []string, k int) string {
	if k < 0 || k >= len(w) {
		return ""
	}
	return w[k]
}

// ApprovesEverything reports whether the phrase says, with no reservation and naming no id, that it approves everything.
func ApprovesEverything(phrase string) bool {
	w := phraseWords(phrase)
	approve := func(x string) bool { return strings.HasPrefix(x, "aprov") || strings.HasPrefix(x, "approv") }
	approves, all := false, false
	for k, x := range w {
		if chatID.MatchString(x) || oneOf(chatLimits, x) {
			return false
		}
		for _, l := range chatLabels {
			if oneOf(l, x) && chatDigits.MatchString(wordAt(w, k+1)) {
				return false
			}
		}
		approves = approves || approve(x)
		// "all intents approved", "aprovo tudo", or the plural alone: "intents aprovados".
		all = all || oneOf(chatAll, x) || (x == "intents" && (approve(wordAt(w, k+1)) || approve(wordAt(w, k-1)) || approve(wordAt(w, k-2))))
	}
	return approves && all
}

// CitesItem reports whether the phrase cites this item of the proposal, by its id or by its whole name (two words or more).
func CitesItem(p Proposal, phrase, ref string) bool {
	w := phraseWords(phrase)
	id, name := ref, ""
	for _, c := range p.Features {
		if c.Feature == ref || c.Slug == ref {
			name = c.Name
		}
	}
	for _, d := range p.Decisions {
		if d.ID == ref || d.Slug == ref {
			id, name = d.ID, d.Name
		}
	}
	for _, i := range p.Intents {
		if i.ID == ref || i.ID == p.ID+"."+ref || i.Slug == ref {
			id, name = i.ID, i.Name
		}
	}
	if m := chatRef.FindStringSubmatch(id); m != nil {
		if n, err := strconv.Atoi(m[2]); err == nil {
			letter := strings.ToLower(m[1])
			for k, x := range w {
				if (oneOf(chatLabels[m[1]], x) && sameNumber(wordAt(w, k+1), n)) || (strings.HasPrefix(x, letter) && sameNumber(x[1:], n)) {
					return true
				}
			}
		}
	}
	whole := wordsOf(name)
	for k := 0; len(whole) > 1 && k+len(whole) <= len(w); k++ {
		if strings.Join(w[k:k+len(whole)], " ") == strings.Join(whole, " ") {
			return true
		}
	}
	return false
}

// RecordChatAnswer is the proposal, just reviewed with action, with the phrase that asked for it. targets are the
// action's arguments naming what it reviews (approve: every intent; the others: the first one). A phrase that does not
// cite them is refused.
func RecordChatAnswer(p Proposal, by, action string, targets []string, phrase, at string) (Proposal, error) {
	all := ApprovesEverything(phrase)
	on, uncited := []string{}, []string{}
	if action == "approve-all" {
		for _, i := range p.Intents {
			if i.Status != "rejected" {
				on = append(on, i.ID)
			}
		}
		if !all {
			uncited = append(uncited, "every intent")
		}
	} else {
		for _, t := range targets {
			id := t
			for _, d := range p.Decisions {
				if d.ID == t || d.Slug == t {
					id = d.ID
				}
			}
			for _, i := range p.Intents {
				if i.ID == t || i.ID == p.ID+"."+t || i.Slug == t {
					id = i.ID
				}
			}
			on = append(on, id)
			if !(action == "approve" && all) && !CitesItem(p, phrase, id) {
				uncited = append(uncited, id)
			}
		}
	}
	if len(on) == 0 || len(uncited) > 0 {
		what := strings.Join(uncited, ", ")
		if what == "" {
			what = "anything"
		}
		return p, &ProposalError{Problems: []string{"the phrase does not cite " + what + ": an answer in the chat counts only when it cites the intent or the decision, or says that it approves everything"}}
	}
	p.ChatAnswers = append(append([]ChatAnswer{}, p.ChatAnswers...), ChatAnswer{By: by, Action: action, On: on, Phrase: phrase, At: at})
	return p, nil
}

// carryChatAnswers are the answers a re-extraction keeps: each on the items that kept their review, under their new ids.
func carryChatAnswers(answers []ChatAnswer, moved map[string]string) []ChatAnswer {
	var out []ChatAnswer
	for _, a := range answers {
		on := []string{}
		for _, x := range a.On {
			if chatThread.MatchString(x) {
				on = append(on, x)
			} else if id, ok := moved[x]; ok {
				on = append(on, id)
			}
		}
		if len(on) > 0 {
			a.On = on
			out = append(out, a)
		}
	}
	return out
}
