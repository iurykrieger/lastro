// The code under proof of the CLI's test, served to the `lastro` program.
package main

import (
	"errors"
	"fmt"

	lastro "github.com/iurykrieger/lastro/sdks/go"
)

func fee(freeFrom float64) lastro.Subject {
	return func(in lastro.Env) (lastro.Env, error) {
		fmt.Println("what the code prints is no answer")
		if in["member"].(bool) || in["subtotal"].(float64) >= freeFrom {
			return lastro.Env{"fee": 0}, nil
		}
		return lastro.Env{"fee": 15}, nil
	}
}

func main() {
	lastro.Serve(map[string]lastro.Subject{
		"Shipping": fee(100),
		"Buggy":    fee(101),
		"Panics":   func(lastro.Env) (lastro.Env, error) { panic(errors.New("boom")) },
		"Offline":  func(lastro.Env) (lastro.Env, error) { return nil, &lastro.SetupError{Msg: "no database here"} },
	})
}
