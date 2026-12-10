# Design

## Context

See proposal.md for why. Today's shape, as it constrains this change:

- **Descriptions in Go.** `Description{Overview, Standard}` in
  `cli/internal/protocol/plate.go`; `validateDescription` checks the shape
  for the header and nibbles; `proseVariants` (in `prose.go`) lists the
  texts whose anchor links `ValidateNibbleProse` checks against the
  nibble's visual, and `validatePlateProse` refuses any link in the plate's
  description. `encoding/json` ignores unknown fields, so a `eli5` key is
  read as nothing today and dropped when the struct is re-marshalled (the
  API serves `Description` from the struct).
- **Authoring.** `descriptionValue(overview, standard, code)` in `new.go`
  and `add.go` builds the stored object and rejects a standard variant
  without an overview; `checkDescriptionBudgets` enforces 100 / 250 words.
- **The dial in the reader.** `DialLevel = "overview" | "standard"`,
  `dialToggle`, `visibleAt(level, elLevel)` and `descriptionAt(d, level)`
  live in `reader/src/visual/host.ts`; each kind's drawn-set function and
  `anchorDrawnAt` take a `DialLevel`. The dial's buttons are static HTML in
  the top bar and the phone dock (`.dial-pos[data-level]`), wired by
  `setDial`.

## Goals / Non-Goals

**Goals:**
- One more optional description variant, carried end to end (file, CLI,
  API, reader) with no change for plates that lack it.
- The ELI5 level reuses the overview layer of every visual: no new
  element level, no new layout.

**Non-Goals:**
- ELI5 titles or ELI5 element labels.
- Judging vocabulary beyond refusing code spans.

## Decisions

**`eli5` is a third description variant, not a separate field.** It sits
beside `overview` and `standard` in the existing `description` object, so
every path that carries a description (header, nibble, API, reader) carries
it with one struct field and one TS property. Alternative: a top-level
`eli5` on nibbles and the header — rejected: two shapes for one concept,
and the dial already maps levels to description variants.

**The code-span rule lives in `validateDescription`.** An ELI5 text
containing a backtick-delimited span is refused with the description's own
code (`plate.description` / `nibble.description`), the message naming the
span and saying ELI5 text names no code. That is the one property of
"eli5" a machine can check reliably; everything else is the skill's job.
`proseVariants` includes `eli5`, so its anchor links are checked like the
other variants' (and refused on the plate's description, as today).

**One budget, 150 words.** ELI5 text explains more than the 100-word
overview skim but should stay well under the 250-word standard;
`checkDescriptionBudgets` gains the third limit and the same `--because`
override. `descriptionValue` gains the ELI5 argument and the same
"needs an overview" rule.

**`eli5` is a dial level that draws the overview layer.** `DialLevel`
gains `"eli5"`; `visibleAt` treats eli5 exactly as overview, so every
drawn-set function, `anchorDrawnAt`, stepping and selection work unchanged.
`descriptionAt(d, "eli5")` returns `d.eli5 ?? d.overview`. Alternative:
a separate "explain simply" toggle — rejected by the roadmap item and the
user: it is a level below overview.

**The ELI5 position exists only when the plate has ELI5 text.** A pure
`hasELI5(plate)` (header or any nibble with a `eli5` variant) decides
whether the dial shows the ELI5 button; `dialNext(level, eli5On)` replaces
`dialToggle`: eli5 → overview → standard → eli5 when on, overview ↔
standard otherwise. The ELI5 button is in the static HTML of both dials,
hidden unless `hasELI5`; a reload that brings the first ELI5 text shows
it. If the plate loses its ELI5 text (never in practice: files are append
only) while the dial is at ELI5, the dial falls back to overview.

**Order on the dial: eli5, overview, standard.** Left to right from the
least to the most detail, as the roadmap puts ELI5 "below overview". The
phone dock's dial gets the same three buttons with tighter padding so the
dock still fits a 390 px screen.

## Risks / Trade-offs

- [An agent writes ELI5 text that is still jargon] → Only code spans are
  refused; the skill teaches the rest, and the reader can ask for a simpler
  version in the chat.
- [ELI5 text links to an element the overview does not draw] → The link
  renders inert at ELI5, as links do today at overview; the skill says to
  link only overview elements in plain text.
- [Three positions crowd the phone dock] → Checked at 390 px in the browser
  run; the dial's buttons shrink their padding there.

## Migration Plan

None: the variant is optional and absent from every existing plate. Golden
plates gain `eli5-description` (valid) and `eli5-code-span` (invalid);
the docs demo is rebuilt by `make.sh`.
