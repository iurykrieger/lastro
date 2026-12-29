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
	p := Proposal{Slug: "shipping", Intents: []ProposalIntent{{ID: "shipping.I1", Slug: "free-over-100", Name: "Free over 100", Status: "approved"}, {ID: "shipping.I2", Slug: "members-free", Name: "Members ship free", Status: "proposed"}}}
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
	cites := func(x string) bool { return CitesItem(p, x, "I1") }
	check(true, ApprovesEverything, f.Everything)
	check(false, ApprovesEverything, f.NotEverything)
	check(true, cites, f.CitesI01)
	check(false, cites, f.DoesNotCiteI01)

	q, err := RecordChatAnswer(p, "ana", "approve", []string{"I1"}, "aprovo a I1", "now")
	if err != nil || !reflect.DeepEqual(q.ChatAnswers, []ChatAnswer{{By: "ana", Action: "approve", On: []string{"shipping.I1"}, Phrase: "aprovo a I1", At: "now"}}) {
		t.Fatal(q.ChatAnswers, err)
	}
	if _, err := RecordChatAnswer(p, "ana", "approve", []string{"I1", "I2"}, "aprovo a I1", "now"); err == nil || !strings.Contains(err.Error(), "does not cite shipping.I2") {
		t.Fatal(err)
	}
	if _, err := RecordChatAnswer(p, "ana", "approve-all", nil, "ok", "now"); err == nil {
		t.Fatal("a loose ok approves nothing")
	}
}
