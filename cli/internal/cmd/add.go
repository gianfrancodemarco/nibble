package cmd

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"syscall"

	"github.com/gianfrancodemarco/nibble/cli/internal/protocol"
)

// Authoring budgets. The protocol transports `because`; the CLI owns the
// numbers (see design.md: constants with tests, not architecture).
const (
	titleWordBudget        = 40
	descOverviewWordBudget = 100
	descStandardWordBudget = 250
	descELI5WordBudget     = 150
	nibbleBudgetSmall      = 7  // code and worktree plates
	nibbleBudgetLarge      = 12 // range (PR chapter) plates
)

// descriptionValue builds the levelled description object from the two flags,
// or rejects a standard variant without an overview (code names where it
// sits: plate.description or nibble.description).
func descriptionValue(overview, standard, eli5, code string) (map[string]any, error) {
	if overview == "" && standard == "" && eli5 == "" {
		return nil, nil
	}
	if overview == "" {
		flag := "--description-standard"
		if standard == "" {
			flag = "--description-eli5"
		}
		return nil, errf(code, "%s without --description: the overview variant is the skim that makes a description readable at a glance", flag)
	}
	if m := protocol.ELI5CodeSpan(eli5); m != "" {
		return nil, errf(code, "--description-eli5 carries %s: ELI5 text names no code — say what it does in everyday words", m)
	}
	d := map[string]any{"overview": overview}
	if standard != "" {
		d["standard"] = standard
	}
	if eli5 != "" {
		d["eli5"] = eli5
	}
	return d, nil
}

// checkDescriptionBudgets enforces the description word budgets (overview
// ≤ 100, standard ≤ 250); callers skip it when --because is given.
func checkDescriptionBudgets(overview, standard, eli5 string) error {
	if n := wordCount(overview); n > descOverviewWordBudget {
		return errf(CodeBudget,
			"description overview is %d words (budget %d): the skim must skim — move the detail into the standard variant, or state a reason with --because", n, descOverviewWordBudget)
	}
	if n := wordCount(standard); n > descStandardWordBudget {
		return errf(CodeBudget,
			"description standard is %d words (budget %d): tighten it, move detail into visuals, or state a reason with --because", n, descStandardWordBudget)
	}
	if n := wordCount(eli5); n > descELI5WordBudget {
		return errf(CodeBudget,
			"description eli5 is %d words (budget %d): explain one idea per sentence and drop the detail, or state a reason with --because", n, descELI5WordBudget)
	}
	return nil
}

type stringSlice []string

func (s *stringSlice) String() string     { return fmt.Sprint(*s) }
func (s *stringSlice) Set(v string) error { *s = append(*s, v); return nil }

// popArg takes a leading positional argument off args, so commands can be
// called as `nibble <cmd> <positional> --flags…` (stdlib flag stops parsing
// at the first non-flag otherwise).
func popArg(args []string) (string, []string) {
	if len(args) > 0 && len(args[0]) > 0 && args[0][0] != '-' {
		return args[0], args[1:]
	}
	return "", args
}

