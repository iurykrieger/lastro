package lastro

// The project's language (P-013, UC-079): `.lastro/config.json` holds a BCP 47 tag under "language"; without it the
// language is en-US. Lastro's own texts ship in en-US and pt-BR; any other tag falls back to en-US for them, with a
// warning, while the AI steps still write in the tag asked for. The language never reaches ids, slugs, statuses,
// verdicts, JSON keys, commands, flags, LSL or hashes. A port of sdks/typescript/src/language.ts; LanguageRule and
// CLIMessages are generated from it (prompts.go).

import (
	"context"
	"encoding/json"
	"regexp"
	"strings"
)

// DefaultLanguage is the language when config.json sets none.
const DefaultLanguage = "en-US"

// ShippedLanguages are the languages Lastro's own texts are written in.
var ShippedLanguages = []string{"en-US", "pt-BR"}

// LanguageNames is each shipped language's name, in that language.
var LanguageNames = map[string]string{"en-US": "English (US)", "pt-BR": "Português (Brasil)"}

var languageTag = regexp.MustCompile(`^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$`)

// IsLanguageTag reports whether tag is a BCP 47 tag as Lastro accepts it.
func IsLanguageTag(tag string) bool { return languageTag.MatchString(tag) }

// NormalizeLanguage gives a tag its usual casing (pt-br -> pt-BR, zh-hant-tw -> zh-Hant-TW).
func NormalizeLanguage(tag string) string {
	parts := strings.Split(tag, "-")
	for i, p := range parts {
		switch {
		case i == 0:
			parts[i] = strings.ToLower(p)
		case len(p) == 2 && isLetters(p):
			parts[i] = strings.ToUpper(p)
		case len(p) == 4 && isLetters(p):
			parts[i] = strings.ToUpper(p[:1]) + strings.ToLower(p[1:])
		default:
			parts[i] = strings.ToLower(p)
		}
	}
	return strings.Join(parts, "-")
}

func isLetters(s string) bool {
	for _, r := range s {
		if (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') {
			return false
		}
	}
	return true
}

// LanguageChoice is what a configured tag gives.
type LanguageChoice struct {
	// Language is the project's language, as configured (en-US when unset).
	Language string `json:"language"`
	// Texts is the language Lastro's own texts are shown in.
	Texts string `json:"texts"`
	// AI is the language the AI steps write in: always the configured one.
	AI string `json:"ai"`
	// Warning is set when the configured language is not shipped.
	Warning string `json:"warning,omitempty"`
}

// ResolveLanguage gives Lastro's texts, the AI steps' language and the fallback warning for a configured tag.
func ResolveLanguage(tag string) LanguageChoice {
	language := DefaultLanguage
	if tag != "" {
		language = NormalizeLanguage(tag)
	}
	for _, s := range ShippedLanguages {
		if s == language {
			return LanguageChoice{Language: language, Texts: language, AI: language}
		}
	}
	return LanguageChoice{Language: language, Texts: DefaultLanguage, AI: language,
		Warning: "Lastro does not ship " + language + ": its own texts are in " + DefaultLanguage + ", and the AI steps still write in " + language + "."}
}

// LanguageSystem is the system prompt an AI step sends for a language: en-US keeps the prompt as it is.
func LanguageSystem(system, language string) string {
	tag := DefaultLanguage
	if language != "" {
		tag = NormalizeLanguage(language)
	}
	if tag == DefaultLanguage {
		return system
	}
	return system + "\n\n" + strings.ReplaceAll(LanguageRule, "{language}", tag)
}

// LanguageAsk asks every AI step to write in language.
func LanguageAsk(ask AskJSON, language string) AskJSON {
	return func(ctx context.Context, req AskRequest) (json.RawMessage, error) {
		req.System = LanguageSystem(req.System, language)
		return ask(ctx, req)
	}
}

var hole = regexp.MustCompile(`\{([a-z]+)\}`)

// LocalizeMessage gives one CLI message in a shipped language; a message the table does not know stays as it is.
func LocalizeMessage(language, text string) string {
	table, ok := CLIMessages[language]
	if !ok {
		return text
	}
	for _, m := range table {
		if m[0] == text {
			return m[1]
		}
	}
	for _, m := range table {
		if !strings.Contains(m[0], "{") {
			continue
		}
		names := []string{}
		pattern := "^"
		last := 0
		for _, loc := range hole.FindAllStringSubmatchIndex(m[0], -1) {
			pattern += regexp.QuoteMeta(m[0][last:loc[0]]) + `([\s\S]+?)`
			names = append(names, m[0][loc[2]:loc[3]])
			last = loc[1]
		}
		pattern += regexp.QuoteMeta(m[0][last:]) + "$"
		hit := regexp.MustCompile(pattern).FindStringSubmatch(text)
		if hit == nil {
			continue
		}
		out := m[1]
		for i, n := range names {
			out = strings.ReplaceAll(out, "{"+n+"}", hit[i+1])
		}
		return out
	}
	return text
}

// LanguageOf is what a text was written in: its recorded language, or en-US when it has none (P-022).
func LanguageOf(recorded string) string {
	if recorded == "" {
		return DefaultLanguage
	}
	return NormalizeLanguage(recorded)
}

// RecordedLanguage is the value a file records for a text written in tag (P-022): the tag, or "" for en-US, so that
// everything written before (and every en-US workspace) stays byte for byte the same. Never part of a hash.
func RecordedLanguage(tag string) string {
	if tag == "" || NormalizeLanguage(tag) == DefaultLanguage {
		return ""
	}
	return NormalizeLanguage(tag)
}

// TranslatedRead notes a reviewer who read a proposal in translation, from one language into another (P-022).
type TranslatedRead struct {
	By   string `json:"by"`
	From string `json:"from"`
	To   string `json:"to"`
}

// RecordTranslatedRead notes that read.By reviewed p in translation, outside the reviewed core (the hash never
// changes); each reviewer and pair once.
func RecordTranslatedRead(p Proposal, read TranslatedRead) Proposal {
	r := TranslatedRead{By: read.By, From: NormalizeLanguage(read.From), To: NormalizeLanguage(read.To)}
	for _, x := range p.ReadInTranslation {
		if x == r {
			return p
		}
	}
	p.ReadInTranslation = append(append([]TranslatedRead{}, p.ReadInTranslation...), r)
	return p
}
