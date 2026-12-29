// lastro-go is the `lastro` command line, for Go. The command line is one program, written in Rust and shipped with
// every SDK (crates/lastro-core/src/host/cli.rs); this one only starts it.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"syscall"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

func main() {
	program, err := lastro.EnginePath()
	if err == nil {
		// Where the system can, the program takes this process's place, so signals reach it.
		_ = syscall.Exec(program, append([]string{"lastro"}, os.Args[1:]...), os.Environ())
		cmd := exec.Command(program, os.Args[1:]...)
		cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
		err = cmd.Run()
		var ended *exec.ExitError
		if err == nil || errors.As(err, &ended) {
			os.Exit(cmd.ProcessState.ExitCode())
		}
	}
	body, _ := json.MarshalIndent(map[string]string{"error": err.Error()}, "", "  ")
	fmt.Println(string(body))
	os.Exit(2)
}
