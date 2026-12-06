package lastro

// Proofs derived straight from the established features (`lastro-go derive --features`), ported from the TS
// SDK's feature-proofs.ts. A feature's description was already reviewed: these proofs need no proposal and no
// intents. They are numbered inside their feature (F-003.PF-01), start pending, and become regression tests once
// they pass. A failing one goes to the user, never back to the code.

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// FeatureFeedbackNote is printed with every failing feature proof.
const FeatureFeedbackNote = "These proofs come from the features' own descriptions, and the code is the reference: a failing one means the description is wrong (change it with a proposal) or the code has a bug the user decides about. Do not change the code to make it pass."

var featureIDPattern = regexp.MustCompile(`^F-\d+$`)

// PassedProofs is a feature's passed proofs: its regression tests. Pending and failed ones are not.
func PassedProofs(u Feature) []ProofEntry {
	out := []ProofEntry{}
	for _, x := range u.Proofs {
		if x.Status == "passed" {
			out = append(out, x)
		}
	}
	return out
}

// IsFeatureList reports whether s is a comma-separated list of feature ids ("F-003,F-016").
func IsFeatureList(s string) bool {
	if s == "" {
		return false
	}
	for _, x := range strings.Split(s, ",") {
		if !featureIDPattern.MatchString(strings.TrimSpace(x)) {
			return false
		}
	}
	return true
}

// FeatureTargets is the features derive --features works on: without ids, every feature with no passed proof;
// with ids, those, refusing any that already has passed proofs.
func FeatureTargets(features []Feature, ids []string) ([]Feature, error) {
	if len(ids) == 0 {
		out := []Feature{}
		for _, u := range features {
			if len(PassedProofs(u)) == 0 {
				out = append(out, u)
			}
		}
		return out, nil
	}
	problems := []string{}
	out := []Feature{}
	seen := map[string]bool{}
	for _, id := range ids {
		found := -1
		for k, u := range features {
			if u.ID == id || u.Slug == id {
				found = k
				break
			}
		}
		switch {
		case found < 0:
			problems = append(problems, "no feature "+id)
		case len(PassedProofs(features[found])) > 0:
			problems = append(problems, features[found].ID+" already has proofs; they change only through a proposal")
		case !seen[features[found].ID]:
			seen[features[found].ID] = true
			out = append(out, features[found])
		}
	}
	if len(problems) > 0 {
		return nil, &ProposalError{problems}
	}
	return out, nil
}

// FeatureDeriveOut is the derive step's answer for features.
type FeatureDeriveOut struct {
	Proofs []struct {
		Feature     string          `json:"feature"`
		Slug        string          `json:"slug"`
		Name        string          `json:"name"`
		Description string          `json:"description"`
		Model       string          `json:"model"`
		Subject     string          `json:"subject"`
		Kind        string          `json:"kind"`
		Requires    json.RawMessage `json:"requires"`
		Ensures     json.RawMessage `json:"ensures"`
		Assumptions []string        `json:"assumptions"`
		InputJSON   json.RawMessage `json:"inputJson"`
		Expect      json.RawMessage `json:"expect"`
		Because     []string        `json:"because"`
		ProofExtras
	} `json:"proofs"`
	Unprovable []Unprovable `json:"unprovable"`
}

// Unprovable is a target feature the declared models cannot express, with the reason.
type Unprovable struct {
	Feature string `json:"feature"`
	Reason  string `json:"reason"`
}

// FeatureDerivation is the result of deriving proofs for features.
type FeatureDerivation struct {
	// Features are the targets with their new pending proofs (earlier pending or failed ones are replaced).
	Features   []Feature
	Derived    []ProofEntry
	Unprovable []Unprovable
}

func nextProofNumber(u Feature) int {
	re := regexp.MustCompile(`^` + regexp.QuoteMeta(u.ID) + `\.PF-(\d+)$`)
	max := 0
	for _, x := range u.Proofs {
		if m := re.FindStringSubmatch(x.ID); m != nil {
			if n, _ := strconv.Atoi(m[1]); n > max {
				max = n
			}
		}
	}
	return max + 1
}

