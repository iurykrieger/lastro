// Command lastro-go is the Go SDK as a command line: the same commands, JSON
// output, exit codes and .lastro/ workspace as the TypeScript CLI (`lastro`),
// so a workspace started with one can be continued with the other.
//
// Exit codes: 0 done/ok · 1 not ok (pending review, contradictions, failing
// proofs) · 2 usage or error · 3 an LLM answer is needed (see "handoff").
//
// The two AI steps (extracting intents, deriving proofs) run on:
//
//	--llm anthropic  the Anthropic API (ANTHROPIC_API_KEY)
//	--llm handoff    the calling agent's own model: lastro-go writes the request
//	                 (instructions, data, JSON Schema) to a file and exits 3; the
//	                 agent writes its JSON answer to the named path and runs the
//	                 same command again.
//
// The default is anthropic when ANTHROPIC_API_KEY is set, handoff otherwise.
// Request ids match the TS CLI's, so either CLI finds the other's answers.
//
// The code under proof is any program: `prove --cmd "<command>"` starts it and
// speaks JSON lines (one input object per line in, one output object per line
// out), and `prove --table rows.json` checks a recorded input/output table.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	lastro "github.com/iurykrieger/lastro/sdks/go"
	"github.com/iurykrieger/lastro/sdks/go/claude"
)

const usage = `lastro-go <command> [options]

  init [--model <model.json>] [--subject <module>[#export]] [--approvals N] [--submitter-cannot-approve] [--language <tag>]
                                                write .lastro.yaml and start the workspace (or add a model to it)
  config [<key> [<value>]]                      print the configuration of .lastro.yaml, or one key, or set one:
                                                language (BCP 47: en-US, pt-BR...), review.approvals, review.submitterCanApprove,
                                                proofs.enforcement (required, warn, none)
  draft <prose-file> [--as <submitter>]         keep an idea still being discussed as a draft: its prose only, no
                                                intents and no review; again on the same file updates its prose
  propose <prose-file> [--section <heading>] [--as <submitter>] [--proposal <P>]
                                                create a proposal (or make a draft ready) and extract its intents
                                                against the features; --proposal re-extracts an existing one and
                                                keeps its review. A proposal stays open to amendments until it is
                                                sealed; amending an applied one takes its apply back first
  link <P> <url>... [--state open|merged|closed]
                                                link the pull requests that carry the proposal's work, in stack
                                                order; --state sets their state. Merged, with none open: sealed
  status [<P>]                                  proposals with their status and stage, or one proposal's intents and pending items
  review <P> --as <name> <action> ...           approve <I..> | approve-all | amend <I> <text> [--kinds ui,logic] [--drop F-a,F-b] | reject <I> <note>
                                                answer <D> <option> | comment <I|PF|F|prose> <text> | reply <T> <text>
                                                resolve <T> | rewrite <F> <after> | recombine <F> [instructions]
                                                problem <text>: correct the problem it solves; no approval is lost
                                                after the proof run: signoff <I> | request-changes <I> <note>
                                                accept <U>
                                                --said "<phrase>": the reviewer answered in the chat; their exact
                                                words, which must cite the intent or the decision, or approve everything
  share <P> [--intents I-05,I-07 | --at <url>]  the proposal as one Markdown document to publish, with its images, made by
                                                the TypeScript CLI (Node.js); --at records where it was published, to update it
                                                there; --intents summarizes those intents instead (see lastro share)
  explore [<request.json>]                      explore a state machine over a recorded step table (stdin without a
                                                file), as the Rust prover does: the engines' cross-check
  map [<P>]                                     the feature map (surfaces and dependencies); with a proposal, the
                                                features it changes and the ones affected
  demonstrate <P> [--intents I-05,I-07] [--setup] [--skip I-05,..]
                                                ask the calling agent (always by handoff) to build each intent's
                                                demonstrations and each feature's global one under
                                                .lastro/demonstrations/<P>/, with the steps it tried; --intents tries
                                                those again, --setup sets the repository's tools up first, --skip
                                                marks failed ones as skipped
  derive <P>                                    derive the pending proofs of the approved intents
  derive --features [F-003,F-016]               derive proofs straight from the established features (default:
                                                every feature with no passed proof) into each feature's proofs/
  prove [<P>] --cmd "<command>" | --table rows.json [--prover path/to/lastro-prove] [--stream] [--jobs <n>] [--fresh]
                                                run its proofs and every feature's proofs (regression);
                                                writes its summary (P-<slug>.summary.md), for a pull request; --jobs runs n pairs of model
                                                and subject at once (default: proofs.jobs, else half the cores), and
                                                --fresh runs every proof instead of reusing the unchanged ones that
                                                passed (apply needs a run that reused nothing)
  prove --features --cmd "<command>" | --table rows.json [--jobs <n>] [--fresh]
                                                run the features' pending proofs with every passed one; a pending
                                                proof that passes becomes a regression test
  derive --quotes                               link every established proof with no quotes to the words it checks
                                                (only the quotes change; checks and verdicts stay)
  show <proof-id> [--json]                      print one proof in the readable notation (from a proposal or
                                                from a feature's proofs/); --json adds each line's quote
  feedback <P>                                  the last run's failures, as a brief for whoever writes the code
  waive <proof> --reason <text> [--as <name>] [--proposal <P>]
                                                waive a regression that could not run on this machine (not-run in
                                                the last run), so apply can go through; --as defaults to whoami
  export [<P>] [--out <file>]                   bundle the proposal's local files (record, runs, stages, summary,
                                                snapshots) into one self-checking P-<slug>.lastro-bundle.json
  import <bundle> [--force]                     check a bundle (hashes, paths, approval, baseline) and write the
                                                proposal here; --force replaces a different local copy
  apply <P>                                     sync .lastro/features/ and write the proofs into each feature's proofs/
  regress --cmd "<command>" | --table rows.json [--jobs <n>] [--fresh]
                                                run every feature's passed proofs alone

  whoami                                        the reviewer Lastro would use on this machine: name, avatar and source
                                                (env, claude, codex, git or none), as JSON
  ui [<P>] [--port N]                           the review UI, served by the TypeScript CLI (Node.js): prints the
                                                proposal's page as { url, pid } (see lastro ui)

  <P> is a proposal id (P-001, or 1) or slug; without it, the latest open proposal.
  The code under proof speaks JSON lines (one input object per line in, one output object per line out).
  --dir <path>          workspace (default .lastro)
  --llm anthropic|handoff
  --help, -h            print this usage (or one command's) and exit 0; changes nothing`

func main() {
	argv := os.Args[1:]
	code, body := runWith(context.Background(), argv, func(event obj) { os.Stdout.WriteString(lastro.Stringify(event) + "\n") })
	if text, ok := plainShow(argv, body); ok {
		os.Stdout.WriteString(text + "\n")
	} else if parse(argv).flags["stream"] == "true" {
		os.Stdout.WriteString(lastro.Stringify(append(obj{{"event", "result"}}, body...)) + "\n")
	} else {
		os.Stdout.WriteString(lastro.StringifyIndent(body) + "\n")
	}
	os.Exit(code)
}

// streamProgressEvery matches the TS CLI: one progress event every 100 runs of the code under proof.
const streamProgressEvery = 100

// emitter receives the `prove --stream` events (start, progress, clause, scenario, crosscheck), in the
// TS CLI's order and shape. The CLI prints the closing {"event":"result",...} itself.
type emitter func(event obj)

// obj is a JSON object that keeps its key order, like the TS CLI's object literals.
type obj []kv

type kv struct {
	k string
	v any
}

func (o obj) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	b.WriteByte('{')
	for i, p := range o {
		if i > 0 {
			b.WriteByte(',')
		}
		v, err := json.Marshal(p.v)
		if err != nil {
			return nil, err
		}
		k, _ := json.Marshal(p.k)
		b.Write(k)
		b.WriteByte(':')
		b.Write(v)
	}
	b.WriteByte('}')
	return b.Bytes(), nil
}

// exit carries a result out of the command switch.
type exit struct {
	code int
	body obj
}

func (e *exit) Error() string { return fmt.Sprint(e.body) }

func fail(code int, body ...kv) error { return &exit{code, obj(body)} }

type args struct {
	pos   []string
	flags map[string]string
}

// booleanFlags never take a value.
var booleanFlags = map[string]bool{"help": true, "stream": true, "fresh": true, "force": true, "submitter-cannot-approve": true, "quotes": true, "json": true}

// plainShow is `show` and `--help` without --json: the notation or the usage itself, not a JSON object.
func plainShow(argv []string, body obj) (string, bool) {
	if parse(argv).flags["json"] == "true" {
		return "", false
	}
	status, text, usage := "", "", ""
	for _, x := range body {
		switch x.k {
		case "status":
			status, _ = x.v.(string)
		case "text":
			text, _ = x.v.(string)
		case "usage":
			usage, _ = x.v.(string)
		}
	}
	if status == "help" {
		return usage, true
	}
	return text, status == "show"
}

// usageFor is the usage `--help` prints: the whole of it without a command; for one, every entry of that command and
// the general options (the lines after the last blank one); false for a command the usage does not list. As the TS CLI.
func usageFor(usage, cmd string) (string, bool) {
	if cmd == "" {
		return usage, true
	}
	lines := strings.Split(usage, "\n")
	end := len(lines) - 1
	for end >= 0 && lines[end] != "" {
		end--
	}
	var entries []string
	mine := false
	for _, l := range lines[:end] {
		if len(l) > 2 && strings.HasPrefix(l, "  ") && l[2] >= 'a' && l[2] <= 'z' {
			mine = l == "  "+cmd || strings.HasPrefix(l, "  "+cmd+" ")
		} else if !strings.HasPrefix(l, "   ") {
			mine = false
		}
		if mine {
			entries = append(entries, l)
		}
	}
	if len(entries) == 0 {
		return "", false
	}
	return strings.Join(append(entries, lines[end:]...), "\n"), true
}

// help answers `--help` or `-h` anywhere with the usage, before anything reads or writes the workspace.
func help(argv []string) (int, obj, bool) {
	var rest []string
	asked := false
	for _, a := range argv {
		if a == "-h" || a == "--help" {
			asked = true
		}
		if a != "-h" {
			rest = append(rest, a)
		}
	}
	if !asked {
		return 0, nil, false
	}
	cmd := ""
	if pos := parse(rest).pos; len(pos) > 0 {
		cmd = pos[0]
	}
	text, ok := usageFor(usage, cmd)
	if !ok {
		return 2, obj{{"error", "unknown command " + cmd}, {"usage", usage}}, true
	}
	body := obj{{"status", "help"}, {"usage", text}}
	if cmd != "" {
		body = append(body, kv{"command", cmd})
	}
	return 0, body, true
}

func parse(argv []string) args {
	a := args{flags: map[string]string{}}
	for i := 0; i < len(argv); i++ {
		s := argv[i]
		if strings.HasPrefix(s, "--") {
			k := s[2:]
			if i+1 >= len(argv) || strings.HasPrefix(argv[i+1], "--") || booleanFlags[k] {
				a.flags[k] = "true"
			} else {
				a.flags[k] = argv[i+1]
				i++
			}
		} else {
			a.pos = append(a.pos, s)
		}
	}
	return a
}

func readJSON(path string, v any) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

// writeJSON writes JSON.stringify(v, null, 2) + "\n", as the TS CLI does.
func writeJSON(path string, v any) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, []byte(lastro.StringifyIndent(v)+"\n"), 0o644)
}

// ---------------------------------------------------------------------------
// Workspace (same files as the TS CLI's lastro/workspace)
// ---------------------------------------------------------------------------

// legacyFiles are the intent-artifact/v0 workspace files, which proposal/v1 refuses.
var legacyFiles = []string{"intents.json", "spec.json", "proof.json"}

type config struct {
	models map[string]lastro.Model
	// machines are the state-machine models; modelRaw keeps every model as written, for writing it back.
	machines   map[string]lastro.MachineModel
	modelRaw   map[string]json.RawMessage
	modelOrder []string
	drivers    *lastro.DriverConfig
	// subjects keeps the TS CLI's {module, export} entries, from docs/subjects/S-<name>.json in file-name order.
	subjects     json.RawMessage
	subjectNames []string
	refs         map[string]subjectRef
	review       lastro.ProposalPolicy
	enforcement  string
	project      lastro.ProjectConfig
}

// subjectRef is a subject's file without its name.
type subjectRef struct {
	Module string `json:"module"`
	Export string `json:"export,omitempty"`
	// Sources are the files the subject depends on, as path patterns relative to the repository's root: while they do
	// not change, a passed result is reused.
	Sources []string `json:"sources,omitempty"`
	// Exclusive subjects run alone, with no other at the same time.
	Exclusive *bool `json:"exclusive,omitempty"`
}

type workspace struct{ dir string }

func (w workspace) file(parts ...string) string {
	return filepath.Join(append([]string{w.dir}, parts...)...)
}

// configPath is the project's configuration, .lastro.yaml next to .lastro/ (P-essential-config-in-lastro-yaml).
func (w workspace) configPath() string { return filepath.Join(w.root(), lastro.ConfigFile) }

