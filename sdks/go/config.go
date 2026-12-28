package lastro

// The project's configuration: `.lastro.yaml` at the repository root, next to `.lastro/`, versioned in git
// (P-essential-config-in-lastro-yaml). A line-for-line port of sdks/typescript/src/config.ts: the same plain-YAML
// reader, the same validation, warnings and errors, and the same one-key writer that keeps comments.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// ConfigFile is the project's configuration file, at the repository root.
const ConfigFile = ".lastro.yaml"

// JobsAccepts is what a number of jobs accepts, in proofs.jobs and --jobs.
const JobsAccepts = "a whole number of 1 or more"

// EnforcementLevels are the values of proofs.enforcement, the first the default.
var EnforcementLevels = []string{"required", "warn", "none"}

// ConfigError is a `.lastro.yaml` that is not YAML or has a value Lastro does not accept: the command stops with exit 2.
type ConfigError struct{ Message string }

func (e *ConfigError) Error() string { return e.Message }

// YamlMap is a YAML mapping, its keys in the file's order.
type YamlMap struct {
	Keys []string
	Vals map[string]any
}

// MarshalJSON writes the mapping with its keys in the file's order.
func (m *YamlMap) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	b.WriteByte('{')
	for i, k := range m.Keys {
		if i > 0 {
			b.WriteByte(',')
		}
		kb, _ := json.Marshal(k)
		b.Write(kb)
		b.WriteByte(':')
		vb, err := json.Marshal(m.Vals[k])
		if err != nil {
			return nil, err
		}
		b.Write(vb)
	}
	b.WriteByte('}')
	return b.Bytes(), nil
}

type yamlLine struct {
	n, indent int
	text      string
}

// stripComment is the text before a comment: `#` at the start or after a space, outside quotes.
func stripComment(s string) string {
	q := byte(0)
	for i := 0; i < len(s); i++ {
		c := s[i]
		if q != 0 {
			if c == '\\' && q == '"' {
				i++
			} else if c == q {
				q = 0
			}
		} else if c == '"' || c == '\'' {
			q = c
		} else if c == '#' && (i == 0 || s[i-1] == ' ' || s[i-1] == '\t') {
			return s[:i]
		}
	}
	return s
}

func badYaml(n int, why string) error {
	return &ConfigError{fmt.Sprintf("%s is not valid YAML (line %d): %s", ConfigFile, n, why)}
}

var (
	yamlInt       = regexp.MustCompile(`^-?\d+$`)
	yamlFloat     = regexp.MustCompile(`^-?\d+\.\d+$`)
	yamlNotPlain  = regexp.MustCompile(`^[&*!|>{]`)
	yamlEntry     = regexp.MustCompile(`^([^:#]+?):(?:\s|$)`)
	yamlLead      = regexp.MustCompile(`^[ \t]*`)
	yamlPlainHead = regexp.MustCompile("^[\\s\"'\\[\\]{}&*!|>%@`#,?:-]")
	yamlPlainBody = regexp.MustCompile(`[:#]\s|\s$|:$`)
)

