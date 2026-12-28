package lastro

import (
	"regexp"
	"strconv"
	"strings"
)

// The summary of a proposal: the problem it solves, what changed (its intents, each with the proofs that hold it) and
// whether it was proved. A port of the TS SDK's summary.ts: test/summary.fixture.json holds the same text for both.

// SummaryProof is one proof of the summary. Mark is proved (every case), sampled (examples or samples), beyond, failed
// or not-run.
type SummaryProof struct {
	ID             string               `json:"id"`
	Name           string               `json:"name"`
	Mark           string               `json:"mark"`
	Counterexample *ProofCounterexample `json:"counterexample,omitempty"`
	// Reason is why it failed (when it has no counterexample), did not run, or was waived.
	Reason   string `json:"reason,omitempty"`
	WaivedBy string `json:"waivedBy,omitempty"`
}

// SummaryBeyond says why an intent has no proof, and who signed it off.
type SummaryBeyond struct {
	Reason   string   `json:"reason"`
	SignedBy []string `json:"signedBy"`
}

// SummaryIntent is an intent with its proofs.
type SummaryIntent struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Mark is the worst of its proofs' marks; empty before the first proof run.
	Mark   string         `json:"mark,omitempty"`
	Proofs []SummaryProof `json:"proofs"`
	// Shown is what a list shows: the first three proofs, and every one that is not proved. More counts the rest.
	Shown  []SummaryProof `json:"shown"`
	More   int            `json:"more"`
	Beyond *SummaryBeyond `json:"beyond,omitempty"`
}

// ProposalSummary is what the summary says, as data.
type ProposalSummary struct {
	Name    string `json:"name"`
	Problem string `json:"problem,omitempty"`
	// Ran says whether the proofs ran at least once.
	Ran bool `json:"ran"`
	// Status is proved, partial, failed or unproved.
	Status string `json:"status"`
	// Intents leaves out the rejected ones.
	Intents []SummaryIntent `json:"intents"`
	// Regressions are other changes' proofs that broke, did not run here or were waived.
	Regressions []SummaryProof `json:"regressions"`
	// EnginesDisagree: the two provers gave different verdicts, so nothing counts as proved.
	EnginesDisagree bool `json:"enginesDisagree,omitempty"`
}

const (
	summaryShown   = 3   // proofs of an intent a list shows before "and n more"
	summaryLongest = 160 // the longest note or counterexample value the text carries, in characters
)

// From worst to best.
var summaryWorst = []string{"failed", "not-run", "sampled", "beyond", "proved"}

func summaryMark(o *ProofOutcome) string {
	switch {
	case o == nil || o.Verdict == "not-run":
		return "not-run"
	case o.Verdict == "proved":
		return "proved"
	case o.Verdict == "evidenced":
		return "sampled"
	}
	return "failed"
}

func summaryProof(id, name string, o *ProofOutcome, p Proposal) SummaryProof {
	x := SummaryProof{ID: id, Name: name, Mark: summaryMark(o)}
	switch x.Mark {
	case "failed":
		x.Counterexample = o.Counterexample
		if x.Counterexample == nil {
			x.Reason = o.Note
		}
	case "not-run":
		if o != nil {
			x.Reason = o.Note
		}
		for _, w := range p.Waivers {
			if w.Proof == id {
				x.Reason, x.WaivedBy = w.Reason, w.By
				break
			}
		}
	}
	return x
}

func summaryStatus(marks []string, others []SummaryProof, p Proposal) string {
	if p.LastRun == nil {
		return "unproved"
	}
	count := map[string]int{}
	for _, m := range marks {
		count[m]++
	}
	broken := count["failed"] > 0 || p.LastRun.EnginesAgree != nil && !*p.LastRun.EnginesAgree
	for _, x := range others {
		broken = broken || x.Mark == "failed"
	}
	switch {
	case broken:
		return "failed"
	case len(marks) > 0 && count["proved"] == len(marks) && len(others) == 0:
		return "proved"
	case count["proved"] == 0 && count["sampled"] == 0:
		return "unproved"
	}
	return "partial"
}

