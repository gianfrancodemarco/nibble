package cmd

import (
	"fmt"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// apiCodeWindow is a code response with the window fields the drawer folds by.
type apiCodeWindow struct {
	apiCode
	Total int      `json:"total"`
	Shown [][2]int `json:"shown"`
}

// numberedLines is n lines reading "line 1" … "line n".
func numberedLines(n int) []string {
	ls := make([]string, n)
	for i := range ls {
		ls[i] = fmt.Sprintf("line %d", i+1)
	}
	return ls
}

func gitIn(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(os.Environ(),
		"GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@t",
		"GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@t")
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
}

// longFixture is a code plate over a 200-line src/long.ts: nibble 1 refs
// lines 40-42 and 16-18, round 1 holds a comment on lines 40-42 and the
// agent's reply carrying the same lines as a ref.
func longFixture(t *testing.T) (repo, plate string, ts *httptest.Server) {
	t.Helper()
	repo = gitInit(t)
	writeFile(t, repo, "src/long.ts", strings.Join(numberedLines(200), "\n")+"\n")
	gitIn(t, repo, "add", "src/long.ts")
	gitIn(t, repo, "commit", "-q", "-m", "long")
	// the anchored node names the file its ref points at
	visual := writeFile(t, t.TempDir(), "map.json",
		`{"kind":"map","title":"what getPrice touches","nodes":[{"id":"cache","label":"long.ts"},{"id":"db","label":"pool.ts"}],"edges":[{"from":"cache","to":"db"}]}`)
	ctx := Ctx{Dir: repo, Home: t.TempDir()}
	code, out, errb := run(t, ctx, "new", "--title", "t")
	if code != 0 {
		t.Fatalf("new: %s", errb)
	}
	plate = strings.TrimSpace(out)
	if code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
		"--ref", "src/long.ts:40-42 @cache the middle",
		"--ref", "src/long.ts:16-18 the top"); code != 0 {
		t.Fatalf("add: %s", errb)
	}
	writeFile(t, plate, "review.json", `{"comments":[{"target":"n1","ref":{"ref":"src/long.ts:40-42"},"text":"?"}]}`)
	if code, _, errb := run(t, ctx, "reply", plate, "--to", "1", "--text", "see", "--ref", "src/long.ts:40-42 the middle"); code != 0 {
		t.Fatalf("reply: %s", errb)
	}
	api, err := newAPIServer(plate)
	if err != nil {
		t.Fatal(err)
	}
	ts = httptest.NewServer(api.handler())
	t.Cleanup(ts.Close)
	return repo, plate, ts
}

// span is the first and last line number and the in-range numbers of a response.
func span(c apiCodeWindow) (first, last int, in []int) {
	for _, l := range c.Lines {
		if l.In {
			in = append(in, l.No)
		}
	}
	if len(c.Lines) == 0 {
		return 0, 0, in
	}
	return c.Lines[0].No, c.Lines[len(c.Lines)-1].No, in
}

func TestAPICodeWindow(t *testing.T) {
	_, _, ts := longFixture(t)
	var c apiCodeWindow
	if status := getJSON(t, ts.URL+"/api/code?n=1&ref=0", &c); status != 200 {
		t.Fatalf("status %d", status)
	}
	first, last, in := span(c)
	if first != 37 || last != 45 || len(c.Lines) != 9 || fmt.Sprint(in) != "[40 41 42]" {
		t.Fatalf("default window = %d-%d (%d lines) in %v, want 37-45 in [40 41 42]", first, last, len(c.Lines), in)
	}
	if c.Total != 200 || fmt.Sprint(c.Shown) != "[[37 45]]" {
		t.Fatalf("total %d shown %v, want 200 [[37 45]]", c.Total, c.Shown)
	}
}

func TestAPICodeWhole(t *testing.T) {
	_, _, ts := longFixture(t)
	for _, q := range []string{"n=1&ref=0", "comment=1.1", "round=1&comment=1&ref=0"} {
		var c apiCodeWindow
		if status := getJSON(t, ts.URL+"/api/code?"+q+"&whole=1", &c); status != 200 {
			t.Fatalf("%s: status %d", q, status)
		}
		first, last, in := span(c)
		if first != 1 || last != 200 || len(c.Lines) != 200 || fmt.Sprint(in) != "[40 41 42]" {
			t.Fatalf("%s whole = %d-%d (%d lines) in %v, want 1-200 in [40 41 42]", q, first, last, len(c.Lines), in)
		}
		if c.Lines[99].Text != "line 100" {
			t.Fatalf("%s: line 100 = %q", q, c.Lines[99].Text)
		}
		if c.Total != 200 || fmt.Sprint(c.Shown) != "[[37 45]]" {
			t.Fatalf("%s: total %d shown %v, want 200 [[37 45]]", q, c.Total, c.Shown)
		}
	}
}

