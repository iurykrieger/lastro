package lastro_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"reflect"
	"strings"
	"testing"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// Proofs that cannot run on this machine (P-aplicar-com-regressoes-de-ambiente) as the TS SDK treats them: a setup
// error makes its proofs not-run, a reviewer waives a not-run regression, and apply, the feedback and the summary read
// the same in both SDKs.
const notRunScript = `
import * as L from "./dist/src/index.js";
const proofs = JSON.parse(process.env.PROOFS);
const toy = JSON.parse(process.env.TOY);
const setup = () => { throw new L.SetupError("go is not on PATH"); };
const subjects = { setup: ({ x }) => (x === 2 && setup(), { y: true }), plain: ({ x }) => { if (x === 2) throw new Error("boom"); return { y: true }; }, ok: () => ({ y: true }) };
const drive = { run: async (pr) => { if (pr.id.includes("SETUP")) setup(); throw new Error("boom"); } };
const { outcomes } = await L.runProofs(proofs.map((proof) => ({ proof, role: "proposal" })), { models: { toy }, subjects, drive });
process.stdout.write(JSON.stringify(outcomes));
`

const waiveScript = `
import * as L from "./dist/src/index.js";
const toy = JSON.parse(process.env.TOY);
const reg = JSON.parse(process.env.REG);
const own = JSON.parse(process.env.OWN);
const features = [{ id: "F-checkout", slug: "checkout", name: "checkout", description: "What checkout does.", proofs: [reg], history: [] }];
let p = L.proposalFromExtraction(
  { id: "P-001", prose: "Change the checkout.", submittedBy: "ana", features, policy: { approvals: 1, submitterCanApprove: false } },
  { name: "Change", slug: "change", description: "A change.", decisions: [], notPromised: [],
    intents: [{ slug: "the-change", name: "The change", description: "The checkout changes.", change: "modify", feature: "checkout", provability: "formal", beyondProofReason: "none", quote: "Change the checkout.", replaces: [] }],
    features: [{ slug: "checkout", change: "modify", name: "Checkout", after: "New." }] });
p = L.approveProposal(L.reviewProposal(p, "bruno").approveAll().done(), features);
p.proofs = [{ ...own, intent: p.intents[0].id }];
const { proposal } = await L.proveProposal(p, features, { subjects: { ok: () => ({ y: true }) }, models: { toy } });
const refused = (f) => { try { f(); return []; } catch (e) { return e.problems; } };
const waived = L.waiveNotRun(proposal, reg.id, "bruno", "roda no CI", "2026-12-14T00:00:00.000Z");
process.stdout.write(JSON.stringify({
  features, proposal,
  before: { feedback: L.proposalFeedback(proposal, features), summary: L.renderProposalSummary(proposal, features), apply: refused(() => L.applyProposal(proposal, features)) },
  after: { feedback: L.proposalFeedback(waived, features), summary: L.renderProposalSummary(waived, features), apply: refused(() => L.applyProposal(waived, features)) },
  refusals: [refused(() => L.waiveNotRun(proposal, reg.id, "claude", "x")), refused(() => L.waiveNotRun(proposal, reg.id, "ana", "x")), refused(() => L.waiveNotRun(proposal, own.id, "bruno", "x"))],
}));
`

const toyModel = `{"name":"toy","inputs":{"x":{"type":"int","min":0,"max":3}},"outputs":{"y":{"type":"bool"}}}`
const yTrue = `{"op":"eq","args":[{"var":"out.y"},{"const":true}]}`

func toyProof(id, subject, check, status, intent string) string {
	return fmt.Sprintf(`{"id":%q,"slug":%q,"name":"x","description":"x holds","intent":%q,"feature":"F-checkout","model":"toy","subject":%q,"check":%s,"status":%q}`, id, strings.ToLower(id), intent, subject, check, status)
}

type setupDrive struct{}

func (setupDrive) Run(_ context.Context, pr lastro.ProofEntry) (lastro.DrivenOutcome, error) {
	if strings.Contains(pr.ID, "SETUP") {
		return lastro.DrivenOutcome{}, fmt.Errorf("driver: %w", &lastro.SetupError{Msg: "go is not on PATH"})
	}
	return lastro.DrivenOutcome{}, errors.New("boom")
}

