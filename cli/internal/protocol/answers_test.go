package protocol

import (
	"os"
	"path/filepath"
	"testing"
)

// Answer cards: nibbles past a sealed plate's total that answer a comment.

func answerNibble(id string) string {
	return `{"title":"the retry path","visual":` + testVisual + `,"refs":[],"answers":"` + id + `"}`
}

func TestAnswerCards(t *testing.T) {
	// two walkthrough nibbles, a round 1 with two comments answered, a
	// round 2 with one comment
	thread := map[string]string{
		"review.json":   twoComments,
		"reply.json":    twoReplies,
		"review.2.json": `{"comments":[{"target":"n2","text":"show me the retry path"}]}`,
	}
	cases := []struct {
		name    string
		done    string // "" means open
		extra   map[string]string
		want    string // error code, "" means valid
		total   int
		answers []string // per nibble, in order
	}{
		{name: "answer card after the seal", done: `{"total":2}`,
			extra: map[string]string{"n3.json": answerNibble("2.1")},
			total: 2, answers: []string{"", "", "2.1"}},
		{name: "two answer cards", done: `{"total":2}`,
			extra: map[string]string{"n3.json": answerNibble("2.1"), "n4.json": answerNibble("1.2")},
			total: 2, answers: []string{"", "", "2.1", "1.2"}},
		{name: "plain nibble after the seal", done: `{"total":2}`,
			extra: map[string]string{"n3.json": threadNibble}, want: "plate.sealed"},
		{name: "plain nibble after an answer card", done: `{"total":2}`,
			extra: map[string]string{"n3.json": answerNibble("2.1"), "n4.json": threadNibble}, want: "plate.sealed"},
		{name: "answer card inside the walkthrough", done: `{"total":3}`,
			extra: map[string]string{"n3.json": answerNibble("2.1")}, want: "nibble.answers"},
		{name: "answer card on an open plate",
			extra: map[string]string{"n3.json": answerNibble("2.1")}, want: "nibble.answers"},
		{name: "answers a comment that does not exist", done: `{"total":2}`,
			extra: map[string]string{"n3.json": answerNibble("3.1")}, want: "nibble.answers"},
		{name: "answers a comment index past the round", done: `{"total":2}`,
			extra: map[string]string{"n3.json": answerNibble("2.2")}, want: "nibble.answers"},
		{name: "answers is not a comment id", done: `{"total":2}`,
			extra: map[string]string{"n3.json": answerNibble("n2")}, want: "nibble.answers"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			files := map[string]string{}
			for k, v := range thread {
				files[k] = v
			}
			for k, v := range tc.extra {
				files[k] = v
			}
			dir := threadPlate(t, files)
			if tc.done != "" {
				if err := os.WriteFile(filepath.Join(dir, "done"), []byte(tc.done), 0o644); err != nil {
					t.Fatal(err)
				}
			}
			p, err := ParsePlate(dir)
			if tc.want != "" {
				if got := ErrCode(err); got != tc.want {
					t.Fatalf("error = %q (%v), want %q", got, err, tc.want)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if p.Total != tc.total || len(p.Nibbles) != len(tc.answers) {
				t.Fatalf("total %d, %d nibbles; want %d, %d", p.Total, len(p.Nibbles), tc.total, len(tc.answers))
			}
			for i, a := range tc.answers {
				if p.Nibbles[i].Answers != a {
					t.Fatalf("n%d answers %q, want %q", i+1, p.Nibbles[i].Answers, a)
				}
			}
			if got := p.AnswerCards(); got != len(tc.answers)-tc.total {
				t.Fatalf("AnswerCards() = %d, want %d", got, len(tc.answers)-tc.total)
			}
		})
	}
}
