# Design

## Context

`reader/src/visual/map.ts` computes a pure layout (`layoutMap` for tiered
columns, `layoutRingMap` for the three bands) and renders an `<svg>` with a
`viewBox` of the layout's size and `preserveAspectRatio: xMidYMid meet`. The
renderer returns the `<svg>` itself; `mountCard` tags it `.visual-body` and
the CSS rule `.visual.rendered > svg.visual-body { height: auto; … }` makes
it take its intrinsic height for the slot's width, which is why the slot is
mostly empty around a wide map. Edges are cubic curves between box edges
(`mapEdgeEnds`), straight except for a twin pair, which `mapEdgeSide` bows
apart. Horizontal labels are dropped when they do not fit the gap between
boxes; vertical labels sit beside the line. The host (`host.ts`) owns
selection: it listens for `click` on the strip and skips events a renderer
`preventDefault`ed. Selection and visited state reach the renderer as
`anchorselection` / `visitedchange` events dispatched on `.visual-body`;
`stepvisual` is dispatched on the active card's body by `app.ts` for the
space key. The strip is a native horizontal scroll-snap container: a
trackpad swipe (plain wheel with `deltaX`) moves one card; the shell owns no
wheel code (revamp decision). The compare renderer embeds a map by calling
`renderMapVisual` into a pane. The node test suite covers pure functions
only; the DOM is checked by driving the real server with a scratch
Playwright script, as documented in the revamp change.

See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- Zoom and pan as a pure, tested model applied as one transform, with the
  gestures wired in the renderer and nothing new in the host.
- Ordering and routing as pure additions to the existing layout functions,
  so every existing ordering guarantee (tiers as columns, groups contiguous,
  rings as bands, dial never moves a node) keeps its test.
- Fit renders pixel-identical to today for existing plates, apart from the
  reordered rows and rerouted edges.

**Non-Goals:**
- A general graph-drawing engine (Sugiyama with dummy nodes, force layout).
  The budget is 12 nodes; neighbourhood ordering plus obstacle-avoiding
  routing is enough and stays predictable.
- Touch gestures, inertia, zoom on other visual kinds, persisted zoom.
- Changing what the protocol lets an agent say about a map.

## Decisions

**The body becomes a wrapper `div.vis-map-body` holding the SVG and the
controls.** The SVG keeps its `viewBox` and `meet` so the fit picture is
what it was; the wrapper takes the slot (`.visual-body`'s default block
rule, no `svg.visual-body` override applies) and the SVG inside it is
`100% × 100%`. The zoom controls are HTML, so they stay pixel-sized at any
scale, like the compare flip and the timeline range already are; they sit
bottom-right of the body, `−` `n×` `+` with `n×` being the fit button.
Alternative: controls inside the SVG like the sequence's ▸ ◂ — rejected
because they shrink with the map, which is the problem being fixed. The
`anchorselection` and `visitedchange` listeners move to the wrapper, since
the host dispatches on `.visual-body`. The compare pane calls the same
renderer, so a nested map gets the wrapper too; its pane CSS is checked so
the wrapper fills the pane.

**One transform on an inner `<g class="view">`.** Everything drawn (zones,
edges, nodes) goes inside the view group; `transform="translate(tx ty)
scale(k)"` in user units. The pure model is `ZoomState {k, tx, ty}` plus
`View {x, y, w, h}`, the user-space rect the SVG currently shows (computed
from the SVG's client box against the viewBox, `meet` arithmetic: the extra
space on the unbound axis maps to user coordinates outside the viewBox).
Functions, all pure and tested in node:
- `zoomAt(state, factor, px, py, view)`: new `k` clamped to `[1, 4]`, `tx`,
  `ty` chosen so the user point `(px, py)` stays under the same screen
  point, then clamped.
