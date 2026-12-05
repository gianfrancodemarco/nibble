# Design

## Context

See proposal.md for why. Today's shape, as it constrains this change:

- **Plate parsing.** `ParsePlate` (`cli/internal/protocol/plate.go`) reads
  `n1.json…` until a gap, then compares the count with `done`'s `total`
  (`plate.sealed` when more exist). The thread is parsed into rounds with
  comment ids `<round>.<index>`.
- **Authoring.** `nibble add` refuses a sealed plate (`plate.sealed`) and
  enforces the nibble-count budget (7 or 12) unless `--because` is given.
- **Serving.** `/api/plate` maps the parsed plate into JSON with `total`;
  `/api/events` emits `nibble` when the nibble count grows.
- **Cards in the reader.** The strip is nibbles in order, then the ledger
  card (`isLedgerCard(i)` is `i === nibbles.length`). Seven call sites map a
  comment target to a card index through `cardOfTarget(target, nibbles,
  hasLedger)` and `cardCount` in `reader/src/chat.ts`, which assume the
  ledger is last. `progressLabel` (`reader/src/live.ts`) writes the
  progress text.
- **The skill** is executed: `skill_e2e_test.go` runs its transcript's
  commands, and CI lints its example visuals.

## Goals / Non-Goals

**Goals:**
- Plates stay append-only, and a plate written before this change reads
  exactly as before in the CLI and the reader.
- The CLI owns every rule about answer cards; the reader only places what
  the server hands it.

**Non-Goals:**
- A reader-side "ask" affordance (asking is a chat comment).
- Recomputing the ledger for answer cards.

## Decisions

**Answer cards are nibbles past the seal, gated on sealed plates.**
`ParsePlate` keeps reading nibble files past `total`; each one past it must
carry `answers`, and a nibble carrying `answers` must be past it on a
sealed plate (`nibble.answers` otherwise). `answers` must name an existing
comment id, checked after the thread is parsed. Alternative: a separate
`a1.json` family — rejected: answer cards are nibbles in every other way
(refs, trust, drawer, comments), and a new family would duplicate all of
that. Alternative: allow them on open plates — rejected: an open plate is
still the walkthrough, and mixing answers into it would make "after the
walkthrough" undefined at seal time.

**Protocol 1, additive.** The plate keeps `"version": 1`. An older CLI or
reader meeting an answer card fails with `plate.sealed`, which is a loud
failure rather than a misread. Alternative: bump to 2 — rejected for one
optional field and a relaxed seal check.

**`add --answers` reuses `add`.** The flag switches the plate-state check
(sealed required instead of open required) and skips the count budget;
everything else — visual and ref validation, fingerprints, text budgets,
the atomic write — is the same path. The error for plain `add` on a sealed
plate gains a hint naming `--answers`.

**The API marks answers, the order is the file order.** Each nibble in
`/api/plate` gains `answers` when it has one, and the plate gains an
`answers` count; `total` keeps meaning the walkthrough. The nibbles array
is already in file order, which is walkthrough then answer cards. The
`nibble` event already fires on any new nibble file.

**One strip order, in a pure helper.** `stripOrder(nibbles, hasLedger,
targetOf)` in `chat.ts` returns the card list: the walkthrough nibbles and
the ledger, with each answer card inserted right after the card its
comment's target names (`targetOf` maps a comment id to its thread's
target, from the thread the plate already carries), after earlier answers
to that card, and at the end when the target is unknown or absent. On disk
answer cards stay numbered after `total`; only the reader's order places
them. `cardOfTarget`, `badgeCounts`, `isLedgerCard` and the rail use the
order instead of assuming the ledger is last. A target `n<N>` maps to the
card holding nibble N wherever it sits. The rail marks an answer card's
segment with an `answer` class; its label stays the nibble number.

**A landing answer card takes the camera.** The reload that brings new
answer cards rebuilds the strip (they are inserted mid-strip, so the
append path does not apply) and then moves the camera to the newest one —
the one exception to arrivals never stealing the camera, because the
reader asked for it. A walkthrough nibble arriving on an open plate keeps
the old behaviour.

**Chips come from the plate, not the thread files.** The reader derives,
per comment id, the answer cards pointing at it, renders the `n5` chip in
that thread's header and the comment chip on the card; activating them
calls `setActive` and `focusThread`. The thread files are untouched.

## Risks / Trade-offs

- [Answer cards past `total` weaken the seal's protection] → Only nibbles
  carrying a valid `answers` may pass it, and only on a sealed plate, so a
  stray late nibble is still caught as `plate.sealed`.
- [The strip-order refactor touches every target mapping] → It is one pure
  helper with node tests over walkthrough-only, ledger, and ledger-plus-
  answer-card plates; the existing chat and badge tests keep passing.
- [An agent adds cards for everything] → The skill says words are the
  default and a card is for when a picture says it better; the cards are
  visible, so the reader can push back in the same thread.

## Migration Plan

None for data: existing plates have no answer cards. Golden plates gain the
new cases; the docs demo is rebuilt by `make.sh`.
