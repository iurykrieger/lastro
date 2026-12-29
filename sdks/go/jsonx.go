package lastro

import (
	"encoding/json"
	"fmt"
	"strings"
)

// CanonicalJSON is compact JSON with object keys sorted: what Lastro hashes.
func CanonicalJSON(v any) (string, error) { return call[string]("canonicalJson", v) }

// HashOf is "sha256:" + SHA-256 of CanonicalJSON(v), the hash of approved artifacts, plans and catalogs.
func HashOf(v any) (string, error) { return call[string]("hashOf", v) }

func jsonOf(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

// jsString quotes s the way JSON.stringify does: only ", \ and control characters are escaped.
func jsString(s string) string {
	var sb strings.Builder
	sb.WriteByte('"')
	for _, r := range s {
		switch r {
		case '"':
			sb.WriteString(`\"`)
		case '\\':
			sb.WriteString(`\\`)
		case '\b':
			sb.WriteString(`\b`)
		case '\f':
			sb.WriteString(`\f`)
		case '\n':
			sb.WriteString(`\n`)
		case '\r':
			sb.WriteString(`\r`)
		case '\t':
			sb.WriteString(`\t`)
		default:
			if r < 0x20 {
				fmt.Fprintf(&sb, `\u%04x`, r)
			} else {
				sb.WriteRune(r)
			}
		}
	}
	sb.WriteByte('"')
	return sb.String()
}