func (w workspace) exists() bool {
	_, err := os.Stat(w.configPath())
	return err == nil
}

// project is .lastro.yaml as read and validated, with its warnings (empty when there is none). A bad file is a
// ConfigError.
func (w workspace) project() (lastro.ProjectConfig, []string, error) {
	b, err := os.ReadFile(w.configPath())
	if err != nil {
		return lastro.ProjectConfig{}, nil, nil
	}
	return lastro.ReadProjectConfig(string(b))
}

// configWarnings are the warnings .lastro.yaml gives (each unknown key); none when it is missing or invalid.
func (w workspace) configWarnings() []string {
	_, warnings, err := w.project()
	if err != nil {
		return nil
	}
	return warnings
}

func (w workspace) legacy() []string {
	out := []string{}
	for _, f := range legacyFiles {
		if _, err := os.Stat(w.file(f)); err == nil {
			out = append(out, f)
		}
	}
	return out
}

func (w workspace) config() (config, error) {
	if !w.exists() {
		return config{}, fail(2, kv{"error", fmt.Sprintf("no workspace at %s: run `lastro-go init`", w.root())})
	}
	pc, _, err := w.project()
	if err != nil {
		return config{}, err
	}
	c := config{models: map[string]lastro.Model{}, machines: map[string]lastro.MachineModel{}, modelRaw: map[string]json.RawMessage{}, review: pc.Policy(), enforcement: pc.EnforcementLevel(), project: pc}
	// The models live one per file in docs/models/M-<name>.json, in file-name order.
	for _, f := range listJSON(w.doc("models")) {
		if !strings.HasPrefix(f, "M-") {
			continue
		}
		m := mustRaw(w.doc("models", f))
		var named struct {
			Name string `json:"name"`
		}
		if err := json.Unmarshal(m, &named); err != nil {
			return config{}, fmt.Errorf("%s: %w", f, err)
		}
		c.modelRaw[named.Name] = m
		c.modelOrder = append(c.modelOrder, named.Name)
		if lastro.IsMachine(m) {
			var mm lastro.MachineModel
			if err := json.Unmarshal(m, &mm); err != nil {
				return config{}, err
			}
			c.machines[named.Name] = mm
			continue
		}
		var mo lastro.Model
		if err := json.Unmarshal(m, &mo); err != nil {
			return config{}, err
		}
		c.models[named.Name] = mo
	}
	if pc.Drivers != nil {
		b, _ := json.Marshal(pc.Drivers)
		c.drivers = &lastro.DriverConfig{}
		_ = json.Unmarshal(b, c.drivers)
	}
	// The subjects live one per file in docs/subjects/S-<name>.json.
	subjects := obj{}
	c.refs = map[string]subjectRef{}
	for _, f := range listJSON(w.doc("subjects")) {
		if !strings.HasPrefix(f, "S-") {
			continue
		}
		var s struct {
			Name string `json:"name"`
			subjectRef
		}
		var types *json.UnmarshalTypeError
		if err := readJSON(w.doc("subjects", f), &s); errors.As(err, &types) && strings.HasSuffix(types.Field, "sources") {
			return config{}, fmt.Errorf("%s: sources accepts a list of path patterns", f)
		} else if errors.As(err, &types) && strings.HasSuffix(types.Field, "exclusive") {
			return config{}, fmt.Errorf("%s: exclusive accepts true or false", f)
		} else if err != nil {
			return config{}, fmt.Errorf("%s: %w", f, err)
		}
		if slices.Contains(s.Sources, "") {
			return config{}, fmt.Errorf("%s: sources accepts a list of path patterns", f)
		}
		c.refs[s.Name] = s.subjectRef
		subjects = append(subjects, kv{s.Name, s.subjectRef})
	}
	c.subjects, _ = json.Marshal(subjects)
	c.subjectNames = lastro.ObjectKeys(c.subjects)
	return c, nil
}

// guidesFolder is .lastro.yaml's demonstrations.guides (P-025), or <docs>/demonstrations (P-026).
func (w workspace) guidesFolder() string {
	pc, _, err := w.project()
	if err == nil && pc.Guides != nil {
		return *pc.Guides
	}
	return w.docsName() + "/demonstrations"
}

// readGuide reads a guide by its path relative to the repository root (the folder holding .lastro/).
func (w workspace) readGuide(path string) (string, bool) {
	b, err := os.ReadFile(filepath.Join(w.root(), filepath.FromSlash(path)))
	if err != nil {
		return "", false
	}
	return string(b), true
}

// writeConfig writes each model to docs/models/M-<name>.json and each subject to docs/subjects/S-<name>.json,
// deleting the files it no longer has; a file whose content is the same is left alone. .lastro.yaml is never touched.
func (w workspace) writeConfig(c config) error {
	sync := func(sub, prefix string, names []string, value func(string) any) error {
		keep := map[string]bool{}
		for _, n := range names {
			f := prefix + "-" + n + ".json"
			keep[f] = true
			path := w.doc(sub, f)
			text := lastro.StringifyIndent(value(n)) + "\n"
			if have, err := os.ReadFile(path); err == nil && string(have) == text {
				continue
			}
			if err := writeJSON(path, value(n)); err != nil {
				return err
			}
		}
		for _, f := range listJSON(w.doc(sub)) {
			if strings.HasPrefix(f, prefix+"-") && !keep[f] {
				_ = os.Remove(w.doc(sub, f))
			}
		}
		return nil
	}
	if err := sync("models", "M", c.modelOrder, func(n string) any {
		if mo, ok := c.models[n]; ok {
			return mo
		}
		return c.modelRaw[n]
	}); err != nil {
		return err
	}
	var refs map[string]subjectRef
	_ = json.Unmarshal(c.subjects, &refs)
	return sync("subjects", "S", c.subjectNames, func(n string) any {
		f := obj{{"name", n}, {"module", refs[n].Module}}
		if refs[n].Export != "" {
			f = append(f, kv{"export", refs[n].Export})
		}
		if refs[n].Sources != nil {
			f = append(f, kv{"sources", refs[n].Sources})
		}
		if refs[n].Exclusive != nil {
			f = append(f, kv{"exclusive", *refs[n].Exclusive})
		}
		return f
	})
}

// setConfigKey sets one key of .lastro.yaml (creating the file), keeping comments and every other line.
func (w workspace) setConfigKey(path []string, value any) error {
	have, _ := os.ReadFile(w.configPath())
	text, err := lastro.SetYamlKey(string(have), path, value)
	if err != nil {
		return err
	}
	_ = os.MkdirAll(w.root(), 0o755)
	return os.WriteFile(w.configPath(), []byte(text), 0o644)
}

// root is the folder that holds the workspace; docs/ and .lastro.yaml are next to .lastro/.
func (w workspace) root() string {
	abs, _ := filepath.Abs(w.dir)
	return filepath.Dir(abs)
}

// docsName is the versioned docs folder: docs/, or the one .lastro.yaml names.
func (w workspace) docsName() string {
	if pc, _, err := w.project(); err == nil && pc.Docs != nil {
		return *pc.Docs
	}
	return "docs"
}

// doc is a path inside the versioned docs folder.
func (w workspace) doc(parts ...string) string {
	return filepath.Join(append([]string{w.root(), w.docsName()}, parts...)...)
}

// initDocs starts the docs folder (an empty feature map) and keeps the workspace out of git: .lastro.yaml and
// docs/ are versioned, .lastro/ is this machine's work in progress.
func (w workspace) initDocs() error {
	if err := os.MkdirAll(w.dir, 0o755); err != nil { // .lastro/, this machine's work in progress
		return err
	}
	if !exists(w.doc("features", "index.json")) {
		if err := writeJSON(w.doc("features", "index.json"), featureIndex(nil)); err != nil {
			return err
		}
	}
	for _, sub := range []string{"proposals", "models", "subjects", "demonstrations"} {
		if err := os.MkdirAll(w.doc(sub), 0o755); err != nil {
			return err
		}
	}
	path := filepath.Join(w.root(), ".gitignore")
	have, _ := os.ReadFile(path)
	base := filepath.Base(w.dir)
	for _, x := range strings.Split(strings.ReplaceAll(string(have), "\r\n", "\n"), "\n") {
		if x = strings.TrimSpace(x); x == base || x == base+"/" || x == "/"+base || x == "/"+base+"/" {
			return nil
		}
	}
	text := string(have)
	if text != "" && !strings.HasSuffix(text, "\n") {
		text += "\n"
	}
	return os.WriteFile(path, []byte(text+base+"/\n"), 0o644)
}

// language is the project's language and what it gives (en-US without a workspace or a setting).
func (w workspace) language() lastro.LanguageChoice {
	pc, _, err := w.project()
	if err != nil || pc.Language == nil {
		return lastro.ResolveLanguage("")
	}
	return lastro.ResolveLanguage(*pc.Language)
}

// drivers runs driven scenarios and properties through the configured drivers, from the folder that holds .lastro/.
func (w workspace) drivers(c config) lastro.DriveRunner {
	abs, _ := filepath.Abs(w.dir)
	return lastro.Drivers{Config: c.drivers, Dir: w.dir, Root: filepath.Dir(abs)}
}

// mustRaw reads a JSON file as raw bytes (nil when it cannot be read).
func mustRaw(path string) json.RawMessage {
	b, _ := os.ReadFile(path)
	return b
}

func listJSON(dir string) []string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	out := []string{}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") {
			out = append(out, e.Name())
		}
	}
	sort.Strings(out)
	return out
}

type proofFile struct {
	path  string
	proof lastro.ProofEntry
}

// featureDirPattern is a feature folder's name: its slug.
var featureDirPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// featureDir is a feature's folder, docs/features/<slug>/.
func (w workspace) featureDir(slug string) string { return w.doc("features", slug) }

// featureDirs lists the feature folders in name order. Features are flat: only <slug>/F-<slug>.json directly under
// features/ counts.
func (w workspace) featureDirs() []string {
	entries, err := os.ReadDir(w.doc("features"))
	if err != nil {
		return nil
	}
	out := []string{}
	for _, e := range entries {
		if e.IsDir() && featureDirPattern.MatchString(e.Name()) && exists(w.doc("features", e.Name(), "F-"+e.Name()+".json")) {
			out = append(out, e.Name())
		}
	}
	sort.Strings(out)
	return out
}

// mapEntry is one feature in docs/features/index.json, the feature map.
type mapEntry struct {
	ID        string           `json:"id"`
	Slug      string           `json:"slug"`
	Name      string           `json:"name"`
	Surfaces  []lastro.Surface `json:"surfaces"`
	DependsOn []string         `json:"dependsOn"`
}

// featureIndex is the feature map: every feature in id order with its surfaces and dependencies.
func featureIndex(entries []mapEntry) obj {
	sort.Slice(entries, func(i, j int) bool { return entries[i].ID < entries[j].ID })
	list := []obj{}
	for _, e := range entries {
		surfaces := e.Surfaces
		if surfaces == nil {
			surfaces = []lastro.Surface{}
		}
		deps := e.DependsOn
		if deps == nil {
			deps = []string{}
		}
		list = append(list, obj{{"id", e.ID}, {"slug", e.Slug}, {"name", e.Name}, {"surfaces", surfaces}, {"dependsOn", deps}})
	}
	return obj{{"features", list}}
}

// featureMap reads docs/features/index.json.
func (w workspace) featureMap() []mapEntry {
	var m struct {
		Features []mapEntry `json:"features"`
	}
	_ = readJSON(w.doc("features", "index.json"), &m)
	return m.Features
}

// writeMapEntry sets (or, with remove, deletes) one feature's entry in the map.
func (w workspace) writeMapEntry(e mapEntry, remove bool) error {
	out := []mapEntry{}
	for _, x := range w.featureMap() {
		if x.ID != e.ID {
			out = append(out, x)
		}
	}
	if !remove {
		out = append(out, e)
	}
	return writeJSON(w.doc("features", "index.json"), featureIndex(out))
}

// proofFiles is every proof file of every feature, in folder and file-name order. A proof belongs to the feature
// whose folder holds it.
func (w workspace) proofFiles() ([]proofFile, error) {
	out := []proofFile{}
	for _, d := range w.featureDirs() {
		var u lastro.Feature
		if err := readJSON(w.doc("features", d, "F-"+d+".json"), &u); err != nil {
			return nil, fmt.Errorf("%s: %w", d, err)
		}
		for _, f := range listJSON(w.doc("features", d, "proofs")) {
			var pr lastro.ProofEntry
			if err := readJSON(w.doc("features", d, "proofs", f), &pr); err != nil {
				return nil, fmt.Errorf("%s: %w", f, err)
			}
			pr.Feature = u.ID
			out = append(out, proofFile{w.doc("features", d, "proofs", f), pr})
		}
	}
	return out, nil
}

