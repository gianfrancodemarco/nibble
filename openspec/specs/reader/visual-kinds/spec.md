# visual-kinds Specification

## Purpose

How the reader draws the four protocol-v1 visual kinds — map, sequence,
timeline, compare — as interactive SVG: layout computed from the declarative
document's meaning, per-kind interactions, anchors wired to code and
comments. Agents describe structure; this capability owns the pixels.

## Requirements



### Requirement: Layout from meaning, not pixels

The reader SHALL compute all geometry, colour and sizing itself from the
declarative visual document. Semantic hints SHALL be honoured as visual
distinctions: a map node's `focus` draws the eye, `tier` and `group` drive
placement, an edge's `style` (`flow`/`miss`/`weak`) and an event's `weight`
read differently at a glance. Rendering SHALL be deterministic: the same
document draws the same picture on every load.

#### Scenario: Focus node emphasized
- **WHEN** a map declares `focus: true` on node `cache` and not on `db`
- **THEN** the rendered `cache` node is visually emphasized relative to `db`

#### Scenario: Deterministic layout
- **WHEN** the same visual document is rendered twice
- **THEN** both renders place every element identically

### Requirement: Map rendering

A `map` SHALL render every node (labelled, `detail` revealed on
hover/selection) and every edge (with its label and a per-`style`
appearance), with no two nodes overlapping at the 12-node budget. Selecting
a node SHALL highlight it and its incident edges while dimming the rest;
selecting again or elsewhere clears it.

#### Scenario: Golden service map renders whole
- **WHEN** the reader renders `service-map.json` (nodes, edges, tiers,
  a focus node, a `miss` edge)
- **THEN** every node and edge is visible and labelled and the `miss` edge is
  visually distinct from `flow` edges

#### Scenario: Node selection highlights the neighbourhood
- **WHEN** the reader clicks node `cache` on a rendered map
- **THEN** `cache` and its incident edges highlight and unrelated nodes dim

### Requirement: Sequence rendering and stepping

A `sequence` SHALL render actors as labelled lifelines in declared order and
steps as arrows between them — `call`, `return` and `async` visually
distinct, `alt` steps carrying their branch label. The visual SHALL step:
advancing (space, or clicking a step) reveals steps one at a time with the
current step emphasized; a fully stepped sequence shows all steps. Every
reveal SHALL select the step revealed and open its code when it carries
any — on each reveal, not only the first, and again after the drawer was
closed.

#### Scenario: Stepping reveals one step at a time
- **WHEN** `checkout-request.json` (5 steps) is rendered and the reader
  advances twice
- **THEN** steps s1 and s2 are shown with s2 emphasized, and s3–s5 are not
  yet emphasized

#### Scenario: Branch label visible
- **WHEN** a step declares `alt: "on miss"`
- **THEN** the rendered arrow carries the "on miss" branch label

#### Scenario: A revealed step brings its code
- **WHEN** step s2 carries code and the reader reveals it — by space, the ▸
  control, or clicking it — then closes the drawer and clicks s2 again
- **THEN** s2 is the selection and the drawer opens on s2's code both
  times; revealing s3 moves the drawer to s3's code

### Requirement: Timeline rendering, scrubbing and states

A `timeline` SHALL render lanes as labelled rows against one shared clock,
events placed by their `at` with `weight` as emphasis. A scrubber SHALL move
a time cursor: events up to the cursor read as happened, later ones as
pending. When the document declares `states`, the reader SHALL show the
`default` (else first) state and a toggle naming each state; switching
redraws the events of the chosen state on the same lanes and clock.

#### Scenario: Scrubbing the stampede
- **WHEN** `stampede.json` is rendered and the cursor is scrubbed to 12:00:00
- **THEN** the 11:58:00 cache event reads as happened and the 12:00:02
  checkout event reads as pending

#### Scenario: Toggling the fix
- **WHEN** the reader flips the state toggle from "jitter off" to "jitter on"
- **THEN** the lanes and clock stay put and the events redraw to the
  `jitter-on` event set

### Requirement: Compare rendering

