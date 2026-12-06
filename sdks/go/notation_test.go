package lastro_test

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// The readable notation (P-010) must be byte for byte the TS SDK's renderProof: every proof in
// this repository's feature folders, plus labeled and quoted cases, and the quotes prompt.
const tsNotation = `
import * as L from "./dist/src/index.js";
import { readFileSync, readdirSync } from "node:fs";
const dir = "../../.lastro";
const cfg = JSON.parse(readFileSync(dir + "/config.json", "utf8"));
const proofs = readdirSync(dir + "/features").flatMap((d) => { const p = dir + "/features/" + d + "/proofs"; let fs = []; try { fs = readdirSync(p); } catch {} return fs.filter((f) => f.endsWith(".json")).map((f) => ({ ...JSON.parse(readFileSync(p + "/" + f, "utf8")), feature: JSON.parse(readFileSync(dir + "/features/" + d + "/feature.json", "utf8")).id })); });
const labeled = { name: "shipping", inputs: { subtotal: { type: "int", min: 0, max: 200, label: "order \"subtotal\"" }, member: { type: "bool" }, tier: { type: "enum", values: ["gold", "basic"] } }, outputs: { fee: { type: "int", min: 0, max: 50, label: "fee" } } };
const extra = [
  { id: "X-1", model: "shipping", subject: "s", feature: "F-1", check: { kind: "clause", requires: { op: "and", args: [{ op: "not", args: [{ var: "in.member" }] }, { op: "lt", args: [{ var: "in.subtotal" }, { const: 100.5 }] }] }, ensures: { op: "eq", args: [{ var: "out.fee" }, { op: "sub", args: [{ op: "sub", args: [{ var: "in.subtotal" }, { const: 1 }] }, { op: "mul", args: [{ const: 2 }, { op: "add", args: [{ const: 1 }, { const: 2 }] }] }] }] }, assumptions: [] }, because: ["not  a member", "under 100", "the fee is computed"] },
  { id: "X-2", model: "shipping", subject: "s", feature: "F-1", check: { kind: "scenario", input: { tier: "gold", subtotal: 120, member: false }, expect: { op: "in", args: [{ var: "in.tier" }, { const: "gold" }, { const: "basic" }] } }, because: ["gold ships"] },
  { id: "X-3", model: "shipping", subject: "s", feature: "F-1", check: { kind: "clause", requires: { op: "and", args: [{ op: "or", args: [{ var: "in.member" }, { op: "ge", args: [{ var: "in.subtotal" }, { const: 100 }] }] }, { op: "implies", args: [{ var: "in.member" }, { op: "lt", args: [{ var: "in.subtotal" }, { const: 5 }] }] }] }, ensures: { op: "and", args: [{ op: "ge", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "eq", args: [{ var: "out.fee" }, { op: "ite", args: [{ var: "in.member" }, { const: 0 }, { const: 15 }] }] }] }, assumptions: [] } },
  { id: "X-4", model: "shipping", subject: "s", feature: "F-1", check: { kind: "machine", clause: "step", requires: { op: "eq", args: [{ var: "in.event" }, { const: "pay" }] }, ensures: { op: "and", args: [{ op: "ge", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "or", args: [{ var: "in.member" }, { var: "out.paid" }] }] } }, because: ["paying", "never negative", "members or paid"] },
  { id: "X-5", model: "shipping", subject: "s", feature: "F-1", check: { kind: "driven", surface: { kind: "screen", locator: "/cart \"main\"" }, steps: [{ input: { click: "pay", qty: 2 }, expect: { total: 2.5, banner: null, items: [1, "a"] } }, { input: {}, expect: { done: true } }], tolerance: 0.25 }, because: ["pays", "done"] },
  { id: "X-6", model: "shipping", subject: "s", feature: "F-1", check: { kind: "property", surface: { kind: "api", locator: "POST /cart" }, actions: [{ type: "add", qty: 1 }, { b: 2, a: { z: 1, y: [true] } }], invariant: { op: "and", args: [{ op: "ge", args: [{ var: "out.fee" }, { const: 0 }] }, { op: "le", args: [{ var: "out.fee" }, { const: 50 }] }] } } },
];
const out = { proofs: [], quotes: "" };
for (const p of proofs) out.proofs.push({ proof: p, rendered: L.renderProof(p, cfg.models[p.model]) });
for (const p of extra) out.proofs.push({ proof: p, rendered: L.renderProof(p, labeled), labeled: true });
const uc = [{ id: "F-1", slug: "x", name: "x", description: "Gold members never pay.", proofs: extra.map((p) => ({ ...p, because: undefined, name: "", slug: "x", description: "", status: "passed" })), history: [] }];
out.quotes = L.quoteProofsUserPrompt(L.quoteTargets(uc, []), { shipping: labeled });
out.labeled = labeled;
process.stdout.write(JSON.stringify(out));
`

