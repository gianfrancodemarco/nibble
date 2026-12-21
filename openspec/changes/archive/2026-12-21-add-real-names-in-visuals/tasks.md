# Tasks

## 1. What a real name is (TDD, Go, protocol package)

- [x] 1.1 Golden table `protocol/golden/refs/labels.json` in the style of
      `grammar.json`: cases of `{path, lines, label, want: match | no-match}`
      covering the basename (`resize.ts`), the stem at word boundaries
      (`resize worker` matches, `resizer` does not), an identifier from the
      lines (`enqueue {id, sizes}`), case sensitivity (`GetPrice` vs
      `getPrice`), a keyword-only label (`return value`), a token under 3
      characters, and a directory name (`upload-api` on
      `src/upload/handler.ts`, no match); verify the file parses in the
      golden test
- [x] 1.2 Red: `labels_test.go` drives `LabelCandidates` and
      `CheckAnchoredLabel` from the golden table, plus: the candidate
      order puts file names first, then identifiers by first appearance,
      deduped, stoplist removed, capped at 6; the error is
      `ref.anchor.label` and its message names the id, quotes the label and
      lists the candidates. Green: the matcher, stoplist and
      `CodeRefAnchorLabel` in `errors.go`. Verify `go test ./...`
- [x] 1.3 Red: `AnchorLabels` test returns label by id for map nodes,
      sequence actors and steps, and nothing for timeline lanes, events and
      states, compare sides or nodes of a nested compare map. Green:
      `AnchorLabels` beside `CollectAnchors` in `visual.go`. Verify
      `go test ./...`
- [x] 1.4 `protocol/PROTOCOL.md`: the anchored-label rule under Refs (what
      counts as a real name, exempt elements, write-time only) and
      `ref.anchor.label` in the error code index; `errors_test.go`'s
      index-coverage check passes with the new code. Verify `go test ./...`

## 2. `nibble add` enforces it (TDD, Go, cmd package)

- [x] 2.1 Red: `add_test.go` cases against a fixture repo:
      - a node `api` labelled `upload-api` with
        `--ref "src/upload/handler.ts:8-21 @api"` exits 1 with
        `ref.anchor.label`, the message lists `handler.ts`, and no
        `n<N>.json` is written;
      - the same node labelled `handler.ts` exits 0;
      - two refs anchored to one node pass on a name from the second;
      - a diff ref reads its named side;
      - an anchored timeline lane with a free label passes;
      - an unanchored `browser` node passes;
      - `--json` carries the code.
      Green: collect candidates per anchor in the ref loop, then check
      before the lock. Verify `go test ./...`
- [x] 2.2 Red: `add_answers_test.go`, where an answer card with a made-up
      anchored label is refused with `ref.anchor.label` and `done` and
      `ledger.json` are unchanged; and `plate_test.go`, where a stored
      plate whose anchored node is labelled `checkout-api` still parses.
      Green, if anything is missing. Verify `go test ./...`
- [x] 2.3 `cli/README.md` lists `ref.anchor.label` with the add errors and
      gives one rejected/fixed example; verify the example runs against a
      scratch plate

## 3. The skill teaches it (worked examples are fixtures)

- [x] 3.1 Relabel the skill examples with real names, keeping the role in
      `detail`: `examples/map.json` (`handler.ts`, `resize.ts`, …),
      `sequence.json` and `ring-map.json` (and `failure.json` if it
      anchors). Verify `nibble lint` exits 0 on every example
- [x] 3.2 Red: `skill_test.go` asserts `SKILL.md` names `ref.anchor.label`,
      shows a real-named label with its role in `detail`, says which
      elements are exempt and that labels stay real at ELI5, and shows the
      rejection and the relabelled retry in the error-handling section.
      Green: write those sections and update the worked transcript's prose
      links and labels to match. Verify `go test ./...`
- [x] 3.3 `skill_e2e_test.go` runs the updated transcript through the real
      CLI. Before relabelling, confirm it fails with `ref.anchor.label`;
      after, every `nibble add` exits 0. Verify `go test ./...`

## 4. Site

- [x] 4.1 Relabel the demo visuals with real names from `docs/demo/repo`:
      `map.json` and `sequence.json` (`checkout.ts`/`checkout`,
      `prices.ts`/`getPrice`, `pool.ts`, …), with roles in `detail`. Keep
      the ELI5 and prose links reading naturally. Verify
      `docs/demo/make.sh` rebuilds the demo with every `nibble add`
      exiting 0, and the plate reads correctly in the browser at overview,
      standard and ELI5
- [x] 4.2 `docs/guide/agents.html` explains real names in labels and
      `ref.anchor.label`; verify the guide page renders and its links
      resolve

## 5. Integration

- [x] 5.1 Full suites green: `go test ./...` in `cli/` (which lints the skill
      examples) and the reader's node suite; `openspec validate
      add-real-names-in-visuals --strict` passes

## Workflow follow-up

- Per the project's shipping rule, on this branch: archive the change
  (`/opsx:archive`), mark "Real names in visuals" done in
  `docs/roadmap.html`, then commit, push and open the PR.