func yamlScalarValue(raw string, n int) (any, error) {
	s := strings.TrimSpace(raw)
	if s == "" || s == "~" || s == "null" {
		return nil, nil
	}
	if strings.HasPrefix(s, `"`) {
		if !strings.HasSuffix(s, `"`) || len(s) < 2 {
			return nil, badYaml(n, "unterminated string")
		}
		var out string
		if err := json.Unmarshal([]byte(s), &out); err != nil {
			return nil, badYaml(n, "bad escape in a double-quoted string")
		}
		return out, nil
	}
	if strings.HasPrefix(s, "'") {
		if !strings.HasSuffix(s, "'") || len(s) < 2 {
			return nil, badYaml(n, "unterminated string")
		}
		return strings.ReplaceAll(s[1:len(s)-1], "''", "'"), nil
	}
	if strings.HasPrefix(s, "[") {
		if !strings.HasSuffix(s, "]") {
			return nil, badYaml(n, "unterminated list")
		}
		inner := strings.TrimSpace(s[1 : len(s)-1])
		out := []any{}
		if inner == "" {
			return out, nil
		}
		parts, err := splitFlow(inner, n)
		if err != nil {
			return nil, err
		}
		for _, x := range parts {
			v, err := yamlScalarValue(x, n)
			if err != nil {
				return nil, err
			}
			out = append(out, v)
		}
		return out, nil
	}
	if s == "{}" {
		return &YamlMap{Keys: []string{}, Vals: map[string]any{}}, nil
	}
	if yamlNotPlain.MatchString(s) || s == "---" || s == "..." {
		return nil, badYaml(n, "Lastro reads plain YAML, without anchors, aliases, tags, block scalars or flow mappings")
	}
	if s == "true" {
		return true, nil
	}
	if s == "false" {
		return false, nil
	}
	if yamlInt.MatchString(s) {
		if i, err := strconv.ParseInt(s, 10, 64); err == nil {
			return i, nil
		}
		f, _ := strconv.ParseFloat(s, 64)
		return f, nil
	}
	if yamlFloat.MatchString(s) {
		f, _ := strconv.ParseFloat(s, 64)
		return f, nil
	}
	return s, nil
}

// splitFlow splits `a, "b, c", d` on top-level commas.
func splitFlow(s string, n int) ([]string, error) {
	out := []string{}
	q := byte(0)
	start := 0
	for i := 0; i < len(s); i++ {
		c := s[i]
		if q != 0 {
			if c == '\\' && q == '"' {
				i++
			} else if c == q {
				q = 0
			}
		} else if c == '"' || c == '\'' {
			q = c
		} else if c == '[' || c == '{' {
			return nil, badYaml(n, "nested lists are not supported")
		} else if c == ',' {
			out = append(out, s[start:i])
			start = i + 1
		}
	}
	return append(out, s[start:]), nil
}

// yamlEntryOf splits `key: rest`; ok is false when the line is not a mapping entry.
func yamlEntryOf(text string, n int) (key, rest string, ok bool, err error) {
	if strings.HasPrefix(text, `"`) || strings.HasPrefix(text, "'") {
		end := strings.IndexByte(text[1:], text[0])
		if end < 0 {
			return "", "", false, badYaml(n, "unterminated key")
		}
		end++
		key, rest = text[1:end], text[end+1:]
		if !strings.HasPrefix(rest, ":") {
			return "", "", false, nil
		}
		rest = rest[1:]
	} else {
		m := yamlEntry.FindStringSubmatch(text + " ")
		if m == nil {
			return "", "", false, nil
		}
		key = strings.TrimSpace(m[1])
		rest = text[len(m[0])-1:]
	}
	if rest != "" && !strings.ContainsAny(rest[:1], " \t\n\r\f\v") {
		return "", "", false, nil
	}
	return key, strings.TrimSpace(rest), true, nil
}

func isListItem(text string) bool { return text == "-" || strings.HasPrefix(text, "- ") }

