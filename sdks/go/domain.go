package lastro

import (
	"bytes"
	"encoding/json"
	"fmt"
)

// Values and environments.
//
// LSL values are booleans, numbers and strings. Numbers are float64, as in
// JSON and JavaScript; Normalize turns Go integers into float64 so a subject
// may return Env{"status": 200}.

// Env maps model fields to values: the input or output of one run.
type Env map[string]any

// Normalize converts any Go number to float64 and json.Number to float64; other values are returned as is.
func Normalize(v any) any {
	switch x := v.(type) {
	case int:
		return float64(x)
	case int8:
		return float64(x)
	case int16:
		return float64(x)
	case int32:
		return float64(x)
	case int64:
		return float64(x)
	case uint:
		return float64(x)
	case uint8:
		return float64(x)
	case uint16:
		return float64(x)
	case uint32:
		return float64(x)
	case uint64:
		return float64(x)
	case float32:
		return float64(x)
	case json.Number:
		f, err := x.Float64()
		if err != nil {
			return x.String()
		}
		return f
	case []any:
		out := make([]any, len(x))
		for i, item := range x {
			out[i] = Normalize(item)
		}
		return out
	}
	return v
}

// NormalizeEnv returns a copy of e with every value normalized.
func NormalizeEnv(e Env) Env {
	out := make(Env, len(e))
	for k, v := range e {
		out[k] = Normalize(v)
	}
	return out
}

// ---------------------------------------------------------------------------
// Domains
// ---------------------------------------------------------------------------

// Domain is the set of values a model field can take.
type Domain struct {
	Type     string    `json:"type"` // "bool" | "enum" | "int" | "string" | "decimal" | "list"
	Values   []any     `json:"values,omitempty"`
	Min      *float64  `json:"min,omitempty"`
	Max      *float64  `json:"max,omitempty"`
	Examples *[]string `json:"examples,omitempty"`
	// Places are a decimal's digits after the point at most (2 when nil).
	Places *int `json:"places,omitempty"`
	// Items is what a list holds; Max, how many at most.
	Items *Domain `json:"items,omitempty"`
	// Label is a display-only name for the readable notation; never part of a domain, a verdict or a hash.
	Label string `json:"label,omitempty"`
}

// Bool is the domain {false, true}.
func Bool() Domain { return Domain{Type: "bool"} }

// Enum is a finite set of strings or numbers.
func Enum(values ...any) Domain {
	vs := make([]any, len(values))
	for i, v := range values {
		vs[i] = Normalize(v)
	}
	return Domain{Type: "enum", Values: vs}
}

// Int is the integers from min to max, inclusive.
func Int(min, max int) Domain {
	a, b := float64(min), float64(max)
	return Domain{Type: "int", Min: &a, Max: &b}
}

// UnboundedInt is every integer: never enumerable, so only sampling applies.
func UnboundedInt() Domain { return Domain{Type: "int"} }

// String is any string; the examples bias sampling.
func String(examples ...string) Domain {
	ex := append([]string{}, examples...)
	return Domain{Type: "string", Examples: &ex}
}

// Decimal is the exact decimals from min to max with up to places digits after the point.
func Decimal(min, max float64, places int) Domain {
	return Domain{Type: "decimal", Min: &min, Max: &max, Places: &places}
}

// List is the lists of up to max items.
func List(items Domain, max int) Domain {
	m := float64(max)
	return Domain{Type: "list", Items: &items, Max: &m}
}

// MarshalJSON writes only the keys of the domain's type.
func (d Domain) MarshalJSON() ([]byte, error) {
	o := obj{{"type", d.Type}}
	add := func(k string, set bool, v any) {
		if set {
			o = append(o, kv{k, v})
		}
	}
	add("values", d.Type == "enum", nonNil(d.Values))
	add("items", d.Items != nil, d.Items)
	add("min", d.Min != nil, d.Min)
	add("max", d.Max != nil, d.Max)
	add("places", d.Places != nil, d.Places)
	add("examples", d.Examples != nil, d.Examples)
	add("label", d.Label != "", d.Label)
	return o.MarshalJSON()
}

