# Proposal

## Why

The review loop can only answer in words: a reply is text plus refs. When
the reader wants more ("show me the retry path", "what happens after the
miss?"), the answer lands as a chat bubble beside a plate that never
changes, even when a picture would say it better. A sealed plate refuses
any new nibble, so the agent has no way to add one. The v0.2 roadmap item
"Ask for more" lets the reader ask in the chat and the agent answer by
adding a card to the plate when words are not enough.

## What Changes

- **Protocol — answer cards.** A nibble MAY carry `answers: "<comment id>"`.
  Such a nibble is an answer card: it exists only on a sealed plate,
  numbered past `total`, appended after the walkthrough in answer to a
  review comment. A nibble past `total` without `answers`, an `answers` on
  an open plate or within `total`, or one naming a comment that does not
  exist, keeps the plate invalid.
- **CLI.** `nibble add --answers <id>` appends an answer card to a sealed
  plate, outside the nibble-count budget (text budgets still apply). On an
  open plate a new nibble joins the walkthrough instead, so `--answers` is
  refused there. Plain `add` on a sealed plate names `--answers` in its
  error. `done`, the ledger and the thread are untouched.
- **HTTP API.** `/api/plate` gives each answer card its `answers` and the
  plate an `answers` count; the existing `nibble` event already announces a
  new card.
- **Reader.** An answer card sits right after the nibble its comment is
  on (after the ledger for a ledger comment), with its own mark on the
  rail, and the view switches to it when it lands. A card names the
  comment it answers with a chip that opens that thread, and the thread
  carries a chip that moves the camera to the card. The progress label
  counts them (`4 of 4 · sealed · 1 answer`).
- **Skill.** The review section teaches the agent to read a request for
  more and choose between an answer card and words, and to say in the reply
  what it added.
- **Site.** The guide describes answer cards; the demo plate gains one; the
  roadmap item is marked done.

Out of scope: a dedicated "ask" control or key in the reader (the reader
asks in the chat, the agent decides); any new dial level or per-element
annotations; editing or removing an answer card; answer cards on an open
plate; the ledger recomputing coverage for answer cards (it stays the
walkthrough's); a protocol version bump (the change is additive, see
design).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `protocol/plate-format`: answer cards past a sealed plate's `total`, and
  `answers` on nibble files.
- `cli/plate-authoring`: `add --answers` on a sealed plate, outside the
  count budget.
- `reader/http-api`: the plate endpoint carries answer cards and their
  count.
- `reader/ui-shell`: answer cards beside the nibble they answer on the
  strip and the rail, the camera moving to a new one, their links to
  threads, and the progress count.
- `skill/claude-code`: answering a request for more.

## Impact

- `protocol/PROTOCOL.md`, golden plates under `protocol/golden/plates/`
  (new: `answer-card`, `answer-card-orphan`, `answer-card-open-plate`,
  `answer-card-inside-walkthrough`).
- `cli/internal/protocol/plate.go` (answers, the sealed check),
  `cli/internal/cmd/add.go`, `http.go`.
- `reader/src/chat.ts` (strip order and target mapping), `app.ts` (answer
  cards, chips, progress), `live.ts` (progress label), `style.css`.
- `cli/skill/claude-code/SKILL.md` and an example visual.
- `docs/guide`, `docs/demo/make.sh` + `docs/visuals`, `docs/roadmap.html`.
- Plates written before this change read exactly as before: they have no
  answer cards.