- `panBy(state, dx, dy, view)`: translate in user units, clamped.
- `clampPan(state, view, w, h)`: at `k = 1` returns `tx = ty = 0`;
  otherwise keeps the scaled content rect `[tx, tx + k·w]` covering the view
  on an axis where it is larger than the view, and inside the view where it
  is smaller — so the picture can never leave the view.
- `zoomLabel(k)` → `"1×"`, `"1.5×"`, `"2×"` (one decimal, trailing `.0`
  dropped).
Client → user conversion in the renderer uses `svg.getScreenCTM()` on the
root SVG (not the view group), so the model only sees user coordinates.
Alternative: changing the `viewBox` itself to zoom — rejected: the view
group keeps the viewBox a constant the label-fit and test maths can rely
on, and badges/chips need no re-placement.

**Gestures, wired in the renderer.** `wheel` with `ctrlKey` or `metaKey`
(a trackpad pinch arrives as `ctrl`+wheel) zooms by `exp(−deltaY · 0.01)`
about the cursor and calls `preventDefault` (listener registered
`passive: false`) so the page does not zoom; any other wheel event is left
alone, so the strip's swipe still works. Pointer: `pointerdown` records the
origin; `pointermove` beyond 4 px sets pointer capture, adds `.dragging`
(grab cursor, `user-select: none`) and pans by the delta since the last
move; `pointerup` ends it. If a drag happened, the renderer's `click`
listener (bubble phase on the wrapper, which runs before the strip's)
calls `preventDefault`, which the host already treats as "handled". A
plain click is untouched, so chips, nodes and the background behave as
before, and `dblclick` for fullscreen is still the shell's. At `k = 1` a
drag computes to zero movement, which is the spec'd behaviour, so there is
no special case. Keys: `app.ts` dispatches `zoomvisual` with
`{ delta: +1 | −1 | 0 }` on the active card's body for `+`/`=`, `−` and
`0`, exactly like `stepvisual`; only the map body listens. `shortcutKey`
already returns null for chords and fields.

**Row ordering is a pure post-pass on the existing column lists.** For the
tiered layout, after `mapGroupOrder` produces each column, run barycenter
sweeps: left-to-right then right-to-left, two rounds. A column is ordered as
a list of blocks (a group is one block, a lone node its own block); a
block's key is the mean of its members' neighbour positions in the column
just swept (a member with no neighbour there keeps its current position as
its key); blocks sort by key with a stable sort, so ties keep declaration
order. Members inside a block keep their order. Positions are indices, not
pixels, because row heights are uniform. The first column in the first
sweep has no swept neighbour and keeps declaration order. Alternative:
median instead of mean — mean is simpler and fine at 12 nodes.

**Ring ordering: half by neighbour, row by x-barycenter.** Dependents keep
today's split (first half top, second bottom, by group order) so the
checklist reads in declaration order. A `rest` node goes to the half that
holds the majority of its dependent neighbours (ties and no neighbour: the
balanced split as today, filling top first). Within each ring's rows, the
chunked rows are built from a list ordered by the mean x-centre of each
node's neighbours in the ring inside it (changed for dependents, dependents
for rest), computed after that inner ring is placed — so the layout runs
inside-out: changed rows first (declaration order), then dependents, then
rest, and the width/height arithmetic is unchanged because it only needs
the row contents.

**Routing is a pure pass over laid-out boxes.** `routeMapEdges(layout,
edges)` returns, per edge, the cubic path's control points and the label
anchor. For each edge: compute the straight endpoints with `mapEdgeEnds`;
the candidate bows are `0, ±1, ±2, ±3, ±4` times a step (`28` user units),
tried in that order unless the edge has a twin, in which case the twin side
from `mapEdgeSide` is tried first and the opposite side never; the first bow
whose curve, sampled at 24 points, enters no box other than the two
endpoints' (boxes inflated by 4 units) wins; if none clears, the largest bow
on the preferred side is used (the spec requires clearing at the budget on
the fixtures, which the tests pin; a pathological document degrades to a
wide bow rather than a straight line through a box). The bow is applied the
way the twin bow is today: a perpendicular offset of the two control points
and a half offset at the ends for horizontal edges, the same for vertical.
The label anchor is the sampled midpoint of the chosen curve, offset to the
bow's outside; its box (`6.5` units per character × `12` high, as the
existing fit test assumes) must clear every node box and every label
already placed in this render; otherwise the label is not drawn (the
`<title>` keeps it). Alternative: per-segment orthogonal routing — rejected
as a much bigger change for little gain at 12 nodes.