// UnmarshalJSON normalizes enum values to float64/string/bool.
func (d *Domain) UnmarshalJSON(data []byte) error {
	type raw Domain
	var r raw
	if err := json.Unmarshal(data, &r); err != nil {
		return err
	}
	*d = Domain(r)
	for i, v := range d.Values {
		d.Values[i] = Normalize(v)
	}
	return nil
}

// Size is the number of values, +Inf when infinite.
func (d Domain) Size() float64 {
	return sizeOf("domainSize", d)
}

// Enumerate lists every value of a finite domain.
func (d Domain) Enumerate() ([]any, error) {
	all, err := EnumerateSpace(Fields{{Name: "v", Domain: d}})
	out := make([]any, len(all))
	for i, e := range all {
		out[i] = e["v"]
	}
	return out, err
}

// Contains reports whether v belongs to the domain.
func (d Domain) Contains(v any) bool {
	return rust[bool]("inDomain", Normalize(v), d)
}

// ---------------------------------------------------------------------------
// Ordered field tables
// ---------------------------------------------------------------------------

// Field is one named model input or output.
type Field struct {
	Name   string
	Domain Domain
}

// Fields is an ordered table of fields. It reads and writes as a JSON object and keeps its key order.
type Fields []Field

// Get returns the domain of a field.
func (fs Fields) Get(name string) (Domain, bool) {
	for _, f := range fs {
		if f.Name == name {
			return f.Domain, true
		}
	}
	return Domain{}, false
}

// Has reports whether the table declares the field.
func (fs Fields) Has(name string) bool {
	_, ok := fs.Get(name)
	return ok
}

// Names returns the field names in declaration order.
func (fs Fields) Names() []string {
	out := make([]string, len(fs))
	for i, f := range fs {
		out[i] = f.Name
	}
	return out
}

func (fs Fields) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	b.WriteByte('{')
	for i, f := range fs {
		if i > 0 {
			b.WriteByte(',')
		}
		d, err := f.Domain.MarshalJSON()
		if err != nil {
			return nil, err
		}
		b.WriteString(jsString(f.Name))
		b.WriteByte(':')
		b.Write(d)
	}
	b.WriteByte('}')
	return b.Bytes(), nil
}

func (fs *Fields) UnmarshalJSON(data []byte) error {
	return decodeOrderedObject(data, func(key string, raw json.RawMessage) error {
		var d Domain
		if err := json.Unmarshal(raw, &d); err != nil {
			return fmt.Errorf("field %s: %w", key, err)
		}
		*fs = append(*fs, Field{Name: key, Domain: d})
		return nil
	}, func() { *fs = Fields{} })
}

// decodeOrderedObject calls each(key, value) in document order.
func decodeOrderedObject(data []byte, each func(string, json.RawMessage) error, reset func()) error {
	dec := json.NewDecoder(bytes.NewReader(data))
	tok, err := dec.Token()
	if err != nil {
		return err
	}
	if tok == nil {
		return nil
	}
	if d, ok := tok.(json.Delim); !ok || d != '{' {
		return fmt.Errorf("expected a JSON object")
	}
	reset()
	for dec.More() {
		kt, err := dec.Token()
		if err != nil {
			return err
		}
		var raw json.RawMessage
		if err := dec.Decode(&raw); err != nil {
			return err
		}
		if err := each(kt.(string), raw); err != nil {
			return err
		}
	}
	_, err = dec.Token()
	return err
}

// SpaceSize is the size of the cartesian product of the fields (+Inf when any is infinite).
func SpaceSize(fs Fields) float64 {
	return sizeOf("spaceSize", fs)
}

// EnumerateSpace lists every point of a finite space. Keys are visited in sorted order and the
// last key varies fastest: the same order as the TS SDK, so counterexamples match.
func EnumerateSpace(fs Fields) ([]Env, error) {
	return call[[]Env]("enumerateSpace", fs)
}

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}
