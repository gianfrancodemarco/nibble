package cmd

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// sealedWithReview is a sealed plate of n walkthrough nibbles whose thread
// holds one round with two comments, both answered, and a second round with
// one comment — so 1.1, 1.2 and 2.1 exist.
func sealedWithReview(t *testing.T, n int, about ...string) (repo string, ctx Ctx, plate, visual string) {
	t.Helper()
	repo = gitInit(t)
	ctx, plate = newTestPlate(t, repo, about...)
	visual = writeFile(t, t.TempDir(), "map.json", testMap)
	for i := 0; i < n; i++ {
		if code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual); code != 0 {
			t.Fatalf("add %d: %s", i+1, errb)
		}
	}
	if code, _, errb := run(t, ctx, "done", plate); code != 0 {
		t.Fatalf("done: %s", errb)
	}
	writeFile(t, plate, "review.json", `{"comments":[{"target":"n1","text":"a"},{"target":"n1","text":"b"}]}`)
	writeFile(t, plate, "reply.json", `{"replies":[{"to":1,"text":"x"},{"to":2,"text":"y"}]}`)
	writeFile(t, plate, "review.2.json", `{"comments":[{"target":"n1","text":"show me the retry path"}]}`)
	return repo, ctx, plate, visual
}

func readFileString(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestAddAnswerCard(t *testing.T) {
	_, ctx, plate, visual := sealedWithReview(t, 2, "--about", "worktree")
	done := readFileString(t, filepath.Join(plate, "done"))
	ledger := readFileString(t, filepath.Join(plate, "ledger.json"))

	code, _, errb := run(t, ctx, "add", plate, "--title", "the retry path", "--visual", visual,
		"--answers", "2.1", "--ref", "src/prices.ts:3-4 @cache the ttl")
	if code != 0 {
		t.Fatalf("exit %d: %s", code, errb)
	}
	if !strings.Contains(errb, "n3") || !strings.Contains(errb, "2.1") {
		t.Fatalf("stderr = %q, want it to name n3 and 2.1", errb)
	}
	_, out, _ := run(t, ctx, "add", plate, "--json", "--title", "json card", "--visual", visual, "--answers", "1.1")
	var j struct {
		Nibble  int    `json:"nibble"`
		Answers string `json:"answers"`
	}
	if err := json.Unmarshal([]byte(out), &j); err != nil || j.Nibble != 4 || j.Answers != "1.1" {
		t.Fatalf("--json = %q (%v), want nibble 4 answers 1.1", out, err)
	}
	var nib struct {
		Answers string `json:"answers"`
		Refs    []any  `json:"refs"`
	}
	if err := json.Unmarshal([]byte(readFileString(t, filepath.Join(plate, "n3.json"))), &nib); err != nil {
		t.Fatal(err)
	}
	if nib.Answers != "2.1" || len(nib.Refs) != 1 {
		t.Fatalf("n3.json = %+v, want answers 2.1 and one ref", nib)
	}
	if readFileString(t, filepath.Join(plate, "done")) != done || readFileString(t, filepath.Join(plate, "ledger.json")) != ledger {
		t.Fatal("done or ledger.json changed")
	}
	// a third card follows the others
	if code, _, errb := run(t, ctx, "add", plate, "--title", "and the other", "--visual", visual, "--answers", "1.2"); code != 0 {
		t.Fatalf("third card: %s", errb)
	}
	if _, err := os.Stat(filepath.Join(plate, "n5.json")); err != nil {
		t.Fatal(err)
	}
}

func TestAddAnswerCardOutsideTheCount(t *testing.T) {
	// a code plate's budget is 7: the eighth nibble is an answer card, not
	// the walkthrough's eighth, so it needs no --because
	_, ctx, plate, visual := sealedWithReview(t, 7)
	if code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual, "--answers", "1.1"); code != 0 {
		t.Fatalf("exit %d: %s", code, errb)
	}
	// text budgets still apply
	long := strings.Repeat("word ", 41)
	code, _, errb := run(t, ctx, "add", plate, "--title", long, "--visual", visual, "--answers", "1.1")
	if code != 1 || !strings.Contains(errb, "cli.budget") {
		t.Fatalf("41-word title on an answer card: exit %d, %s", code, errb)
	}
}

func TestAddAnswerCardRejections(t *testing.T) {
	_, ctx, plate, visual := sealedWithReview(t, 2)
	code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual, "--answers", "4.1")
	if code != 1 || !strings.Contains(errb, "nibble.answers") {
		t.Fatalf("unknown comment: exit %d, %s", code, errb)
	}
	if _, err := os.Stat(filepath.Join(plate, "n3.json")); err == nil {
		t.Fatal("n3.json written on a rejection")
	}

	// plain add on a sealed plate names the way to answer
	code, _, errb = run(t, ctx, "add", plate, "--title", "c", "--visual", visual)
	if code != 1 || !strings.Contains(errb, "plate.sealed") || !strings.Contains(errb, "--answers") {
		t.Fatalf("plain add on sealed: exit %d, %s", code, errb)
	}

	// an open plate takes walkthrough nibbles, not answer cards
	repo := gitInit(t)
	octx, open := newTestPlate(t, repo)
	run(t, octx, "add", open, "--title", "c", "--visual", visual)
	writeFile(t, open, "review.json", `{"comments":[{"target":"n1","text":"a"}]}`)
	code, _, errb = run(t, octx, "add", open, "--title", "c", "--visual", visual, "--answers", "1.1")
	if code != 1 || !strings.Contains(errb, "nibble.answers") || !strings.Contains(errb, "seal") {
		t.Fatalf("answers on open plate: exit %d, %s", code, errb)
	}
}

func TestAddAnswerCardAnchoredLabel(t *testing.T) {
	_, ctx, plate, _ := sealedWithReview(t, 2, "--about", "worktree")
	done := readFileString(t, filepath.Join(plate, "done"))
	ledger := readFileString(t, filepath.Join(plate, "ledger.json"))

	// node "cache" relabelled with a name src/pool.ts:1 does not contain
	madeUp := writeFile(t, t.TempDir(), "madeup.json",
		`{"kind":"map","title":"t","nodes":[{"id":"cache","label":"price memory"}]}`)
	code, _, errb := run(t, ctx, "add", plate, "--title", "card", "--visual", madeUp,
		"--answers", "2.1", "--ref", "src/pool.ts:1 @cache the pool")
	if code != 1 || !strings.Contains(errb, "ref.anchor.label") {
		t.Fatalf("exit = %d, stderr = %q, want ref.anchor.label", code, errb)
	}
	if _, err := os.Stat(filepath.Join(plate, "n3.json")); err == nil {
		t.Fatal("rejected answer card must not be written")
	}
	if readFileString(t, filepath.Join(plate, "done")) != done ||
		readFileString(t, filepath.Join(plate, "ledger.json")) != ledger {
		t.Fatal("done and ledger.json must be unchanged")
	}
}
