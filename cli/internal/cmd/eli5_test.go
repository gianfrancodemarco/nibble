package cmd

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNewELI5Description(t *testing.T) {
	repo := gitInit(t)
	ctx := Ctx{Dir: repo, Home: t.TempDir()}
	code, out, errb := run(t, ctx, "new", "--title", "t", "--description", "the gist", "--description-eli5", "what it means for the shop")
	if code != 0 {
		t.Fatalf("new: %s", errb)
	}
	var h struct {
		Description map[string]string `json:"description"`
	}
	raw, _ := os.ReadFile(filepath.Join(strings.TrimSpace(out), "plate.json"))
	if err := json.Unmarshal(raw, &h); err != nil || h.Description["eli5"] != "what it means for the shop" || h.Description["overview"] != "the gist" {
		t.Fatalf("plate.json description = %+v (%v)", h.Description, err)
	}

	code, _, errb = run(t, ctx, "new", "--title", "t", "--description-eli5", "only eli5")
	if code != 1 || !strings.Contains(errb, "plate.description") || !strings.Contains(errb, "--description") {
		t.Fatalf("eli5 alone: exit %d, %s", code, errb)
	}
	code, _, errb = run(t, ctx, "new", "--title", "t", "--description", "o", "--description-eli5", "see `a.ts`")
	if code != 1 || !strings.Contains(errb, "plate.description") {
		t.Fatalf("code span: exit %d, %s", code, errb)
	}
}

func TestAddELI5Description(t *testing.T) {
	repo := gitInit(t)
	ctx, plate := newTestPlate(t, repo)
	visual := writeFile(t, t.TempDir(), "map.json", testMap)

	code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
		"--description", "skim", "--description-eli5", "in everyday words")
	if code != 0 {
		t.Fatalf("add: %s", errb)
	}
	var nib struct {
		Description map[string]string `json:"description"`
	}
	raw, _ := os.ReadFile(filepath.Join(plate, "n1.json"))
	if err := json.Unmarshal(raw, &nib); err != nil || nib.Description["eli5"] != "in everyday words" {
		t.Fatalf("n1 description = %+v (%v)", nib.Description, err)
	}

	// refusals write nothing
	for _, tc := range []struct {
		args []string
		code string
	}{
		{[]string{"--description-eli5", "only eli5"}, "nibble.description"},
		{[]string{"--description", "o", "--description-eli5", "the `cache` is cold"}, "nibble.description"},
		{[]string{"--description", "o", "--description-eli5", strings.Repeat("word ", 151)}, "cli.budget"},
	} {
		args := append([]string{"add", plate, "--title", "c", "--visual", visual}, tc.args...)
		code, _, errb := run(t, ctx, args...)
		if code != 1 || !strings.Contains(errb, tc.code) {
			t.Fatalf("%v: exit %d, %s", tc.args, code, errb)
		}
		if tc.code == "cli.budget" && !strings.Contains(errb, "150") {
			t.Fatalf("eli5 budget message should name 150: %s", errb)
		}
	}
	if _, err := os.Stat(filepath.Join(plate, "n2.json")); err == nil {
		t.Fatal("a refused add wrote n2.json")
	}
	// over budget with a reason
	if code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
		"--description", "o", "--description-eli5", strings.Repeat("word ", 151), "--because", "a long story"); code != 0 {
		t.Fatalf("with --because: %s", errb)
	}

	// the API hands the ELI5 variant to the reader
	api, err := newAPIServer(plate)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(api.handler())
	t.Cleanup(ts.Close)
	var p struct {
		Nibbles []struct {
			Description map[string]string `json:"description"`
		} `json:"nibbles"`
	}
	getJSON(t, ts.URL+"/api/plate", &p)
	if len(p.Nibbles) == 0 || p.Nibbles[0].Description["eli5"] != "in everyday words" {
		t.Fatalf("/api/plate nibble description = %+v", p.Nibbles)
	}
}

func TestAPIPlateELI5Header(t *testing.T) {
	repo := gitInit(t)
	ctx := Ctx{Dir: repo, Home: t.TempDir()}
	_, out, _ := run(t, ctx, "new", "--title", "t", "--description", "o", "--description-eli5", "for anyone")
	api, err := newAPIServer(strings.TrimSpace(out))
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(api.handler())
	t.Cleanup(ts.Close)
	var p struct {
		Description map[string]string `json:"description"`
	}
	getJSON(t, ts.URL+"/api/plate", &p)
	if p.Description["eli5"] != "for anyone" {
		t.Fatalf("/api/plate description = %+v", p.Description)
	}
}
