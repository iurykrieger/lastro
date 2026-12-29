package main

// Running the pairs of model and subject of a proof run: how many at once, each on its own process of the code, and the
// results that can be reused because nothing they depend on changed. The TS CLI's src/pairs.ts does the same.

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

// resolveJobs is how many pairs run at once: --jobs, else proofs.jobs, else half the cores (at least 1).
func resolveJobs(a args, configured *int) (int, error) {
	if flag, ok := a.flags["jobs"]; ok {
		n, err := strconv.ParseInt(flag, 10, 32)
		if err != nil || n < 1 || flag != strconv.FormatInt(n, 10) {
			if flag == "true" {
				flag = ""
			}
			return 0, fail(2, kv{"error", fmt.Sprintf("--jobs accepts %s, not \"%s\"", lastro.JobsAccepts, flag)})
		}
		return int(n), nil
	}
	if configured != nil {
		return *configured, nil
	}
	return max(1, runtime.NumCPU()/2), nil
}

// processPool answers from as many processes of the code as are asked at the same time.
func processPool(start func() (lastro.Subject, func() error, error)) (lastro.Subject, func()) {
	var mu sync.Mutex
	free, stops := []lastro.Subject{}, []func() error{}
	subject := func(in lastro.Env) (lastro.Env, error) {
		mu.Lock()
		var s lastro.Subject
		if n := len(free); n > 0 {
			s, free = free[n-1], free[:n-1]
			mu.Unlock()
		} else {
			mu.Unlock()
			started, stop, err := start()
			if err != nil {
				return nil, err
			}
			s = started
			mu.Lock()
			stops = append(stops, stop)
			mu.Unlock()
		}
		defer func() {
			mu.Lock()
			free = append(free, s)
			mu.Unlock()
		}()
		return s(in)
	}
	return subject, func() {
		for _, stop := range stops {
			_ = stop()
		}
	}
}