// ProofsFromFeatures checks the derive step's answer for targets and attaches the pending proofs (see the TS SDK's
// proofsFromFeatures).
func ProofsFromFeatures(features []Feature, targets []string, setup ProofSetup, out FeatureDeriveOut) (FeatureDerivation, error) {
	problems := []string{}
	byID := map[string]Feature{}
	order := []string{}
	wanted := map[string]bool{}
	for _, t := range targets {
		wanted[t] = true
	}
	for _, u := range features {
		if wanted[u.ID] {
			byID[u.ID] = u
			order = append(order, u.ID)
		}
	}
	for _, t := range targets {
		if _, ok := byID[t]; !ok {
			problems = append(problems, "no feature "+t)
		}
	}
	next := map[string]int{}
	for id, u := range byID {
		next[id] = nextProofNumber(u)
	}
	slugs := map[string]map[string]bool{}
	derived := []ProofEntry{}
	for _, d := range out.Proofs {
		u, ok := byID[d.Feature]
		if !ok {
			t := strings.Join(targets, ", ")
			if t == "" {
				t = "none"
			}
			problems = append(problems, fmt.Sprintf("proof %q: %s is not one of the features to prove (%s)", d.Slug, d.Feature, t))
			continue
		}
		pid := u.ID + ".PF-" + pad(next[u.ID], 2)
		next[u.ID]++
		if !SlugPattern.MatchString(d.Slug) {
			problems = append(problems, fmt.Sprintf("%s: slug %q is not kebab-case", pid, d.Slug))
		}
		if slugs[u.ID] == nil {
			slugs[u.ID] = map[string]bool{}
		}
		if slugs[u.ID][d.Slug] {
			problems = append(problems, fmt.Sprintf("%s: duplicate proof slug %q", pid, d.Slug))
		}
		slugs[u.ID][d.Slug] = true
		model, hasModel := setup.Models[d.Model]
		if _, isMachine := setup.Machines[d.Model]; isMachine {
			hasModel = true
		}
		if !hasModel {
			declared := strings.Join(setup.ModelOrder, ", ")
			if declared == "" {
				declared = "none"
			}
			problems = append(problems, fmt.Sprintf("%s: unknown model %q (declared: %s)", pid, d.Model, declared))
		}
		if !contains(setup.Subjects, d.Subject) {
			declared := strings.Join(setup.Subjects, ", ")
			if declared == "" {
				declared = "none"
			}
			problems = append(problems, fmt.Sprintf("%s: unknown subject %q (declared: %s)", pid, d.Subject, declared))
		}
		if !hasModel {
			continue
		}
		if check := checkFromAnswer(pid, d.Kind, d.Requires, d.Ensures, d.Assumptions, d.InputJSON, d.Expect, model, &problems, checkMore{d.ProofExtras, machineOf(setup, d.Model)}); check != nil {
			derived = append(derived, ProofEntry{ID: pid, Slug: d.Slug, Name: d.Name, Description: d.Description, Feature: u.ID, Model: d.Model, Subject: d.Subject, Check: *check, Because: BecauseFromAnswer(pid, d.Because, *check, u.Description, &problems), Status: "pending"})
		}
	}
	unprovable := []Unprovable{}
	for _, x := range out.Unprovable {
		_, ok := byID[x.Feature]
		switch {
		case !ok:
			problems = append(problems, fmt.Sprintf("unprovable %s: not one of the features to prove", x.Feature))
		case strings.TrimSpace(x.Reason) == "":
			problems = append(problems, fmt.Sprintf("unprovable %s: needs a reason", x.Feature))
		default:
			unprovable = append(unprovable, x)
		}
	}
	for _, t := range order {
		has, listed := false, false
		for _, d := range out.Proofs {
			has = has || d.Feature == t
		}
		for _, x := range unprovable {
			listed = listed || x.Feature == t
		}
		if !has && !listed {
			problems = append(problems, t+": no proof derived and not listed as unprovable")
		}
		if has && listed {
			problems = append(problems, t+": has proofs and is also listed as unprovable")
		}
	}
	if len(problems) > 0 {
		return FeatureDerivation{}, &ProposalError{problems}
	}
	updated := []Feature{}
	for _, id := range order {
		v := clone(byID[id])
		mine := []ProofEntry{}
		for _, x := range derived {
			if x.Feature == id {
				mine = append(mine, x)
			}
		}
		listed := false
		for _, x := range unprovable {
			listed = listed || x.Feature == id
		}
		if len(mine) > 0 || listed {
			v.Proofs = append(PassedProofs(v), mine...)
		}
		updated = append(updated, v)
	}
	return FeatureDerivation{Features: updated, Derived: derived, Unprovable: unprovable}, nil
}