**A grid router backs the bows.** Implementing the bow search showed its
limit: an edge that skips a column while dropping a few rows crosses that
column over a taller span than any row gap, so no single bow threads it
(`cdn → blob` on the crowded fixture; `fixtures → tests` across the changed
band on the ringed one). So the bow candidates stay the first choice — they
keep today's look wherever a bow clears — and when none does, a small grid
router takes over: Dijkstra over 8-unit cells with every foreign box
blocked (inflated so a move between free cells keeps the clearance),
diagonal moves never cutting a blocked corner, the cell path thinned to the
points that still see each other straight with room to spare, corners
rounded with a 12-unit radius when the rounded path still clears and left
sharp otherwise. Only a document with no grid path at all falls back to
the widest bow. The viewBox then becomes the picture's bounds — the layout
plus whatever routing and labels put outside it — so a bow past the edge is
never clipped (the `on miss` label was, before this). Labels: the route's
middle by sampled length, the label above a mostly horizontal run (below
for a downward bow) and beside a mostly vertical one.

**Nested maps in a compare pane keep the gestures, lose the controls.**
The pane sizes from its content, so the body carries the picture's aspect
ratio as its intrinsic height (the bare SVG used to provide that) and the
pane rule lets it; the − n× + cluster would cover a 3-node picture there,
so it is hidden in panes while pinch and drag still work. The map body
also sets `user-select: none` outright rather than only while dragging: a
text selection starts on the press, before the 4 px threshold decides.

**Tests pin the behaviour on two fixtures.** `reader/test/fixtures/` gets
`crowded-tiered.json` and `ringed-cross.json` (the two documents from the
investigation, real visual JSON that `nibble lint` accepts), loaded by the
node suite through the existing concatenated build (as a `.ts` fixture
module exporting the JSON, since the test build is `module: none`). Tests:
ordering (the spec scenarios), group contiguity after ordering, ringed half
choice, determinism, "no sampled edge point inside a foreign box" and "no
drawn label box overlaps a node or another label" over every edge of both
fixtures, and the zoom model (bounds, zoom-about-point invariant, clamp at
1×, clamp at the view edges, label text).

## Risks / Trade-offs

- [Reordered rows change the look of existing plates] → Ordering only
  moves nodes within their column or ring, the dial contract is untouched,
  and the fixtures in the docs demo are re-screenshotted during the site
  task.
- [A dragged click reaching the host] → The renderer `preventDefault`s the
  click after a drag; `host.ts` already skips `defaultPrevented` clicks.
  Checked in the browser run with a drag that starts on a node.
- [`ctrl`+wheel passive-listener warnings or page zoom] → Registered with
  `passive: false` and `preventDefault` only when zooming; a plain wheel is
  never prevented, so the strip's snap scrolling is unaffected.
- [The routing cannot clear a box for a contrived document] → Falls back to
  the widest bow on the preferred side; the spec's guarantee is stated at
  the budget on the fixtures, which the tests pin.
- [The wrapper body breaks a `svg.visual-body` assumption] → Only one CSS
  rule and the sequence's own code key on the SVG body; `app.ts` selects
  `.visual-body [data-anchor]` and dispatches on `.visual-body`, both fine
  with a wrapper. The compare pane's nested map is checked by eye in the
  browser run.
- [Zoom controls overlap the `⤢` expand button] → Controls sit bottom-right,
  the expand button top-right.
