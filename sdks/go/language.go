package lastro

// The project's language (P-013, F-079): `.lastro.yaml` holds a BCP 47 tag under "language"; without it the
// language is en-US. Lastro's own texts ship in en-US and pt-BR; any other tag falls back to en-US for them, with a
// warning, while the AI steps still write in the tag asked for. The language never reaches ids, slugs, statuses,
// verdicts, JSON keys, commands, flags, LSL or hashes. A port of sdks/typescript/src/language.ts; LanguageRule and
// CLIMessages are generated from it (prompts.go).

import (
	"context"
	"encoding/json"
)

// DefaultLanguage is the language when .lastro.yaml sets none.
const DefaultLanguage = "en-US"

// ShippedLanguages are the languages Lastro's own texts are written in.
var ShippedLanguages = []string{"en-US", "pt-BR"}

// LanguageNames is each shipped language's name, in that language.
var LanguageNames = map[string]string{"en-US": "English (US)", "pt-BR": "Português (Brasil)"}

// IsLanguageTag reports whether tag is a BCP 47 tag as Lastro accepts it.
func IsLanguageTag(tag string) bool {
	return rust[bool]("isLanguageTag", tag)
}

// NormalizeLanguage gives a tag its usual casing (pt-br -> pt-BR, zh-hant-tw -> zh-Hant-TW).
func NormalizeLanguage(tag string) string {
	return rust[string]("normalizeLanguage", tag)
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
	return rust[LanguageChoice]("resolveLanguage", tag)
}

// LanguageSystem is the system prompt an AI step sends for a language: en-US keeps the prompt as it is.
func LanguageSystem(system, language string) string {
	return rust[string]("languageSystem", system, language)
}

// LanguageAsk asks every AI step to write in language.
func LanguageAsk(ask AskJSON, language string) AskJSON {
	return func(ctx context.Context, req AskRequest) (json.RawMessage, error) {
		req.System = LanguageSystem(req.System, language)
		return ask(ctx, req)
	}
}

// LocalizeMessage gives one CLI message in a shipped language; a message the table does not know stays as it is.
func LocalizeMessage(language, text string) string {
	return rust[string]("localizeMessage", language, text)
}

// LanguageOf is what a text was written in: its recorded language, or en-US when it has none (P-022).
func LanguageOf(recorded string) string {
	return rust[string]("languageOf", obj{{"language", recorded}})
}

// RecordedLanguage is the value a file records for a text written in tag (P-022): the tag, or "" for en-US, so that
// everything written before (and every en-US workspace) stays byte for byte the same. Never part of a hash.
func RecordedLanguage(tag string) string {
	return rust[struct{ Language string }]("withLanguage", obj{}, tag).Language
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
	return rust[Proposal]("recordTranslatedRead", p, read)
}
