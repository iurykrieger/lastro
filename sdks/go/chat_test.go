package lastro

import (
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"
)

// The phrases of the TypeScript SDK's fixture read the same way, and an accepted one stays with its action.
func TestChatAnswers(t *testing.T) {
	raw, err := os.ReadFile("../typescript/test/phrases.fixture.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct{ Everything, NotEverything, CitesI01, DoesNotCiteI01 []string }
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	p := Proposal{ID: "P-shipping", Intents: []ProposalIntent{{ID: "P-shipping.I-01", Slug: "free-over-100", Name: "Free over 100", Status: "approved"}, {ID: "P-shipping.I-02", Slug: "members-free", Name: "Members ship free", Status: "proposed"}}}
	check := func(want bool, got func(string) bool, phrases []string) {
		t.Helper()
		if len(phrases) == 0 {
			t.Fatal("no phrases")
		}
		for _, x := range phrases {
			if got(x) != want {
				t.Errorf("%q: want %v", x, want)
			}
		}
	}
	cites := func(x string) bool { return CitesItem(p, x, "I-01") }
	check(true, ApprovesEverything, f.Everything)
	check(false, ApprovesEverything, f.NotEverything)
	check(true, cites, f.CitesI01)
	check(false, cites, f.DoesNotCiteI01)

	q, err := RecordChatAnswer(p, "ana", "approve", []string{"I-01"}, "aprovo a I-01", "now")
	if err != nil || !reflect.DeepEqual(q.ChatAnswers, []ChatAnswer{{By: "ana", Action: "approve", On: []string{"P-shipping.I-01"}, Phrase: "aprovo a I-01", At: "now"}}) {
		t.Fatal(q.ChatAnswers, err)
	}
	if _, err := RecordChatAnswer(p, "ana", "approve", []string{"I-01", "I-02"}, "aprovo a I-01", "now"); err == nil || !strings.Contains(err.Error(), "does not cite P-shipping.I-02") {
		t.Fatal(err)
	}
	if _, err := RecordChatAnswer(p, "ana", "approve-all", nil, "ok", "now"); err == nil {
		t.Fatal("a loose ok approves nothing")
	}
	if kept := carryChatAnswers(q.ChatAnswers, map[string]string{"P-shipping.I-01": "P-shipping.I-02"}); len(kept) != 1 || kept[0].On[0] != "P-shipping.I-02" {
		t.Fatal(kept)
	}
	if kept := carryChatAnswers(q.ChatAnswers, nil); kept != nil {
		t.Fatal(kept)
	}
}
