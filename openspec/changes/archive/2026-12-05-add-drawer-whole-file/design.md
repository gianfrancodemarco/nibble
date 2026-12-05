# Design

## Context

`serveCode` (`cli/internal/cmd/http.go`) resolves a ref through
`resolveRef`, which already reads the whole file into memory
(`protocol.FileContent.Lines`) to compute trust, then `rangeLines` emits the
range ±`drawerContext` (3) as `lines: [{no, text, in}]`. `serveLedger` does
the same per hunk, merging the ±3 segments where they meet. Three clients
read these responses: the reader's drawer (`openCode`, `openLedgerDrawer` in
`reader/src/app.ts`), the compare renderer (`compare.ts`, which renders
every line it gets into a pane), and the live demo's shim
(`docs/visuals/shim.js`), which answers from snapshots `docs/demo/make.sh`
captured with `curl`. The drawer renders rows `div.ln[data-no]` with a
gutter button per line; the ledger drawer inserts a `div.ln.gap` row where
line numbers jump and highlights each contiguous segment with its own
`highlightLines` call, because `hljs` state must not cross an elision. Line
selection (`selectLine`, `drawerLines`), the composer's `lineRef(drawerAt,
drawerLines)` and `applyDrawerBadges` all key on line numbers read from the
rows. `drawerQuery` remembers what the drawer shows so reopening the same
code keeps the selected lines. `#drawer-code` is the scrolling container
(`overflow: auto`, a one-column grid). The node suite tests pure functions
in files listed by `reader/test/tsconfig.json`; `app.ts` is not among them.

See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- One response per drawer open, carrying the whole file; the server stays
  the only reader of files and the only place context windows are decided.
- A pure, tested fold model; `app.ts` only renders rows the model returns.
- Nothing changes for a client that does not ask for the whole file.

**Non-Goals:**
- Windowed or streamed file fetching; virtualised rendering of huge files.
- Unfold keyboard shortcuts beyond the gutter's existing Enter/space on a
  focused row.
- Syntax highlighting that stays coherent across a fold (the ledger's
  per-segment precedent is kept).

## Decisions

**`whole=1` is opt-in; `total` and `shown` are always there.** The default
`lines` keeps today's window, so `compare.ts`, the demo's compare pane and
every existing Go assertion on the excerpt are untouched; the drawer is the
one client that passes `whole=1`. `total` and `shown` cost nothing and let
the reader fold the whole file to exactly the server's window without
recomputing context — the context rule (3 lines, shifted ranges, merged
ledger segments) stays in one place, the CLI. Alternative: make the whole
file the default and have compare ask for the excerpt — rejected: it
changes the response for every client and every snapshot for no gain.
Alternative: fetch windows on unfold (`from`/`to`) — rejected: the server
already has the whole file in memory, a source file is small on loopback,
and one response means no fetch failure mid-unfold and a trivial demo shim.

**One window helper on the server.** `codeWindows(ranges, total, ctx)`
returns the merged 1-based `[lo, hi]` segments around the given ranges;
`rangeLines` (one range, the shifted one when trust is shifted) and the
ledger loop (every hunk, covered or not) both call it, then emit either the
lines inside the windows or, with `whole=1`, every line — `in` computed the
same way in both modes. `shown` is the helper's output; `total` is
`len(content.Lines)`; a response without content reports `total: 0,
shown: []`. The ledger's existing "no line repeated" merge is the helper's
merge.

**The fold model is a new pure module, `reader/src/drawer.ts`.** Types:
`Range = { start, end }` (1-based, inclusive); `DrawerRow = { kind: "line",
no } | { kind: "fold", from, to, where: "above" | "below" | "between" }`.
Functions:
- `mergeRanges(open)`: sorted, overlapping or adjacent ranges merged.
- `drawerRows(total, open)`: the row list — a `fold` row before the first
  open range when it does not start at 1, between consecutive open ranges,
  and after the last when it does not end at `total`; `line` rows for every
  open line. `total === 0` gives no rows.
- `unfold(open, fold, shift)`: `shift` opens the fold's whole `[from, to]`;
  otherwise `above` opens the 40 lines ending at `to`, `below` the 40
  starting at `from`, and `between` opens 40 at each end, or the whole fold
  when it hides 80 lines or fewer. Returns merged ranges.
