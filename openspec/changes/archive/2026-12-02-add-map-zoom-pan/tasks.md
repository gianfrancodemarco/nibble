# Tasks

## 1. Fixtures

- [x] 1.1 Add `reader/test/fixtures/crowded-tiered.ts` and
      `reader/test/fixtures/ringed-cross.ts` — the 12-node tiered map with
      column-skipping, same-column and twin edges, and the 12-node ringed map
      with rest → dependent → changed edges — as real visual JSON exported
      as typed constants, plus the same two documents as `.json` beside them;
      verify `nibble lint` accepts both `.json` files and the `.ts` files are
      listed in `reader/test/tsconfig.json`

## 2. Zoom and pan model (TDD, node suite)

- [x] 2.1 Red: tests in `reader/test/map.test.ts` for `clampPan`,
      `zoomAt`, `panBy`, `zoomLabel` — `k` bounded to `[1, 4]`; at `k = 1`
      pan is `0, 0`; zooming about a user point keeps that point fixed
      (`(p − t)/k` invariant); a 2× picture cannot be dragged past its edges
      on an axis where it is larger than the view and stays inside the view
      where it is smaller; `zoomLabel` reads `1×`, `1.5×`, `2×`; green:
      implement the pure model in `map.ts`; verify `npm test` passes

## 3. Row ordering (TDD)

- [x] 3.1 Red: tiered ordering tests — the spec's "level with its only
      neighbour" scenario (no crossing between the two columns), groups
      stay contiguous when neighbours pull them apart, declaration order
      breaks ties, layout determinism on the crowded fixture; green:
      barycenter sweeps over blocks in `layoutMap`; verify the existing
      tier/group/overlap tests still pass
- [x] 3.2 Red: ringed ordering tests — a rest node with one top-half
      dependent lands on the top half, a rest node with no edge keeps the
      balanced split, rows order by neighbour x-centre, zones still contain
      their nodes and the existing ring tests pass; green: inside-out
      placement in `layoutRingMap`; verify `npm test`

## 4. Edge routing and labels (TDD)

- [x] 4.1 Red: `routeMapEdges` tests on both fixtures — no sampled point of
      any drawn edge lies inside a non-endpoint box (inflated by 4), the
      column-skipping and same-column scenarios from the spec, twin pairs on
      opposite sides, determinism; green: implement the bow search; verify
      `npm test`
- [x] 4.2 Red: label placement tests — a label whose box overlaps a node is
      not drawn, two labels on one spot keep only one, every drawn label box
      on both fixtures clears every node and every other label; green:
      implement `placeMapLabels` and use both passes in `renderMapVisual`
      (the `<title>` keeps every label); verify `npm test`

## 5. The zoomable body

- [x] 5.1 Render the map as `div.vis-map-body` holding the SVG, its
      `g.view` transform group and the `−` `n×` `+` HTML controls; move the
      `anchorselection` / `visitedchange` listeners to the wrapper; wire
      `ctrl`/`⌘`+wheel (passive: false), pointer drag with the 4 px threshold,
      pointer capture, `.dragging`, and the post-drag `click`
      `preventDefault`; listen for `zoomvisual`; styles in `style.css` (the
      body fills the slot, the SVG fills the body, controls bottom-right,
      grab cursors, no text selection while dragging); verify `npm run
      build` and the node suite pass and the compare pane's nested map still
      fills its pane
- [x] 5.2 `app.ts`: `+`/`=`, `−` and `0` dispatch `zoomvisual` on the active
      card's body; `index.html` help popover gains the zoom row (keys,
      pinch, drag, the controls); verify a chord (`⌘`+`+`) is untouched by
      reading `shortcutKey`'s existing test and the browser run below
- [x] 5.3 Headless-browser run (scratch Playwright against `nibble serve` on
      the fixture plate): fit matches the previous screenshot's scale; `+`
      twice then `0`; pinch keeps the node under the cursor (measure its
      bounding box before and after); a 60 px drag at 2× moves the picture
      60 px and leaves the selection; a 30 px drag starting on a node
      selects nothing and opens no drawer; a click still selects; a
      sideways wheel at 2× moves the strip, not the map; `f` then `esc`
      keeps 2×; `d` resets to fit; a sequence card ignores `+`

## 6. Site and ship

- [x] 6.1 `docs/guide/reading.html`: keys table rows for `+` `−` `0`, the
      map card mentions pinch, drag and the controls, the live-demo hint
      line; verify the page renders in the browser run
- [x] 6.2 Rebuild the embedded UI (`npm run build`), sync `docs/visuals/`
      per the drift guard (`cmp` of `app.js` and `style.css`), run the full
      Go and node suites, mark the roadmap item done in `docs/roadmap.html`
      (`class="it done"` on "Maps you can move around"); verify CI's drift
      `cmp` passes locally

## Workflow follow-up

- Archive the change (`/opsx:archive`) when shipping, per the project's
  close-out order, then commit, push and open the PR on request.
