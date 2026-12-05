# Tasks

## 1. The API serves the whole file (TDD, Go)

- [x] 1.1 Red: tests in `cli/internal/cmd/http_test.go` on a test repo
      holding a 200-line `src/long.ts` fixture (written by the test helper
      beside the existing `src/prices.ts`) — the default `/api/code` for a
      ref on lines 40-42 holds lines 37-45 with `total` 200 and `shown`
      `[[37, 45]]`; `whole=1` holds all 200 lines, 40-42 in-range, same
      `total` and `shown`; the comment-id and reply forms accept `whole=1`;
      a shifted ref marks the shifted lines and windows around them; an
      unavailable or missing file reports `total` 0 and empty `shown`;
      green: `codeWindows` helper, `whole` in `serveCode`; verify
      `go test ./...` and that every existing excerpt assertion still passes
- [x] 1.2 Red: `/api/ledger` tests — default response gains `total` and
      `shown` with one merged segment per hunk window; `whole=1` on a
      100-line file with uncovered hunks 10-12 and 80-81 holds all lines,
      those in-range, `shown` `[[7, 15], [77, 84]]`; green: the ledger loop
      emits through the same helper; verify `go test ./...`

## 2. The fold model (TDD, node suite)

- [x] 2.1 Red: `reader/test/drawer.test.ts` (listed in
      `reader/test/tsconfig.json` with the new `reader/src/drawer.ts`) —
      `drawerRows`: no rows for `total` 0, no fold above a range starting
      at 1 or below one ending at `total`, a `between` fold for each gap,
      line rows for every open line; `mergeRanges` merges overlapping and
      adjacent ranges in order; `unfold`: `above` opens the 40 lines ending
      at the fold's end, `below` the 40 from its start, `between` 40 at each
      end and the whole fold at 80 or fewer, shift opens all, fewer than 40
      hidden opens them all; `foldText` reads `⋯ 36 lines above`, `⋯ 1 line
      below`, `⋯ 57 lines`; green: implement `drawer.ts`; verify `npm test`

## 3. The drawer unfolds

- [x] 3.1 `app.ts`: `openCode` and `openLedgerDrawer` fetch with `whole=1`,
      hold `drawerFile` (lines, `total`, open ranges from `shown`, kept
      when `drawerQuery` is reopened), and paint through one `paintDrawer`
      that highlights each open run as one segment and renders fold rows;
      fold rows unfold on click and on Enter/space (shift for all) and the
      selection and badges survive the repaint; scroll the lit lines into
      view on open and anchor the row after the fold on an unfold above or
      between; `drawer.ts` added to `reader/tsconfig.json`; `.ln.fold`
      styles replace `.ln.gap` in `style.css`; verify `npm run build` and
      `npm test` pass
- [x] 3.2 Headless-browser run (scratch Playwright against `nibble serve` on
      a scratch plate about this repo whose refs point into
      `reader/src/app.ts` and a ledger file): the drawer opens with the lit
      lines in view and fold rows reading the right counts; a click on the
      top fold adds 40 rows and a lit row's bounding box does not move;
      shift-click on the bottom fold leaves no fold below; selecting an
      unfolded line puts `<path>:<no>` in the composer target; reopening
      the same ref keeps the unfolded lines; opening another ref starts
      folded; a ledger stretch unfolds from both ends; the fullscreen sheet
      scrolls the same; no page errors

## 4. Site

- [x] 4.1 `docs/demo/make.sh` fetches code snapshots with `whole=1` and
      `docs/visuals/shim.js` serves the whole snapshot for `whole=1` and
      the `shown` slice otherwise; regenerate `docs/visuals/data.js` with
      `make.sh`; verify in the browser run on `docs/visuals/reader.html`
      that the drawer shows a fold row and the compare pane's excerpt is
      unchanged
- [x] 4.2 `docs/guide/reading.html`: the drawer paragraph and the v0.1
      keys/clicks paragraph describe the folds (whole file, `⋯ N lines`
      rows, click for 40, shift for all); `docs/roadmap.html` marks "Whole
      files in the drawer" done; rebuild the embedded UI and sync
      `docs/visuals/` (`cmp` of `app.js` and `style.css`); run the full Go
      and node suites; verify CI's drift `cmp` passes locally

## Workflow follow-up

- Archive the change (`/opsx:archive`) when shipping, per the project's
  close-out order, then commit, push and open the PR on request.