// features reads every feature from its folder, with the proofs in its proofs/ and its links from the map.
func (w workspace) features() ([]lastro.Feature, error) {
	files, err := w.proofFiles()
	if err != nil {
		return nil, err
	}
	links := map[string]mapEntry{}
	for _, e := range w.featureMap() {
		links[e.ID] = e
	}
	out := []lastro.Feature{}
	for _, d := range w.featureDirs() {
		var u lastro.Feature
		if err := readJSON(w.doc("features", d, "F-"+d+".json"), &u); err != nil {
			return nil, fmt.Errorf("%s: %w", d, err)
		}
		if l, ok := links[u.ID]; ok {
			if len(l.Surfaces) > 0 {
				u.Surfaces = l.Surfaces
			}
			if len(l.DependsOn) > 0 {
				u.DependsOn = l.DependsOn
			}
		}
		u.Proofs = []lastro.ProofEntry{}
		for _, x := range files {
			if x.proof.Feature == u.ID {
				u.Proofs = append(u.Proofs, x.proof)
			}
		}
		out = append(out, u)
	}
	return out, nil
}

// writeFeature writes a feature's folder: F-<slug>.json, each proof to proofs/, deleting the proof files it no
// longer has; then its entry in the map.
func (w workspace) writeFeature(u lastro.Feature) error {
	history := u.History
	if history == nil {
		history = []string{}
	}
	dir := w.featureDir(u.Slug)
	if err := writeJSON(filepath.Join(dir, "F-"+u.Slug+".json"), featureFile(u, history)); err != nil {
		return err
	}
	keep := map[string]bool{}
	for _, pr := range u.Proofs {
		path := filepath.Join(dir, "proofs", lastro.FileNameOf(pr.ID))
		keep[path] = true
		if err := writeJSON(path, lastro.ProofFile(pr)); err != nil {
			return err
		}
	}
	for _, f := range listJSON(filepath.Join(dir, "proofs")) {
		if path := filepath.Join(dir, "proofs", f); !keep[path] {
			_ = os.Remove(path)
		}
	}
	return w.writeMapEntry(mapEntry{u.ID, u.Slug, u.Name, u.Surfaces, u.DependsOn}, false)
}

// removeFeature deletes a feature's whole folder, its proofs and demonstrations with it, and its entry in the map.
func (w workspace) removeFeature(u lastro.Feature) {
	_ = os.RemoveAll(w.featureDir(u.Slug))
	_ = w.writeMapEntry(mapEntry{ID: u.ID}, true)
}

// writeDemonstrations replaces a feature's demonstrations/ with these files (the after of the proposal that changed it).
func (w workspace) writeDemonstrations(slug string, files []string) error {
	dir := filepath.Join(w.featureDir(slug), "demonstrations")
	_ = os.RemoveAll(dir)
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(dir, filepath.Base(f)), b, 0o644); err != nil {
			return err
		}
	}
	return nil
}

func (w workspace) proposals() ([]lastro.Proposal, error) {
	out := []lastro.Proposal{}
	for _, f := range listJSON(w.file("proposals")) {
		// A proposal's demonstrations sit next to it, but are not a proposal.
		if strings.HasSuffix(f, ".demonstrations.json") {
			continue
		}
		var p lastro.Proposal
		if err := readJSON(w.file("proposals", f), &p); err != nil {
			return nil, fmt.Errorf("%s: %w", f, err)
		}
		out = append(out, p)
	}
	return out, nil
}

// proposal finds a proposal by id ("P-<slug>") or slug; without one, the latest that is not applied or closed.
func (w workspace) proposal(ref string) (lastro.Proposal, error) {
	all, err := w.proposals()
	if err != nil {
		return lastro.Proposal{}, err
	}
	if ref == "" {
		for i := len(all) - 1; i >= 0; i-- {
			if all[i].Status != "applied" && all[i].Status != "closed" {
				return all[i], nil
			}
		}
		return lastro.Proposal{}, fail(2, kv{"error", "no open proposal: run `lastro-go propose <prose-file>`"})
	}
	for _, p := range all {
		if p.ID == ref || p.Slug == ref {
			return p, nil
		}
	}
	return lastro.Proposal{}, fail(2, kv{"error", "no proposal " + ref})
}

// proposalPath is a proposal's local file (.lastro/proposals/P-<slug><ext>); its prose, ".md", is the versioned
// docs/proposals/P-<slug>.md.
func (w workspace) proposalPath(p lastro.Proposal, ext string) string {
	if ext == ".md" {
		return w.doc("proposals", p.ID+".md")
	}
	return w.file("proposals", p.ID+ext)
}

// proposalFiles is a proposal's local files (record, logs, summary, snapshots), by their path inside the workspace folder.
func (w workspace) proposalFiles(p lastro.Proposal) ([]lastro.LocalFile, error) {
	out := []lastro.LocalFile{}
	for _, ext := range lastro.ProposalRecordFiles() {
		if b, err := os.ReadFile(w.proposalPath(p, ext)); err == nil {
			out = append(out, lastro.LocalFile{Path: "proposals/" + p.ID + ext, Bytes: b})
		}
	}
	root := w.file("docs", p.ID)
	if !exists(root) {
		return out, nil
	}
	err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(w.dir, path)
		if err != nil {
			return err
		}
		out = append(out, lastro.LocalFile{Path: filepath.ToSlash(rel), Bytes: b})
		return nil
	})
	return out, err
}

// replaceProposalFiles replaces a proposal's local files with these, then regenerates its prose.
func (w workspace) replaceProposalFiles(p lastro.Proposal, files []lastro.LocalFile) error {
	// An older version's receipt goes too: it would describe the proposal that was here.
	for _, ext := range append(lastro.ProposalRecordFiles(), ".receipt.md") {
		_ = os.Remove(w.proposalPath(p, ext))
	}
	if err := os.RemoveAll(w.file("docs", p.ID)); err != nil {
		return err
	}
	for _, f := range files {
		path := w.file(strings.Split(f.Path, "/")...)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(path, f.Bytes, 0o644); err != nil {
			return err
		}
	}
	md := w.proposalPath(p, ".md")
	if err := os.MkdirAll(filepath.Dir(md), 0o755); err != nil {
		return err
	}
	return os.WriteFile(md, []byte(lastro.ProposalMarkdown(p)), 0o644)
}