func TestNotationMatchesTS(t *testing.T) {
	cmd := exec.Command("node", "--input-type=module", "-e", tsNotation)
	cmd.Dir = sdkDir(t)
	cmd.Stderr = os.Stderr
	raw, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var ts struct {
		Proofs []struct {
			Proof    lastro.ProofEntry    `json:"proof"`
			Rendered lastro.RenderedProof `json:"rendered"`
			Labeled  bool                 `json:"labeled"`
		} `json:"proofs"`
		Quotes  string       `json:"quotes"`
		Labeled lastro.Model `json:"labeled"`
	}
	if err := json.Unmarshal(raw, &ts); err != nil {
		t.Fatal(err)
	}
	var cfg struct {
		Models map[string]lastro.Model `json:"models"`
	}
	b, err := os.ReadFile(filepath.Join("..", "..", ".lastro", "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(b, &cfg); err != nil {
		t.Fatal(err)
	}
	if len(ts.Proofs) < 10 {
		t.Fatalf("expected the repository's proofs, got %d", len(ts.Proofs))
	}
	for _, x := range ts.Proofs {
		var m *lastro.Model
		if x.Labeled {
			m = &ts.Labeled
		} else if mm, ok := cfg.Models[x.Proof.Model]; ok {
			m = &mm
		}
		got := x.Proof.Render(m)
		if got.Text != x.Rendered.Text {
			t.Fatalf("%s renders differently.\nGo:\n%s\nTS:\n%s", x.Proof.ID, got.Text, x.Rendered.Text)
		}
		if len(got.Lines) != len(x.Rendered.Lines) {
			t.Fatalf("%s: line map %v vs TS %v", x.Proof.ID, got.Lines, x.Rendered.Lines)
		}
		for i := range got.Lines {
			if got.Lines[i] != x.Rendered.Lines[i] {
				t.Fatalf("%s: line map %v vs TS %v", x.Proof.ID, got.Lines, x.Rendered.Lines)
			}
		}
	}
	// The quotes prompt is the same, so a handoff answer works in either CLI.
	uc := lastro.Feature{ID: "F-1", Slug: "x", Name: "x", Description: "Gold members never pay."}
	for _, x := range ts.Proofs {
		if x.Labeled {
			p := x.Proof
			p.Because, p.Name, p.Slug, p.Description, p.Status = nil, "", "x", "", "passed"
			uc.Proofs = append(uc.Proofs, p)
		}
	}
	if got := lastro.QuoteProofsUserPrompt(lastro.QuoteTargets([]lastro.Feature{uc}, nil), map[string]lastro.Model{"shipping": ts.Labeled}); got != ts.Quotes {
		t.Fatalf("quotes prompt differs.\nGo:\n%s\nTS:\n%s", got, ts.Quotes)
	}
}

func TestBecauseAndLabels(t *testing.T) {
	fee := lastro.Expr{Kind: "op", Name: "ge", Args: []lastro.Expr{{Kind: "var", Name: "out.fee"}, {Kind: "const", Value: 0.0}}}
	check := lastro.ProofCheck{Kind: "clause", Ensures: &fee}
	problems := []string{}
	if got := lastro.BecauseFromAnswer("PF", []string{"NEVER   negative"}, check, "The fee is never negative.", &problems); len(got) != 1 || got[0] != "never negative" || len(problems) != 0 {
		t.Fatalf("quote as found in the text: %v %v", got, problems)
	}
	if got := lastro.BecauseFromAnswer("PF", []string{"a", "b"}, check, "a b", &problems); got != nil || len(problems) != 1 {
		t.Fatalf("a wrong count is a problem: %v %v", got, problems)
	}
	if got := lastro.BecauseFromAnswer("PF", nil, check, "x", &problems); got != nil || len(problems) != 1 {
		t.Fatalf("no quotes is not a problem: %v %v", got, problems)
	}
	// Labels are display-only: the plan hash ignores them.
	m := lastro.Model{Name: "m", Inputs: lastro.Fields{{Name: "x", Domain: lastro.Domain{Type: "bool", Label: "x flag"}}}, Outputs: lastro.Fields{{Name: "fee", Domain: lastro.Domain{Type: "bool"}}}}
	plain := m
	plain.Inputs = lastro.Fields{{Name: "x", Domain: lastro.Domain{Type: "bool"}}}
	a, _ := lastro.HashOf(lastro.WithoutLabels(lastro.ProofPlan{Lastro: "proof-plan/v0", Model: m}))
	b, _ := lastro.HashOf(lastro.ProofPlan{Lastro: "proof-plan/v0", Model: plain})
	if a != b {
		t.Fatal("labels changed the plan hash")
	}
	// Labels survive a round trip through config.json.
	raw, _ := json.Marshal(m)
	var back lastro.Model
	_ = json.Unmarshal(raw, &back)
	if d, _ := back.Inputs.Get("x"); d.Label != "x flag" {
		t.Fatalf("label lost: %s", raw)
	}
}