// SummarizeProposal is the summary as data. features gives other changes' proofs their names.
func SummarizeProposal(p Proposal, features []Feature) ProposalSummary {
	s := ProposalSummary{Name: p.Name, Ran: p.LastRun != nil, Intents: []SummaryIntent{}, Regressions: []SummaryProof{}}
	if p.Problem != nil {
		s.Problem = p.Problem.Text
	}
	outcomes := map[string]*ProofOutcome{}
	if p.LastRun != nil {
		for k := range p.LastRun.Outcomes {
			outcomes[p.LastRun.Outcomes[k].Proof] = &p.LastRun.Outcomes[k]
		}
		s.EnginesDisagree = p.LastRun.EnginesAgree != nil && !*p.LastRun.EnginesAgree
	}
	marks := []string{}
	for _, it := range p.Intents {
		if it.Status == "rejected" {
			continue
		}
		out := SummaryIntent{ID: it.ID, Name: it.Name, Proofs: []SummaryProof{}, Shown: []SummaryProof{}}
		if p.LastRun == nil {
			s.Intents = append(s.Intents, out)
			continue
		}
		for _, x := range p.Proofs {
			if x.Intent == it.ID {
				out.Proofs = append(out.Proofs, summaryProof(x.ID, x.Name, outcomes[x.ID], p))
			}
		}
		if len(out.Proofs) == 0 {
			b := SummaryBeyond{Reason: it.BeyondProofReason, SignedBy: []string{}}
			if b.Reason == "" {
				b.Reason = "no-proof"
				if it.Provability == "beyond-proof" {
					b.Reason = "unstated"
				}
			}
			for _, g := range p.Signoffs {
				if g.Intent == it.ID && g.Verdict == "signed-off" {
					b.SignedBy = append(b.SignedBy, g.By)
				}
			}
			out.Mark, out.Beyond = "beyond", &b
			marks = append(marks, "beyond")
			s.Intents = append(s.Intents, out)
			continue
		}
		worst := len(summaryWorst) - 1
		for k, x := range out.Proofs {
			marks = append(marks, x.Mark)
			if k < summaryShown || x.Mark != "proved" {
				out.Shown = append(out.Shown, x)
			}
			for w := 0; w < worst; w++ {
				if summaryWorst[w] == x.Mark {
					worst = w
				}
			}
		}
		out.Mark, out.More = summaryWorst[worst], len(out.Proofs)-len(out.Shown)
		s.Intents = append(s.Intents, out)
	}
	names := map[string]string{}
	for _, f := range features {
		for _, x := range f.Proofs {
			names[x.ID] = x.Name
		}
	}
	if p.LastRun != nil {
		for k := range p.LastRun.Outcomes {
			o := &p.LastRun.Outcomes[k]
			if o.Role != "regression" || o.Passed {
				continue
			}
			name, ok := names[o.Proof]
			if !ok {
				name = o.Proof
			}
			s.Regressions = append(s.Regressions, summaryProof(o.Proof, name, o, p))
		}
	}
	s.Status = summaryStatus(marks, s.Regressions, p)
	return s
}

var summaryMarks = map[string]string{"proved": "✅", "sampled": "🟡", "beyond": "⚪", "failed": "❌", "not-run": "⏳"}

type summaryTexts struct {
	problem, changed, changes, others, more, waived, signedOff, enginesDisagree string
	status, beyond                                                              map[string]string
}

// The summary's fixed texts in the shipped languages, as the TS SDK's SUMMARY_TEXTS.
var summaryTable = map[string]summaryTexts{
	"en-US": {
		problem: "Problem", changed: "What changed", changes: "What changes", others: "Other changes' proofs", more: "and {n} more",
		waived: "waived by {who}", signedOff: "signed off by {who}", enginesDisagree: "The two provers disagree",
		status: map[string]string{"proved": "✅ Proved", "partial": "🟡 Partly proved", "failed": "❌ Failed", "unproved": "⏳ Not proved"},
		beyond: map[string]string{
			"external-code":      "cannot be proved: it depends on external code",
			"world-facts":        "cannot be proved: it depends on facts outside the program",
			"termination-timing": "cannot be proved: it is about termination or timing",
			"human-judgment":     "cannot be proved: it needs a person's judgment",
			"unstated":           "cannot be proved",
			"no-proof":           "has no proof yet",
		},
	},
	"pt-BR": {
		problem: "Problema", changed: "O que mudou", changes: "O que muda", others: "Provas de outras mudanças", more: "e mais {n}",
		waived: "dispensada por {who}", signedOff: "aceito por {who}", enginesDisagree: "Os dois provadores discordam",
		status: map[string]string{"proved": "✅ Provado", "partial": "🟡 Provado em parte", "failed": "❌ Falhou", "unproved": "⏳ Não provado"},
		beyond: map[string]string{
			"external-code":      "não dá para provar: depende de código externo",
			"world-facts":        "não dá para provar: depende de fatos fora do programa",
			"termination-timing": "não dá para provar: trata de término ou de tempo",
			"human-judgment":     "não dá para provar: depende do julgamento de uma pessoa",
			"unstated":           "não dá para provar",
			"no-proof":           "ainda não tem prova",
		},
	},
}