// writeProposal writes a proposal and its Markdown, and logs its stage in P-<slug>.stages.jsonl when the stage
// changed (P-017).
func (w workspace) writeProposal(p lastro.Proposal) error {
	path := w.proposalPath(p, ".json")
	var before *lastro.Proposal
	var prev lastro.Proposal
	if _, err := os.Stat(path); err == nil && readJSON(path, &prev) == nil {
		before = &prev
	}
	if err := writeJSON(path, p); err != nil {
		return err
	}
	md := w.proposalPath(p, ".md")
	if err := os.MkdirAll(filepath.Dir(md), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(md, []byte(lastro.ProposalMarkdown(p)), 0o644); err != nil {
		return err
	}
	rec := lastro.StageRecordOf(before, p, time.Now().UTC().Format("2006-01-02T15:04:05.000Z"))
	if rec == nil {
		return nil
	}
	b, err := json.Marshal(rec)
	if err != nil {
		return err
	}
	f, err := os.OpenFile(w.proposalPath(p, ".stages.jsonl"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = f.Write(append(b, '\n'))
	return err
}

// demonstrationSet is a proposal's P-<slug>.demonstrations.json (none yet: an empty set).
func (w workspace) demonstrationSet(p lastro.Proposal) (lastro.DemonstrationSet, error) {
	set := lastro.DemonstrationSet{Proposal: p.ID, Demonstrations: []lastro.Demonstration{}}
	path := w.proposalPath(p, ".demonstrations.json")
	if _, err := os.Stat(path); err != nil {
		return set, nil
	}
	err := readJSON(path, &set)
	return set, err
}

func (w workspace) writeDemonstrationSet(p lastro.Proposal, set lastro.DemonstrationSet) error {
	return writeJSON(w.proposalPath(p, ".demonstrations.json"), set)
}

// demonstrationSetup is .lastro/demonstrations/setup.json: the repository's demonstration tools and their status.
func (w workspace) demonstrationSetup() (lastro.DemonstrationSetup, error) {
	setup := lastro.DemonstrationSetup{Tools: []lastro.DemonstrationTool{}}
	path := w.file("demonstrations", "setup.json")
	if _, err := os.Stat(path); err != nil {
		return setup, nil
	}
	err := readJSON(path, &setup)
	return setup, err
}

func (w workspace) writeDemonstrationSetup(setup lastro.DemonstrationSetup) error {
	return writeJSON(w.file("demonstrations", "setup.json"), setup)
}

// demoSummary is a proposal's demonstrations as the CLI prints them.
func demoSummary(set lastro.DemonstrationSet) []obj {
	out := []obj{}
	for _, d := range set.Demonstrations {
		var intent any
		if d.Intent != "" {
			intent = d.Intent
		}
		o := obj{{"intent", intent}, {"feature", d.Feature}, {"kind", d.Kind}, {"status", d.Status}}
		if d.Stale {
			o = append(o, kv{"stale", true})
		}
		out = append(out, o)
	}
	return out
}

// appendRun adds one line to P-<slug>.runs.jsonl: every prove run, with its time and commit.
func (w workspace) appendRun(p lastro.Proposal, run lastro.ProposalRun) error {
	path := w.proposalPath(p, ".runs.jsonl")
	n := 1
	if b, err := os.ReadFile(path); err == nil {
		for _, l := range strings.Split(string(b), "\n") {
			if strings.TrimSpace(l) != "" {
				n++
			}
		}
	}
	line := obj{{"run", n}, {"at", time.Now().UTC().Format("2006-01-02T15:04:05.000Z")}}
	root := filepath.Dir(w.dir)
	if out, err := exec.Command("git", "-C", root, "rev-parse", "HEAD").Output(); err == nil {
		line = append(line, kv{"commit", strings.TrimSpace(string(out))})
		if st, err := exec.Command("git", "-C", root, "status", "--porcelain").Output(); err == nil && strings.TrimSpace(string(st)) != "" {
			line = append(line, kv{"dirty", true})
		}
	}
	line = append(line, kv{"ok", run.OK}, kv{"outcomes", nonNil(run.Outcomes)}, kv{"regressions", nonNil(run.Regressions)},
		kv{"notRun", nonNil(run.NotRun)}, kv{"replacedStillPass", nonNil(run.ReplacedStillPass)}, kv{"unproved", nonNil(run.Unproved)})
	if run.EnginesAgree != nil {
		line = append(line, kv{"enginesAgree", *run.EnginesAgree})
	}
	f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = f.WriteString(lastro.Stringify(line) + "\n")
	return err
}

// ---------------------------------------------------------------------------
// LLM
// ---------------------------------------------------------------------------

// handoffAsk writes a deterministic request file per question and reads the answer next to it.
func handoffAsk(dir string) lastro.AskJSON {
	return func(_ context.Context, req lastro.AskRequest) (json.RawMessage, error) {
		id := lastro.HandoffID(req)
		answer := filepath.Join(dir, "llm", id+".answer.json")
		if b, err := os.ReadFile(answer); err == nil {
			return json.RawMessage(b), nil
		}
		request := filepath.Join(dir, "llm", id+".request.json")
		err := writeJSON(request, obj{
			{"instructions", fmt.Sprintf(`Act as the system described in "system". Read "user". Write ONLY a JSON value matching "schema" to %s, then run the same lastro command again.`, answer)},
			{"step", req.Step}, {"system", req.System}, {"user", req.User}, {"schema", req.Schema},
		})
		if err != nil {
			return nil, err
		}
		return nil, fail(3, kv{"status", "needs-llm"}, kv{"step", req.Step}, kv{"request", request}, kv{"answer", answer})
	}
}

func pickAsk(a args, dir string) (lastro.AskJSON, error) {
	mode := a.flags["llm"]
	if mode == "" {
		mode = "handoff"
		if os.Getenv("ANTHROPIC_API_KEY") != "" {
			mode = "anthropic"
		}
	}
	// Every AI step writes in the project's language (P-013): the system prompt names it.
	language := workspace{dir}.language().AI
	switch mode {
	case "anthropic":
		return lastro.LanguageAsk(claude.Ask(claude.Options{}), language), nil
	case "handoff":
		return lastro.LanguageAsk(handoffAsk(dir), language), nil
	}
	return nil, fail(2, kv{"error", "unknown --llm " + mode})
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

// section is the body of the Markdown section whose heading is title, up to the next heading of the same or a higher level.
func section(markdown, title string) (string, error) {
	lines := strings.Split(markdown, "\n")
	heading := regexp.MustCompile(`^(#{1,6})\s`)
	norm := func(s string) string { return strings.ToLower(strings.TrimSpace(s)) }
	start := -1
	for i, l := range lines {
		if heading.MatchString(l) && norm(strings.TrimLeft(l, "#")) == norm(title) {
			start = i
			break
		}
	}
	if start < 0 {
		return "", fail(2, kv{"error", fmt.Sprintf("no section %q", title)})
	}
	level := len(heading.FindStringSubmatch(lines[start])[1])
	end := len(lines)
	for i := start + 1; i < len(lines); i++ {
		if m := heading.FindStringSubmatch(lines[i]); m != nil && len(m[1]) <= level {
			end = i
			break
		}
	}
	return strings.Join(lines[start+1:end], "\n"), nil
}

// summary is one proposal as the CLI prints it, key for key the TS CLI's summary().
func summary(p lastro.Proposal, features []lastro.Feature) []kv {
	described := map[string]string{}
	for _, u := range features {
		for _, x := range u.Proofs {
			described[x.ID] = x.Description
		}
	}
	pending := lastro.PendingProposal(p)
	changes := []obj{}
	for _, c := range p.Features {
		o := obj{{"feature", c.Feature}, {"slug", c.Slug}, {"change", c.Change}, {"name", c.Name}}
		if c.Stale != nil && *c.Stale {
			o = append(o, kv{"stale", true})
		}
		changes = append(changes, append(o, kv{"intents", nonNil(c.Intents)}))
	}
	intents := []obj{}
	for _, i := range p.Intents {
		replaces := []obj{}
		also := []obj{}
		for k, a := range i.Affects() {
			if k > 0 {
				also = append(also, obj{{"change", a.Change}, {"feature", a.Feature}})
			}
			for _, r := range a.Replaces {
				var d any
				if s, ok := described[r.Proof]; ok {
					d = s
				}
				replaces = append(replaces, obj{{"proof", r.Proof}, {"reason", r.Reason}, {"description", d}})
			}
		}
		entry := obj{{"id", i.ID}, {"change", i.Change}, {"feature", i.Feature}}
		if len(also) > 0 {
			entry = append(entry, kv{"also", also})
		}
		entry = append(entry, kv{"status", i.Status}, kv{"approvals", nonNil(i.Approvals)},
			kv{"name", i.Name}, kv{"description", i.Description}, kv{"provability", i.Provability}, kv{"replaces", replaces})
		if i.Previous != nil {
			entry = append(entry, kv{"previous", i.Previous})
		}
		if len(i.Views) > 0 {
			views := []obj{}
			for _, v := range i.Views {
				views = append(views, obj{{"kind", v.Kind}, {"title", v.Title}})
			}
			entry = append(entry, kv{"views", views})
		}
		intents = append(intents, entry)
	}
	decisions := []obj{}
	for _, d := range p.Decisions {
		labels := []string{}
		for _, o := range d.Options {
			labels = append(labels, o.Label)
		}
		var chosen any
		if d.Chosen != nil {
			chosen = *d.Chosen
		}
		decisions = append(decisions, obj{{"id", d.ID}, {"origin", d.Origin}, {"question", d.Question}, {"options", labels}, {"chosen", chosen}, {"recommended", d.Recommended}})
	}
	threads := []obj{}
	for _, t := range p.Threads {
		if !t.Resolved {
			threads = append(threads, obj{{"id", t.ID}, {"on", t.On}, {"by", t.By}, {"comments", nonNil(t.Comments)}})
		}
	}
	proofs := []obj{}
	for _, x := range p.Proofs {
		o := obj{{"id", x.ID}, {"intent", x.Intent}, {"feature", x.Feature}, {"kind", x.Check.Kind}, {"description", x.Description}, {"status", x.Status}}
		if len(x.Replaces) > 0 {
			o = append(o, kv{"replaces", x.Replaces})
		}
		proofs = append(proofs, o)
	}
	return append([]kv{
		{"proposal", obj{{"id", p.ID}, {"slug", p.Slug}, {"name", p.Name}, {"status", p.Status}, {"stage", lastro.ProposalStageOf(p)}, {"submittedBy", p.SubmittedBy}, {"policy", p.Policy}, {"approved", p.Hash != ""}}},
		{"features", changes}, {"intents", intents}, {"decisions", decisions}, {"threads", threads}, {"supersedes", nonNil(p.Supersedes)},
		{"proofs", proofs}, {"pending", nonNil(pending)}, {"ready", p.Status != "draft" && len(pending) == 0},
	}, append(lifecycleOf(p), evidenceOf(p)...)...)
}

// lifecycleOf is the revision, the changes of the last one, the linked pull requests and the seal (as the TS CLI prints them).
func lifecycleOf(p lastro.Proposal) []kv {
	out := []kv{{"revision", lastro.RevisionOf(p)}}
	if n := len(p.Revisions); n > 0 {
		last := p.Revisions[n-1]
		out = append(out, kv{"lastRevision", obj{{"added", nonNil(last.Added)}, {"changed", nonNil(last.Changed)}, {"removed", nonNil(last.Removed)}}})
	}
	return append(out, kv{"pullRequests", nonNil(p.PullRequests)}, kv{"sealed", lastro.IsSealed(p)})
}

// evidenceOf is what a proof run leaves to review: the snapshots taken, the sign-offs due and the unexpected changes.
func evidenceOf(p lastro.Proposal) []kv {
	if len(p.Snapshots) == 0 && p.LastRun == nil {
		return nil
	}
	due := lastro.DueOf(p)
	paths := []string{}
	for _, x := range p.Snapshots {
		paths = append(paths, x.Path)
	}
	unexpected := []obj{}
	for _, u := range p.Unexpected {
		unexpected = append(unexpected, obj{{"id", u.ID}, {"intent", u.Intent}, {"input", u.Input}, {"before", orNull(u.Before)}, {"after", orNull(u.After)}, {"acceptedBy", nonNil(u.AcceptedBy)}})
	}
	return []kv{{"evidence", obj{{"snapshots", paths}, {"signoffsDue", due.Signoffs}, {"unexpected", unexpected}, {"changesRequested", due.ChangesRequested}, {"judgment", lastro.JudgmentIntents(p)}}}}
}

func orNull(r json.RawMessage) any {
	if len(r) == 0 {
		return nil
	}
	return r
}

func runBody(run lastro.ProposalRun) []kv {
	failures, notRun := []lastro.ProofOutcome{}, []lastro.ProofOutcome{}
	for _, x := range run.Outcomes {
		if x.Role != "superseded" && x.Verdict == "not-run" {
			notRun = append(notRun, x)
		} else if x.Role != "superseded" && !x.Passed {
			failures = append(failures, x)
		}
	}
	var agree any
	if run.EnginesAgree != nil {
		agree = *run.EnginesAgree
	}
	return append([]kv{{"ok", run.OK}, {"enginesAgree", agree}, {"failures", failures}, {"notRun", notRun}, {"regressions", nonNil(run.Regressions)},
		{"replacedStillPass", nonNil(run.ReplacedStillPass)}, {"unproved", nonNil(run.Unproved)}}, reusedBody(run.Outcomes)...)
}

// reusedBody is the results reused from earlier runs, when there are any: each proof with the date of the run it comes from.
func reusedBody(outcomes []lastro.ProofOutcome) []kv {
	if reused := lastro.ReusedOf(outcomes); len(reused) > 0 {
		return []kv{{"reused", reused}}
	}
	return nil
}

func run(ctx context.Context, argv []string) (int, obj) { return runWith(ctx, argv, nil) }

// runWith runs one command. The human-readable fields of the answer (error, note, warnings, pending) come in the
// project's language (P-013); a language Lastro does not ship adds a warning saying its texts fell back to en-US.
func runWith(ctx context.Context, argv []string, emit emitter) (int, obj) {
	if code, body, ok := help(argv); ok {
		return code, body
	}
	code, body := dispatchAll(ctx, argv, emit)
	a := parse(argv)
	dir := a.flags["dir"]
	if dir == "" {
		dir = ".lastro"
	}
	dir, _ = filepath.Abs(dir)
	return code, localizeBody(workspace{dir}.language(), body, workspace{dir}.configWarnings()...)
}

// localizeBody adds each unknown key of .lastro.yaml, then the language fallback, to the answer's warnings and
// translates its human-readable fields.
func localizeBody(lang lastro.LanguageChoice, body obj, configWarnings ...string) obj {
	extra := append([]string{}, configWarnings...)
	if lang.Warning != "" {
		extra = append(extra, lang.Warning)
	}
	if len(extra) > 0 {
		found := false
		for i, x := range body {
			if x.k == "warnings" {
				if ws, ok := x.v.([]string); ok {
					body[i].v, found = append(append([]string{}, ws...), extra...), true
				}
			}
		}
		if !found {
			body = append(body, kv{"warnings", extra})
		}
	}
	if lang.Texts == lastro.DefaultLanguage {
		return body
	}
	out := make(obj, len(body))
	for i, x := range body {
		out[i] = x
		switch v := x.v.(type) {
		case string:
			if x.k == "error" || x.k == "note" {
				out[i].v = localizeCLI(lang.Texts, v)
			}
		case []string:
			if x.k == "warnings" || x.k == "pending" {
				tr := make([]string, len(v))
				for j, s := range v {
					tr[j] = localizeCLI(lang.Texts, s)
				}
				out[i].v = tr
			}
		}
	}
	return out
}

// localizeCLI translates a message with the TS CLI's table: the commands it names are `lastro-go` here, `lastro` there.
func localizeCLI(language, text string) string {
	return strings.ReplaceAll(lastro.LocalizeMessage(language, strings.ReplaceAll(text, "`lastro-go ", "`lastro ")), "`lastro ", "`lastro-go ")
}

func dispatchAll(ctx context.Context, argv []string, emit emitter) (int, obj) {
	code, body, err := dispatch(ctx, parse(argv), emit)
	if err != nil {
		var e *exit
		var pe *lastro.ProposalError
		switch {
		case errors.As(err, &e):
			return e.code, e.body
		case errors.As(err, &pe):
			return 1, obj{{"status", "refused"}, {"problems", pe.Problems}}
		}
		return 2, obj{{"error", err.Error()}}
	}
	return code, body
}

// runOptions is what prove and regress run with. The code under proof, by subject name: one program (--cmd, JSON
// lines; one process per pair running at the same time) or one recorded table (--table), asked once per input; --jobs
// pairs at a time; the pairs in which nothing changed reused, unless --fresh.
func runOptions(ctx context.Context, ws workspace, a args, cfg config, rust lastro.RustProver, emit emitter) (lastro.RunOptions, func(), error) {
	none := lastro.RunOptions{}
	jobs, err := resolveJobs(a, cfg.project.Jobs)
	if err != nil {
		return none, nil, err
	}
	names := cfg.subjectNames
	if len(names) > 1 {
		return none, nil, fail(2, kv{"error", fmt.Sprintf("the workspace declares %d subjects (%s); lastro-go proves exactly one per run", len(names), strings.Join(names, ", "))})
	}
	name := "default"
	if len(names) == 1 {
		name = names[0]
	} else if len(cfg.modelOrder) > 0 {
		name = cfg.modelOrder[0]
	}
	var subject lastro.Subject
	stop := func() {}
	switch {
	case a.flags["table"] != "":
		var rows []lastro.Row
		if err := readJSON(a.flags["table"], &rows); err != nil {
			return none, nil, err
		}
		subject = lastro.TableSubject(rows)
	case a.flags["cmd"] != "":
		if _, err := exec.LookPath("sh"); err != nil {
			return none, nil, err
		}
		subject, stop = processPool(func() (lastro.Subject, func() error, error) {
			return lastro.ProcessSubject(ctx, "sh", "-c", a.flags["cmd"])
		})
	default:
		return none, nil, fail(2, kv{"error", `the code under proof is missing: --cmd "<command>" (JSON lines) or --table rows.json`})
	}
	if emit != nil {
		inner, runs := subject, 0
		var mu sync.Mutex
		subject = func(in lastro.Env) (lastro.Env, error) {
			mu.Lock()
			runs++
			if runs%streamProgressEvery == 0 {
				emit(obj{{"event", "progress"}, {"runs", runs}})
			}
			mu.Unlock()
			return inner(in)
		}
	}
	table := lastro.NewInputTable(subject)
	exclusive := map[string]bool{}
	for n, ref := range cfg.refs {
		exclusive[n] = ref.Exclusive != nil && *ref.Exclusive
	}
	prover := ""
	if p, ok := rust.(*lastro.ExecProver); ok {
		prover = p.Path
	}
	return lastro.RunOptions{
		Subjects: map[string]lastro.Subject{name: table.Run}, Models: cfg.models, Machines: cfg.machines, Drive: ws.drivers(cfg), Rust: rust,
		Jobs: jobs, Exclusive: exclusive, Reuse: newReuseStore(ws, cfg, a, table, prover),
	}, stop, nil
}

// proverWarnings is the "warnings" of prove and regress: that lastro-prove was not found, when it was not.
func proverWarnings(rust lastro.RustProver) obj {
	if rust != nil {
		return nil
	}
	return obj{{"warnings", []string{lastro.RustProverMissing}}}
}

func rustProver(a args) lastro.RustProver {
	if p := a.flags["prover"]; p != "" {
		return &lastro.ExecProver{Path: p}
	}
	if p := lastro.FindRustProver(); p != nil {
		return p
	}
	return nil
}

// withProposalModels is the config's models plus the ones a bootstrap proposal adds (its setup).
func withProposalModels(cfg map[string]lastro.Model, p lastro.Proposal) map[string]lastro.Model {
	models := map[string]lastro.Model{}
	for k, m := range cfg {
		models[k] = m
	}
	if len(p.Setup) > 0 {
		var s struct {
			Models map[string]lastro.Model `json:"models"`
		}
		if json.Unmarshal(p.Setup, &s) == nil {
			for k, m := range s.Models {
				models[k] = m
			}
		}
	}
	return models
}

// writeSummary writes the proposal's summary next to its record, in the project's language.
func writeSummary(ws workspace, p lastro.Proposal, features []lastro.Feature) (string, error) {
	path := ws.proposalPath(p, ".summary.md")
	return path, os.WriteFile(path, []byte(lastro.RenderProposalSummary(p, features, ws.language().Language)), 0o644)
}

// refreshSummary keeps the summary true after a review action: written again, only when prove already wrote it.
func refreshSummary(ws workspace, p lastro.Proposal, features []lastro.Feature) error {
	if _, err := os.Stat(ws.proposalPath(p, ".summary.md")); err != nil {
		return nil
	}
	_, err := writeSummary(ws, p, features)
	return err
}

// exitFor is a run's exit code: 1 only when proofs failed under the required enforcement level.
func exitFor(ok bool, level string) int {
	if ok || level != "required" {
		return 0
	}
	return 1
}

func setup(cfg config) lastro.ProofSetup {
	subjects := cfg.subjectNames
	if len(subjects) == 0 {
		subjects = cfg.modelOrder
	}
	return lastro.ProofSetup{Models: cfg.models, Machines: cfg.machines, ModelOrder: cfg.modelOrder, Subjects: subjects}
}

func dispatch(ctx context.Context, a args, emit emitter) (int, obj, error) {
	dir := a.flags["dir"]
	if dir == "" {
		dir = ".lastro"
	}
	dir, _ = filepath.Abs(dir)
	ws := workspace{dir}
	cmd, rest := "", []string{}
	if len(a.pos) > 0 {
		cmd, rest = a.pos[0], a.pos[1:]
	}
	arg := func(xs []string, i int) string {
		if i < len(xs) {
			return xs[i]
		}
		return ""
	}
	if cmd != "" && cmd != "init" {
		if legacy := ws.legacy(); len(legacy) > 0 {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("%s holds %s from the old workspace format, which this version does not read. Delete them and run `lastro-go propose <prose-file>` again.", ws.dir, strings.Join(legacy, ", "))}, kv{"legacy", legacy})
		}
	}
	// A .lastro.yaml that is not valid stops every command (exit 2), naming the key and what it accepts.
	if _, _, err := ws.project(); err != nil {
		return 0, nil, fail(2, kv{"error", err.Error()})
	}
	if cmd == "plan" || cmd == "spec" {
		return 0, nil, fail(2, kv{"error", fmt.Sprintf("`lastro-go %s` was replaced: use `lastro-go propose`, `lastro-go review` and `lastro-go derive`", cmd)}, kv{"usage", usage})
	}

	switch cmd {
	case "init":
		// Without --model the workspace starts empty: proposals can be written and reviewed, and a bootstrap brings models later.
		hasModel := a.flags["model"] != "" && a.flags["model"] != "true"
		if s := a.flags["subject"]; s != "" && s != "true" && !hasModel {
			return 0, nil, fail(2, kv{"error", "--subject needs --model <model.json>"})
		}
		var model lastro.Model
		if hasModel {
			if err := readJSON(a.flags["model"], &model); err != nil {
				return 0, nil, err
			}
		}
		cfg := config{models: map[string]lastro.Model{}, machines: map[string]lastro.MachineModel{}, modelRaw: map[string]json.RawMessage{}, subjects: json.RawMessage("{}"), review: lastro.DefaultPolicy, enforcement: "required"}
		if ws.exists() {
			var err error
			if cfg, err = ws.config(); err != nil {
				return 0, nil, err
			}
		}
		if hasModel {
			_, known := cfg.models[model.Name]
			_, knownMachine := cfg.machines[model.Name]
			if !known && !knownMachine {
				cfg.modelOrder = append(cfg.modelOrder, model.Name)
			}
			if raw := mustRaw(a.flags["model"]); lastro.IsMachine(raw) {
				// A state machine is kept as written.
				var m lastro.MachineModel
				_ = json.Unmarshal(raw, &m)
				delete(cfg.models, model.Name)
				cfg.machines[model.Name], cfg.modelRaw[model.Name] = m, raw
			} else {
				cfg.models[model.Name] = model
			}
		}
		if s := a.flags["subject"]; hasModel && s != "" && s != "true" {
			module, exp, _ := strings.Cut(s, "#")
			name := a.flags["subject-name"]
			if name == "" {
				name = model.Name
			}
			ref := subjectRef{Module: module, Export: exp, Sources: cfg.refs[name].Sources, Exclusive: cfg.refs[name].Exclusive}
			subjects := obj{}
			var existing map[string]json.RawMessage
			_ = json.Unmarshal(cfg.subjects, &existing)
			replaced := false
			for _, k := range cfg.subjectNames {
				if k == name {
					subjects, replaced = append(subjects, kv{k, ref}), true
				} else {
					subjects = append(subjects, kv{k, existing[k]})
				}
			}
			if !replaced {
				subjects = append(subjects, kv{name, ref})
			}
			b, _ := json.Marshal(subjects)
			cfg.subjects, cfg.subjectNames = b, lastro.ObjectKeys(b)
		}
		approvals := 0
		if s, ok := a.flags["approvals"]; ok {
			n, err := strconv.Atoi(s)
			if err != nil {
				return 0, nil, fail(2, kv{"error", "--approvals needs a number"})
			}
			approvals = max(1, n)
		}
		language := ""
		if tag, ok := a.flags["language"]; ok {
			if tag == "true" {
				return 0, nil, fail(2, kv{"error", "language needs a BCP 47 tag, such as en-US or pt-BR"})
			}
			if !lastro.IsLanguageTag(tag) {
				return 0, nil, fail(2, kv{"error", tag + " is not a BCP 47 tag, such as en-US or pt-BR"})
			}
			language = lastro.NormalizeLanguage(tag)
		}
		cannot := a.flags["submitter-cannot-approve"] == "true"
		// A new project gets its .lastro.yaml with the language, the review policy and the enforcement level written;
		// in one that has it, init changes only the keys asked for.
		if !ws.exists() {
			lang := language
			if lang == "" {
				lang = lastro.DefaultLanguage
			}
			_ = os.MkdirAll(ws.root(), 0o755)
			if err := os.WriteFile(ws.configPath(), []byte(lastro.InitialYaml(lang, max(1, approvals), !cannot)), 0o644); err != nil {
				return 0, nil, err
			}
		} else {
			for _, x := range []struct {
				on   bool
				path []string
				v    any
			}{{language != "", []string{"language"}, language}, {approvals > 0, []string{"review", "approvals"}, approvals}, {cannot, []string{"review", "submitterCanApprove"}, false}} {
				if x.on {
					if err := ws.setConfigKey(x.path, x.v); err != nil {
						return 0, nil, err
					}
				}
			}
		}
		if err := ws.writeConfig(cfg); err != nil {
			return 0, nil, err
		}
		if err := ws.initDocs(); err != nil {
			return 0, nil, err
		}
		after, err := ws.config()
		if err != nil {
			return 0, nil, err
		}
		return 0, obj{{"status", "initialized"}, {"dir", ws.dir}, {"config", ws.configPath()}, {"docs", ws.doc()}, {"models", nonNil(after.modelOrder)}, {"subjects", nonNil(after.subjectNames)}, {"review", after.review}, {"enforcement", after.enforcement}, {"language", ws.language().Language}}, nil

	case "config":
		// lastro-go config [<key> [<value>]]: print the configuration, or one key, or change one key of .lastro.yaml.
		if !ws.exists() {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("no workspace at %s: run `lastro-go init` first", ws.root())})
		}
		key, value, hasValue := arg(rest, 0), arg(rest, 1), len(rest) > 1
		if len(rest) == 0 {
			c, err := ws.config()
			if err != nil {
				return 0, nil, err
			}
			body := obj{{"status", "config"}, {"file", ws.configPath()}, {"language", ws.language().Language}, {"review", c.review}, {"proofs", obj{{"enforcement", c.enforcement}}}, {"docs", ws.docsName()}, {"demonstrations", obj{{"guides", ws.guidesFolder()}}}}
			if c.project.Plugin != nil {
				body = append(body, kv{"plugin", *c.project.Plugin})
			}
			return 0, body, nil
		}
		if key == "language" {
			status := "config"
			if hasValue {
				if !lastro.IsLanguageTag(value) {
					return 0, nil, fail(2, kv{"error", value + " is not a BCP 47 tag, such as en-US or pt-BR"})
				}
				if err := ws.setConfigKey([]string{"language"}, lastro.NormalizeLanguage(value)); err != nil {
					return 0, nil, err
				}
				status = "configured"
			}
			lang := ws.language()
			return 0, obj{{"status", status}, {"language", lang.Language}, {"texts", lang.Texts}, {"shipped", lastro.ShippedLanguages}}, nil
		}
		settable := map[string]struct {
			path    []string
			read    func(string) any
			accepts string
		}{
			"review.approvals": {[]string{"review", "approvals"}, func(v string) any {
				if n, err := strconv.Atoi(v); err == nil {
					return max(1, n)
				}
				return nil
			}, "a whole number"},
			"review.submitterCanApprove": {[]string{"review", "submitterCanApprove"}, func(v string) any {
				if v == "true" || v == "false" {
					return v == "true"
				}
				return nil
			}, "true or false"},
			"proofs.enforcement": {[]string{"proofs", "enforcement"}, func(v string) any {
				for _, l := range lastro.EnforcementLevels {
					if v == l {
						return v
					}
				}
				return nil
			}, strings.Join(lastro.EnforcementLevels, ", ")},
		}
		s, ok := settable[key]
		if !ok {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("unknown config key %s: use language, review.approvals, review.submitterCanApprove, proofs.enforcement", key)}, kv{"usage", usage})
		}
		c, err := ws.config()
		if err != nil {
			return 0, nil, err
		}
		if !hasValue {
			var current any = c.enforcement
			if s.path[0] == "review" {
				current = c.review.Approvals
				if s.path[1] == "submitterCanApprove" {
					current = c.review.SubmitterCanApprove
				}
			}
			return 0, obj{{"status", "config"}, {"key", key}, {"value", current}}, nil
		}
		v := s.read(value)
		if v == nil {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("%s: %s accepts %s, not %q", lastro.ConfigFile, key, s.accepts, value)})
		}
		if err := ws.setConfigKey(s.path, v); err != nil {
			return 0, nil, err
		}
		return 0, obj{{"status", "configured"}, {"key", key}, {"value", v}}, nil

	case "propose":
		cfg, err := ws.config()
		if err != nil {
			return 0, nil, err
		}
		if len(rest) == 0 {
			return 0, nil, fail(2, kv{"error", "propose needs a prose file"})
		}
		proseFile, _ := filepath.Abs(rest[0])
		b, err := os.ReadFile(proseFile)
		if err != nil {
			return 0, nil, err
		}
		text := string(b)
		if s := a.flags["section"]; s != "" {
			if text, err = section(text, s); err != nil {
				return 0, nil, err
			}
		}
		prose := lastro.ProseOf(text)
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		// A prose file in docs/proposals/ named P-<slug>.md names its proposal: re-extract it if it exists.
		var named []string
		if filepath.Dir(proseFile) == ws.doc("proposals") {
			named = regexp.MustCompile(`^(P-[a-z0-9]+(?:-[a-z0-9]+)*)\.md$`).FindStringSubmatch(filepath.Base(proseFile))
		}
		var previous *lastro.Proposal
		if ref := a.flags["proposal"]; ref != "" {
			p, err := ws.proposal(ref)
			if err != nil {
				return 0, nil, err
			}
			previous = &p
		} else if named != nil {
			all, err := ws.proposals()
			if err != nil {
				return 0, nil, err
			}
			for i := range all {
				if all[i].ID == named[1] {
					previous = &all[i]
				}
			}
		}
		id := ""
		if previous != nil {
			id = previous.ID
		} else if named != nil {
			id = named[1]
		}
		submittedBy := a.flags["as"]
		if submittedBy == "" && previous != nil {
			submittedBy = previous.SubmittedBy
		}
		if submittedBy == "" {
			submittedBy = os.Getenv("LASTRO_USER")
		}
		if submittedBy == "" {
			submittedBy = "submitter"
		}
		if previous != nil && lastro.IsSealed(*previous) {
			return 0, nil, fail(1, kv{"status", "sealed"}, kv{"error", previous.ID + " is sealed: its pull requests are merged. Write the next change as a new proposal"}, kv{"pullRequests", previous.PullRequests})
		}
		if previous != nil && previous.Status == "closed" {
			return 0, nil, fail(1, kv{"status", "closed"}, kv{"error", previous.ID + " is closed: write the next change as a new proposal"})
		}
		// Amending an applied proposal: its apply is taken back first, so it is read against the features it changed.
		var takenBack obj
		if previous != nil && previous.Status == "applied" {
			back, restored, written, removed, err := lastro.UnapplyProposal(*previous, features)
			if err != nil {
				return 0, nil, err
			}
			for _, fid := range removed {
				for _, u := range features {
					if u.ID == fid {
						ws.removeFeature(u)
					}
				}
			}
			for _, fid := range written {
				for _, u := range restored {
					if u.ID == fid {
						if err := ws.writeFeature(u); err != nil {
							return 0, nil, err
						}
					}
				}
			}
			features = restored
			takenBack = obj{{"written", written}, {"removed", removed}}
			// Written at once: if the extraction waits for an answer, the next run finds it taken back already.
			if err := ws.writeProposal(back); err != nil {
				return 0, nil, err
			}
			previous = &back
		}
		// Extracting a draft is its first review: nothing of the draft is carried, its id and slug stay.
		carried := previous
		if previous != nil && previous.Status == "draft" {
			carried = nil
		}
		ask, err := pickAsk(a, ws.dir)
		if err != nil {
			return 0, nil, err
		}
		all, err := ws.proposals()
		if err != nil {
			return 0, nil, err
		}
		warnings := []string{}
		p, err := lastro.ExtractProposal(ctx, ask, lastro.ProposeInput{ID: id, Prose: prose, SubmittedBy: submittedBy, Features: features, Policy: cfg.review, Previous: carried, Models: cfg.models, Warnings: &warnings})
		if err != nil {
			return 0, nil, err
		}
		if previous == nil {
			for _, x := range all {
				if x.ID == p.ID {
					return 0, nil, fail(2, kv{"error", fmt.Sprintf("%s already exists: a proposal's slug is unique; re-extract it with --proposal %s or name this one differently", p.ID, p.ID)})
				}
			}
		}
		if carried != nil {
			p = lastro.CarryProposalReview(*carried, p)
			// Every review carried over and nothing waits: the reviewer's approval stands, bound to the current features.
			if len(lastro.PendingProposal(p)) == 0 && p.Hash == "" {
				if p, err = lastro.ApproveProposal(p, features); err != nil {
					return 0, nil, err
				}
			}
		}
		if previous != nil {
			p.Slug = previous.Slug // slugs are stable
		} else if named != nil {
			p.Slug = lastro.SlugOfID(named[1]) // the file's name is the proposal's slug
		}
		if previous != nil {
			p.Document = previous.Document
			p.PullRequests = previous.PullRequests
		}
		p = lastro.WithRevision(previous, p, time.Now().UTC().Format("2006-01-02T15:04:05.000Z"))
		p.Language = lastro.RecordedLanguage(ws.language().AI) // what its texts were written in (P-022)
		if err := ws.writeProposal(p); err != nil {
			return 0, nil, err
		}
		s := summary(p, features)
		code := 1
		if len(lastro.PendingProposal(p)) == 0 {
			code = 0
		}
		body := append(obj{{"status", "proposed"}, {"file", ws.proposalPath(p, ".json")}}, s...)
		if takenBack != nil {
			body = append(body, kv{"takenBack", takenBack})
		}
		if len(warnings) > 0 {
			body = append(body, kv{"warnings", warnings})
		}
		return code, body, nil

	case "draft":
		cfg, err := ws.config()
		if err != nil {
			return 0, nil, err
		}
		if len(rest) == 0 {
			return 0, nil, fail(2, kv{"error", "draft needs a prose file"})
		}
		proseFile, _ := filepath.Abs(rest[0])
		b, err := os.ReadFile(proseFile)
		if err != nil {
			return 0, nil, err
		}
		prose := lastro.ProseOf(string(b))
		name := ""
		if filepath.Dir(proseFile) == ws.doc("proposals") {
			name = filepath.Base(proseFile)
		}
		slug := lastro.DraftSlug(prose, name)
		all, err := ws.proposals()
		if err != nil {
			return 0, nil, err
		}
		var previous *lastro.Proposal
		for i := range all {
			if all[i].Slug == slug {
				previous = &all[i]
			}
		}
		submittedBy := a.flags["as"]
		if submittedBy == "" && previous != nil {
			submittedBy = previous.SubmittedBy
		}
		if submittedBy == "" {
			submittedBy = os.Getenv("LASTRO_USER")
		}
		if submittedBy == "" {
			submittedBy = "submitter"
		}
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		p, err := lastro.DraftProposal(prose, slug, submittedBy, features, cfg.review, previous)
		if err != nil {
			return 0, nil, err
		}
		p.Language = lastro.RecordedLanguage(ws.language().AI)
		if err := ws.writeProposal(p); err != nil {
			return 0, nil, err
		}
		status := "drafted"
		if previous != nil {
			status = "draft-updated"
		}
		md := ws.proposalPath(p, ".md")
		return 0, obj{{"status", status}, {"file", ws.proposalPath(p, ".json")}, {"prose", md},
			{"proposal", obj{{"id", p.ID}, {"slug", p.Slug}, {"name", p.Name}, {"status", p.Status}, {"stage", lastro.ProposalStageOf(p)}}},
			{"next", "lastro propose " + md + " once the plan is formal"}}, nil

	case "link":
		if len(rest) < 2 {
			return 0, nil, fail(2, kv{"error", "link needs a proposal and at least one pull request url"}, kv{"usage", usage})
		}
		state := a.flags["state"]
		if _, set := a.flags["state"]; set && state != "open" && state != "merged" && state != "closed" {
			return 0, nil, fail(2, kv{"error", "unknown state " + state + ": open, merged or closed"})
		}
		p, err := ws.proposal(rest[0])
		if err != nil {
			return 0, nil, err
		}
		if p, err = lastro.LinkPullRequests(p, rest[1:], state); err != nil {
			return 0, nil, err
		}
		if err := ws.writeProposal(p); err != nil {
			return 0, nil, err
		}
		return 0, obj{{"status", "linked"}, {"proposal", p.ID}, {"pullRequests", p.PullRequests}, {"sealed", lastro.IsSealed(p)}}, nil

	case "explore":
		// A state machine over a recorded step table, as the Rust prover takes it: the cross-check of the engines.
		var req struct {
			Machine lastro.MachineModel    `json:"machine"`
			Clauses []lastro.MachineClause `json:"clauses"`
			Table   []lastro.StepRow       `json:"table"`
			Limit   int                    `json:"limit"`
			Path    []lastro.MachineEvent  `json:"path"`
		}
		var data []byte
		var err error
		if f := arg(rest, 0); f != "" {
			data, err = os.ReadFile(f)
		} else {
			data, err = io.ReadAll(os.Stdin)
		}
		if err != nil {
			return 0, nil, err
		}
		if err := json.Unmarshal(data, &req); err != nil {
			return 2, obj{{"error", "explore needs {machine, clauses, table}: " + err.Error()}}, nil
		}
		step := lastro.TableStep(req.Table)
		report := lastro.ExploreMachine(req.Machine, step, req.Clauses, lastro.MachineOptions{Limit: req.Limit})
		chart := lastro.MachineStatechart(req.Machine, step, req.Clauses, req.Path, req.Limit)
		return 0, obj{{"status", "explored"}, {"report", report}, {"statechart", chart}, {"mermaid", lastro.MermaidStatechart(chart)}}, nil

	case "map":
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		var p *lastro.Proposal
		if ref := arg(rest, 0); ref != "" {
			x, err := ws.proposal(ref)
			if err != nil {
				return 0, nil, err
			}
			p = &x
		}
		linked := lastro.LinkedOf(features)
		removed, changed := []string{}, []string{}
		if p != nil {
			for k := range linked {
				for _, c := range p.Features {
					if c.Feature == linked[k].ID && c.Change == "modify" {
						linked[k].Surfaces, linked[k].DependsOn = c.Surfaces, c.DependsOn
					}
				}
			}
			for _, c := range p.Features {
				changed = append(changed, c.Feature)
				if c.Change == "add" {
					linked = append(linked, lastro.Linked{ID: c.Feature, Slug: c.Slug, Name: c.Name, Surfaces: c.Surfaces, DependsOn: c.DependsOn})
				}
				if c.Change == "remove" {
					removed = append(removed, c.Feature)
				}
			}
		}
		m, err := lastro.BuildFeatureMap(linked, removed)
		if err != nil {
			var fe *lastro.FeatureMapError
			if errors.As(err, &fe) {
				return 1, obj{{"status", "invalid-map"}, {"error", fe.Msg}, {"cycle", nonNil(fe.Cycle)}}, nil
			}
			return 0, nil, err
		}
		affected := []string{}
		body := obj{{"status", "map"}}
		if p != nil {
			affected = lastro.AffectedBy(m, changed)
			body = append(body, kv{"proposal", p.ID}, kv{"changed", changed}, kv{"affected", affected})
		}
		unreachable := []string{}
		for _, f := range m.Features {
			if !f.Reachable {
				unreachable = append(unreachable, f.ID)
			}
		}
		features2 := []obj{}
		for _, f := range m.Features {
			features2 = append(features2, obj{{"id", f.ID}, {"slug", f.Slug}, {"name", f.Name}, {"surfaces", nonNil(f.Surfaces)}, {"reachable", f.Reachable}, {"dependsOn", nonNil(f.DependsOn)}, {"dependents", nonNil(f.Dependents)}})
		}
		return 0, append(body, kv{"features", features2}, kv{"unreachable", unreachable}, kv{"text", lastro.RenderFeatureMap(m, affected)}), nil

	case "status":
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		ref := arg(rest, 0)
		if ref == "" {
			ref = a.flags["proposal"]
		}
		if ref == "" {
			all, err := ws.proposals()
			if err != nil {
				return 0, nil, err
			}
			list, open := []obj{}, 0
			for _, p := range all {
				list = append(list, obj{{"id", p.ID}, {"slug", p.Slug}, {"name", p.Name}, {"status", p.Status}, {"stage", lastro.ProposalStageOf(p)}, {"pending", len(lastro.PendingProposal(p))}})
				if p.Status != "applied" && p.Status != "closed" {
					open++
				}
			}
			proofs, unproved, pending, failed := 0, []string{}, []string{}, []string{}
			for _, u := range features {
				proofs += len(lastro.PassedProofs(u))
				if len(lastro.PassedProofs(u)) == 0 {
					unproved = append(unproved, u.ID)
				}
				for _, x := range u.Proofs {
					switch x.Status {
					case "pending":
						pending = append(pending, x.ID)
					case "failed":
						failed = append(failed, x.ID)
					}
				}
			}
			code := 0
			if open > 0 {
				code = 1
			}
			body := obj{{"status", "status"}, {"features", len(features)}, {"proofs", proofs}}
			if len(pending) > 0 {
				body = append(body, kv{"pendingProofs", pending})
			}
			if len(failed) > 0 {
				body = append(body, kv{"failedProofs", failed})
			}
			return code, append(body, kv{"unproved", unproved}, kv{"proposals", list}), nil
		}
		p, err := ws.proposal(ref)
		if err != nil {
			return 0, nil, err
		}
		code := 1
		if len(lastro.PendingProposal(p)) == 0 {
			code = 0
		}
		return code, append(obj{{"status", "status"}}, summary(p, features)...), nil

	case "review":
		who := a.flags["as"]
		if who == "" || who == "true" {
			return 0, nil, fail(2, kv{"error", "review needs --as <name>"})
		}
		if len(rest) < 2 {
			return 0, nil, fail(2, kv{"error", "review needs a proposal and an action"}, kv{"usage", usage})
		}
		ref, action, xs := rest[0], rest[1], rest[2:]
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		before, err := ws.proposal(ref)
		if err != nil {
			return 0, nil, err
		}
		// Outside what approval binds, so it is accepted at any stage, applied included.
		if action == "problem" {
			p, err := lastro.CorrectProblem(before, who, strings.Join(xs, " "))
			if err != nil {
				return 0, nil, err
			}
			if err := ws.writeProposal(p); err != nil {
				return 0, nil, err
			}
			if err := refreshSummary(ws, p, features); err != nil {
				return 0, nil, err
			}
			return 0, append(obj{{"status", "reviewed"}, {"reviewer", who}}, summary(p, features)...), nil
		}
		r := lastro.ReviewProposal(before, who)
		tail := strings.Join(xs[min(1, len(xs)):], " ")
		switch action {
		case "approve":
			r.Approve(xs...)
		case "approve-all":
			r.ApproveAll()
		case "amend":
			list := func(flag string) (out []string) {
				if k := a.flags[flag]; k != "" && k != "true" {
					for _, x := range strings.Split(k, ",") {
						if x = strings.TrimSpace(x); x != "" {
							out = append(out, x)
						}
					}
				}
				return out
			}
			r.AmendDropping(arg(xs, 0), tail, list("drop"), list("kinds")...)
		case "reject":
			if tail == "" {
				tail = "rejected"
			}
			r.Reject(arg(xs, 0), tail)
		case "answer":
			n, err := strconv.Atoi(arg(xs, 1))
			if err != nil {
				return 0, nil, fail(2, kv{"error", "answer needs <decision> <option-index>"})
			}
			r.Answer(arg(xs, 0), n)
		case "comment":
			r.Comment(arg(xs, 0), tail)
		case "reply":
			r.Reply(arg(xs, 0), tail)
		case "resolve":
			r.Resolve(arg(xs, 0))
		case "rewrite":
			r.RewriteAfter(arg(xs, 0), tail, "")
		case "signoff":
			r.SignOff(arg(xs, 0), xs[min(1, len(xs)):]...)
		case "request-changes":
			if tail == "" {
				tail = "changes requested"
			}
			r.RequestChanges(arg(xs, 0), tail)
		case "accept":
			r.Accept(arg(xs, 0))
		case "reference":
			r.Reference(arg(xs, 0))
		case "recombine":
			current, err := r.Done()
			if err != nil {
				return 0, nil, err
			}
			ask, err := pickAsk(a, ws.dir)
			if err != nil {
				return 0, nil, err
			}
			out, err := lastro.RecombineAfter(ctx, ask, current, arg(xs, 0), tail)
			if err != nil {
				return 0, nil, err
			}
			r.RewriteAfter(arg(xs, 0), out.After, out.Name)
		default:
			return 0, nil, fail(2, kv{"error", "unknown review action " + action}, kv{"usage", usage})
		}
		p, err := r.Done()
		if err != nil {
			return 0, nil, err
		}
		if said, ok := a.flags["said"]; ok {
			targets := xs
			if action != "approve" {
				targets = xs[:min(1, len(xs))]
			}
			if p, err = lastro.RecordChatAnswer(p, who, action, targets, said, time.Now().UTC().Format("2006-01-02T15:04:05.000Z")); err != nil {
				return 0, nil, err
			}
		}
		// Fully reviewed: approve it, bound to the current features.
		if len(lastro.PendingProposal(p)) == 0 && p.Hash == "" {
			if lastro.BaselineOf(features) != p.Baseline {
				if err := ws.writeProposal(p); err != nil {
					return 0, nil, err
				}
				return 0, nil, fail(1, kv{"status", "stale"}, kv{"error", fmt.Sprintf("the features changed since %s was extracted: run `lastro-go propose <prose-file> --proposal %s` again", p.ID, p.ID)})
			}
			if p, err = lastro.ApproveProposal(p, features); err != nil {
				return 0, nil, err
			}
		}
		if err := ws.writeProposal(p); err != nil {
			return 0, nil, err
		}
		if err := refreshSummary(ws, p, features); err != nil {
			return 0, nil, err
		}
		return 0, append(obj{{"status", "reviewed"}, {"reviewer", who}}, summary(p, features)...), nil

	case "demonstrate":
		if len(rest) < 1 {
			return 0, nil, fail(2, kv{"error", "demonstrate needs a proposal"}, kv{"usage", usage})
		}
		p, err := ws.proposal(rest[0])
		if err != nil {
			return 0, nil, err
		}
		set, err := ws.demonstrationSet(p)
		if err != nil {
			return 0, nil, err
		}
		intents, setupFlag := a.flags["intents"], a.flags["setup"] != ""
		if skip := a.flags["skip"]; skip != "" {
			set = lastro.SkipDemonstrations(p, set, strings.Split(skip, ","))
			if err := ws.writeDemonstrationSet(p, set); err != nil {
				return 0, nil, err
			}
			if intents == "" && !setupFlag {
				return 0, obj{{"status", "skipped"}, {"proposal", p.ID}, {"demonstrations", demoSummary(set)}}, nil
			}
		}
		setup, err := ws.demonstrationSetup()
		if err != nil {
			return 0, nil, err
		}
		var only []string
		if intents != "" {
			only = strings.Split(intents, ",")
		}
		task := "build"
		if setupFlag {
			task = "setup"
		}
		// The repository's guides (P-025): <root>/<guides folder>/D-<kind>.md, the folder from .lastro.yaml.
		targets, set, setup, err := lastro.Demonstrate(ctx, handoffAsk(ws.dir), p, set, setup, only, task, ws.guidesFolder(), ws.readGuide)
		if err != nil {
			return 0, nil, err
		}
		if len(targets) > 0 || setupFlag {
			if err := ws.writeDemonstrationSet(p, set); err != nil {
				return 0, nil, err
			}
			if err := ws.writeDemonstrationSetup(setup); err != nil {
				return 0, nil, err
			}
		}
		failed := slices.ContainsFunc(set.Demonstrations, func(d lastro.Demonstration) bool { return d.Status == "failed" })
		status, code := "demonstrated", 0
		if failed {
			status, code = "needs-setup", 1
		}
		body := obj{{"status", status}, {"proposal", p.ID}, {"folder", lastro.DemonstrationFolder(p)}, {"demonstrations", demoSummary(set)}, {"tools", setup.Tools}}
		if failed {
			body = append(body, kv{"next", "lastro demonstrate " + p.ID + " --setup"})
		}
		return code, body, nil

	case "derive":
		cfg, err := ws.config()
		if err != nil {
			return 0, nil, err
		}
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		if a.flags["quotes"] == "true" {
			proposals, err := ws.proposals()
			if err != nil {
				return 0, nil, err
			}
			ask, err := pickAsk(a, ws.dir)
			if err != nil {
				return 0, nil, err
			}
			d, err := lastro.QuoteProofs(ctx, ask, features, proposals, cfg.models)
			if err != nil {
				return 0, nil, err
			}
			for _, u := range d.Features {
				if err := ws.writeFeature(u); err != nil {
					return 0, nil, err
				}
			}
			if len(d.Quoted) == 0 {
				return 0, obj{{"status", "nothing-to-quote"}, {"note", "every established proof has its quotes"}}, nil
			}
			return 0, obj{{"status", "quoted"}, {"proofs", d.Quoted}}, nil
		}
		if flag, ok := a.flags["features"]; ok {
			var ids []string
			if lastro.IsFeatureList(flag) {
				for _, x := range strings.Split(flag, ",") {
					ids = append(ids, strings.TrimSpace(x))
				}
			}
			ask, err := pickAsk(a, ws.dir)
			if err != nil {
				return 0, nil, err
			}
			d, err := lastro.DeriveFeatureProofs(ctx, ask, features, ids, setup(cfg))
			if err != nil {
				return 0, nil, err
			}
			had := map[string]bool{}
			for _, u := range features {
				for _, x := range u.Proofs {
					had[x.ID] = true
				}
			}
			for i := range d.Features {
				for k := range d.Features[i].Proofs {
					if !had[d.Features[i].Proofs[k].ID] {
						d.Features[i].Proofs[k].Language = lastro.RecordedLanguage(ws.language().AI) // P-022
					}
				}
			}
			for _, u := range d.Features {
				if err := ws.writeFeature(u); err != nil {
					return 0, nil, err
				}
			}
			if len(d.Features) == 0 {
				return 0, obj{{"status", "nothing-to-derive"}, {"note", "every feature has passed proofs"}}, nil
			}
			list := []obj{}
			for _, u := range d.Features {
				proofs := []obj{}
				for _, x := range d.Derived {
					if x.Feature == u.ID {
						proofs = append(proofs, obj{{"id", x.ID}, {"description", x.Description}, {"kind", x.Check.Kind}})
					}
				}
				if len(proofs) > 0 {
					list = append(list, obj{{"id", u.ID}, {"name", u.Name}, {"proofs", proofs}})
				}
			}
			return 0, obj{{"status", "derived"}, {"features", list}, {"unprovable", d.Unprovable}, {"next", "lastro-go prove --features"}}, nil
		}
		p, err := ws.proposal(arg(rest, 0))
		if err != nil {
			return 0, nil, err
		}
		if p.Hash == "" {
			return 0, nil, fail(1, kv{"status", "review-pending"}, kv{"pending", nonNil(lastro.PendingProposal(p))})
		}
		ask, err := pickAsk(a, ws.dir)
		if err != nil {
			return 0, nil, err
		}
		next, err := lastro.DeriveProofs(ctx, ask, p, features, setup(cfg), lastro.VerifyOptions{})
		if err != nil {
			return 0, nil, err
		}
		// The proofs derived now are written in the project's language (P-022); earlier ones keep theirs.
		had := map[string]bool{}
		for _, x := range p.Proofs {
			had[x.ID] = true
		}
		for k := range next.Proofs {
			if !had[next.Proofs[k].ID] {
				next.Proofs[k].Language = lastro.RecordedLanguage(ws.language().AI)
			}
		}
		if err := ws.writeProposal(next); err != nil {
			return 0, nil, err
		}
		if next.Hash == "" {
			return 1, append(obj{{"status", "back-to-review"}, {"note", fmt.Sprintf("Derivation raised decisions. Answer them with `lastro-go review %s --as <name> answer <D> <option>`, review the intents they reopened, and run `lastro-go derive %s` again.", next.ID, next.ID)}}, summary(next, features)...), nil
		}
		return 0, append(obj{{"status", "derived"}}, summary(next, features)...), nil

	case "prove":
		cfg, err := ws.config()
		if err != nil {
			return 0, nil, err
		}
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		if _, ok := a.flags["features"]; ok {
			rust := rustProver(a)
			options, stop, err := runOptions(ctx, ws, a, cfg, rust, nil)
			if err != nil {
				return 0, nil, err
			}
			defer stop()
			changed, run, err := lastro.ProveFeatures(ctx, features, options)
			if err != nil {
				return 0, nil, err
			}
			for _, u := range changed {
				if err := ws.writeFeature(u); err != nil {
					return 0, nil, err
				}
			}
			passed, failures, notRun := []string{}, []lastro.ProofOutcome{}, []lastro.ProofOutcome{}
			for _, x := range run.Outcomes {
				if x.Role == "feature" && x.Passed {
					passed = append(passed, x.Proof)
				}
				if x.Verdict == "not-run" {
					notRun = append(notRun, x)
				} else if !x.Passed {
					failures = append(failures, x)
				}
			}
			status, code := "passed", exitFor(run.OK, cfg.enforcement)
			if !run.OK {
				status = "failed"
			}
			var agree any
			if run.EnginesAgree != nil {
				agree = *run.EnginesAgree
			}
			body := obj{{"status", status}, {"ok", run.OK}, {"enginesAgree", agree}, {"passed", passed}, {"failed", run.Failed}, {"regressions", run.Regressions}, {"failures", failures}, {"notRun", notRun}, {"unproved", run.Unproved}}
			body = append(body, reusedBody(run.Outcomes)...)
			if run.Note != "" {
				body = append(body, kv{"note", run.Note})
			}
			return code, append(body, proverWarnings(rust)...), nil
		}
		p, err := ws.proposal(arg(rest, 0))
		if err != nil {
			return 0, nil, err
		}
		stream := emit
		if a.flags["stream"] != "true" {
			stream = nil
		}
		rust := rustProver(a)
		options, stop, err := runOptions(ctx, ws, a, cfg, rust, stream)
		if err != nil {
			return 0, nil, err
		}
		defer stop()
		if stream != nil {
			ids := []string{}
			for _, x := range p.Proofs {
				ids = append(ids, x.ID)
			}
			stream(obj{{"event", "start"}, {"proposal", p.ID}, {"proofs", ids}})
		}
		proposal, run, err := lastro.ProveProposal(ctx, p, features, options)
		if err != nil {
			return 0, nil, err
		}
		if stream != nil {
			for _, o := range run.Outcomes {
				ev := obj{{"event", "proof"}, {"proof", o.Proof}, {"role", o.Role}, {"verdict", o.Verdict}, {"passed", o.Passed}}
				if o.Counterexample != nil {
					ev = append(ev, kv{"counterexample", o.Counterexample})
				}
				if o.ReusedFrom != "" {
					ev = append(ev, kv{"reusedFrom", o.ReusedFrom})
				}
				stream(ev)
			}
			if run.EnginesAgree != nil {
				stream(obj{{"event", "crosscheck"}, {"enginesAgree", *run.EnginesAgree}})
			}
		}
		if len(cfg.subjectNames) > 0 {
			// As in the TS CLI, a failure to take snapshots never fails the run; the proposal records what was taken.
			if next, err := lastro.TakeSnapshots(proposal, "after", lastro.SnapshotContext{Dir: ws.dir, Models: cfg.models, Subjects: options.Subjects, Features: features}); err == nil {
				proposal = lastro.WithStatus(next)
			}
		}
		if err := ws.writeProposal(proposal); err != nil {
			return 0, nil, err
		}
		if err := ws.appendRun(proposal, run); err != nil {
			return 0, nil, err
		}
		summaryFile, err := writeSummary(ws, proposal, features)
		if err != nil {
			return 0, nil, err
		}
		status, code := "proved", exitFor(run.OK, cfg.enforcement)
		if !run.OK {
			status = "not-proved"
		} else if proposal.Status != "proved" {
			status = "waiting-for-review"
		}
		body := append(obj{{"status", status}, {"proposal", proposal.ID}, {"enforcement", cfg.enforcement}}, runBody(run)...)
		due := lastro.DueOf(proposal)
		if len(due.Signoffs) > 0 {
			body = append(body, kv{"signoffsDue", due.Signoffs})
		}
		if len(due.Unexpected) > 0 {
			open := []lastro.UnexpectedChange{}
			for _, u := range proposal.Unexpected {
				for _, id := range due.Unexpected {
					if u.ID == id {
						open = append(open, u)
					}
				}
			}
			body = append(body, kv{"unexpected", open})
		}
		if len(due.ChangesRequested) > 0 {
			body = append(body, kv{"changesRequested", due.ChangesRequested})
		}
		body = append(body, kv{"summary", summaryFile}, kv{"feedback", lastro.ProposalFeedback(proposal, features)})
		return code, append(body, proverWarnings(rust)...), nil

	case "show":
		id := arg(rest, 0)
		if id == "" {
			return 0, nil, fail(2, kv{"error", "usage: lastro show <proof-id> [--json]"})
		}
		models := map[string]lastro.Model{}
		if cfg, err := ws.config(); err == nil {
			models = cfg.models
		}
		var found *lastro.ProofEntry
		var foundModels map[string]lastro.Model
		proposals, _ := ws.proposals()
		for _, p := range proposals {
			for i := range p.Proofs {
				if p.Proofs[i].ID == id {
					pr := p.Proofs[i]
					found, foundModels = &pr, withProposalModels(models, p)
				}
			}
		}
		if features, err := ws.features(); err == nil {
			for _, u := range features {
				for i := range u.Proofs {
					if u.Proofs[i].ID == id {
						pr := u.Proofs[i]
						found, foundModels = &pr, models
					}
				}
			}
		}
		if found == nil {
			return 0, nil, fail(1, kv{"status", "not-found"}, kv{"error", fmt.Sprintf("no proof %s in the open proposals or in docs/features", id)})
		}
		var m *lastro.Model
		if x, ok := foundModels[found.Model]; ok {
			m = &x
		}
		r := found.Render(m)
		body := obj{{"status", "show"}, {"proof", id}, {"text", r.Text}}
		if a.flags["json"] == "true" {
			body = append(body, kv{"lines", r.Lines})
		}
		return 0, body, nil

	case "feedback":
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		p, err := ws.proposal(arg(rest, 0))
		if err != nil {
			return 0, nil, err
		}
		code := 1
		if p.LastRun != nil && p.LastRun.OK {
			code = 0
		}
		return code, obj{{"status", "feedback"}, {"proposal", p.ID}, {"feedback", lastro.ProposalFeedback(p, features)}}, nil

	case "apply":
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		p, err := ws.proposal(arg(rest, 0))
		if err != nil {
			return 0, nil, err
		}
		enforcement := "required"
		if c, err := ws.config(); err == nil {
			enforcement = c.enforcement
		}
		applied, err := lastro.ApplyProposal(p, features, enforcement)
		if err != nil {
			return 0, nil, err
		}
		for _, id := range applied.Removed {
			for _, u := range features {
				if u.ID == id {
					ws.removeFeature(u)
				}
			}
		}
		for _, id := range applied.Written {
			for _, u := range applied.Features {
				if u.ID == id {
					if err := ws.writeFeature(u); err != nil {
						return 0, nil, err
					}
					// The after demonstrations become the feature's current ones: the before of its next change.
					after := []string{}
					for _, x := range p.Snapshots {
						if x.Feature == id && x.Side == "after" && exists(ws.file(x.Path)) {
							after = append(after, ws.file(x.Path))
						}
					}
					if len(after) > 0 {
						if err := ws.writeDemonstrations(u.Slug, after); err != nil {
							return 0, nil, err
						}
					}
				}
			}
		}
		if err := ws.writeProposal(applied.Proposal); err != nil {
			return 0, nil, err
		}
		summaryFile, err := writeSummary(ws, applied.Proposal, features)
		if err != nil {
			return 0, nil, err
		}
		unproved := []string{}
		if p.LastRun != nil {
			unproved = nonNil(p.LastRun.Unproved)
		}
		body := obj{{"status", "applied"}, {"proposal", p.ID}, {"enforcement", enforcement}, {"written", nonNil(applied.Written)}, {"removed", nonNil(applied.Removed)},
			{"baseline", applied.Baseline}, {"unproved", unproved}}
		if len(applied.Unpassed) > 0 {
			body = append(body, kv{"unpassed", applied.Unpassed})
		}
		return 0, append(body, kv{"summary", summaryFile}), nil

	case "waive":
		if len(rest) == 0 || a.flags["reason"] == "" || a.flags["reason"] == "true" {
			return 2, obj{{"error", "usage: lastro waive <proof> --reason <text> [--as <name>] [--proposal <P>]"}}, nil
		}
		proof := rest[0]
		who := a.flags["as"]
		if who == "" || who == "true" {
			who = lastro.FindReviewer(lastro.ReviewerContext{}).Reviewer
		}
		var candidates []lastro.Proposal
		if named := a.flags["proposal"]; named != "" {
			p, err := ws.proposal(named)
			if err != nil {
				return 0, nil, err
			}
			candidates = []lastro.Proposal{p}
		} else {
			all, err := ws.proposals()
			if err != nil {
				return 0, nil, err
			}
			for _, p := range all {
				if p.Status == "applied" || p.Status == "closed" || p.LastRun == nil {
					continue
				}
				for _, x := range p.LastRun.Outcomes {
					if x.Proof == proof && x.Role == "regression" && x.Verdict == "not-run" {
						candidates = append(candidates, p)
						break
					}
				}
			}
		}
		if len(candidates) != 1 {
			if len(candidates) == 0 {
				return 2, obj{{"error", fmt.Sprintf("no open proposal has %s as a regression that did not run: name one with --proposal", proof)}}, nil
			}
			ids := []string{}
			for _, p := range candidates {
				ids = append(ids, p.ID)
			}
			return 2, obj{{"error", fmt.Sprintf("%s did not run in several proposals (%s): name one with --proposal", proof, strings.Join(ids, ", "))}}, nil
		}
		p, err := lastro.WaiveNotRun(candidates[0], proof, who, a.flags["reason"], "")
		if err != nil {
			return 0, nil, err
		}
		if err := ws.writeProposal(p); err != nil {
			return 0, nil, err
		}
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		if err := refreshSummary(ws, p, features); err != nil {
			return 0, nil, err
		}
		var waiver lastro.Waiver
		for _, w := range p.Waivers {
			if w.Proof == proof {
				waiver = w
			}
		}
		blocking := []string{}
		for _, x := range lastro.BlockingOf(p) {
			blocking = append(blocking, x.Proof)
		}
		return 0, obj{{"status", "waived"}, {"proposal", p.ID}, {"waiver", waiver}, {"blocking", blocking}}, nil

	case "export":
		p, err := ws.proposal(arg(rest, 0))
		if err != nil {
			return 0, nil, err
		}
		files, err := ws.proposalFiles(p)
		if err != nil {
			return 0, nil, err
		}
		bundle, err := lastro.BuildBundle(p, files)
		if err != nil {
			return 0, nil, err
		}
		out := a.flags["out"]
		if out == "" {
			out = lastro.BundleFileName(p.ID)
		}
		if out, err = filepath.Abs(out); err != nil {
			return 0, nil, err
		}
		if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
			return 0, nil, err
		}
		if err := os.WriteFile(out, []byte(lastro.BundleText(bundle)), 0o644); err != nil {
			return 0, nil, err
		}
		return 0, obj{{"status", "exported"}, {"proposal", p.ID}, {"file", out}, {"sha256", bundle.Sha256}, {"files", len(bundle.Files)}}, nil

	case "import":
		path := arg(rest, 0)
		if path == "" {
			return 0, nil, fail(2, kv{"error", "usage: lastro-go import <bundle> [--force]"})
		}
		if !ws.exists() {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("no workspace at %s: run `lastro-go init` first", ws.dir)})
		}
		var bundle lastro.ProposalBundle
		if err := readJSON(path, &bundle); err != nil {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("cannot read the bundle %s: %s", path, err.Error())})
		}
		var local []byte
		if b, err := os.ReadFile(ws.file("proposals", bundle.Proposal+".json")); err == nil {
			local = b
		}
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		p, files, err := lastro.CheckBundle(bundle, features, local, a.flags["force"] == "true")
		if err != nil {
			return 0, nil, err
		}
		if err := ws.replaceProposalFiles(p, files); err != nil {
			return 0, nil, err
		}
		body := obj{{"status", "imported"}, {"proposal", p.ID}, {"stage", lastro.ProposalStageOf(p)}, {"files", len(files)}}
		if local != nil {
			body = append(body, kv{"replaced", true})
		}
		return 0, body, nil

	case "whoami":
		r := lastro.FindReviewer(lastro.ReviewerContext{})
		return 0, obj{{"reviewer", r.Reviewer}, {"avatar", r.Avatar}, {"source", r.Source}}, nil

	case "ui":
		return throughNode(ctx, ws.dir, append([]string{"ui"}, rest...), a.flags["port"])

	case "share":
		args := append([]string{"share"}, rest...)
		for _, k := range []string{"intents", "at"} {
			if v := a.flags[k]; v != "" {
				args = append(args, "--"+k, v)
			}
		}
		return throughNode(ctx, ws.dir, args, a.flags["port"])

	case "regress":
		cfg, err := ws.config()
		if err != nil {
			return 0, nil, err
		}
		features, err := ws.features()
		if err != nil {
			return 0, nil, err
		}
		rust := rustProver(a)
		options, stop, err := runOptions(ctx, ws, a, cfg, rust, nil)
		if err != nil {
			return 0, nil, err
		}
		defer stop()
		run, err := lastro.Regress(ctx, features, options)
		if err != nil {
			return 0, nil, err
		}
		status, code := "no-regressions", exitFor(run.OK, cfg.enforcement)
		if !run.OK {
			status = "regressions"
		}
		return code, append(append(obj{{"status", status}, {"enforcement", cfg.enforcement}}, runBody(run)...), proverWarnings(rust)...), nil
	}
	errText := "no command"
	if cmd != "" {
		errText = "unknown command " + cmd
	}
	return 0, nil, fail(2, kv{"error", errText}, kv{"usage", usage})
}

