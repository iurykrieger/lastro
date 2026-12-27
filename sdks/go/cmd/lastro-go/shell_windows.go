//go:build windows

package main

import (
	"context"
	"os/exec"
	"syscall"
)

// shellLine runs line through cmd.exe exactly as it is, with its stdout in the file out: exec.Command would escape
// the inner quotes as \", which cmd does not understand, and the server the TS CLI starts inherits every inheritable
// handle, so a pipe would stay open until that server stops. With /s, cmd strips only the pair around the whole line.
func shellLine(ctx context.Context, line, out string) *exec.Cmd {
	c := exec.CommandContext(ctx, "cmd")
	c.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd /d /s /c "` + line + ` > "` + out + `""`}
	return c
}