// filesMatching is the files a pattern names, relative to root with "/", sorted: * and ? stay in one folder, ** crosses them.
func filesMatching(root, pattern string) []string {
	parts := []string{}
	for _, s := range strings.Split(strings.TrimPrefix(strings.ReplaceAll(pattern, `\`, "/"), "./"), "/") {
		if s != "" {
			parts = append(parts, s)
		}
	}
	// Only the repository's own files.
	if regexp.MustCompile(`^([A-Za-z]:|/)`).MatchString(pattern) || slices.Contains(parts, "..") || len(parts) == 0 {
		return nil
	}
	re, base := "^", []string{}
	wild := false
	for i, s := range parts {
		last := i == len(parts)-1
		switch {
		case s == "**" && last:
			re += ".+"
		case s == "**":
			re += "(?:[^/]+/)*"
		default:
			q := regexp.QuoteMeta(s)
			q = regexp.MustCompile(`(\\\*)+`).ReplaceAllString(q, "[^/]*")
			re += strings.ReplaceAll(q, `\?`, "[^/]")
			if !last {
				re += "/"
			}
		}
		wild = wild || strings.ContainsAny(s, "*?")
		if !wild && !last {
			base = append(base, s)
		}
	}
	match := regexp.MustCompile(re + "$")
	out := []string{}
	_ = filepath.WalkDir(filepath.Join(append([]string{root}, base...)...), func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			// Installed packages and git's own files count only when the pattern names them.
			if n := d.Name(); (n == "node_modules" || n == ".git") && !slices.Contains(parts, n) {
				return filepath.SkipDir
			}
			return nil
		}
		rel, _ := filepath.Rel(root, path)
		if rel = filepath.ToSlash(rel); match.MatchString(rel) {
			out = append(out, rel)
		}
		return nil
	})
	slices.Sort(out)
	return out
}

func fileHash(path string) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

type keptOutcome struct {
	Proof   string `json:"proof"`
	Verdict string `json:"verdict"`
	Note    string `json:"note,omitempty"`
}

type keptPair struct {
	Key          string        `json:"key"`
	At           string        `json:"at"`
	EnginesAgree *bool         `json:"enginesAgree,omitempty"`
	Outcomes     []keptOutcome `json:"outcomes"`
	// Rows are the answers the example snapshots show: a reused pair does not run its code for them either.
	Rows []lastro.Row `json:"rows"`
}

// reuseStore keeps the passed pairs in .lastro/reuse.json, shared with the other CLIs: each one's engine is in the key.
type reuseStore struct {
	file, root string
	fresh      bool
	cfg        config
	// code is what the subject runs: the command, or the recorded table.
	code   obj
	prover string
	table  *lastro.InputTable
	kept   map[string]json.RawMessage
	keys   map[string]string
	hashes map[string]string
	engine string
}

func newReuseStore(ws workspace, cfg config, a args, table *lastro.InputTable, prover string) *reuseStore {
	s := &reuseStore{file: ws.file("reuse.json"), root: ws.root(), fresh: a.flags["fresh"] == "true", cfg: cfg, table: table, prover: prover, keys: map[string]string{}, hashes: map[string]string{}, kept: map[string]json.RawMessage{}}
	s.code = obj{{"cmd", a.flags["cmd"]}}
	if t := a.flags["table"]; t != "" {
		s.code = obj{{"table", fileHash(t)}}
	}
	var have struct {
		Pairs map[string]json.RawMessage `json:"pairs"`
	}
	if b, err := os.ReadFile(s.file); err == nil && json.Unmarshal(b, &have) == nil && have.Pairs != nil {
		s.kept = have.Pairs
	}
	return s
}

func pairName(p lastro.ProofPair) string { return p.Model + "/" + p.Subject }

// key is what the pair's result depends on; empty when it must run: no sources, or one that names no file.
func (s *reuseStore) key(p lastro.ProofPair) string {
	ref := s.cfg.refs[p.Subject]
	if len(ref.Sources) == 0 {
		return ""
	}
	files := []string{}
	for _, pattern := range ref.Sources {
		found := filesMatching(s.root, pattern)
		if len(found) == 0 {
			return ""
		}
		files = append(files, found...)
	}
	slices.Sort(files)
	sources := [][2]string{}
	for _, f := range slices.Compact(files) {
		if _, ok := s.hashes[f]; !ok {
			s.hashes[f] = fileHash(filepath.Join(s.root, filepath.FromSlash(f)))
		}
		sources = append(sources, [2]string{f, s.hashes[f]})
	}
	if s.engine == "" {
		exe, _ := os.Executable()
		s.engine = "go " + fileHash(exe) + " " + fileHash(s.prover)
	}
	proofs := []obj{}
	for _, x := range p.Proofs {
		proofs = append(proofs, obj{{"id", x.ID}, {"check", x.Check}})
	}
	slices.SortFunc(proofs, func(a, b obj) int { return strings.Compare(a[0].v.(string), b[0].v.(string)) })
	h, err := lastro.HashOf(obj{{"engine", s.engine}, {"code", s.code}, {"subject", ref}, {"sources", sources}, {"model", s.cfg.modelRaw[p.Model]}, {"proofs", proofs}})
	if err != nil {
		return ""
	}
	return h
}

func (s *reuseStore) Find(p lastro.ProofPair) (lastro.PairResult, bool) {
	// The key is read before the code runs, also with --fresh: a file edited meanwhile must not be taken for the one that was proved.
	key := s.key(p)
	s.keys[pairName(p)] = key
	var k keptPair
	if key == "" || s.fresh || json.Unmarshal(s.kept[pairName(p)], &k) != nil || k.Key != key {
		return lastro.PairResult{}, false
	}
	r := lastro.PairResult{EnginesAgree: k.EnginesAgree, ReusedFrom: k.At}
	for _, x := range k.Outcomes {
		r.Outcomes = append(r.Outcomes, lastro.ProofOutcome{Proof: x.Proof, Verdict: x.Verdict, Passed: true, Note: x.Note})
	}
	for _, row := range k.Rows {
		s.table.Add(lastro.NormalizeEnv(row.Input), lastro.NormalizeEnv(row.Output))
	}
	return r, true
}

func (s *reuseStore) Keep(pairs []lastro.ProofPair, results []lastro.PairResult) error {
	changed := false
	for i, p := range pairs {
		name, r := pairName(p), results[i]
		passed := s.keys[name] != "" && (r.EnginesAgree == nil || *r.EnginesAgree) && len(r.Outcomes) == len(p.Proofs)
		for _, x := range r.Outcomes {
			passed = passed && x.Passed
		}
		if !passed {
			if _, had := s.kept[name]; had {
				delete(s.kept, name)
				changed = true
			}
			continue
		}
		k := keptPair{Key: s.keys[name], At: time.Now().UTC().Format("2006-01-02T15:04:05.000Z"), EnginesAgree: r.EnginesAgree, Rows: s.examples(p)}
		for _, x := range r.Outcomes {
			k.Outcomes = append(k.Outcomes, keptOutcome{x.Proof, x.Verdict, x.Note})
		}
		s.kept[name], _ = json.Marshal(k)
		changed = true
	}
	if !changed {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(s.file), 0o755); err != nil {
		return err
	}
	b, err := json.Marshal(obj{{"lastro", "reuse/v1"}, {"pairs", s.kept}})
	if err != nil {
		return err
	}
	tmp := fmt.Sprintf("%s.%d.tmp", s.file, os.Getpid())
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.file)
}

// examples is the rows of a pair the snapshots read; the table has them, so the code does not run again.
func (s *reuseStore) examples(p lastro.ProofPair) []lastro.Row {
	rows := []lastro.Row{}
	model, ok := s.cfg.models[p.Model]
	if !ok {
		return rows
	}
	scenarios := []json.RawMessage{}
	for _, x := range p.Proofs {
		if x.Check.Kind == "scenario" && len(x.Check.Input) > 0 {
			scenarios = append(scenarios, x.Check.Input)
		}
	}
	inputs, _, err := lastro.ExampleInputs(model, scenarios, 42)
	if err != nil {
		return rows
	}
	for _, raw := range inputs {
		var in lastro.Env
		if json.Unmarshal(raw, &in) != nil {
			continue
		}
		in = lastro.NormalizeEnv(in)
		if out, ran := s.table.Peek(in); ran {
			rows = append(rows, lastro.Row{Input: in, Output: out})
		}
	}
	return rows
}
