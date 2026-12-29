package lastro

import (
	"context"
	"encoding/json"
)

// Drivers runs driven scenarios and properties through the application's surfaces: the engine starts the drivers, acts
// and compares.
type Drivers struct {
	// Config is `drivers` in .lastro.yaml, as JSON.
	Config json.RawMessage
	// Dir is the workspace (.lastro/); commands run in the folder above it.
	Dir string
}

// Run runs one driven scenario or property.
func (d Drivers) Run(_ context.Context, pr ProofEntry) (DrivenOutcome, error) {
	config := d.Config
	if config == nil {
		config = json.RawMessage("{}")
	}
	return call[DrivenOutcome]("drive", pr, config, d.Dir)
}
