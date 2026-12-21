package cmd

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gianfrancodemarco/nibble/cli/internal/protocol"
)

// labelMap is a map whose node api carries the given label, beside an
// unanchored browser node that keeps a free label.
func labelMap(label string) string {
	return `{"kind":"map","title":"t","nodes":[{"id":"api","label":"` + label + `"},{"id":"browser","label":"browser"}],"edges":[{"from":"browser","to":"api"}]}`
}

const labelTimeline = `{"kind":"timeline","title":"t","lanes":[{"id":"l","label":"cache hits"}],"events":[{"lane":"l","at":1,"label":"expiry wave"}]}`

// handlerTS is a 21-line file none of whose identifiers spell "upload" or
// "api": the invented label the rule is for.
var handlerTS = strings.Repeat("// header\n", 7) +
	"export async function handle(req: Request) {\n" +
	"  const id = await store.put(req.body);\n" +
	strings.Repeat("  // step\n", 11) +
	"  return id;\n" +
	"}\n"

func TestRunAddAnchoredLabels(t *testing.T) {
	repo := gitInit(t)
	ctx, plate := newTestPlate(t, repo)
	// a plain ref reads the disk, so an uncommitted file is enough
	if err := os.MkdirAll(filepath.Join(repo, "src", "upload"), 0o755); err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(repo, "src", "upload"), "handler.ts", handlerTS)
	tmp := t.TempDir()

	countNibbles := func() int {
		p, _ := protocol.ParsePlate(plate)
		return len(p.Nibbles)
	}

	t.Run("made-up label refused with candidates", func(t *testing.T) {
		before := countNibbles()
		visual := writeFile(t, tmp, "madeup.json", labelMap("upload-api"))
		code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
			"--ref", "src/upload/handler.ts:8-21 @api store and return")
		if code != 1 || !strings.Contains(errb, "ref.anchor.label") {
			t.Fatalf("exit = %d, stderr = %q, want ref.anchor.label", code, errb)
		}
		for _, want := range []string{`"api"`, `"upload-api"`, "handler.ts"} {
			if !strings.Contains(errb, want) {
				t.Errorf("stderr %q does not mention %s", errb, want)
			}
		}
		if countNibbles() != before {
			t.Fatal("rejection must not write a nibble")
		}
	})

	t.Run("real name accepted, unanchored browser free", func(t *testing.T) {
		visual := writeFile(t, tmp, "real.json", labelMap("handler.ts"))
		code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
			"--ref", "src/upload/handler.ts:8-21 @api store and return")
		if code != 0 {
			t.Fatalf("exit = %d, stderr = %s", code, errb)
		}
	})

	t.Run("a name from any anchored ref suffices", func(t *testing.T) {
		visual := writeFile(t, tmp, "second.json", labelMap("pool"))
		code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
			"--ref", "src/prices.ts:3-4 @api the ttl",
			"--ref", "src/pool.ts:1 @api the pool")
		if code != 0 {
			t.Fatalf("exit = %d, stderr = %s", code, errb)
		}
	})

	t.Run("diff ref reads its named side", func(t *testing.T) {
		visual := writeFile(t, tmp, "jitter.json", labelMap("jitter"))
		code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
			"--ref", "diff:src/prices.ts@main..feat#head:3 @api the jittered ttl")
		if code != 0 {
			t.Fatalf("head side: exit = %d, stderr = %s", code, errb)
		}
		code, _, errb = run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
			"--ref", "diff:src/prices.ts@main..feat#base:3 @api the flat ttl")
		if code != 1 || !strings.Contains(errb, "ref.anchor.label") {
			t.Fatalf("base side: exit = %d, stderr = %q, want ref.anchor.label", code, errb)
		}
	})

	t.Run("anchored timeline lane keeps a free label", func(t *testing.T) {
		visual := writeFile(t, tmp, "timeline.json", labelTimeline)
		code, _, errb := run(t, ctx, "add", plate, "--title", "c", "--visual", visual,
			"--ref", "src/pool.ts:1 @l the pool size")
		if code != 0 {
			t.Fatalf("exit = %d, stderr = %s", code, errb)
		}
	})

	t.Run("json carries the code", func(t *testing.T) {
		visual := writeFile(t, tmp, "json.json", labelMap("upload-api"))
		code, out, _ := run(t, ctx, "add", plate, "--json", "--title", "c", "--visual", visual,
			"--ref", "src/upload/handler.ts:8-21 @api")
		if code != 1 {
			t.Fatal("exit != 1")
		}
		var obj struct {
			Error struct{ Code, Message string }
		}
		if err := json.Unmarshal([]byte(out), &obj); err != nil || obj.Error.Code != "ref.anchor.label" {
			t.Fatalf("json error = %q (%v)", out, err)
		}
	})
}