// FeatureRun is the result of proving the features' proofs (`prove --features`).
type FeatureRun struct {
	OK           bool           `json:"ok"`
	Outcomes     []ProofOutcome `json:"outcomes"`
	Failed       []string       `json:"failed"`
	Regressions  []string       `json:"regressions"`
	Unproved     []string       `json:"unproved"`
	EnginesAgree *bool          `json:"enginesAgree,omitempty"`
	Note         string         `json:"note,omitempty"`
}

// ProveFeatures runs every feature's pending and failed proofs (role "feature") together with every passed proof
// (role "regression"). A feature proof that passes becomes passed; one that fails becomes failed. Returns the features
// whose proofs changed.
func ProveFeatures(ctx context.Context, features []Feature, o RunOptions) ([]Feature, FeatureRun, error) {
	set := []RoleProof{}
	for _, u := range features {
		for _, x := range u.Proofs {
			role := "feature"
			if x.Status == "passed" {
				role = "regression"
			}
			set = append(set, RoleProof{x, role})
		}
	}
	outcomes, agree, err := RunProofs(ctx, set, o)
	if err != nil {
		return nil, FeatureRun{}, err
	}
	byProof := map[string]ProofOutcome{}
	for _, x := range outcomes {
		byProof[x.Proof] = x
	}
	changed := []Feature{}
	after := []Feature{}
	for _, u := range features {
		touched := false
		for _, x := range u.Proofs {
			touched = touched || x.Status != "passed"
		}
		if !touched {
			after = append(after, u)
			continue
		}
		v := clone(u)
		for k := range v.Proofs {
			pr := &v.Proofs[k]
			r, ok := byProof[pr.ID]
			if pr.Status == "passed" || !ok {
				continue
			}
			pr.Status = "failed"
			if r.Passed {
				pr.Status = "passed"
			}
			pr.Verdict = r.Verdict
			switch r.Verdict {
			case "proved":
				pr.Evidence = "formal"
			case "not-run":
				pr.Evidence = "none"
			default:
				pr.Evidence = "empirical"
			}
		}
		changed = append(changed, v)
		after = append(after, v)
	}
	run := FeatureRun{Outcomes: outcomes, Failed: []string{}, Regressions: []string{}, Unproved: []string{}, EnginesAgree: agree}
	for _, x := range outcomes {
		switch {
		case x.Role == "feature" && !x.Passed:
			run.Failed = append(run.Failed, x.Proof)
		case x.Role == "regression" && !x.Passed:
			run.Regressions = append(run.Regressions, x.Proof)
		}
	}
	for _, u := range after {
		if len(PassedProofs(u)) == 0 {
			run.Unproved = append(run.Unproved, u.ID)
		}
	}
	run.OK = len(run.Failed) == 0 && len(run.Regressions) == 0 && (agree == nil || *agree)
	if len(run.Failed) > 0 {
		run.Note = FeatureFeedbackNote
	}
	return changed, run, nil
}

// sortedProofFiles keeps the order the TS workspace reads proof files in (file names, sorted).
func sortedProofFiles(names []string) []string {
	out := append([]string{}, names...)
	sort.Strings(out)
	return out
}

// proofFileEntry is a proof as its feature's folder stores it: the folder names the feature, so the file does not.
type proofFileEntry struct {
	ID          string     `json:"id"`
	Slug        string     `json:"slug"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Intent      string     `json:"intent,omitempty"`
	Model       string     `json:"model"`
	Subject     string     `json:"subject"`
	Check       ProofCheck `json:"check"`
	Because     []string   `json:"because,omitempty"`
	Replaces    []string   `json:"replaces,omitempty"`
	Status      string     `json:"status"`
	Verdict     string     `json:"verdict,omitempty"`
	Evidence    string     `json:"evidence,omitempty"`
}

// ProofFile is the content of a proof's file in its feature's proofs/ folder: every field but the feature.
func ProofFile(pr ProofEntry) any {
	return proofFileEntry{pr.ID, pr.Slug, pr.Name, pr.Description, pr.Intent, pr.Model, pr.Subject, pr.Check, pr.Because, pr.Replaces, pr.Status, pr.Verdict, pr.Evidence}
}