// ParseYaml parses the subset of YAML Lastro reads. An empty file (or only comments) is an empty mapping.
func ParseYaml(text string) (any, error) {
	lines := []yamlLine{}
	text = strings.TrimPrefix(text, "\uFEFF")
	for i, raw := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		n := i + 1
		body := strings.TrimRight(stripComment(raw), " \t\r\n\f\v")
		if strings.TrimSpace(body) == "" {
			continue
		}
		lead := yamlLead.FindString(body)
		if strings.Contains(lead, "\t") {
			return nil, badYaml(n, "tabs are not allowed in indentation")
		}
		if strings.TrimSpace(body) == "---" && len(lines) == 0 {
			continue
		}
		lines = append(lines, yamlLine{n, len(lead), body[len(lead):]})
	}
	if len(lines) == 0 {
		return &YamlMap{Keys: []string{}, Vals: map[string]any{}}, nil
	}
	i := 0
	var block func(indent int) (any, error)
	block = func(indent int) (any, error) {
		if isListItem(lines[i].text) {
			list := []any{}
			for i < len(lines) && lines[i].indent == indent && isListItem(lines[i].text) {
				l := lines[i]
				item := strings.TrimSpace(l.text[1:])
				i++
				if item == "" {
					if i < len(lines) && lines[i].indent > indent {
						v, err := block(lines[i].indent)
						if err != nil {
							return nil, err
						}
						list = append(list, v)
					} else {
						list = append(list, nil)
					}
					continue
				}
				_, _, isEntry, err := yamlEntryOf(item, l.n)
				if err != nil {
					return nil, err
				}
				if isEntry {
					// `- key: value` starts a mapping whose other keys line up after the dash.
					i--
					lines[i] = yamlLine{l.n, indent + 2, item}
					v, err := block(indent + 2)
					if err != nil {
						return nil, err
					}
					list = append(list, v)
					continue
				}
				v, err := yamlScalarValue(item, l.n)
				if err != nil {
					return nil, err
				}
				list = append(list, v)
			}
			if i < len(lines) && lines[i].indent > indent {
				return nil, badYaml(lines[i].n, "bad indentation")
			}
			return list, nil
		}
		m := &YamlMap{Keys: []string{}, Vals: map[string]any{}}
		for i < len(lines) && lines[i].indent == indent {
			l := lines[i]
			key, rest, ok, err := yamlEntryOf(l.text, l.n)
			if err != nil {
				return nil, err
			}
			if !ok {
				if strings.HasPrefix(l.text, "- ") {
					return nil, badYaml(l.n, "a list item where a key was expected")
				}
				return nil, badYaml(l.n, "expected `key: value`")
			}
			if _, dup := m.Vals[key]; dup {
				return nil, badYaml(l.n, "duplicate key "+key)
			}
			i++
			var v any
			switch {
			case rest != "":
				v, err = yamlScalarValue(rest, l.n)
			case i < len(lines) && lines[i].indent > indent:
				v, err = block(lines[i].indent)
			case i < len(lines) && lines[i].indent == indent && isListItem(lines[i].text):
				v, err = block(indent)
			}
			if err != nil {
				return nil, err
			}
			m.Keys = append(m.Keys, key)
			m.Vals[key] = v
		}
		if i < len(lines) && lines[i].indent > indent {
			return nil, badYaml(lines[i].n, "bad indentation")
		}
		return m, nil
	}
	root, err := block(lines[0].indent)
	if err != nil {
		return nil, err
	}
	if i < len(lines) {
		return nil, badYaml(lines[i].n, "bad indentation")
	}
	return root, nil
}

// ---------------------------------------------------------------------------
// Validating
// ---------------------------------------------------------------------------

// PluginOptions is the `plugin` key: the Claude Code and Codex plugin's options.
type PluginOptions struct {
	Enabled, UI                     *bool
	CLI, Dir, Build, Prove, Browser *string
	Allow                           []string
	HasAllow                        bool
	MaxIterations                   *int
}

// MarshalJSON writes the options as the TS CLI prints them: cli, dir, build, prove, browser, enabled, ui,
// maxIterations, allow.
func (o PluginOptions) MarshalJSON() ([]byte, error) {
	out := obj{}
	for _, x := range []struct {
		k string
		v *string
	}{{"cli", o.CLI}, {"dir", o.Dir}, {"build", o.Build}, {"prove", o.Prove}, {"browser", o.Browser}} {
		if x.v != nil {
			out = append(out, kv{x.k, *x.v})
		}
	}
	if o.Enabled != nil {
		out = append(out, kv{"enabled", *o.Enabled})
	}
	if o.UI != nil {
		out = append(out, kv{"ui", *o.UI})
	}
	if o.MaxIterations != nil {
		out = append(out, kv{"maxIterations", *o.MaxIterations})
	}
	if o.HasAllow {
		out = append(out, kv{"allow", nonNilStrings(o.Allow)})
	}
	return out.MarshalJSON()
}

// ProjectConfig is `.lastro.yaml` as read and validated, before defaults.
type ProjectConfig struct {
	Language            *string
	Approvals           *int
	SubmitterCanApprove *bool
	HasReview           bool
	Enforcement         *string
	// Jobs is proofs.jobs: how many pairs of model and subject run at once.
	Jobs         *int
	Docs, Guides *string
	Drivers      *YamlMap
	SmtCommand   *string
	SmtTimeoutMs *int
	HasSmt       bool
	Plugin       *PluginOptions
}