var summarySpaces = regexp.MustCompile(`[ \t\r\n]+`)

// summaryLine is one line of Markdown: spaces joined, and * and < escaped outside code spans.
func summaryLine(s string) string {
	text := strings.Trim(summarySpaces.ReplaceAllString(s, " "), " ")
	var out strings.Builder
	code := false
	for k := 0; k < len(text); k++ {
		ch := text[k]
		if ch == '`' && (code || strings.IndexByte(text[k+1:], '`') >= 0) {
			code = !code
		}
		if !code && (ch == '*' || ch == '<') {
			out.WriteByte('\\')
		}
		out.WriteByte(ch)
	}
	return out.String()
}

func summaryCut(s string) string {
	if r := []rune(s); len(r) > summaryLongest {
		return string(r[:summaryLongest]) + "…"
	}
	return s
}

// summaryCode is a code span that holds any text: its fence is longer than every run of backticks inside.
func summaryCode(s string) string {
	longest, run := 0, 0
	for _, r := range s {
		if r != '`' {
			run = 0
			continue
		}
		run++
		longest = max(longest, run)
	}
	if longest == 0 {
		return "`" + s + "`"
	}
	fence := strings.Repeat("`", longest+1)
	return fence + " " + s + " " + fence
}

func summaryProofLine(x SummaryProof, t summaryTexts) string {
	parts := []string{summaryLine(x.Name)}
	if c := x.Counterexample; c != nil {
		parts = append(parts, summaryCode(summaryCut(Stringify(c.Input)))+" → "+summaryCode(summaryCut(Stringify(c.Output))))
	}
	if x.WaivedBy != "" {
		parts = append(parts, strings.Replace(t.waived, "{who}", summaryLine(x.WaivedBy), 1))
	}
	if x.Reason != "" {
		parts = append(parts, summaryLine(summaryCut(x.Reason)))
	}
	return "- " + summaryMarks[x.Mark] + " " + strings.Join(parts, ": ")
}

// RenderProposalSummary is the summary as Markdown, in the project's language (en-US for a language Lastro does not ship).
func RenderProposalSummary(p Proposal, features []Feature, language string) string {
	s := SummarizeProposal(p, features)
	t := summaryTable[ResolveLanguage(language).Texts]
	L := []string{"# " + summaryLine(s.Name), t.status[s.Status], ""}
	if s.Problem != "" {
		L = append(L, "## "+t.problem, summaryLine(s.Problem), "")
	}
	if s.Ran {
		L = append(L, "## "+t.changed)
	} else {
		L = append(L, "## "+t.changes)
	}
	for _, i := range s.Intents {
		L = append(L, "**"+summaryLine(i.Name)+"**")
		if b := i.Beyond; b != nil {
			text := t.beyond[b.Reason]
			if len(b.SignedBy) > 0 {
				by := []string{}
				for _, x := range b.SignedBy {
					by = append(by, summaryLine(x))
				}
				text += "; " + strings.Replace(t.signedOff, "{who}", strings.Join(by, ", "), 1)
			}
			L = append(L, "- "+summaryMarks["beyond"]+" "+text)
		}
		for _, x := range i.Shown {
			L = append(L, summaryProofLine(x, t))
		}
		if i.More > 0 {
			L = append(L, "- "+strings.Replace(t.more, "{n}", strconv.Itoa(i.More), 1))
		}
		L = append(L, "")
	}
	if len(s.Regressions) > 0 {
		L = append(L, "**"+t.others+"**")
		for _, x := range s.Regressions {
			L = append(L, summaryProofLine(x, t))
		}
		L = append(L, "")
	}
	if s.EnginesDisagree {
		L = append(L, summaryMarks["failed"]+" "+t.enginesDisagree, "")
	}
	return strings.Join(L, "\n")
}
