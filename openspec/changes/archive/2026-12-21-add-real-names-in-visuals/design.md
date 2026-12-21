# Design

## Context

See proposal.md for the motivation. Today's constraints:

- `nibble add` (`cli/internal/cmd/add.go`) already loads each ref's content.
  For plain and worktree refs it reads the file on disk; for range refs it
  reads the git side the ref names. It then runs `CheckRef`, rejects a
  dangling `@anchor` against `CollectAnchors(visual)` and fingerprints the
  lines. This is the only point where the referenced text is in memory.
- A stored nibble keeps `fp`, per-line hashes and context hashes, never the
  lines themselves. `ParsePlate`, `nibble lint` and the reader cannot see
  the code.
- The Go CLI owns all protocol logic. The reader is presentation only and
  is not touched by this change.
- The skill's worked transcript is executed by `skill_e2e_test.go` against
  a fixture repo. The site's demo plate is built by `docs/demo/make.sh`
  through the real CLI. Both will fail until their labels are real names,
  so they double as the conformance check.

## Goals / Non-Goals

**Goals:**
- A deterministic, language-agnostic check that needs only the bytes
  `nibble add` already has.
- An error message that tells the agent what to relabel to, so one retry
  fixes it.

**Non-Goals:**
- Proving that a label is the best name. The check stops invented names;
  it does not grade the agent's taste.
- Parsing source languages, or adding a dependency to do so.

## Decisions

**D1: Check at write time in `nibble add` only.** The lines are needed
and only `add` has them. Alternatives: storing the candidate names in the
nibble so `ParsePlate` could re-check (this grows the format for one check,
and a hand-edited plate could just edit the candidates too), or reading the
repo again at parse time (parsing must work on a portable plate without the
repo). Answer cards go through `add` and are checked too. `nibble reply`
refs cannot anchor (`reply.anchor`), so replies are out of reach by
construction.

**D2: Checked elements are map nodes, sequence actors and sequence steps.**
The roadmap item says "node and step labels", and these are the elements
that stand for a piece of code. Timeline lanes and events name behaviour
over time ("cache hits", "expiry wave"); the demo anchors `@expiry` and
`@queued` to the lines that cause the behaviour, not lines named after
it. States are scenarios, and compare sides have no label. Nodes of a map
nested in a compare are not anchors at all (`CollectAnchors` gives only
`before`/`after`). Alternative: check every anchored element. That would
force labels like `ttl` onto timeline lanes, which reads worse and is not
what the item asks for.

**D3: Matching is lexical.**
- *Identifiers* are `[A-Za-z_$][A-Za-z0-9_$]*` tokens. Both the referenced
  lines and the label are tokenized the same way. A label matches when one
  of its tokens equals an identifier from the lines, case-sensitively.
- *Too generic to count:* tokens shorter than 3 characters, and a small
  fixed stoplist of keywords shared by the common languages (`return`,
  `func`, `function`, `const`, `class`, `import`, `async`, `await`, `true`,
  `false`, `null`, `self`, `this`, `string`, …). The list lives next to
  the matcher and is tested.
- *File name:* the basename (`resize.ts`) or its stem (`resize`) matches
  when it appears in the label at identifier-token boundaries, so
  `resize worker` and `resize.ts` match and `resizer` does not.
  Directory names do not count. Otherwise `upload-api` would pass on
  `src/upload/handler.ts`, which is exactly the invented name the item
  targets.

Case sensitivity keeps `GetPrice` from passing for `getPrice`: a real name
is spelled the way the code spells it. Alternatives: ctags or tree-sitter
symbol extraction (a heavy dependency, per-language, and overkill for
"does this name exist here"), or case-insensitive or fuzzy matching (it
lets invented spellings through and makes the error harder to explain).

**D4: Candidates are the union over all refs anchored to the element, and
the check runs after every ref is verified.** An element backed by two
refs may take a name from either. Running the check last means a bad ref
still fails with its own, more basic code first. The error lists the file
names first, then up to 6 identifiers in order of first appearance, with
duplicates and stoplisted tokens removed.

**D5: Error code `ref.anchor.label`, with no `--because` override.** It
sits next to `ref.anchor.dangling`: both are about what an anchor binds
to. No override is needed, because the file name is always a valid label,
so the rule can always be met, and an override would wear the rule down.

**D6: Code layout.** In `cli/internal/protocol`:
- `AnchorLabels(visual) map[string]string`, which returns label by id for
  the D2 elements only;
- `LabelCandidates(path string, lines []string) []string`;
- `CheckAnchoredLabel(id, label string, candidates []string) error`;
- the `CodeRefAnchorLabel` constant.

`add.go` collects candidates per anchor while it loops over refs (the
content is already loaded), then calls the check for each anchored id
before taking the lock. The lines passed in are the referenced range only,
not the context lines.

**D7: ELI5 does not change labels.** At ELI5 the visual draws its overview
layer with the same, now real, labels. The ELI5 description already
explains things in plain words and can link to an element by its role
("a [separate helper](@worker)"). A plain-word label variant would be a
schema change, and it is out of scope (see proposal).

## Risks / Trade-offs

- [A generic identifier lets a vague label through, e.g. `data` or
  `value` that happens to be in the lines] → The check only stops names
  that appear nowhere in the code; the skill teaches the intent. The
  stoplist can grow if real plates show a pattern.
- [Wide ranges (`1-80`) yield many identifiers and make the check easy to
  pass] → Acceptable: the label still has to be a name from that code.
  The fix list is capped, so the message stays short.
- [Agents running an older installed skill hit a new rejection] → The
  message names the element and the candidates, and the skill already
  teaches retry-on-rejection. `nibble setup` refreshes the skill.
- [Demo plate and skill transcript break until relabelled] → Deliberate:
  `make.sh` and the e2e transcript test fail loudly, which forces the
  examples to show the rule.

## Migration Plan

No data migration: stored plates are not re-checked (D1). Ship the CLI
check, the skill and the relabelled examples together in one release, so
`nibble setup` installs a skill that matches the CLI. To roll back, revert
the check. Labels written under it stay valid either way.