// RunAdd validates and appends one nibble to a plate.
func RunAdd(ctx Ctx, args []string) int {
	plateDir, args := popArg(args)
	fs := flag.NewFlagSet("add", flag.ContinueOnError)
	fs.SetOutput(ctx.Stderr)
	title := fs.String("title", "", "the claim (markdown, ≤40 words)")
	caption := fs.String("caption", "", "renamed: use --title")
	description := fs.String("description", "", "overview description (markdown, ≤100 words)")
	descStandard := fs.String("description-standard", "", "standard-level description (markdown, ≤250 words)")
	descELI5 := fs.String("description-eli5", "", "ELI5 description for a reader who does not know the codebase (markdown, no code, ≤150 words)")
	visualPath := fs.String("visual", "", "visual JSON file (required)")
	because := fs.String("because", "", "reason for exceeding a budget")
	answers := fs.String("answers", "", "comment id (e.g. 2.1) this answer card answers; sealed plates only")
	jsonOut := fs.Bool("json", false, "machine output")
	var refs stringSlice
	fs.Var(&refs, "ref", "code reference (repeatable)")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	if plateDir == "" {
		plateDir = fs.Arg(0)
	}
	if *caption != "" {
		fmt.Fprintln(ctx.Stderr, "nibble add: --caption was renamed --title (same claim, same 40-word budget)")
		return 2
	}
	if plateDir == "" || *title == "" || *visualPath == "" {
		fmt.Fprintln(ctx.Stderr, "nibble add: <plate>, --title and --visual are required")
		return 2
	}
	desc, err := descriptionValue(*description, *descStandard, *descELI5, "nibble.description")
	if err != nil {
		return fail(ctx, *jsonOut, err)
	}

	plate, err := protocol.ParsePlate(plateDir)
	if err != nil {
		return fail(ctx, *jsonOut, err)
	}
	// A walkthrough nibble needs an open plate; an answer card a sealed one,
	// and a comment of its thread to answer.
	if *answers == "" && !plate.Open {
		return fail(ctx, *jsonOut, errf("plate.sealed", "%s is sealed: its walkthrough takes no more nibbles — to answer a review comment with a new card, add it with --answers <comment-id>", plateDir))
	}
	if *answers != "" {
		if plate.Open {
			return fail(ctx, *jsonOut, errf(protocol.CodeNibbleAnswers, "%s is still open: add the nibble to the walkthrough without --answers, or seal the plate first (nibble done) — answer cards follow a sealed walkthrough", plateDir))
		}
		if !plate.HasComment(*answers) {
			return fail(ctx, *jsonOut, errf(protocol.CodeNibbleAnswers, "--answers %q names no comment of the thread: use a comment id like 2.1 (round 2, comment 1), as nibble serve prints it", *answers))
		}
	}

	visualRaw, err := os.ReadFile(*visualPath)
	if err != nil {
		return fail(ctx, *jsonOut, err)
	}
	if err := protocol.ValidateVisual(visualRaw); err != nil {
		return fail(ctx, *jsonOut, err)
	}
	anchors := protocol.CollectAnchors(visualRaw)

	// Prose anchor links resolve against this nibble's own visual; reject a
	// dangling one now, with the declared ids in the message, rather than
	// writing a nibble the next ParsePlate would refuse.
	var proseDesc *protocol.Description
	if *description != "" || *descStandard != "" || *descELI5 != "" {
		proseDesc = &protocol.Description{Overview: *description, Standard: *descStandard, ELI5: *descELI5}
	}
	if err := protocol.ValidateNibbleProse("nibble", *title, proseDesc, anchors); err != nil {
		return fail(ctx, *jsonOut, err)
	}

	g, err := openGit(plate.Header.Repo)
	if err != nil {
		return fail(ctx, *jsonOut, err)
	}
	var stored []protocol.NibbleRef
	// The real names each anchored element may be labelled with, gathered
	// from every ref that anchors to it while the lines are in hand.
	names := map[string]protocol.LabelNames{}
	for _, raw := range refs {
		ref, err := protocol.ParseRef(raw)
		if err != nil {
			return fail(ctx, *jsonOut, err)
		}
		content, err := loadRefContent(plate.Header.Repo, g, ref)
		if err != nil {
			return fail(ctx, *jsonOut, err)
		}
		if err := protocol.CheckRef(ref, content); err != nil {
			return fail(ctx, *jsonOut, err)
		}
		if ref.Anchor != "" && !slices.Contains(anchors, ref.Anchor) {
			return fail(ctx, *jsonOut, errf("ref.anchor.dangling", "ref %q: no element %q in this nibble's visual", raw, ref.Anchor))
		}
		if ref.Anchor != "" {
			offered := protocol.LabelCandidates(ref.Path, content.Lines[ref.Start-1:ref.End])
			have := names[ref.Anchor]
			have.Merge(offered)
			names[ref.Anchor] = have
		}
		fp, err := protocol.NewFingerprint(content, ref.Start, ref.End)
		if err != nil {
			return fail(ctx, *jsonOut, err)
		}
		stored = append(stored, protocol.NibbleRef{
			Ref: raw, FP: fp.Sum, Lines: fp.Lines,
			CtxBefore: fp.CtxBefore, CtxAfter: fp.CtxAfter,
		})
	}

	// An anchored node, actor or step must be labelled with a real name
	// from its refs; checked last so a bad ref fails with its own code first.
	labels := protocol.AnchorLabels(visualRaw)
	for _, id := range anchors {
		label, checked := labels[id]
		offered, anchored := names[id]
		if checked && anchored {
			if err := protocol.CheckAnchoredLabel(id, label, offered); err != nil {
				return fail(ctx, *jsonOut, err)
			}
		}
	}

	// Budgets, override with a stated reason.
	budget := nibbleBudgetSmall
	if plate.Header.About.Kind == "range" || plate.Header.About.Kind == "pr" {
		budget = nibbleBudgetLarge
	}
	if *because == "" {
		if n := wordCount(*title); n > titleWordBudget {
			return fail(ctx, *jsonOut, errf(CodeBudget,
				"title is %d words (budget %d): tighten it, move detail into the description or the visual, or state a reason with --because", n, titleWordBudget))
		}
		if err := checkDescriptionBudgets(*description, *descStandard, *descELI5); err != nil {
			return fail(ctx, *jsonOut, err)
		}
		// the count budget is the walkthrough's: answer cards are outside it
		if *answers == "" && len(plate.Nibbles)+1 > budget {
			return fail(ctx, *jsonOut, errf(CodeBudget,
				"this would be nibble %d (budget %d for a %s plate): split into chapters, or state a reason with --because", len(plate.Nibbles)+1, budget, plate.Header.About.Kind))
		}
	}

	// Serialize concurrent adds on the plate directory.
	unlock, err := lockDir(plateDir)
	if err != nil {
		return fail(ctx, *jsonOut, err)
	}
	defer unlock()

	// Re-derive N under the lock.
	fresh, err := protocol.ParsePlate(plateDir)
	if err != nil {
		return fail(ctx, *jsonOut, err)
	}
	n := len(fresh.Nibbles) + 1

	nib := map[string]any{
		"title":  *title,
		"visual": json.RawMessage(visualRaw),
		"refs":   stored,
	}
	if desc != nil {
		nib["description"] = desc
	}
	if *because != "" {
		nib["because"] = *because
	}
	if *answers != "" {
		nib["answers"] = *answers
	}
	out, err := json.MarshalIndent(nib, "", "  ")
	if err != nil {
		return fail(ctx, *jsonOut, err)
	}
	if err := writeAtomic(filepath.Join(plateDir, fmt.Sprintf("n%d.json", n)), append(out, '\n')); err != nil {
		return fail(ctx, *jsonOut, err)
	}

	if *answers != "" {
		emit(ctx, *jsonOut, map[string]any{"nibble": n, "answers": *answers}, fmt.Sprintf("✓ n%d added — answer card for %s", n, *answers))
		return 0
	}
	emit(ctx, *jsonOut, map[string]any{"nibble": n}, fmt.Sprintf("✓ n%d added", n))
	return 0
}

// loadRefContent resolves the content a ref must be validated against: the
// file on disk for plain and worktree refs, a git side for range refs.
// nil content (with nil error) means the file/side does not have the path.
func loadRefContent(repoRoot string, g gitRepo, ref protocol.Ref) (*protocol.FileContent, error) {
	if ref.Diff != nil && !ref.Diff.Worktree {
		rev := ref.Diff.Base
		if ref.Diff.Side == "head" {
			rev = ref.Diff.Head
		}
		raw, ok, err := g.Show(rev, ref.Path)
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, nil
		}
		return protocol.SplitLines(raw), nil
	}
	raw, err := os.ReadFile(filepath.Join(repoRoot, ref.Path))
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	return protocol.SplitLines(raw), nil
}

// lockDir takes an exclusive flock on a directory.
func lockDir(dir string) (func(), error) {
	f, err := os.Open(dir)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, err
	}
	return func() {
		syscall.Flock(int(f.Fd()), syscall.LOCK_UN)
		f.Close()
	}, nil
}