// Policy is the review policy the configuration gives: approvals at least 1, the submitter counting by default.
func (c ProjectConfig) Policy() ProposalPolicy {
	return ReadPolicy(&struct {
		Approvals           *int  `json:"approvals"`
		SubmitterCanApprove *bool `json:"submitterCanApprove"`
	}{c.Approvals, c.SubmitterCanApprove}, nil)
}

// EnforcementLevel is proofs.enforcement, required when it is not set.
func (c ProjectConfig) EnforcementLevel() string {
	if c.Enforcement != nil {
		return *c.Enforcement
	}
	return "required"
}

func yamlKind(v any) string {
	switch x := v.(type) {
	case nil:
		return "nothing"
	case []any:
		return "a list"
	case *YamlMap:
		return "a mapping"
	case string:
		return `"` + x + `"`
	case bool:
		return strconv.FormatBool(x)
	case int64:
		return strconv.FormatInt(x, 10)
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	}
	return fmt.Sprint(v)
}

func invalidConfig(key, accepts string, v any) error {
	return &ConfigError{fmt.Sprintf("%s: %s accepts %s, not %s", ConfigFile, key, accepts, yamlKind(v))}
}

var configKeys = []string{"language", "review", "proofs", "docs", "demonstrations", "drivers", "smt", "plugin"}
var pluginKeys = []string{"enabled", "cli", "dir", "build", "prove", "allow", "maxIterations", "ui", "browser"}

