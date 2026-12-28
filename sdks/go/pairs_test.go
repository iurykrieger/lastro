package lastro

import (
	"errors"
	"sync"
	"sync/atomic"
	"testing"
)

func TestInputTableRunsTheCodeOncePerInput(t *testing.T) {
	var runs atomic.Int32
	table := NewInputTable(func(in Env) (Env, error) {
		runs.Add(1)
		if in["x"] == 1.0 {
			return nil, errors.New("boom")
		}
		return Env{"y": in["x"]}, nil
	})
	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			if out, err := table.Run(Env{"x": 2.0}); err != nil || Stringify(out) != `{"y":2}` {
				t.Errorf("got %v, %v", out, err)
			}
			if _, err := table.Run(Env{"x": 1.0}); err == nil || err.Error() != "boom" {
				t.Errorf("the error was not kept: %v", err)
			}
		})
	}
	wg.Wait()
	if runs.Load() != 2 {
		t.Errorf("the code ran %d times for 2 inputs", runs.Load())
	}
	table.Add(Env{"x": 3.0}, Env{"y": 9.0})
	if out, _ := table.Run(Env{"x": 3.0}); Stringify(out) != `{"y":9}` || runs.Load() != 2 {
		t.Errorf("a kept answer ran the code again: %v", out)
	}
	if _, ran := table.Peek(Env{"x": 1.0}); ran {
		t.Error("an error is not an answer")
	}
}