- `foldText(fold)`: `⋯ 36 lines above`, `⋯ 155 lines below`, `⋯ 57 lines`
  (singular `line` when one).
The step of 40 is a constant `UNFOLD_STEP` the tests reference. Named
`drawer.ts` rather than extending `shell.ts`, which holds the chassis's
seams; the file is listed in both `reader/tsconfig.json` (before `app.ts`)
and `reader/test/tsconfig.json`.

**One painter in `app.ts`.** `openCode` and `openLedgerDrawer` stop building
HTML themselves. Each fetches with `whole=1`, stores
`drawerFile = { path, lines, total, open }` with `open` initialised from
`shown` (or kept, see below) and calls `paintDrawer()`, which asks
`drawerRows(total, open)` and renders: each contiguous run of `line` rows
is highlighted with one `highlightLines` call (the ledger's precedent, now
the rule for both), and each `fold` row renders as `<div class="ln fold"
role="button" tabindex="0" data-from data-to data-where>` with `⋯` in the
gutter column and the text in the content column. `paintDrawer` then
re-applies `paintDrawerLines` and `applyDrawerBadges`, so a selection and
the badges survive an unfold. `#drawer-code`'s click handler and its
Enter/space keydown handler gain a `.fold` branch calling
`unfold(open, fold, e.shiftKey)` and repainting; a gutter number inside a
fold row does not exist, so the two branches cannot collide.

**Scroll: into view on open, anchored on unfold.** After painting a fresh
open, the first `in` row is scrolled to sit a few rows below the top
(`scrollTop = row.offsetTop − 3 × row height`, clamped), so the fold row
and the context are visible above it. On unfold, the row right after the
fold (for `above` and `between`) is the anchor: its `offsetTop −
scrollTop` is measured before the repaint and restored after, so the lines
the reader was looking at do not move; a `below` unfold adds rows under
the viewport and needs no anchor. The fullscreen sheet uses the same
container and needs nothing.

**Fold state lives with `drawerQuery`.** Reopening the same `drawerQuery`
while the drawer is open keeps `drawerFile.open` (and the selection, as
today) and refetches only to refresh trust; any other query starts from
`shown`. `closeDrawer` drops `drawerFile`. This is the same rule the
selection already follows, so the two cannot disagree.

**The demo snapshots carry whole files; the shim slices.** `make.sh`
fetches every `api/code` snapshot with `&whole=1`; the shim returns the
snapshot as-is when the request has `whole=1` and otherwise answers with
`lines` filtered to the `shown` windows, so the demo's compare pane shows
the excerpt it shows today. The demo's files are 7-16 lines, so folds in
the demo are small but real (`⋯ 2 lines above`); the guide points at them.

**Styling.** `.ln.fold` reuses `.ln.gap`'s muted look plus `cursor:
pointer`, a hover tint in the selection colour at low alpha, and
`:focus-visible` like the gutter buttons. `.ln.gap` goes away with the
ledger's hand-built gap rows.

## Risks / Trade-offs

- [A very large file is rendered on shift-unfold] → Only open lines become
  rows, so the cost is paid once, on the reader's explicit request; `hljs`
  on a few thousand lines is well under a second. A plate's refs point at
  source files, not generated ones.
- [Highlighting restarts at every fold] → Same as the ledger drawer today;
  a construct cut by a fold may colour oddly for a line or two, never shift
  a line number (`highlightLines` guarantees the count).
- [Threads on folded lines show no badge] → Stated in the proposal; the
  badge appears when the lines are unfolded, and the chat panel still lists
  the thread.
- [`shown` for a stale ref] → Stale shows the original range, as the lines
  do today; the window follows the lines, so the fold counts are right.
- [Compare panes and the shim see a changed response] → Only `total` and
  `shown` are added to the default response; compare ignores unknown
  fields; the shim's slice is covered by the browser run against
  `reader.html`.
- [An unfold moves the viewport] → The anchor measurement is checked in the
  browser run by comparing a lit row's bounding box before and after an
  unfold above.