// ReadProjectConfig validates a `.lastro.yaml`. Unknown keys are ignored with a warning naming them; a value a known
// key does not accept is an error naming the key and what it accepts, never replaced by the default.
func ReadProjectConfig(text string) (ProjectConfig, []string, error) {
	c := ProjectConfig{}
	warnings := []string{}
	doc, err := ParseYaml(text)
	if err != nil {
		return c, nil, err
	}
	if doc == nil {
		return c, warnings, nil
	}
	m, isMap := doc.(*YamlMap)
	if !isMap {
		return c, nil, &ConfigError{fmt.Sprintf("%s: the file must be a mapping of keys, not %s", ConfigFile, yamlKind(doc))}
	}
	unknown := func(key string) {
		warnings = append(warnings, fmt.Sprintf("unknown key %s in %s: ignored", key, ConfigFile))
	}
	str := func(key string, v any) (*string, error) {
		s, ok := v.(string)
		if !ok || s == "" {
			return nil, invalidConfig(key, "a text", v)
		}
		return &s, nil
	}
	boolean := func(key string, v any) (*bool, error) {
		b, ok := v.(bool)
		if !ok {
			return nil, invalidConfig(key, "true or false", v)
		}
		return &b, nil
	}
	integer := func(key string, v any) (*int, error) {
		switch x := v.(type) {
		case int64:
			n := int(x)
			return &n, nil
		case float64:
			if x == float64(int64(x)) {
				n := int(x)
				return &n, nil
			}
		}
		return nil, invalidConfig(key, "a whole number", v)
	}
	section := func(key string, v any, keys []string) (*YamlMap, error) {
		if v == nil {
			return &YamlMap{Vals: map[string]any{}}, nil
		}
		s, ok := v.(*YamlMap)
		if !ok {
			return nil, invalidConfig(key, "a mapping of "+strings.Join(keys, ", "), v)
		}
		for _, k := range s.Keys {
			if !contains(keys, k) {
				unknown(key + "." + k)
			}
		}
		return s, nil
	}
	for _, key := range m.Keys {
		v := m.Vals[key]
		if !contains(configKeys, key) {
			unknown(key)
			continue
		}
		if v == nil {
			continue
		}
		switch key {
		case "language":
			s, ok := v.(string)
			if !ok || !IsLanguageTag(s) {
				return c, nil, invalidConfig("language", "a BCP 47 tag, such as en-US or pt-BR", v)
			}
			n := NormalizeLanguage(s)
			c.Language = &n
		case "review":
			r, err := section("review", v, []string{"approvals", "submitterCanApprove"})
			if err != nil {
				return c, nil, err
			}
			c.HasReview = true
			if x := r.Vals["approvals"]; x != nil {
				if c.Approvals, err = integer("review.approvals", x); err != nil {
					return c, nil, err
				}
			}
			if x := r.Vals["submitterCanApprove"]; x != nil {
				if c.SubmitterCanApprove, err = boolean("review.submitterCanApprove", x); err != nil {
					return c, nil, err
				}
			}
		case "proofs":
			p, err := section("proofs", v, []string{"enforcement", "jobs"})
			if err != nil {
				return c, nil, err
			}
			if x := p.Vals["enforcement"]; x != nil {
				s, ok := x.(string)
				if !ok || !contains(EnforcementLevels, s) {
					return c, nil, invalidConfig("proofs.enforcement", strings.Join(EnforcementLevels, ", "), x)
				}
				c.Enforcement = &s
			}
			if x := p.Vals["jobs"]; x != nil {
				n, err := integer("proofs.jobs", x)
				if err != nil || *n < 1 {
					return c, nil, invalidConfig("proofs.jobs", JobsAccepts, x)
				}
				c.Jobs = n
			}
		case "docs":
			if c.Docs, err = str("docs", v); err != nil {
				return c, nil, err
			}
		case "demonstrations":
			d, err := section("demonstrations", v, []string{"guides"})
			if err != nil {
				return c, nil, err
			}
			if x := d.Vals["guides"]; x != nil {
				if c.Guides, err = str("demonstrations.guides", x); err != nil {
					return c, nil, err
				}
			}
		case "drivers":
			d, ok := v.(*YamlMap)
			if !ok {
				return c, nil, invalidConfig("drivers", "a mapping of surface kinds", v)
			}
			c.Drivers = d
		case "smt":
			s, err := section("smt", v, []string{"command", "timeoutMs"})
			if err != nil {
				return c, nil, err
			}
			c.HasSmt = true
			if x := s.Vals["command"]; x != nil {
				if c.SmtCommand, err = str("smt.command", x); err != nil {
					return c, nil, err
				}
			}
			if x := s.Vals["timeoutMs"]; x != nil {
				if c.SmtTimeoutMs, err = integer("smt.timeoutMs", x); err != nil {
					return c, nil, err
				}
			}
		case "plugin":
			p, err := section("plugin", v, pluginKeys)
			if err != nil {
				return c, nil, err
			}
			o := &PluginOptions{}
			for _, x := range []struct {
				k string
				d **string
			}{{"cli", &o.CLI}, {"dir", &o.Dir}, {"build", &o.Build}, {"prove", &o.Prove}, {"browser", &o.Browser}} {
				if y := p.Vals[x.k]; y != nil {
					if *x.d, err = str("plugin."+x.k, y); err != nil {
						return c, nil, err
					}
				}
			}
			for _, x := range []struct {
				k string
				d **bool
			}{{"enabled", &o.Enabled}, {"ui", &o.UI}} {
				if y := p.Vals[x.k]; y != nil {
					if *x.d, err = boolean("plugin."+x.k, y); err != nil {
						return c, nil, err
					}
				}
			}
			if y := p.Vals["maxIterations"]; y != nil {
				if o.MaxIterations, err = integer("plugin.maxIterations", y); err != nil {
					return c, nil, err
				}
			}
			if y := p.Vals["allow"]; y != nil {
				list, ok := y.([]any)
				allow := []string{}
				for _, z := range list {
					s, isStr := z.(string)
					ok = ok && isStr
					allow = append(allow, s)
				}
				if !ok {
					return c, nil, invalidConfig("plugin.allow", "a list of paths", y)
				}
				o.Allow, o.HasAllow = allow, true
			}
			c.Plugin = o
		}
	}
	return c, warnings, nil
}

// ---------------------------------------------------------------------------
// Writing one key
// ---------------------------------------------------------------------------

