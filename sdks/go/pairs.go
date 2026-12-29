package lastro

import (
	"context"
	"maps"
	"sync"
)

// ProofPair is the proofs of one model on one subject: what runs together, over one table of inputs and outputs.
type ProofPair struct {
	Model, Subject string
	Proofs         []ProofEntry
}

// PairResult is what running a pair gave.
type PairResult struct {
	Outcomes     []ProofOutcome
	EnginesAgree *bool
	// ReusedFrom is when the run this result was reused from happened (ISO 8601); empty when the pair ran now.
	ReusedFrom string
}

// PairReuse keeps the results of the pairs that passed and gives them back while nothing they depend on changed.
type PairReuse interface {
	// Find returns the pair's kept result. It is called for every pair before any code runs.
	Find(pair ProofPair) (PairResult, bool)
	// Keep takes what ran.
	Keep(pairs []ProofPair, results []PairResult) error
}

// InputTable runs a subject once per distinct input: a later call gets the same answer, or the same error. It can be
// used by several goroutines at once; the subject under it is then called by several at once too.
type InputTable struct {
	subject Subject
	mu      sync.Mutex
	rows    map[string]*tableRow
}

type tableRow struct {
	once   sync.Once
	output Env
	err    error
}

// NewInputTable starts an empty table over a subject.
func NewInputTable(subject Subject) *InputTable {
	return &InputTable{subject: subject, rows: map[string]*tableRow{}}
}

func (t *InputTable) row(in Env) *tableRow {
	key := Stringify(NormalizeEnv(in))
	t.mu.Lock()
	defer t.mu.Unlock()
	r, ok := t.rows[key]
	if !ok {
		r = &tableRow{}
		t.rows[key] = r
	}
	return r
}

// Run is the Subject.
func (t *InputTable) Run(in Env) (Env, error) {
	r := t.row(in)
	r.once.Do(func() { r.output, r.err = t.subject(maps.Clone(in)) })
	return maps.Clone(r.output), r.err
}

// Add puts an answer kept from an earlier run in the table, so the code does not run for it.
func (t *InputTable) Add(in, out Env) {
	r := t.row(in)
	r.once.Do(func() { r.output = out })
}

func withTables(o RunOptions) RunOptions {
	subjects := map[string]Subject{}
	for name, s := range o.Subjects {
		subjects[name] = NewInputTable(s).Run
	}
	o.Subjects = subjects
	return o
}

// runPairs runs every pair: the kept ones from o.Reuse, o.Jobs others at a time, and the exclusive ones alone.
func runPairs(ctx context.Context, pairs []ProofPair, o RunOptions, run func(ProofPair) (PairResult, error)) ([]PairResult, error) {
	results := make([]PairResult, len(pairs))
	shared, alone := []int{}, []int{}
	for i, p := range pairs {
		if o.Reuse != nil {
			if kept, ok := o.Reuse.Find(p); ok {
				results[i] = kept
				continue
			}
		}
		if o.Exclusive[p.Subject] {
			alone = append(alone, i)
		} else {
			shared = append(shared, i)
		}
	}
	jobs := min(max(o.Jobs, 1), len(shared))
	next := make(chan int, len(shared))
	for _, i := range shared {
		next <- i
	}
	close(next)
	errs := make([]error, len(pairs))
	var failed sync.Once
	stop := make(chan struct{})
	work := func() {
		for i := range next {
			select {
			case <-stop:
				return
			case <-ctx.Done():
				errs[i] = ctx.Err()
				return
			default:
			}
			if results[i], errs[i] = run(pairs[i]); errs[i] != nil {
				failed.Do(func() { close(stop) })
				return
			}
		}
	}
	var wg sync.WaitGroup
	for range jobs {
		wg.Go(work)
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			return nil, err
		}
	}
	for _, i := range alone {
		var err error
		if results[i], err = run(pairs[i]); err != nil {
			return nil, err
		}
	}
	if o.Reuse == nil {
		return results, nil
	}
	ranPairs, ranResults := []ProofPair{}, []PairResult{}
	for _, i := range append(shared, alone...) {
		ranPairs, ranResults = append(ranPairs, pairs[i]), append(ranResults, results[i])
	}
	return results, o.Reuse.Keep(ranPairs, ranResults)
}

// Reused is a result a run took from an earlier one, with the date of that run.
type Reused struct {
	Proof string `json:"proof"`
	At    string `json:"at"`
}

// ReusedOf is the results a run reused from earlier runs.
func ReusedOf(outcomes []ProofOutcome) []Reused {
	out := []Reused{}
	for _, x := range outcomes {
		if x.ReusedFrom != "" {
			out = append(out, Reused{x.Proof, x.ReusedFrom})
		}
	}
	return out
}

// Peek is the answer already in the table for an input, when the code gave one.
func (t *InputTable) Peek(in Env) (Env, bool) {
	key := Stringify(NormalizeEnv(in))
	t.mu.Lock()
	defer t.mu.Unlock()
	r, ok := t.rows[key]
	if !ok || r.err != nil || r.output == nil {
		return nil, false
	}
	return maps.Clone(r.output), true
}
