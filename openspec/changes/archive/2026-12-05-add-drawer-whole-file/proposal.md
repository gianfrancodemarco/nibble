# Proposal

## Why

The code drawer stops at the excerpt: `/api/code` serves a ref's range plus
three lines of context on each side, and that is all the reader can see.
To understand a function the nibble points into — what the callee above
does, how the loop below ends — the reader has to leave the plate and open
the file in an editor, which is exactly the context switch nibble exists to
spare. The ledger drawer has the same wall: the stretches between distant
hunks are elided with a `⋯` row that cannot be opened. The v0.2 roadmap
promises "whole files in the drawer": the drawer brings the whole file,
opened on the lines the nibble points at, and lets you unfold more above
and below instead of stopping at the excerpt.

## What Changes

- **HTTP API — a code response can carry the whole file.** `/api/code` and
  `/api/ledger` accept `whole=1`; the response then holds every line of the
  file at the resolved address (worktree or revision, trust and shift as
  today) instead of the context window, with the referenced (or uncovered
  hunk) lines still marked in-range. Every code response now also carries
  `total`, the file's line count, and `shown`, the 1-based line ranges the
  endpoint serves today as the context window(s) — so the reader starts
  from exactly the picture it has now and never recomputes context. Without
  `whole`, `lines` is unchanged: compare panes and existing clients keep
  their excerpt.
- **Reader — the drawer opens on the excerpt and unfolds.** The drawer
  fetches the whole file and shows the same lines as today, with a fold row
  above and below (`⋯ 41 lines above`, `⋯ 120 lines below`) and, in a ledger
  drawer, a fold row for every elided stretch between hunks. Activating a
  fold row unfolds 40 lines nearest the shown code (a stretch between two
  shown segments unfolds from both ends); with shift it unfolds the whole
  fold. The lit range is scrolled into view when the drawer opens, and
  unfolding above never moves the lines the reader was looking at. Line
  selection, line comments, thread badges and syntax highlighting work on
  every unfolded line exactly as they do on the excerpt. Reopening the same
  code keeps its unfolded lines, as it keeps the selected lines; different
  code starts folded.
- **Site.** The guide's reading page describes the folds; the live demo's
  snapshots are rebuilt to carry whole files; the docs bundle re-synced;
  the roadmap item marked done.

Out of scope: editing; search within the file; following imports or
definitions to other files; a file tree or any navigation beyond the one
file a ref names; a keyboard shortcut for unfolding (mouse and the gutter
buttons' existing keyboard activation suffice); fetching the file in
windows (one response carries it — plates point at source files, not
logs); whole files in compare panes, which keep their excerpt; thread
badges on folded lines (a badge sits on a thread's first shown line, as
today, and appears when those lines are unfolded).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader/http-api`: the code drawer endpoint and the ledger file code
  endpoint serve the whole file on request and always report the file's
  line count and the context windows they show.
- `reader/ui-shell`: the code drawer shows the whole file folded to the
  excerpt and unfolds above, below and between shown stretches, for a
  ref's drawer and the ledger's alike, with every drawer behaviour (line
  selection, badges, trust) extending to unfolded lines.

## Impact

- `cli/internal/cmd/http.go`: `serveCode` and `serveLedger` take `whole`,
  emit `total` and `shown`; `rangeLines` and the ledger's segment loop
  share one window helper. Go tests in `http_test.go` / `http_lines_test.go`
  pin the new shape; existing assertions on the default excerpt stay.
- `reader/src/drawer.ts` (new, pure): the fold model — which rows to render
  for a file of `total` lines with a set of open ranges, and how a fold
  opens on click and shift-click; tested in the node suite. Listed in both
  `reader/tsconfig.json` and `reader/test/tsconfig.json`.
- `reader/src/app.ts`: `openCode` and `openLedgerDrawer` render through one
  row planner from the whole file; fold rows; scroll-into-view on open and
  scroll anchoring on unfold above; fold state kept per `drawerQuery`.
- `cli/internal/cmd/ui/style.css`: fold rows as activatable gap rows.
- `docs/demo/make.sh` and `docs/visuals/shim.js`: snapshots fetched with
  `whole=1`; the shim serves the excerpt (the `shown` window) when `whole`
  is absent so the demo's compare pane is unchanged. `docs/visuals/`
  bundle sync, `docs/guide/reading.html`, `docs/roadmap.html`.
- No protocol, plate, schema or skill change: refs, fingerprints and trust
  are untouched, and a plate written before this change reads the same.
