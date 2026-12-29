package lastro

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

// This SDK is a thin shell over the engine (crates/lastro-core): the rules, the prompts, the hashes and every verdict
// are in Rust. The engine runs as a process, `lastro engine`, that reads and writes one JSON message per line. A call
// ({"call": name, "args": [...]}) gets its answer at once; a run asks what the code answers for an input, and this file
// answers it until the engine reports. It runs Z3, cvc5 and Lean itself.

// EngineMissing is what everything that needs the engine says when it is not there.
const EngineMissing = "the Lastro engine is missing (lastro): nothing was proved. Build it with `cargo build --release -p lastro-core`, or set LASTRO_PROGRAM to its path."

// ErrEngineMissing is returned by everything that needs a verdict when there is no engine.
var ErrEngineMissing = errors.New(EngineMissing)

// Row is one input and the output the code gave for it.
type Row struct {
	Input  Env `json:"input"`
	Output Env `json:"output"`
}

// EnginePath locates the lastro program: $LASTRO_PROGRAM, then the cargo target directories of this repository
// (searched upward from the working directory), then the one released with this version of the SDK, which the first use
// downloads to ~/.lastro/program.
func EnginePath() (string, error) {
	isFile := func(p string) bool {
		st, err := os.Stat(p)
		return err == nil && !st.IsDir()
	}
	if p := os.Getenv("LASTRO_PROGRAM"); p != "" {
		if !isFile(p) {
			return "", ErrEngineMissing
		}
		return p, nil
	}
	name := "lastro"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	dir, err := os.Getwd()
	for err == nil {
		for _, profile := range []string{"release", "debug"} {
			if p := filepath.Join(dir, "target", profile, name); isFile(p) {
				return p, nil
			}
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return released(name)
}

// engine is the running process: started on first use, it ends with this program, when its stdin closes.
var engine struct {
	sync.Mutex
	in       io.Writer
	out      *bufio.Reader
	sessions int
}

type engineAnswer struct {
	Need   []json.RawMessage `json:"need"`
	Report json.RawMessage   `json:"report"`
	Error  string            `json:"error"`
}

// send is one message to the engine, and its answer. Sessions are independent, so several goroutines share the process.
func send(message any) (engineAnswer, error) {
	var answer engineAnswer
	line, err := json.Marshal(message)
	if err != nil {
		return answer, err
	}
	engine.Lock()
	defer engine.Unlock()
	if engine.in == nil {
		path, err := EnginePath()
		if err != nil {
			return answer, err
		}
		cmd := exec.Command(path, "engine")
		cmd.Stderr = os.Stderr
		in, err := cmd.StdinPipe()
		if err != nil {
			return answer, err
		}
		out, err := cmd.StdoutPipe()
		if err != nil {
			return answer, err
		}
		if err := cmd.Start(); err != nil {
			return answer, fmt.Errorf("lastro: %w", err)
		}
		engine.in, engine.out = in, bufio.NewReaderSize(out, 1<<16)
	}
	_, err = engine.in.Write(append(line, '\n'))
	var reply []byte
	if err == nil {
		reply, err = engine.out.ReadBytes('\n')
	}
	if err != nil {
		engine.in = nil // the process died: the next message starts another
		return answer, fmt.Errorf("the Lastro engine stopped: %w", err)
	}
	if err := json.Unmarshal(reply, &answer); err != nil {
		return answer, fmt.Errorf("the Lastro engine: unreadable answer: %w", err)
	}
	if answer.Error != "" {
		return answer, errorOf(answer.Error)
	}
	return answer, nil
}

// rowsFor runs the code on the inputs, in order, and says what happened on each; it stops when the code cannot run on
// this machine.
func rowsFor(inputs []json.RawMessage, code Subject) ([]obj, error) {
	rows := []obj{}
	for _, raw := range inputs {
		var in Env
		if err := json.Unmarshal(raw, &in); err != nil {
			return nil, err
		}
		out, err := code(maps.Clone(in))
		var answer json.RawMessage
		if err == nil {
			answer = json.RawMessage("null")
			if out != nil {
				answer, err = json.Marshal(NormalizeEnv(out))
			}
		}
		if se := setupErrorOf(err); se != nil {
			return append(rows, obj{{"input", raw}, {"setup", se.Error()}}), nil
		}
		if err != nil {
			rows = append(rows, obj{{"input", raw}, {"error", err.Error()}})
			continue
		}
		rows = append(rows, obj{{"input", raw}, {"output", answer}})
	}
	return rows, nil
}

// runEngine sends a request and answers what the engine asks until it reports.
func runEngine(request obj, code Subject, report any) error {
	engine.Lock()
	engine.sessions++
	session := kv{"session", engine.sessions}
	engine.Unlock()
	answer, err := send(append(obj{session}, request...))
	for err == nil && answer.Report == nil {
		var rows []obj
		if rows, err = rowsFor(answer.Need, code); err == nil {
			answer, err = send(obj{session, {"rows", rows}})
		}
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(answer.Report, report)
}

// call asks the engine for a function of the framework, by its name in the TypeScript SDK.
func call[T any](name string, args ...any) (T, error) {
	var out T
	answer, err := send(obj{{"call", name}, {"args", nonNil(args)}})
	if err == nil && len(answer.Report) > 0 {
		err = json.Unmarshal(answer.Report, &out)
	}
	return out, err
}

// rust is a call that only fails when the engine is missing or broken: it panics then.
func rust[T any](name string, args ...any) T {
	out, err := call[T](name, args...)
	if err != nil {
		panic(err)
	}
	return out
}

// answer asks the LLM what the engine's request says.
func answer[T any](ctx context.Context, ask AskJSON, request string, args ...any) (T, error) {
	var out T
	req, err := call[AskRequest](request, args...)
	if err != nil {
		return out, err
	}
	raw, err := ask(ctx, req)
	if err != nil {
		return out, err
	}
	return out, json.Unmarshal(raw, &out)
}

// errorOf is the engine's error as the type this SDK gives it, told by how its message starts.
func errorOf(message string) error {
	list := func(start string) ([]string, bool) {
		rest, ok := strings.CutPrefix(message, start+"\n - ")
		return strings.Split(rest, "\n - "), ok
	}
	if p, ok := list("Invalid intent artifact:"); ok {
		return &ArtifactError{Problems: p}
	}
	if p, ok := list("Invalid proof plan:"); ok {
		return &PlanError{Errors: p}
	}
	if p, ok := list("Invalid proposal:"); ok {
		return &ProposalError{Problems: p}
	}
	if m, ok := strings.CutPrefix(message, "LSL: "); ok {
		return &LslError{Msg: m}
	}
	if strings.HasPrefix(message, ConfigFile) {
		return &ConfigError{Message: message}
	}
	return errors.New(message)
}

// mapError is an error of the feature map, with the cycle its message names.
func mapError(err error) error {
	if err == nil || errors.Is(err, ErrEngineMissing) {
		return err
	}
	e := &FeatureMapError{Msg: err.Error()}
	if _, cycle, ok := strings.Cut(e.Msg, "dependency cycle: "); ok {
		steps := strings.Split(cycle, " -> ")
		e.Cycle = steps[:len(steps)-1]
	}
	return e
}

// sizeOf is a number of values: the engine has none for an infinite one.
func sizeOf(name string, x any) float64 {
	if n := rust[*float64](name, x); n != nil {
		return *n
	}
	return math.Inf(1)
}

// orNull is a text the engine reads as absent when it is empty.
func orNull(s string) any {
	if s == "" {
		return nil
	}
	return s
}

type encodedFile struct {
	Path   string `json:"path"`
	Base64 []byte `json:"base64"`
}

func inBase64(files []LocalFile) []obj {
	out := make([]obj, len(files))
	for i, f := range files {
		out[i] = obj{{"path", f.Path}, {"base64", base64.StdEncoding.EncodeToString(f.Bytes)}}
	}
	return out
}

// InstructionsOf are the system prompt and the answer's schema of one of Lastro's AI steps.
type InstructionsOf struct {
	Step   string          `json:"step"`
	System string          `json:"system"`
	Schema json.RawMessage `json:"schema"`
}

// Instructions returns what a step tells the LLM: extract, derive, gapReview, propose, recombine, deriveProofs,
// deriveFeatureProofs, quoteProofs or demonstrate.
func Instructions(step string) (InstructionsOf, error) {
	return call[InstructionsOf]("instructions", step)
}

// Tool is Z3, cvc5 or Lean in the exact version Lastro pins.
type Tool struct {
	Name    string `json:"tool"`
	Version string `json:"version"`
}

// runTools is one command of the engine about the tools; what it writes to stderr goes to say, if given.
func runTools(command string, say io.Writer, into any) error {
	path, err := EnginePath()
	if err != nil {
		return err
	}
	var problems bytes.Buffer
	cmd := exec.Command(path, "engine", command)
	cmd.Stderr = &problems
	if say != nil {
		cmd.Stderr = io.MultiWriter(&problems, say)
	}
	out, err := cmd.Output()
	if err != nil {
		if text := strings.TrimSpace(problems.String()); text != "" {
			return errors.New(text)
		}
		return fmt.Errorf("lastro engine %s: %w", command, err)
	}
	return json.Unmarshal(out, into)
}

// RequireTools fails, saying what to do, when Z3, cvc5 or Lean is not on this machine: nothing is proved without them.
func RequireTools() error {
	var r struct{ Message string }
	if err := runTools("tools", nil, &r); err != nil {
		return err
	}
	if r.Message != "" {
		return errors.New(r.Message)
	}
	return nil
}

// InstallTools installs the ones this machine lacks and returns them; progress goes to say.
func InstallTools(say io.Writer) ([]Tool, error) {
	var r struct{ Installed []Tool }
	err := runTools("install", say, &r)
	return r.Installed, err
}
