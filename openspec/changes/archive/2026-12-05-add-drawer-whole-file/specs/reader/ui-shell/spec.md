# Spec Delta

## MODIFIED Requirements

### Requirement: Code drawer with trust badges

Each ref on a card SHALL be clickable and open a drawer showing the code from
`/api/code`: line numbers, the referenced range distinguished from context,
and a trust badge — `exact`, `shifted ±N` (with the resolved position), or
`stale` with a visible warning that the code has moved on. The drawer SHALL
hold the whole file, folded to the excerpt: the lines the endpoint shows as
its context window are visible, and a fold row above and one below name
how many lines of the file are hidden there (`⋯ 41 lines above`,
`⋯ 120 lines below`); a fold row SHALL NOT appear where nothing is hidden,
and a drawer without lines (the file missing, the code unavailable) has no
folds. Activating a fold row SHALL unfold 40 lines nearest the visible
code (fewer when fewer are hidden), and activating it with shift SHALL
unfold everything it hides. The drawer SHALL open scrolled so the
referenced lines are in view, and unfolding above SHALL NOT move the lines
already in view. An unfolded line SHALL be a drawer line like any other:
selectable in the gutter, badged by its threads, syntax-highlighted.
Reopening the same code SHALL keep its unfolded lines, as it keeps its
selected lines; opening other code SHALL start folded.

#### Scenario: Stale ref is not presented as current
- **WHEN** a ref's trust is `stale` and its drawer is opened
- **THEN** the drawer shows the stale badge and warning alongside whatever is
  at the original range now

#### Scenario: Opens folded to the excerpt
- **WHEN** a ref on lines 100-102 of a 200-line file opens the drawer
- **THEN** lines 97-105 are visible with 100-102 lit and scrolled into
  view, a fold row above reads `⋯ 96 lines above` and one below reads
  `⋯ 95 lines below`

#### Scenario: Unfold above in steps
- **WHEN** the reader activates the `⋯ 96 lines above` row
- **THEN** lines 57-96 join the visible code above line 97, the row now
  reads `⋯ 56 lines above`, and line 100 is where it was on screen

#### Scenario: Shift unfolds everything
- **WHEN** the reader activates the `⋯ 95 lines below` row with shift
- **THEN** lines 106-200 are visible and no fold row remains below

#### Scenario: No fold at the file's edge
- **WHEN** a ref on lines 1-3 opens the drawer
- **THEN** there is no fold row above line 1

#### Scenario: An unfolded line takes a selection
- **WHEN** lines 57-96 are unfolded and the reader activates line 60's
  number
- **THEN** line 60 is marked selected and the composer writes on
  `<path>:60`, exactly as for a line of the excerpt

#### Scenario: Reopening keeps the unfolded lines
- **WHEN** lines 57-96 are unfolded and the reader opens the same ref again
- **THEN** lines 57-105 are still visible

#### Scenario: Other code starts folded
- **WHEN** lines 57-96 are unfolded and the reader opens another ref
- **THEN** the drawer shows that ref's excerpt alone, folded above and below

### Requirement: Ledger files open their code

Each listed file row SHALL be activatable and open the code drawer on
`/api/ledger?file=<path>&side=<side>`, showing all of that file-and-side's
uncovered hunks with their lines highlighted and the stretches between
distant hunks folded, with the same trust/unavailability presentation as a
ref: real lines when the side is servable, the server's reason when it is
not. A folded stretch between two shown segments SHALL be a fold row naming
its line count (`⋯ 57 lines`); activating it SHALL unfold 40 lines at each
of its ends (the whole stretch when it hides 80 lines or fewer), and with
shift the whole stretch. The file's lines above the first segment and below
the last SHALL fold as a ref's drawer folds them.

#### Scenario: File row opens the drawer
- **WHEN** the reader activates a file row with two uncovered hunks on the
  ledger card
- **THEN** the drawer shows both hunks' lines highlighted, with a fold row
  naming the hidden line count between non-adjacent segments

#### Scenario: A stretch unfolds from both ends
- **WHEN** the segments end at line 15 and resume at line 117 and the
  reader activates the `⋯ 101 lines` row between them
- **THEN** lines 16-55 and 77-116 become visible and the row reads
  `⋯ 21 lines`