func quotedJSON(v any) string {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	_ = e.Encode(v)
	return strings.TrimSuffix(b.String(), "\n")
}

// YamlScalar is a scalar as YAML writes it: plain when it reads back the same, else double-quoted.
func YamlScalar(v any) string {
	s, isStr := v.(string)
	if !isStr {
		return fmt.Sprint(v)
	}
	plain := s != "" && !yamlPlainHead.MatchString(s) && !yamlPlainBody.MatchString(s)
	if plain {
		back, err := yamlScalarValue(s, 0)
		plain = err == nil && back == any(s)
	}
	if plain {
		return s
	}
	return quotedJSON(s)
}

// SetYamlKey sets one key (`language` or `review`, `approvals`) and keeps everything else: other lines, comments,
// blank lines and the comment after the value. A missing key is added at the end of its section (or the file).
func SetYamlKey(text string, path []string, value any) (string, error) {
	eol := "\n"
	if strings.Contains(text, "\r\n") {
		eol = "\r\n"
	}
	lines := []string{}
	if text != "" {
		lines = strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	}
	if len(lines) > 0 && lines[len(lines)-1] == "" {
		lines = lines[:len(lines)-1]
	}
	v := YamlScalar(value)
	type at struct {
		indent    int
		key, rest string
		isKey     bool
	}
	keyAt := func(i int) (*at, error) {
		body := stripComment(lines[i])
		if strings.TrimSpace(body) == "" {
			return nil, nil
		}
		indent := len(body) - len(strings.TrimLeft(body, " "))
		key, rest, ok, err := yamlEntryOf(strings.TrimSpace(body), i+1)
		if err != nil {
			return nil, err
		}
		return &at{indent, key, rest, ok}, nil
	}
	set := func(i, indent int, key string) {
		comment := lines[i][len(strings.TrimRight(stripComment(lines[i]), " \t\r\n\f\v")):]
		lines[i] = strings.Repeat(" ", indent) + key + ": " + v + comment
	}
	done := func() string { return strings.Join(lines, eol) + eol }
	top := path[0]
	sub := ""
	if len(path) > 1 {
		sub = path[1]
	}
	for i := range lines {
		k, err := keyAt(i)
		if err != nil {
			return "", err
		}
		if k == nil || k.indent != 0 || !k.isKey || k.key != top {
			continue
		}
		if sub == "" {
			set(i, 0, top)
			return done(), nil
		}
		// Inside the section: its children are the lines indented under it.
		last, childIndent := i, 2
		for j := i + 1; j < len(lines); j++ {
			c, err := keyAt(j)
			if err != nil {
				return "", err
			}
			if c == nil {
				continue
			}
			if c.indent == 0 {
				break
			}
			last, childIndent = j, c.indent
			if c.isKey && c.key == sub {
				set(j, c.indent, sub)
				return done(), nil
			}
		}
		if k.rest != "" {
			lines[i] = top + ":" // `review: {}` or a scalar becomes a section
		}
		lines = append(lines[:last+1], append([]string{strings.Repeat(" ", childIndent) + sub + ": " + v}, lines[last+1:]...)...)
		return done(), nil
	}
	if sub != "" {
		lines = append(lines, top+":", "  "+sub+": "+v)
	} else {
		lines = append(lines, top+": "+v)
	}
	return done(), nil
}

// InitialYaml is the `.lastro.yaml` that `lastro init` writes in a new project.
func InitialYaml(language string, approvals int, submitterCanApprove bool) string {
	return strings.Join([]string{
		"# Lastro's configuration for this project: only what people decide. Every key is optional.",
		"# https://github.com/iurykrieger/lastro: language, review, proofs, docs, demonstrations, drivers, smt, plugin",
		"language: " + YamlScalar(language),
		"",
		"review:",
		"  approvals: " + strconv.Itoa(approvals),
		"  submitterCanApprove: " + strconv.FormatBool(submitterCanApprove),
		"",
		"proofs:",
		"  enforcement: required # required | warn | none",
		"",
	}, "\n")
}

func nonNilStrings(xs []string) []string {
	if xs == nil {
		return []string{}
	}
	return xs
}
