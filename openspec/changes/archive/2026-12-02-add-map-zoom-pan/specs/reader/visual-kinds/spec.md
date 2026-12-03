# Spec Delta

## ADDED Requirements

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
