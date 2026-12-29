package lastro

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
)

// Serve lets the `lastro` program run Go functions. Give it every function under proof, by the name its subject has as
// `export`, in the main package the subject has as `module`: Lastro builds the package and starts it with that name.
//
//	func main() { lastro.Serve(map[string]lastro.Subject{"Shipping": shipping}) }
func Serve(functions map[string]Subject) {
	name := ""
	if len(os.Args) > 1 {
		name = os.Args[1]
	}
	out := os.Stdout
	// What the code prints goes to stderr: stdout belongs to the answers.
	os.Stdout = os.Stderr
	if err := serve(functions[name], os.Stdin, out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func serve(code Subject, in io.Reader, out io.Writer) error {
	say := func(kind string, rest ...kv) error {
		line, err := json.Marshal(append(obj{{"lastro", kind}}, rest...))
		if err == nil {
			_, err = fmt.Fprintf(out, "\n%s\n", line)
		}
		return err
	}
	for lines := bufio.NewReader(in); ; {
		line, err := lines.ReadBytes('\n')
		if errors.Is(err, io.EOF) {
			return nil
		}
		var m struct {
			Lastro string
			Input  Env
		}
		if err == nil {
			err = json.Unmarshal(line, &m)
		}
		if err != nil {
			return err
		}
		if m.Lastro == "open" {
			kind := "ready"
			if code == nil {
				kind = "missing"
			}
			err = say(kind)
		} else if output, failed := guarded(code, m.Input); failed == nil {
			err = say("answer", kv{"output", output})
		} else if se := setupErrorOf(failed); se != nil {
			err = say("setup", kv{"message", se.Error()})
		} else {
			err = say("error", kv{"message", failed.Error()})
		}
		if err != nil {
			return err
		}
	}
}

// guarded runs the code; a panic is an error like any other.
func guarded(code Subject, in Env) (out Env, err error) {
	defer func() {
		if r := recover(); r != nil {
			if e, ok := r.(error); ok {
				err = e
			} else {
				err = fmt.Errorf("%v", r)
			}
		}
	}()
	return code(in)
}
