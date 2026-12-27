//go:build !windows

package main

import (
	"context"
	"os/exec"
)

// shellLine runs line through /bin/sh; out is unused: the caller reads the command's stdout.
func shellLine(ctx context.Context, line, _ string) *exec.Cmd {
	return exec.CommandContext(ctx, "sh", "-c", line)
}