A `compare` SHALL render both sides labelled, visually paired, with an
interaction that shifts attention between them (flip or slider). Each
content type renders: metrics as name/value/unit pairs aligned so a metric
reads across both sides; a ref as the referenced code (resolved through the
nibble ref anchored to that side's id, trust badge included) or as the bare
ref text when no nibble ref is anchored to it; a nested map per map
rendering, side by side.

#### Scenario: Metric sides read across
- **WHEN** `latency-metrics.json` is rendered
- **THEN** `p99 4.2 s` (before) and `p99 0.26 s` (after) are aligned as one
  row readable across the two labelled sides

#### Scenario: Ref side with an anchored nibble ref
- **WHEN** a compare side `after` holds a ref and the nibble carries a ref
  anchored `@after`
- **THEN** that side renders the anchored ref's code with its trust badge

### Requirement: Anchors open the code drawer

Every rendered element whose id a nibble ref anchors SHALL be marked as
carrying code and SHALL open the code drawer at that ref's validated lines
when activated (R4). Elements without an anchored ref SHALL NOT be marked.

#### Scenario: Anchored map node opens the drawer
- **WHEN** a nibble's ref carries `@cache` and the reader activates the
  rendered `cache` node's code affordance
- **THEN** the code drawer opens on that ref's lines with its trust badge

### Requirement: Anchored comment targets

Selecting a rendered element SHALL set the comment target to
`n<N>:<element-id>`, shown to the reader before pinning; pinning then
produces a review comment with that target. Clearing the selection SHALL
fall back to the plain `n<N>` target.

#### Scenario: Comment pinned to a node
- **WHEN** the reader selects map node `cache` on nibble 2 and pins
  "pool is the real bottleneck"
- **THEN** the pending comment's target is `n2:cache`

### Requirement: Visual types generated from the schemas

The reader's visual types SHALL be generated from `protocol/schemas/*.json`
by a pinned generator into a committed file; hand-written visual shapes are
not allowed. CI SHALL regenerate and fail on drift, exactly as it does for
`app.js`.

#### Scenario: Schema change without regeneration fails CI
- **WHEN** a visual schema changes but the committed generated types are not
  regenerated
- **THEN** the CI drift job fails on the diff

### Requirement: Level-aware drawing
At the ELI5 and overview levels the renderer SHALL omit every
standard-only element — ELI5 draws exactly the overview layer; at standard
it SHALL draw everything. Omission SHALL NOT re-layout what remains:
an element drawn at both levels keeps identical position and geometry at both,
so the levels read as layers of one picture, never as two pictures. Layout is
computed from the full (standard) document.

#### Scenario: Overview hides standard-only elements in place
- **WHEN** a map with two overview nodes and one standard-only node is drawn
  at overview
- **THEN** only the two overview nodes and their edges are drawn, at exactly
  the positions they have at standard

#### Scenario: Returning to standard restores the full picture
- **WHEN** the level changes from overview back to standard
- **THEN** every element is drawn again, with nothing moved

#### Scenario: ELI5 draws the overview layer
- **WHEN** a map with two overview nodes and one standard-only node is drawn
  at ELI5
- **THEN** it is drawn exactly as at overview: the two overview nodes and
  their edges, at the same positions

### Requirement: Interactions follow the drawn set
Stepping, scrubbing and selection SHALL operate on drawn elements only: at
ELI5 and at overview, sequence stepping advances through overview steps, the timeline
scrubber and states reflect overview events, and a standard-only element is
not selectable, carries no code marker, and cannot be a comment target.

#### Scenario: Sequence stepping skips hidden steps
- **WHEN** a sequence with five steps, two of them standard-only, is stepped
  through at overview
- **THEN** advancing visits exactly the three overview steps, in order

#### Scenario: Hidden element is not interactive
- **WHEN** a standard-only node with an anchored ref is hidden at overview
- **THEN** it cannot be selected and opens no code drawer until the level
  returns to standard

### Requirement: Ring layout
A ringed map (every node declaring `ring`) SHALL render as three concentric
zones read inside-out — `changed` at the centre, `dependent` around it,
`rest` outside — each zone visibly delimited and labelled, no two nodes
overlapping at the 12-node budget. An unringed map keeps its existing layout.
Layout SHALL be deterministic and computed from the full document; the dial
only changes which nodes are drawn, never where.

#### Scenario: Golden ringed map renders as rings
- **WHEN** the reader renders a golden ringed map (changed, dependent and
  rest nodes with edges across rings)
- **THEN** every node sits in the zone its `ring` names, the three zones are
  visibly delimited and labelled, and every node and edge is visible

#### Scenario: Dial does not re-layout rings
- **WHEN** a ringed map with a standard-only dependent node is flipped to
  overview
- **THEN** that node is omitted and every remaining node keeps its position

#### Scenario: Unringed map unchanged
- **WHEN** the reader renders a map with no `ring` hints
- **THEN** it renders with the existing tiered layout, with no ring zones

### Requirement: Visited dependents
The reader SHALL track, per open reader session, which `dependent` nodes the
reader has looked at: a dependent counts as visited once it is selected or
its code drawer is opened. Visited state SHALL persist across nibbles and
dial changes within the session, SHALL apply per element id across every
rendering of the same map, and SHALL NOT be written to the plate, the review,
or anywhere outside the open tab.

#### Scenario: Selecting a dependent visits it
- **WHEN** the reader selects dependent node `pricing-tests` and then clears
  the selection
- **THEN** `pricing-tests` remains visited for the rest of the session

#### Scenario: Opening code visits the node
- **WHEN** the reader opens the code drawer from dependent node `caller-api`
- **THEN** `caller-api` is visited

#### Scenario: Visited state stays out of the review
- **WHEN** the reader submits a review after visiting some dependents
- **THEN** the posted review carries no visited information

### Requirement: Unvisited dependents badged
On a ringed map, every unvisited `dependent` node SHALL carry a visible badge
that distinguishes it from visited dependents; visiting removes the badge
without re-layout. The map SHALL show a count of unvisited dependents (e.g.
"2 of 4 dependents unvisited") that updates as the reader visits them and
reads as done when none remain. `changed` and `rest` nodes are never badged.

#### Scenario: Badges mark the unvisited
- **WHEN** a ringed map with four dependent nodes renders and the reader has
  visited one of them
- **THEN** the three unvisited dependents carry the badge, the visited one
  does not, and the count reads 3 of 4 unvisited

#### Scenario: Visiting the last dependent
- **WHEN** the reader visits the final unvisited dependent
- **THEN** its badge disappears in place and the count reads as done

#### Scenario: Badge survives the dial
- **WHEN** the dial flips to overview and back to standard
- **THEN** visited dependents stay unbadged and unvisited ones stay badged

### Requirement: Map body fills its slot
A rendered map's body SHALL take the whole visual slot. At fit (no zoom) the
picture SHALL be drawn at the size it would have taken when sized to the
slot's width, centred in the slot, so that an existing plate looks as it did
before; the space the slot has beyond the picture is the zoom viewport.

#### Scenario: Fit looks as before
- **WHEN** a map that is wider than it is tall renders in a slot that is
  taller than it is wide
- **THEN** the picture is width-bound and centred vertically in the slot,
  at the same scale it had when the body took its intrinsic height

### Requirement: Map zoom
A map SHALL zoom from 1× (fit) up to 4×, about a point: pinch, `ctrl`+wheel
and `⌘`+wheel zoom about the cursor, `−` and `+` controls on the body zoom
about the centre of the view, and `fit` returns to 1×. A plain wheel SHALL
NOT zoom or pan the map, so the horizontal trackpad gesture keeps moving
the strip. Zoom SHALL never change the layout: nodes keep their positions
relative to each other and badges, chips, selection and lit state stay what
they were.

#### Scenario: Pinch zooms about the cursor
- **WHEN** the reader pinches (a wheel event with `ctrl` held) over node
  `cache` at 1×
- **THEN** the map magnifies and `cache` stays under the cursor

#### Scenario: Controls zoom about the centre
- **WHEN** the reader presses the `+` control twice and then `fit`
- **THEN** the map magnifies about the centre of the view, then returns to
  exactly the fit picture

#### Scenario: Zoom is bounded
- **WHEN** the reader keeps zooming in, or zooms out at fit
- **THEN** the zoom stops at 4× and at 1× respectively

#### Scenario: Plain wheel is the strip's
- **WHEN** the reader scrolls a trackpad sideways over a zoomed map
- **THEN** the map does not pan and the strip moves to the next card as it
  does over any card

### Requirement: Map pan
A zoomed map SHALL pan by pointer drag anywhere on the body, including on a
node. A pan SHALL be clamped so the picture never leaves the view entirely,
and at 1× the picture SHALL stay centred (a drag moves nothing). A drag that
moved beyond a small threshold SHALL NOT be treated as a click: it selects
nothing, toggles no selection off and opens no code; a press and release
without moving SHALL still select as before.

#### Scenario: Dragging a zoomed map pans it
- **WHEN** the map is at 2× and the reader drags from the middle of the body
  60 px to the left
- **THEN** the picture moves 60 px to the left and the selection is unchanged

#### Scenario: A drag that starts on a node does not select it
- **WHEN** the reader presses on node `cache`, moves 30 px and releases
- **THEN** `cache` is not selected, the comment target is unchanged and the
  drawer did not open

#### Scenario: Pan stays in bounds
- **WHEN** the reader drags a 2× map far to the right
- **THEN** the picture stops with its left edge at the view's left edge

### Requirement: Zoom state is per rendered map
Zoom and pan SHALL belong to the rendered map: they SHALL survive entering
and leaving fullscreen, which keeps the same rendered body, and SHALL reset
to fit whenever the map is rendered again, as on a dial turn or a reload.

#### Scenario: Fullscreen keeps the zoom
- **WHEN** the reader zooms a map to 2× and presses `f`, then `esc`
- **THEN** the map is at 2× on the stage and at 2× back on the card

#### Scenario: The dial resets the zoom
- **WHEN** the reader zooms a map to 2× and turns the dial
- **THEN** the redrawn map is at fit

### Requirement: Tiered rows ordered by neighbourhood
Within a tiered column, nodes SHALL be ordered so that each sits as level as
possible with the nodes it connects to in the neighbouring columns, with
group members kept contiguous and ties broken by declaration order. The
ordering SHALL be deterministic and computed from the full document, so the
dial never moves a node.

#### Scenario: A node sits level with its only neighbour
- **WHEN** a map has edge-tier nodes `cdn` and `lb`, service nodes `api`,
  `auth`, `worker` in that declared order, and the only edges into the
  service column are `lb → worker` and `cdn → api`
- **THEN** `worker` is placed beside `lb` and `api` beside `cdn`, with no
  edge crossing between the two columns

#### Scenario: Groups stay contiguous
- **WHEN** two nodes share a `group` and their neighbours would pull them to
  opposite ends of the column
- **THEN** they are still placed adjacent to each other

### Requirement: Ring halves and rows ordered by neighbourhood
In a ringed map, a `rest` node SHALL be placed on the half (above or below
the centre) that holds the dependents it connects to, and nodes within a
row SHALL be ordered so that each sits as near as possible, horizontally, to
the nodes it connects to in the ring inside it. Group members stay
contiguous, ties break by declaration order, and the layout stays
deterministic.

#### Scenario: A rest node joins its dependent's half
- **WHEN** a ringed map has dependent `api` placed on the top half and rest
  node `main` whose only edge is `main → api`
- **THEN** `main` is placed on the top half of the rest ring

### Requirement: Edges routed clear of nodes
An edge SHALL NOT run through a node that is not one of its endpoints: when
its straight path would cross such a box, the edge SHALL bend around it,
and a twin pair (two edges between the same two nodes, one each way) SHALL
keep bending to opposite sides. Routing SHALL be deterministic. At the
12-node budget on both the tiered and the ringed layout, every drawn edge
SHALL clear every non-endpoint box.

#### Scenario: A column-skipping edge bends around the middle column
- **WHEN** a tiered map has `cdn` (edge), `rate` (service) and `blob` (data)
  level with each other and the edge `cdn → blob`
- **THEN** the drawn edge passes beside `rate`, not through it

#### Scenario: A same-column edge bends past the rows between
- **WHEN** a service column holds `api`, `auth`, `rate` top to bottom and
  the map has the edge `api → rate`
- **THEN** the drawn edge bows out to the side of the column and does not
  cross `auth`

### Requirement: Edge labels drawn only where they clear everything
An edge label SHALL be drawn at its edge's apex only when its box overlaps
no node and no other drawn label; otherwise it SHALL be omitted from the
picture and remain readable in the edge's tooltip.

#### Scenario: Two labels at one spot
- **WHEN** two edges into the same node would place their labels on the
  same spot
- **THEN** one label is drawn and the other is omitted, with both still in
  their edges' tooltips

#### Scenario: A label over a box is omitted
- **WHEN** an edge's label box, at the edge's apex, would overlap a node
- **THEN** the label is not drawn and the edge's tooltip carries it
