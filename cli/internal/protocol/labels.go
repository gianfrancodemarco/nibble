package protocol

import (
	"path"
	"regexp"
	"slices"
	"strings"
)

// LabelNames are the real names a ref offers to the label of the element it
// anchors to: the file's name (with and without its extension) and the
// identifiers of the referenced lines, each in order of first appearance.
type LabelNames struct {
	Files  []string
	Idents []string
}

// identRe tokenizes labels and code alike: an identifier in the languages
// nibble meets, which is also what a label is expected to quote.
var identRe = regexp.MustCompile(`[A-Za-z_$][A-Za-z0-9_$]*`)

// labelStoplist holds the identifiers too generic to count as a name: the
// keywords shared by the common languages. A label made only of these names
// nothing.
var labelStoplist = map[string]bool{
	"abstract": true, "and": true, "any": true, "args": true, "array": true, "async": true, "await": true,
	"bool": true, "boolean": true, "break": true, "case": true, "catch": true, "chan": true, "class": true,
	"const": true, "continue": true, "def": true, "default": true, "defer": true, "del": true, "elif": true,
	"else": true, "end": true, "enum": true, "err": true, "error": true, "except": true, "export": true,
	"extends": true, "false": true, "final": true, "finally": true, "float": true, "for": true, "from": true,
	"func": true, "function": true, "global": true, "goto": true, "implements": true, "import": true,
	"int": true, "interface": true, "lambda": true, "let": true, "map": true, "module": true, "new": true,
	"nil": true, "none": true, "not": true, "null": true, "number": true, "object": true, "package": true,
	"pass": true, "private": true, "protected": true, "public": true, "raise": true, "range": true,
	"readonly": true, "require": true, "return": true, "self": true, "static": true, "str": true,
	"string": true, "struct": true, "super": true, "switch": true, "this": true, "throw": true,
	"throws": true, "true": true, "try": true, "type": true, "typeof": true, "undefined": true,
	"use": true, "var": true, "void": true, "while": true, "with": true, "yield": true,
}

// minIdentLen is the shortest identifier that counts as a name: `db` or `id`
// say nothing about which code a label stands for.
const minIdentLen = 3

// isName reports whether an identifier token is specific enough to be a
// real name.
func isName(tok string) bool {
	return len(tok) >= minIdentLen && !labelStoplist[strings.ToLower(tok)]
}

// LabelCandidates returns the real names a ref on path and the referenced
// lines offers to a label.
func LabelCandidates(refPath string, lines []string) LabelNames {
	base := path.Base(refPath)
	names := LabelNames{Files: []string{base}}
	if stem := strings.TrimSuffix(base, path.Ext(base)); stem != base && stem != "" {
		names.Files = append(names.Files, stem)
	}
	for _, line := range lines {
		for _, tok := range identRe.FindAllString(line, -1) {
			if isName(tok) && !slices.Contains(names.Idents, tok) {
				names.Idents = append(names.Idents, tok)
			}
		}
	}
	return names
}

// Merge adds the names another ref offers to the same element.
func (n *LabelNames) Merge(o LabelNames) {
	for _, f := range o.Files {
		if !slices.Contains(n.Files, f) {
			n.Files = append(n.Files, f)
		}
	}
	for _, i := range o.Idents {
		if !slices.Contains(n.Idents, i) {
			n.Idents = append(n.Idents, i)
		}
	}
}

// maxIdentsInMessage caps the identifiers a rejection lists as the fix: file
// names always come first and are always a valid label.
const maxIdentsInMessage = 6

// CheckAnchoredLabel verifies that the label of element id names something
// real among names: a file name at identifier boundaries, or an identifier
// token of the label that the referenced lines contain. Otherwise it returns
// ref.anchor.label with the candidates as the fix.
func CheckAnchoredLabel(id, label string, names LabelNames) error {
	for _, f := range names.Files {
		if containsAtBoundary(label, f) {
			return nil
		}
	}
	for _, tok := range identRe.FindAllString(label, -1) {
		if slices.Contains(names.Idents, tok) {
			return nil
		}
	}
	fix := append([]string{}, names.Files...)
	for _, id := range names.Idents {
		if len(fix) >= len(names.Files)+maxIdentsInMessage {
			break
		}
		if !slices.Contains(fix, id) {
			fix = append(fix, id)
		}
	}
	return errf(CodeRefAnchorLabel, "element %q is labelled %q, a name its code does not contain: label it with a real name from the ref, one of %s", id, label, strings.Join(fix, ", "))
}

// containsAtBoundary reports whether name occurs in label with no identifier
// character on either side, so `resize worker` and `resize.ts` contain
// `resize` and `resizer` does not.
func containsAtBoundary(label, name string) bool {
	for i := strings.Index(label, name); i >= 0; {
		end := i + len(name)
		before := i == 0 || !isIdentByte(label[i-1])
		after := end == len(label) || !isIdentByte(label[end])
		if before && after {
			return true
		}
		next := strings.Index(label[i+1:], name)
		if next < 0 {
			return false
		}
		i += 1 + next
	}
	return false
}

func isIdentByte(c byte) bool {
	return c == '_' || c == '$' || (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}
