package lastro_test

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// P-025: intent kinds. The TS and Go SDKs must keep the same kinds, refuse the same answers, bind the same hash,
// ask for the same demonstrations with the same guides, and refuse the same incomplete answers.
const kindsScript = `
import * as L from "./dist/src/index.js";
const [out, prose, cases] = process.argv.slice(1).map((x, i) => (i === 1 ? x : JSON.parse(x)));
const guides = { "docs/demonstrations/screenshot.md": "Start the app." };
const demo = (intent, kind, status) => ({ intent, feature: "f-001", kind, title: "t", status, captions: { before: "b", after: "a" }, before: [], after: status === "built" ? [".lastro/demonstrations/shipping-fee/a.png"] : [], rows: [], tools: [], steps: status === "failed" ? [{ step: "start", ok: false, missing: "a browser" }] : [] });
const results = cases.map((kinds) => {
  const answer = structuredClone(out);
  answer.decisions = [];
  answer.intents.forEach((i, n) => { if (kinds[n] !== null) i.kinds = kinds[n]; });
  try {
    const p = L.proposalFromExtraction({ slug: "shipping-fee", prose, submittedBy: "ana", features: [], policy: L.DEFAULT_POLICY }, answer);
    const approved = L.approveProposal(L.reviewProposal(p, "ana").approveAll().done(), []);
    const targets = L.demonstrateTargets(approved, { proposal: "shipping-fee", demonstrations: [] });
    const g = L.demonstrationGuides(targets, "docs/demonstrations", (f) => guides[f]);
    let refused = "";
    try { L.checkDemonstrations(approved, targets, { demonstrations: targets.map((t) => demo(t.intent, "flowchart", "built")), tools: [] }); } catch (e) { refused = e.message; }
    const all = targets.flatMap((t) => (t.required ?? ["flowchart"]).map((k) => demo(t.intent, k, "built")));
    const global = L.demonstrateTargets(approved, { proposal: "shipping-fee", demonstrations: all }).filter((t) => t.intent === "").length;
    return { kinds: approved.intents.map((i) => i.kinds ?? null), hash: approved.hash, prompt: L.demonstrateUserPrompt(approved, targets, { tools: [] }, "setup", g), refused, global };
  } catch (e) {
    return { problems: e.problems ?? [e.message] };
  }
});
process.stdout.write(JSON.stringify(results));
`

func TestIntentKindsMatchTS(t *testing.T) {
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
	cases := [][][]string{
		{},
		{{"logic", "ui"}, {"logic"}, {"tests", "command"}},
		{{"ui"}},
		{{"screen"}},
		{{}},
		{{"data", "flow", "lifecycle", "integration", "api"}},
	}
	list := make([][]any, len(cases))
	for k, c := range cases {
		for n := 0; n < len(out.Intents); n++ {
			if n < len(c) {
				list[k] = append(list[k], c[n])
			} else {
				list[k] = append(list[k], nil)
			}
		}
	}
	cmd := exec.Command("node", "--input-type=module", "-e", kindsScript, string(raw), string(prose), string(must(json.Marshal(list))))
	cmd.Dir = dir
	cmd.Stderr = os.Stderr
	b, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var ts []json.RawMessage
	if err := json.Unmarshal(b, &ts); err != nil {
		t.Fatal(err)
	}
	guides := map[string]string{"docs/demonstrations/screenshot.md": "Start the app."}
	demo := func(intent, kind, status string) lastro.Demonstration {
		d := lastro.Demonstration{Intent: intent, Feature: "f-001", Kind: kind, Title: "t", Status: status, Captions: &lastro.DemonstrationCaptions{Before: "b", After: "a"}, Before: []string{}, After: []string{}, Rows: []lastro.DemonstrationExampleRow{}, Tools: []string{}, Steps: []lastro.DemonstrationStep{}}
		if status == "built" {
			d.After = []string{".lastro/demonstrations/shipping-fee/a.png"}
		}
		return d
	}
	for k, c := range cases {
		answer := out
		answer.Intents = append(answer.Intents[:0:0], out.Intents...)
		answer.Decisions = answer.Decisions[:0:0]
		for n, ks := range c {
			answer.Intents[n].Kinds = append([]string{}, ks...)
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
			kinds := []any{}
			for _, i := range p.Intents {
				if i.Kinds == nil {
					kinds = append(kinds, nil)
				} else {
					kinds = append(kinds, i.Kinds)
				}
			}
			set := lastro.DemonstrationSet{Proposal: "shipping-fee", Demonstrations: []lastro.Demonstration{}}
			targets := lastro.DemonstrateTargets(p, set, nil)
			g := lastro.DemonstrationGuides(targets, "docs/demonstrations", func(f string) (string, bool) { s, ok := guides[f]; return s, ok })
			refused := ""
			flow := []lastro.Demonstration{}
			all := []lastro.Demonstration{}
			for _, t := range targets {
				flow = append(flow, demo(t.Intent, "flowchart", "built"))
				req := t.Required
				if len(req) == 0 {
					req = []string{"flowchart"}
				}
				for _, r := range req {
					all = append(all, demo(t.Intent, r, "built"))
				}
			}
			if _, err := lastro.CheckDemonstrations(p, targets, lastro.DemonstrateOut{Demonstrations: flow, Tools: []lastro.DemonstrationTool{}}); err != nil {
				refused = err.Error()
			}
			global := 0
			for _, t := range lastro.DemonstrateTargets(p, lastro.DemonstrationSet{Proposal: "shipping-fee", Demonstrations: all}, nil) {
				if t.Intent == "" {
					global++
				}
			}
			got = map[string]any{"kinds": kinds, "hash": p.Hash, "prompt": lastro.DemonstrateUserPrompt(p, targets, lastro.DemonstrationSetup{Tools: []lastro.DemonstrationTool{}}, "setup", g), "refused": refused, "global": global}
		}
		var gv, wv any
		_ = json.Unmarshal(must(json.Marshal(got)), &gv)
		_ = json.Unmarshal(ts[k], &wv)
		if !reflect.DeepEqual(gv, wv) {
			t.Fatalf("case %d:\nGo %s\nTS %s", k, must(json.Marshal(got)), ts[k])
		}
	}
	// What the cases above must show, beyond the two SDKs agreeing.
	for k, want := range map[int]string{
		1: "shipping-fee.I1: no screenshot demonstration, which its kinds require", // the refusal of an incomplete answer
		3: `unknown kind \"screen\"`,                                               // an extraction with a kind outside the list
		4: "an intent has at least one kind",                                       // an empty list of kinds
	} {
		if !strings.Contains(string(ts[k]), want) {
			t.Fatalf("case %d does not say %q: %s", k, want, ts[k])
		}
	}
	if !strings.Contains(string(ts[1]), `\"missing\": true`) { // a required guide the repository lacks
		t.Fatalf("case 1 marks no guide missing: %s", ts[1])
	}
	if got := lastro.RequiredDemonstrations([]string{"tests", "logic", "ui", "command"}); !reflect.DeepEqual(got, []string{"screenshot", "examples", "terminal"}) {
		t.Fatalf("required demonstrations: %v", got)
	}
	if !strings.Contains(must(lastro.Instructions("propose")).System, "- kinds: what the intent changes, from this fixed list") || !strings.Contains(string(must(lastro.Instructions("propose")).Schema), `"kinds":{"type":"array","minItems":1`) {
		t.Fatal("the propose prompt and schema were not generated from the TS SDK: run go generate ./...")
	}
}