// throughNode runs `lastro ui` or `lastro share` of the TypeScript CLI, which has the review app, over the same `.lastro/` workspace:
// LASTRO_NODE_CLI (a command, e.g. "node path/to/cli.js"), else `npx --yes lastro`. Without Node.js it says how to
// start it.
func throughNode(ctx context.Context, dir string, args []string, port string) (int, obj, error) {
	args = append(args, "--dir", dir)
	if port != "" {
		args = append(args, "--port", port)
	}
	hint := "npx lastro " + strings.Join(quoteAll(args), " ")
	if _, err := exec.LookPath("node"); err != nil {
		return 0, nil, fail(2, kv{"error", "the review UI is served by the TypeScript CLI, which needs Node.js: install it, then run `" + hint + "`"}, kv{"hint", hint})
	}
	command := os.Getenv("LASTRO_NODE_CLI")
	if command == "" {
		command = "npx --yes lastro"
	}
	line := command + " " + strings.Join(quoteAll(args), " ")
	answer := ""
	if runtime.GOOS == "windows" {
		f, err := os.CreateTemp("", "lastro-ui-*.json")
		if err != nil {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("`%s` failed: %v", line, err)}, kv{"hint", hint})
		}
		f.Close()
		answer = f.Name()
		defer os.Remove(answer)
	}
	c := shellLine(ctx, line, answer)
	c.Stderr = os.Stderr
	var out []byte
	var err error
	if answer != "" {
		err = c.Run()
		out, _ = os.ReadFile(answer)
	} else {
		out, err = c.Output()
	}
	code := 0
	if err != nil {
		var ee *exec.ExitError
		if !errors.As(err, &ee) {
			return 0, nil, fail(2, kv{"error", fmt.Sprintf("`%s` failed: %v", line, err)}, kv{"hint", hint})
		}
		code = ee.ExitCode()
	}
	var body map[string]json.RawMessage
	if json.Unmarshal(out, &body) != nil {
		return 0, nil, fail(2, kv{"error", fmt.Sprintf("`%s` printed no JSON: %s", line, strings.TrimSpace(string(out)))}, kv{"hint", hint})
	}
	o := obj{}
	for _, k := range []string{"status", "url", "pid", "port", "reused", "proposal", "name", "link", "intents", "document", "files", "published", "note", "error"} {
		if v, ok := body[k]; ok {
			o = append(o, kv{k, v})
		}
	}
	return code, o, nil
}

func quoteAll(xs []string) []string {
	out := make([]string, len(xs))
	for i, x := range xs {
		if regexp.MustCompile(`^[\w./:@=-]+$`).MatchString(x) {
			out[i] = x
		} else if runtime.GOOS == "windows" {
			out[i] = `"` + strings.ReplaceAll(x, `"`, `\"`) + `"`
		} else {
			out[i] = "'" + strings.ReplaceAll(x, "'", `'\''`) + "'"
		}
	}
	return out
}

// exists reports whether a file or folder is there.
func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// featureFile is a feature's F-<slug>.json: every field but its proofs (in proofs/) and its links (in the map).
func featureFile(u lastro.Feature, history []string) obj {
	o := obj{{"id", u.ID}, {"slug", u.Slug}, {"name", u.Name}, {"description", u.Description}, {"history", history}}
	if u.Language != "" {
		o = append(o, kv{"language", u.Language}) // what it was written in, when not en-US (P-022)
	}
	return o
}
