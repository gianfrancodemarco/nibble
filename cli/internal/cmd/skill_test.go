package cmd

import (
	"io/fs"
	"path"
	"strings"
	"testing"

	"github.com/gianfrancodemarco/nibble/cli/internal/protocol"
	"github.com/gianfrancodemarco/nibble/cli/skill"
)

// The embedded Claude Code skill is a complete package: SKILL.md plus at
// least one worked example visual per v1 kind, every one of them valid
// protocol JSON — the examples double as conformance fixtures.
func TestSkillPackageComplete(t *testing.T) {
	if _, err := fs.ReadFile(skill.FS, "claude-code/SKILL.md"); err != nil {
		t.Fatalf("claude-code/SKILL.md missing from embedded skill: %v", err)
	}
	kinds := map[string]bool{"map": false, "sequence": false, "timeline": false, "compare": false}
	err := fs.WalkDir(skill.FS, "claude-code", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || path.Ext(p) != ".json" {
			return err
		}
		raw, err := fs.ReadFile(skill.FS, p)
		if err != nil {
			return err
		}
		if err := protocol.ValidateVisual(raw); err != nil {
			t.Errorf("%s does not lint clean: %v", p, err)
			return nil
		}
		for k := range kinds {
			if strings.Contains(string(raw), `"kind": "`+k+`"`) || strings.Contains(string(raw), `"kind":"`+k+`"`) {
				kinds[k] = true
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walking embedded skill: %v", err)
	}
	for k, seen := range kinds {
		if !seen {
			t.Errorf("no example visual of kind %q in the skill package", k)
		}
	}
}

// The skill teaches that anchored labels are the code's own names: the rule,
// its error, what is exempt, that ELI5 keeps them, and the corrected retry.
func TestSkillTeachesRealNames(t *testing.T) {
	raw, err := fs.ReadFile(skill.FS, "claude-code/SKILL.md")
	if err != nil {
		t.Fatal(err)
	}
	md := string(raw)
	wants := []string{
		"ref.anchor.label",
		`"label": "resize.ts"`,                // a real-named node in the visual section
		`"detail": "drains the resize queue"`, // its role in plain words
		"Timeline lanes",                      // what is exempt
		"ELI5",                                // labels stay real at every level
	}
	for _, w := range wants {
		if !strings.Contains(md, w) {
			t.Errorf("SKILL.md does not mention %q", w)
		}
	}
	// the rejection section shows the error and the relabelled retry
	i := strings.Index(md, "## When a command rejects")
	if i < 0 {
		t.Fatal("no rejection section")
	}
	section := md[i:]
	if j := strings.Index(section, "\n## "); j > 0 {
		section = section[:j]
	}
	if !strings.Contains(section, `labelled "upload-api"`) || !strings.Contains(section, `"label": "handler.ts"`) {
		t.Errorf("rejection section should show a ref.anchor.label rejection and the retry relabelled handler.ts:\n%s", section)
	}
}
