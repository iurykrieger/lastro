package lastro

// The project's configuration: `.lastro.yaml` at the repository root, next to `.lastro/`, versioned in git
// (P-essential-config-in-lastro-yaml). The engine reads, checks and writes it.

import "encoding/json"

// ConfigFile is the project's configuration file, at the repository root.
const ConfigFile = ".lastro.yaml"

// EnforcementLevels are the values of proofs.enforcement, the first the default.
var EnforcementLevels = []string{"required", "warn", "none"}

// ConfigError is a `.lastro.yaml` that is not YAML or has a value Lastro does not accept: the command stops with exit 2.
type ConfigError struct{ Message string }

func (e *ConfigError) Error() string { return e.Message }

// PluginOptions is the `plugin` key: the Claude Code and Codex plugin's options.
type PluginOptions struct {
	CLI           *string  `json:"cli,omitempty"`
	Dir           *string  `json:"dir,omitempty"`
	Build         *string  `json:"build,omitempty"`
	Prove         *string  `json:"prove,omitempty"`
	Browser       *string  `json:"browser,omitempty"`
	Enabled       *bool    `json:"enabled,omitempty"`
	UI            *bool    `json:"ui,omitempty"`
	MaxIterations *int     `json:"maxIterations,omitempty"`
	Allow         []string `json:"allow,omitempty"`
}

// ProjectConfig is `.lastro.yaml` as read and validated, before defaults.
type ProjectConfig struct {
	Language *string `json:"language,omitempty"`
	Review   *struct {
		Approvals           *int  `json:"approvals,omitempty"`
		SubmitterCanApprove *bool `json:"submitterCanApprove,omitempty"`
	} `json:"review,omitempty"`
	Proofs *struct {
		Enforcement *string `json:"enforcement,omitempty"`
		Jobs        *int    `json:"jobs,omitempty"`
	} `json:"proofs,omitempty"`
	Docs           *string `json:"docs,omitempty"`
	Demonstrations *struct {
		Guides *string `json:"guides,omitempty"`
	} `json:"demonstrations,omitempty"`
	Drivers json.RawMessage `json:"drivers,omitempty"`
	Plugin  *PluginOptions  `json:"plugin,omitempty"`
}

// Policy is the review policy the configuration gives: approvals at least 1, the submitter counting by default.
func (c ProjectConfig) Policy() ProposalPolicy {
	p := ProposalPolicy{Approvals: 1, SubmitterCanApprove: true}
	if c.Review != nil {
		if c.Review.Approvals != nil {
			p.Approvals = max(1, *c.Review.Approvals)
		}
		if c.Review.SubmitterCanApprove != nil {
			p.SubmitterCanApprove = *c.Review.SubmitterCanApprove
		}
	}
	return p
}

// EnforcementLevel is proofs.enforcement, required when it is not set.
func (c ProjectConfig) EnforcementLevel() string {
	if c.Proofs != nil && c.Proofs.Enforcement != nil {
		return *c.Proofs.Enforcement
	}
	return EnforcementLevels[0]
}

// ReadProjectConfig validates a `.lastro.yaml`. Unknown keys are ignored with a warning naming them; a value a known
// key does not accept is an error naming the key and what it accepts, never replaced by the default.
func ReadProjectConfig(text string) (ProjectConfig, []string, error) {
	r, err := call[struct {
		Config   ProjectConfig
		Warnings []string
	}]("readConfig", text)
	return r.Config, r.Warnings, err
}

// SetConfigKey sets one key (`language`, `review.approvals`) and keeps everything else: other lines, comments, blank
// lines and the comment after the value. A missing key is added at the end of its section (or the file).
func SetConfigKey(text, key string, value any) (string, error) {
	return call[string]("setConfig", text, key, value)
}

// InitialConfig is the `.lastro.yaml` that `lastro init` writes in a new project.
func InitialConfig(language string, approvals int, submitterCanApprove bool) (string, error) {
	return call[string]("initialConfig", obj{{"language", language}, {"approvals", approvals}, {"submitterCanApprove", submitterCanApprove}})
}
