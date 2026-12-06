package lastro

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

func TestResolveLanguage(t *testing.T) {
	cases := map[string]LanguageChoice{
		"":      {Language: "en-US", Texts: "en-US", AI: "en-US"},
		"en-US": {Language: "en-US", Texts: "en-US", AI: "en-US"},
		"pt-br": {Language: "pt-BR", Texts: "pt-BR", AI: "pt-BR"},
	}
	for tag, want := range cases {
		if got := ResolveLanguage(tag); got != want {
			t.Fatalf("%q: %+v", tag, got)
		}
	}
	es := ResolveLanguage("es-ES")
	if es.Texts != "en-US" || es.AI != "es-ES" || !strings.Contains(es.Warning, "does not ship es-ES") {
		t.Fatalf("es-ES: %+v", es)
	}
	if NormalizeLanguage("ZH-hant-tw") != "zh-Hant-TW" || !IsLanguageTag("de-CH-1996") || IsLanguageTag("pt_BR") {
		t.Fatal("tags")
	}
}

func TestLanguagePromptAndMessages(t *testing.T) {
	if LanguageSystem("S", "en-US") != "S" || LanguageSystem("S", "") != "S" {
		t.Fatal("en-US prompts must stay as they are")
	}
	var seen string
	ask := LanguageAsk(func(_ context.Context, r AskRequest) (json.RawMessage, error) { seen = r.System; return nil, nil }, "pt-BR")
	_, _ = ask(context.Background(), AskRequest{System: "S"})
	if seen != "S\n\n"+strings.ReplaceAll(LanguageRule, "{language}", "pt-BR") {
		t.Fatalf("prompt: %q", seen)
	}
	if got := LocalizeMessage("pt-BR", "P-013.I-01 needs 1 more approval(s) from someone other than the submitter"); got != "P-013.I-01 precisa de mais 1 aprovação(ões) de alguém que não seja o autor" {
		t.Fatal(got)
	}
	if LocalizeMessage("pt-BR", "something new") != "something new" || LocalizeMessage("en-US", "no proposal P-1") != "no proposal P-1" {
		t.Fatal("unknown messages stay")
	}
}