func TestAPICodeWholeShifted(t *testing.T) {
	repo, _, ts := longFixture(t)
	// two lines inserted at the top: the ref on 16-18 now resolves at 18-20
	writeFile(t, repo, "src/long.ts", "new a\nnew b\n"+strings.Join(numberedLines(200), "\n")+"\n")
	var c apiCodeWindow
	getJSON(t, ts.URL+"/api/code?n=1&ref=1&whole=1", &c)
	if c.Trust.Level != "shifted" {
		t.Fatalf("trust = %+v, want shifted", c.Trust)
	}
	_, _, in := span(c)
	if len(c.Lines) != 202 || fmt.Sprint(in) != "[18 19 20]" {
		t.Fatalf("shifted whole: %d lines in %v, want 202 in [18 19 20]", len(c.Lines), in)
	}
	if c.Total != 202 || fmt.Sprint(c.Shown) != "[[15 23]]" {
		t.Fatalf("total %d shown %v, want 202 [[15 23]]", c.Total, c.Shown)
	}
}

func TestAPICodeMissingHasNoWindow(t *testing.T) {
	repo, _, ts := longFixture(t)
	if err := os.Remove(filepath.Join(repo, "src/long.ts")); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{"n=1&ref=0", "n=1&ref=0&whole=1"} {
		// decode into a map: a null or absent shown must read as empty, not as a window
		var raw map[string]any
		getJSON(t, ts.URL+"/api/code?"+q, &raw)
		if raw["total"] != float64(0) {
			t.Fatalf("%s: total = %v, want 0", q, raw["total"])
		}
		if s, ok := raw["shown"].([]any); !ok || len(s) != 0 {
			t.Fatalf("%s: shown = %v, want []", q, raw["shown"])
		}
		if l, _ := raw["lines"].([]any); len(l) != 0 {
			t.Fatalf("%s: lines = %v, want none", q, raw["lines"])
		}
	}
}

func TestAPICodeUnavailableHasNoWindow(t *testing.T) {
	// a diff side without git: the code is unavailable, so there is no window
	repo, plate, _ := apiFixture(t)
	snap := filepath.Join(filepath.Dir(plate), "snapshot")
	copyTree(t, repo, snap)
	setPlateRepo(t, plate, snap)
	api, err := newAPIServer(plate)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(api.handler())
	defer ts.Close()
	var raw map[string]any
	getJSON(t, ts.URL+"/api/code?n=2&ref=0&whole=1", &raw)
	if raw["why"] == nil {
		t.Fatalf("diff ref without git: no why in %v", raw)
	}
	if s, ok := raw["shown"].([]any); raw["total"] != float64(0) || !ok || len(s) != 0 {
		t.Fatalf("unavailable: total %v shown %v, want 0 []", raw["total"], raw["shown"])
	}
}

// ledgerLongFixture is a worktree plate whose ledger lists two uncovered
// head-side hunks in a 100-line src/b.ts, at lines 10-12 and 80-81.
func ledgerLongFixture(t *testing.T) *httptest.Server {
	t.Helper()
	repo := gitInit(t)
	b := numberedLines(100)
	writeFile(t, repo, "src/b.ts", strings.Join(b, "\n")+"\n")
	gitIn(t, repo, "add", "src/b.ts")
	gitIn(t, repo, "commit", "-q", "-m", "b")
	for _, n := range []int{10, 11, 12, 80, 81} {
		b[n-1] = fmt.Sprintf("line %d changed", n)
	}
	writeFile(t, repo, "src/b.ts", strings.Join(b, "\n")+"\n")
	visual := writeFile(t, t.TempDir(), "map.json", testMap)
	ctx := Ctx{Dir: repo, Home: t.TempDir()}
	code, out, errb := run(t, ctx, "new", "--title", "t", "--about", "worktree")
	if code != 0 {
		t.Fatalf("new: %s", errb)
	}
	plate := strings.TrimSpace(out)
	if code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
		"--ref", "src/pool.ts:1 @db the pool"); code != 0 {
		t.Fatalf("add: %s", errb)
	}
	if code, _, errb := run(t, ctx, "done", plate); code != 0 {
		t.Fatalf("done: %s", errb)
	}
	api, err := newAPIServer(plate)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(api.handler())
	t.Cleanup(ts.Close)
	return ts
}

func TestAPILedgerWindow(t *testing.T) {
	ts := ledgerLongFixture(t)
	var c apiCodeWindow
	if status := getJSON(t, ts.URL+"/api/ledger?file=src/b.ts", &c); status != 200 {
		t.Fatalf("status %d", status)
	}
	if len(c.Lines) != 17 || c.Total != 100 || fmt.Sprint(c.Shown) != "[[7 15] [77 84]]" {
		t.Fatalf("default ledger: %d lines, total %d, shown %v; want 17, 100, [[7 15] [77 84]]", len(c.Lines), c.Total, c.Shown)
	}
}

func TestAPILedgerWhole(t *testing.T) {
	ts := ledgerLongFixture(t)
	var c apiCodeWindow
	if status := getJSON(t, ts.URL+"/api/ledger?file=src/b.ts&whole=1", &c); status != 200 {
		t.Fatalf("status %d", status)
	}
	first, last, in := span(c)
	if first != 1 || last != 100 || len(c.Lines) != 100 || fmt.Sprint(in) != "[10 11 12 80 81]" {
		t.Fatalf("whole ledger = %d-%d (%d lines) in %v", first, last, len(c.Lines), in)
	}
	if c.Total != 100 || fmt.Sprint(c.Shown) != "[[7 15] [77 84]]" {
		t.Fatalf("total %d shown %v, want 100 [[7 15] [77 84]]", c.Total, c.Shown)
	}
}
