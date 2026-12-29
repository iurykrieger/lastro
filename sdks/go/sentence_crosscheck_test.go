package lastro_test

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// P-024, D5: each intent records its feature's sentence before and after, verbatim. The TS and Go SDKs must keep
// the same sentence, refuse the same answers with the same problems, and bind the same hash.
const sentenceScript = `
import { readFileSync } from "node:fs";
import * as L from "./dist/src/index.js";
const [out, prose, cases] = process.argv.slice(1).map((x, i) => (i === 1 ? x : JSON.parse(x)));
const results = cases.map((sentences) => {
  const answer = structuredClone(out);
  answer.intents.forEach((i, n) => Object.assign(i, sentences[n] ?? {}));
  try {
    const p = L.proposalFromExtraction({ slug: "shipping-fee", prose, submittedBy: "ana", features: [], policy: L.DEFAULT_POLICY }, answer);
    const approved = L.approveProposal(L.reviewProposal(p, "ana").approveAll().done(), []);
    return { sentences: approved.intents.map((i) => i.sentence ?? null), hash: approved.hash };
  } catch (e) {
    return { problems: e.problems ?? [e.message] };
  }
});
process.stdout.write(JSON.stringify(results));
`

func TestIntentSentencesMatchTS(t *testing.T) {
	dir := sdkDir(t)
	shipping := filepath.Join("..", "..", "apps", "docs", "examples", "shipping")
	raw, err := os.ReadFile(filepath.Join(shipping, "answers", "propose.json"))
	if err != nil {
		t.Fatal(err)
	}
	prose, _ := os.ReadFile(filepath.Join(shipping, "prose.md"))
	var out lastro.ProposeOut
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatal(err)
	}
	after := out.Features[0].After
	first := after[:len(after)/2]
	cases := []map[int]map[string]string{
		{},
		{0: {"sentenceBefore": "", "sentenceAfter": first}, 1: {"sentenceBefore": "", "sentenceAfter": after}},
		{0: {"sentenceAfter": first}},
		{0: {"sentenceBefore": "Members pay double.", "sentenceAfter": first}},
		{0: {"sentenceBefore": "", "sentenceAfter": "Gold ships free."}, 2: {"sentenceBefore": "", "sentenceAfter": ""}},
		{1: {"sentenceBefore": "", "sentenceAfter": `A "quoted" fee — of 15.`}},
	}
	ts := func() []json.RawMessage {
		list := make([][]map[string]string, len(cases))
		for k, c := range cases {
			for n := 0; n < len(out.Intents); n++ {
				list[k] = append(list[k], c[n])
			}
		}
		cmd := exec.Command("node", "--input-type=module", "-e", sentenceScript, string(raw), string(prose), string(must(json.Marshal(list))))
		cmd.Dir = dir
		cmd.Stderr = os.Stderr
		b, err := cmd.Output()
		if err != nil {
			t.Fatal(err)
		}
		var res []json.RawMessage
		if err := json.Unmarshal(b, &res); err != nil {
			t.Fatal(err)
		}
		return res
	}()
	for k, c := range cases {
		answer := out
		answer.Intents = append(answer.Intents[:0:0], out.Intents...)
		for n, s := range c {
			if b, ok := s["sentenceBefore"]; ok {
				answer.Intents[n].SentenceBefore = &b
			}
			if a, ok := s["sentenceAfter"]; ok {
				answer.Intents[n].SentenceAfter = &a
			}
		}
		var got any
		p, err := lastro.ProposalFromExtraction(lastro.ProposeInput{Slug: "shipping-fee", Prose: string(prose), SubmittedBy: "ana", Policy: lastro.DefaultPolicy}, answer)
		if err == nil {
			p, err = lastro.ReviewProposal(p, "ana").ApproveAll().Done()
		}
		if err == nil {
			p, err = lastro.ApproveProposal(p, nil)
		}
		var pe *lastro.ProposalError
		switch {
		case errors.As(err, &pe):
			got = map[string]any{"problems": pe.Problems}
		case err != nil:
			t.Fatal(err)
		default:
			sentences := []any{}
			for _, i := range p.Intents {
				if i.Sentence == nil {
					sentences = append(sentences, nil)
				} else {
					sentences = append(sentences, i.Sentence)
				}
			}
			got = map[string]any{"sentences": sentences, "hash": p.Hash}
		}
		var g, w any
		_ = json.Unmarshal(must(json.Marshal(got)), &g)
		_ = json.Unmarshal(ts[k], &w)
		if !reflect.DeepEqual(g, w) {
			t.Fatalf("case %d:\nGo %s\nTS %s", k, must(json.Marshal(got)), ts[k])
		}
	}
}