func nodeOut(t *testing.T, dir, script string, env ...string) []byte {
	cmd := exec.Command("node", "--input-type=module", "-e", script)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), env...)
	cmd.Stderr = os.Stderr
	out, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestASetupErrorMakesItsProofsNotRunAsInTheTSSDK(t *testing.T) {
	dir := sdkDir(t)
	clause := `{"kind":"clause","ensures":` + yTrue + `,"assumptions":[]}`
	scenario := `{"kind":"scenario","input":{"x":2},"expect":` + yTrue + `,"assumptions":[]}`
	driven := `{"kind":"driven","surface":{"kind":"command","locator":"x"},"steps":[{"input":{"x":2},"expect":{"y":true}}]}`
	proofs := "[" + strings.Join([]string{
		toyProof("P-A.F-x", "setup", clause, "pending", "P-001.I-01"), toyProof("P-B.F-x", "setup", scenario, "pending", "P-001.I-01"),
		toyProof("P-C.F-x", "plain", scenario, "pending", "P-001.I-01"), toyProof("P-D.F-x", "ok", clause, "pending", "P-001.I-01"),
		toyProof("P-SETUP.F-x", "ok", driven, "pending", "P-001.I-01"), toyProof("P-PLAIN.F-x", "ok", driven, "pending", "P-001.I-01"),
	}, ",") + "]"
	out := nodeOut(t, dir, notRunScript, "PROOFS="+proofs, "TOY="+toyModel)

	var entries []lastro.ProofEntry
	if err := json.Unmarshal([]byte(proofs), &entries); err != nil {
		t.Fatal(err)
	}
	var toy lastro.Model
	if err := json.Unmarshal([]byte(toyModel), &toy); err != nil {
		t.Fatal(err)
	}
	set := []lastro.RoleProof{}
	for _, e := range entries {
		set = append(set, lastro.RoleProof{Proof: e, Role: "proposal"})
	}
	ok := lastro.Env{"y": true}
	outcomes, _, err := lastro.RunProofs(context.Background(), set, lastro.RunOptions{
		Models: map[string]lastro.Model{"toy": toy},
		Subjects: map[string]lastro.Subject{
			"setup": func(x lastro.Env) (lastro.Env, error) {
				if x["x"] == 2.0 {
					return nil, &lastro.SetupError{Msg: "go is not on PATH"}
				}
				return ok, nil
			},
			"plain": func(x lastro.Env) (lastro.Env, error) {
				if x["x"] == 2.0 {
					return nil, errors.New("boom")
				}
				return ok, nil
			},
			"ok": func(lastro.Env) (lastro.Env, error) { return ok, nil },
		},
		Drive: setupDrive{},
	})
	if err != nil {
		t.Fatal(err)
	}
	var ts []json.RawMessage
	_ = json.Unmarshal(out, &ts)
	if len(ts) != len(outcomes) {
		t.Fatalf("TS %d outcomes, Go %d:\n%s", len(ts), len(outcomes), out)
	}
	for i := range ts {
		if g, w := canonOf(t, outcomes[i]), canon(t, ts[i]); g != w {
			t.Errorf("outcome %d:\nTS %s\nGo %s", i, w, g)
		}
	}
	verdicts := []string{}
	for _, o := range outcomes {
		verdicts = append(verdicts, o.Verdict)
	}
	if want := []string{"not-run", "not-run", "violated", "proved", "not-run", "violated"}; !reflect.DeepEqual(verdicts, want) {
		t.Errorf("verdicts %v, want %v", verdicts, want)
	}
}

func TestAReviewerWaivesANotRunRegressionAndApplyGoesThroughAsInTheTSSDK(t *testing.T) {
	dir := sdkDir(t)
	clause := `{"kind":"clause","ensures":` + yTrue + `,"assumptions":[]}`
	reg := toyProof("P-old.F-checkout", "elsewhere", clause, "passed", "P-000.I-01")
	own := toyProof("P-new.F-checkout", "ok", clause, "pending", "P-001.I-01")
	out := nodeOut(t, dir, waiveScript, "TOY="+toyModel, "REG="+reg, "OWN="+own)
	type report struct {
		Feedback string   `json:"feedback"`
		Summary  string   `json:"summary"`
		Apply    []string `json:"apply"`
	}
	var ts struct {
		Features []lastro.Feature `json:"features"`
		Proposal lastro.Proposal  `json:"proposal"`
		Before   report           `json:"before"`
		After    report           `json:"after"`
		Refusals [][]string       `json:"refusals"`
	}
	if err := json.Unmarshal(out, &ts); err != nil {
		t.Fatal(err)
	}
	refused := func(err error) []string {
		var pe *lastro.ProposalError
		if errors.As(err, &pe) {
			return pe.Problems
		}
		if err != nil {
			t.Fatal(err)
		}
		return []string{}
	}
	same := func(name string, want report, p lastro.Proposal) {
		if got := lastro.ProposalFeedback(p, ts.Features); got != want.Feedback {
			t.Errorf("%s feedback:\nTS %s\nGo %s", name, want.Feedback, got)
		}
		if got := lastro.RenderProposalSummary(p, ts.Features, ""); got != want.Summary {
			t.Errorf("%s summary:\nTS %s\nGo %s", name, want.Summary, got)
		}
		_, err := lastro.ApplyProposal(p, ts.Features)
		if got := refused(err); !reflect.DeepEqual(got, want.Apply) {
			t.Errorf("%s apply:\nTS %q\nGo %q", name, want.Apply, got)
		}
	}
	p := ts.Proposal
	if !reflect.DeepEqual(p.LastRun.NotRun, []string{"P-old.F-checkout"}) {
		t.Errorf("notRun %v", p.LastRun.NotRun)
	}
	same("before", ts.Before, p)
	waived, err := lastro.WaiveNotRun(p, "P-old.F-checkout", "bruno", "roda no CI", "2026-12-14T00:00:00.000Z")
	if err != nil {
		t.Fatal(err)
	}
	same("after", ts.After, waived)
	for i, c := range []struct{ proof, by string }{{"P-old.F-checkout", "claude"}, {"P-old.F-checkout", "ana"}, {"P-new.F-checkout", "bruno"}} {
		_, err := lastro.WaiveNotRun(p, c.proof, c.by, "x", "")
		if got := refused(err); !reflect.DeepEqual(got, ts.Refusals[i]) {
			t.Errorf("refusal %d:\nTS %q\nGo %q", i, ts.Refusals[i], got)
		}
	}
}
