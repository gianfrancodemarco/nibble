# Tasks

## 1. Answer cards in the plate (TDD, Go)

- [x] 1.1 Red: `ParsePlate` tests — a sealed plate with `n5.json` answering
      a round-2 comment parses with four walkthrough nibbles and one answer
      card; past `total` without `answers` → `plate.sealed`; `answers` within
      `total` or on an open plate → `nibble.answers`; `answers` naming no
      comment → `nibble.answers`; green: answers in `plate.go`; verify
      `go test ./...`
- [x] 1.2 Golden plates (real JSON, run by the golden suite): `answer-card`,
      `answer-card-orphan`, `answer-card-open-plate`,
      `answer-card-inside-walkthrough`, each with `expected.json`;
      `protocol/PROTOCOL.md` documents `answers` and answer cards; verify the
      golden test passes

## 2. The CLI writes them (TDD, Go)

- [x] 2.1 Red: `add --answers` tests — a sealed plate gains `n5.json` with
      `answers` while `done` and `ledger.json` stay byte-for-byte unchanged;
      a sealed `code` plate at seven nibbles takes an answer card without
      `--because`; an unknown comment and an open plate → `nibble.answers`
      with nothing written; plain `add` on a sealed plate → `plate.sealed`
      naming `--answers`; green: the flag in `add.go`; verify
      `go test ./...`
- [x] 2.2 `cli/README.md` documents `add --answers` with one example;
      verify the example runs against a scratch sealed plate

## 3. The API serves them (TDD, Go)

- [x] 3.1 Red: `/api/plate` tests — a sealed plate with an answer card has
      `total` 4, `answers` 1 and five nibbles, the fifth with `answers` and
      computed trust on its refs; a plain plate has no `answers` on any
      nibble and `answers` 0; a connected client receives `nibble` for the
      answer card; green: the plate mapping in `http.go`; verify
      `go test ./...`

## 4. The reader shows them (TDD, node suite + browser)

- [x] 4.1 Red: `stripOrder` tests in `chat.test.ts` — walkthrough only;
      walkthrough plus ledger; walkthrough, ledger and two answer cards;
      `cardOfTarget` for `n5`, `ledger:<path>` and an answer card's element
      target over each; `badgeCounts` on an answer card; and a
      `progressLabel` test for `4 of 4 · sealed · 1 answer` / `· 2 answers`;
      green: `stripOrder` in `chat.ts`, every call site switched to it, the
      label in `live.ts`; verify `npm test`
- [x] 4.2 Answer cards in the shell: placed after the ledger (superseded by 4.3), rail segment
      marked `answer`, the comment chip in the card's words opening and
      focusing the thread, the thread's `n5` chip moving the camera,
      progress with the answer count; styles in `style.css`; verify
      `npm run build` and a browser run on a scratch sealed plate: an answer
      card lands while reading card 2 (camera stays, the card animates in
      last), both chip directions work, a comment on the answer card targets
      `n5`, the phone layout shows it, no page errors

- [x] 4.3 Placement beside the answered nibble: red `stripOrder` tests with
      a `targetOf` lookup (answer after its nibble, two answers to one
      nibble in number order, after the ledger for a ledger comment, at the
      end for an unknown target); green: `stripOrder` and `app.ts`; a
      landing answer card rebuilds the strip and moves the camera to it;
      verify `npm test` and a browser run: an answer to a comment on nibble 3
      lands while reading card 1, appears right after nibble 3, the camera
      moves to it, the rail segment sits in its place, no page errors

- [x] 4.4 The questioned nibble links its answers: `answersOnNibble` node
      test (element and whole-card targets, none, ledger comments, an answer
      card answered in turn); `answered in n5 n6` chips on the card moving the
      camera; verify `npm test` and a browser run on the live plate (card 3
      lists n5 and n6, the n6 chip moves to card 6, no page errors)

## 5. The skill teaches it

- [x] 5.1 `cli/skill/claude-code/SKILL.md`: the review section teaches
      reading a request for more and choosing an answer card or words, that
      cards come after the walkthrough, need a sealed plate and skip the
      count budget, and the reply naming the card; one example visual in
      `examples/` for the card; the worked conversation gains a round where
      the reader asks for more and the agent adds a card and replies; verify
      the skill lint step and `skill_e2e_test.go`

## 6. Site and integration

- [x] 6.1 `docs/demo/make.sh`: the demo plate gains one answer card
      answering a comment; rebuild `docs/visuals` (snapshots, `data.js`, the
      bundle) and check `docs/visuals/reader.html` in a browser: the card
      sits after the walkthrough, both chips work, no page errors
- [x] 6.2 `docs/guide/reading.html` describes answer cards;
      `docs/guide/answering.html` describes `add --answers`;
      `docs/roadmap.html` marks "Ask for more" done; rebuild the embedded UI
      and sync `docs/visuals/`; run the full Go and node suites and the
      drift `cmp`; verify all pass

## Workflow follow-up

- Archive the change (`/opsx:archive`) when shipping, per the project's
  close-out order, then commit, push and open the PR on request.
