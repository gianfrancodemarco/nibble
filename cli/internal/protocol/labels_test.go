package protocol

import (
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"
)

// labelVector is one case of protocol/golden/refs/labels.json: does label
// name something real in the ref (path + referenced lines)?
type labelVector struct {
	Note  string   `json:"note"`
	Path  string   `json:"path"`
	Lines []string `json:"lines"`
	Label string   `json:"label"`
	Match bool     `json:"match"`
}

func runLabelVectors(t *testing.T, path string) {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Cases []labelVector `json:"cases"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("%s: %v", path, err)
	}
	if len(doc.Cases) == 0 {
		t.Fatalf("%s: no cases", path)
	}
	for _, c := range doc.Cases {
		err := CheckAnchoredLabel("el", c.Label, LabelCandidates(c.Path, c.Lines))
		if c.Match && err != nil {
			t.Errorf("%s (%s): label %q on %s should match, got %v", path, c.Note, c.Label, c.Path, err)
		}
		if !c.Match && ErrCode(err) != CodeRefAnchorLabel {
			t.Errorf("%s (%s): label %q on %s should be %s, got %v", path, c.Note, c.Label, c.Path, CodeRefAnchorLabel, err)
		}
	}
}

func TestLabelCandidatesOrder(t *testing.T) {
	got := LabelCandidates("src/upload/handler.ts", []string{
		"export async function handleUpload(req: Request) {",
		"  const id = await store.put(req.body);",
		"  await queue.enqueue({ id, sizes: SIZES });",
		"  return handleUpload;",
	})
	want := LabelNames{
		Files:  []string{"handler.ts", "handler"},
		Idents: []string{"export", "handleUpload", "req", "Request", "store", "put", "body", "queue", "enqueue", "sizes", "SIZES"},
	}
	// "export" is a keyword too: the stoplist removes it.
	want.Idents = want.Idents[1:]
	if !reflect.DeepEqual(got, want) {
		t.Errorf("LabelCandidates =\n %+v\nwant\n %+v", got, want)
	}
}

func TestLabelCandidatesNoExtension(t *testing.T) {
	got := LabelCandidates("Makefile", nil)
	if !reflect.DeepEqual(got.Files, []string{"Makefile"}) {
		t.Errorf("Files = %v, want just Makefile", got.Files)
	}
}

func TestLabelNamesMerge(t *testing.T) {
	a := LabelCandidates("src/a.ts", []string{"alpha(beta)"})
	a.Merge(LabelCandidates("src/b.ts", []string{"beta(gamma)"}))
	want := LabelNames{Files: []string{"a.ts", "a", "b.ts", "b"}, Idents: []string{"alpha", "beta", "gamma"}}
	if !reflect.DeepEqual(a, want) {
		t.Errorf("merged = %+v, want %+v", a, want)
	}
	if err := CheckAnchoredLabel("el", "gamma", a); err != nil {
		t.Errorf("a name from the second ref should match: %v", err)
	}
}

func TestCheckAnchoredLabelMessage(t *testing.T) {
	names := LabelCandidates("src/upload/handler.ts", []string{
		"one two three four five six seven eight",
	})
	err := CheckAnchoredLabel("api", "upload-api", names)
	if ErrCode(err) != CodeRefAnchorLabel {
		t.Fatalf("err = %v, want %s", err, CodeRefAnchorLabel)
	}
	msg := err.Error()
	for _, want := range []string{`"api"`, `"upload-api"`, "handler.ts", "handler", "one", "six"} {
		if !strings.Contains(msg, want) {
			t.Errorf("message %q does not mention %s", msg, want)
		}
	}
	// file names, then at most 6 identifiers
	if strings.Contains(msg, "seven") {
		t.Errorf("message %q lists more than 6 identifiers", msg)
	}
}

func TestAnchorLabels(t *testing.T) {
	cases := []struct {
		name   string
		visual string
		want   map[string]string
	}{
		{"map nodes", `{"kind":"map","title":"t","nodes":[{"id":"api","label":"handler.ts"},{"id":"q","label":"resize queue"}]}`,
			map[string]string{"api": "handler.ts", "q": "resize queue"}},
		{"sequence actors and steps", `{"kind":"sequence","title":"t","actors":[{"id":"a","label":"checkout.ts"},{"id":"b","label":"prices.ts"}],"steps":[{"id":"s1","from":"a","to":"b","label":"getPrice(sku)"},{"from":"b","to":"a","label":"price"}]}`,
			map[string]string{"a": "checkout.ts", "b": "prices.ts", "s1": "getPrice(sku)"}},
		{"timeline is exempt", `{"kind":"timeline","title":"t","lanes":[{"id":"l","label":"cache hits"}],"events":[{"id":"e","lane":"l","at":1,"label":"expiry wave"}],"states":[{"name":"with","label":"with jitter","default":true,"events":[{"id":"e2","lane":"l","at":2,"label":"spread"}]}]}`,
			map[string]string{}},
		{"compare is exempt, nested map included", `{"kind":"compare","title":"t","before":{"map":{"kind":"map","title":"b","nodes":[{"id":"x","label":"made up"}]}},"after":{"map":{"kind":"map","title":"a","nodes":[{"id":"y","label":"also made up"}]}}}`,
			map[string]string{}},
	}
	for _, c := range cases {
		got := AnchorLabels([]byte(c.visual))
		if len(got) != len(c.want) {
			t.Errorf("%s: AnchorLabels = %v, want %v", c.name, got, c.want)
			continue
		}
		for id, label := range c.want {
			if got[id] != label {
				t.Errorf("%s: AnchorLabels[%q] = %q, want %q", c.name, id, got[id], label)
			}
		}
	}
}

func TestCheckAnchoredLabelMessageDedupes(t *testing.T) {
	// the stem "pool" is also an identifier in the lines: list it once
	err := CheckAnchoredLabel("db", "db", LabelCandidates("src/pool.ts", []string{"pool = 20"}))
	msg := err.Error()
	if !strings.HasSuffix(msg, "one of pool.ts, pool") {
		t.Errorf("message %q should end with the deduped list", msg)
	}
}
