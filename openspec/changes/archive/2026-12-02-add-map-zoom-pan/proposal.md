# Proposal

## Why

A map is read at one size: the SVG takes its intrinsic height for the slot's
width, so a 12-node map at a laptop window with the chat open draws at about
70 % of its natural size, with most of the slot empty above and below it and
its 11 px edge labels down to 8 px — and there is nothing to do about it
short of fullscreen. At the same time the layout only places nodes; edges
are drawn as straight (or gently bowed) curves between them, so an edge that
skips a column or a row runs straight through unrelated boxes (`cdn → blob
store` through `rate limiter`; `checkout-api → rate limiter` down through
`auth` and `feature flags` in its own column; a rest → dependent edge across
the changed band of a ringed map) and two labels can land on the same spot.
The v0.2 roadmap promises "maps you can move around": zoom and drag a map
instead of reading it at one size, and nodes that lay themselves out so
nothing overlaps.

## What Changes

- **Reader — the map fills its slot and zooms.** A map's body takes the
  whole visual slot (the picture at its fit size looks exactly as today,
  centred, but the viewport around it is the full slot). The reader can
  zoom in up to 4× relative to fit and pan: pinch / `ctrl`+wheel /
  `⌘`+wheel zoom about the cursor, a pointer drag pans, `−` `fit` `+`
  controls sit on the body, and `+` `−` `0` keys act on the active card's
  map. A plain wheel stays what it is — the nibble swipe. A drag never
  selects the node it started on; a click still does. Zoom is per rendered
  map: it survives fullscreen (the card is not rebuilt) and resets on a dial
  turn (the strip is).
- **Reader — rows ordered by neighbourhood.** Within a tiered column, nodes
  are ordered so that each sits level with the nodes it connects to in the
  neighbouring columns (barycenter sweeps), with group members kept
  contiguous and ties in declaration order. In a ringed map, a `rest` node
  sits on the half (top or bottom) its dependents are on, and rows order by
  their neighbours' horizontal position. Layout stays deterministic and is
  still computed from the full document: the dial never moves a node.
- **Reader — edges routed clear of nodes.** After layout, any edge whose
  straight path would cross a box that is not one of its endpoints bends
  around it; a twin pair keeps bending to opposite sides. An edge label is
  drawn only where its box clears every node and every other label;
  otherwise it stays in the edge's tooltip, as a too-long horizontal label
  already does today.
- **Site.** Help popover rows for zoom; the guide's keys table and map card;
  the docs demo bundle re-synced; the roadmap item marked done.

Out of scope: touch gestures (the reader is not touch-first); panning with a
plain wheel (that gesture belongs to the strip); persisting zoom across dial
turns or reloads; zoom on sequence, timeline or compare bodies — a nested
map inside a compare pane is rendered by the map renderer and so gets the
same body and zoom, which is accepted rather than designed around; any new
protocol field or CLI behaviour; a full layered-graph layout with dummy
nodes (the routing pass is what keeps edges off boxes).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader/visual-kinds`: a map's body fills its slot and zooms and pans with
  the gestures, controls and bounds above; tiered rows and ring halves are
  ordered by neighbourhood; edges are routed clear of non-endpoint boxes and
  labels are drawn only where they clear everything.
- `reader/ui-shell`: `+`, `−` and `0` zoom the active card's map, listed in
  the help popover alongside the other single-key shortcuts.

## Impact

- `reader/src/visual/map.ts`: layout ordering (tiered and ringed), the
  routing pass, the zoom/pan model, the wrapper body with its controls and
  pointer/wheel wiring; `reader/test/map.test.ts` gains ordering, routing,
  label and zoom-model tests (pure, node suite). A new scratch-free fixture
  pair (crowded tiered map, ringed map with cross-ring edges) under
  `reader/test`, authored as real visual JSON.
- `reader/src/app.ts`: the `+` `−` `0` keys dispatch a `zoomvisual` event
  to the active card's body, mirroring `stepvisual`.
- `cli/internal/cmd/ui/style.css`: the map body fills the slot; drag cursor;
  the zoom controls; `cli/internal/cmd/ui/index.html`: help rows.
- `docs/guide/reading.html` (keys table, map card), `docs/visuals/`
  (bundle sync per the drift guard), `docs/roadmap.html`.
- No protocol, schema, CLI or HTTP API change; existing plates render
  unchanged in meaning, with rows possibly reordered and edges rerouted.
