package protocol

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The ELI5 variant: a description for a reader who does not know the
// codebase, shown at the dial's ELI5 level.

func TestELI5Description(t *testing.T) {
	eli5Nibble := func(desc string) string {
		return `{"title":"c","description":` + desc + `,"visual":` + testVisual + `,"refs":[]}`
	}
	cases := []struct {
		name   string
		nibble string
		want   string // error code, "" means valid
		msg    string // a phrase the error message must carry
	}{
		{name: "ELI5 variant accepted",
			nibble: eli5Nibble(`{"overview":"TTL expiry stampede","eli5":"Every saved price runs out at the same moment."}`)},
		{name: "eli5 beside standard",
			nibble: eli5Nibble(`{"overview":"skim","standard":"the full story","eli5":"in everyday words"}`)},
		{name: "eli5 without overview refused",
			nibble: eli5Nibble(`{"eli5":"only eli5"}`), want: "nibble.description"},
		{name: "empty eli5 refused",
			nibble: eli5Nibble(`{"overview":"skim","eli5":""}`), want: "nibble.description"},
		{name: "eli5 with a code span refused",
			nibble: eli5Nibble(`{"overview":"skim","eli5":"the ` + "`getPrice`" + ` call is slow"}`),
			want:   "nibble.description", msg: "eli5"},
		{name: "eli5 link to a declared element accepted",
			nibble: eli5Nibble(`{"overview":"skim","eli5":"the [first box](@a) is the shop"}`)},
		{name: "eli5 link to an undeclared element refused",
			nibble: eli5Nibble(`{"overview":"skim","eli5":"the [cache](@cache) forgets"}`), want: "nibble.prose.anchor.dangling"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			p, err := ParsePlate(writePlate(t, testHeader, tc.nibble))
			if got := ErrCode(err); got != tc.want {
				t.Fatalf("error code = %q (%v), want %q", got, err, tc.want)
			}
			if tc.msg != "" && !strings.Contains(err.Error(), tc.msg) {
				t.Fatalf("message %q should name %q", err, tc.msg)
			}
			if tc.want == "" && strings.Contains(tc.nibble, `"eli5"`) && p.Nibbles[0].Description.ELI5 == "" {
				t.Fatal("ELI5 variant dropped")
			}
		})
	}
}

func TestELI5PlateDescription(t *testing.T) {
	header := func(desc string) string {
		var h map[string]any
		if err := json.Unmarshal([]byte(testHeader), &h); err != nil {
			t.Fatal(err)
		}
		var d any
		if err := json.Unmarshal([]byte(desc), &d); err != nil {
			t.Fatal(err)
		}
		h["description"] = d
		raw, _ := json.Marshal(h)
		return string(raw)
	}
	nib := `{"title":"c","visual":` + testVisual + `,"refs":[]}`

	p, err := ParsePlate(writePlate(t, header(`{"overview":"o","eli5":"what it means for the shop"}`), nib))
	if err != nil || p.Header.Description.ELI5 != "what it means for the shop" {
		t.Fatalf("plate eli5: %v, %+v", err, p)
	}
	_, err = ParsePlate(writePlate(t, header(`{"overview":"o","eli5":"see `+"`a.ts`"+`"}`), nib))
	if ErrCode(err) != "plate.description" {
		t.Fatalf("plate eli5 with a code span: %v, want plate.description", err)
	}
	_, err = ParsePlate(writePlate(t, header(`{"overview":"o","eli5":"the [box](@a)"}`), nib))
	if ErrCode(err) != "plate.prose.anchor" {
		t.Fatalf("plate eli5 with a link: %v, want plate.prose.anchor", err)
	}
}

// A description without eli5 round-trips through the struct unchanged, and
// one with eli5 keeps it.
func TestELI5RoundTrip(t *testing.T) {
	for _, in := range []string{`{"overview":"o","standard":"s"}`, `{"overview":"o","eli5":"p"}`} {
		dir := writePlate(t, testHeader, `{"title":"c","description":`+in+`,"visual":`+testVisual+`,"refs":[]}`)
		p, err := ParsePlate(dir)
		if err != nil {
			t.Fatal(err)
		}
		out, _ := json.Marshal(p.Nibbles[0].Description)
		var a, b map[string]any
		json.Unmarshal([]byte(in), &a)
		json.Unmarshal(out, &b)
		if len(a) != len(b) || a["eli5"] != b["eli5"] || a["standard"] != b["standard"] {
			t.Fatalf("round trip: %s → %s", in, out)
		}
		_ = os.RemoveAll(filepath.Dir(dir))
	}
}
