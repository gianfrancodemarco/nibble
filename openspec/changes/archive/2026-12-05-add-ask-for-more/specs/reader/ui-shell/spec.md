# Spec Delta

## MODIFIED Requirements

### Requirement: Follows a live plate

The shell SHALL subscribe to `/api/events` and reflect new nibbles, answer
cards and the seal without a reload. Plate reloads SHALL be
latest-wins: when reloads overlap, only the newest response renders, so the
shown nibble count never goes backwards. The progress
indicator SHALL say where the plate stands: while open, a pulsing live
marker and `N nibbles · still being written`; once sealed, `N of N ·
sealed`, followed by `· K answers` (`· 1 answer`) when answer cards exist.

#### Scenario: Plate grows while open
- **WHEN** the reader is open on a 2-nibble plate and the agent adds n3
- **THEN** card 3 appears without a reload

#### Scenario: Overlapping reloads keep the newest plate
- **WHEN** a reload carrying 3 nibbles resolves after a newer reload carrying
  4 has already rendered
- **THEN** the 4-nibble plate stays on screen and the count never shows 3

#### Scenario: Progress while the agent writes
- **WHEN** the reader shows an open plate with 2 nibbles
- **THEN** the progress reads `2 nibbles · still being written` beside a
  pulsing live marker

#### Scenario: Progress once sealed
- **WHEN** a 3-nibble plate seals
- **THEN** the progress reads `3 of 3 · sealed` and the live marker is gone

#### Scenario: Progress with answer cards
- **WHEN** a plate sealed at 3 nibbles gains one answer card
- **THEN** the progress reads `3 of 3 · sealed · 1 answer`

## ADDED Requirements

### Requirement: Answer cards sit beside what they answer
An answer card SHALL sit on the strip right after the card its answered
comment is on — the comment's target, or for a follow-up its thread's
target — after any earlier answer cards to that same card, in number order.
An answer to a comment on the ledger SHALL follow the ledger card, and an
answer to an untargeted comment SHALL follow the last card. Each answer card
has a rail segment in its place, marked apart from the walkthrough's
segments. An answer card SHALL say which comment it answers in its words
column, as a chip that moves to that thread and focuses it; and the thread
SHALL carry a chip naming the card (`n5`) that moves the camera to it. The
nibble the answered comment is on SHALL list its answer cards in its words
column (`answered in n5 n6`), each a chip that moves the camera to that
card. When
an answer card arrives over the event stream, the camera SHALL move to it —
the reader asked for it, so it is the one arrival that takes the camera.
Comments on an answer card target `n<N>` and its elements like any card's.

#### Scenario: Answer card placed after the questioned nibble
- **WHEN** a sealed plate with four nibbles and a ledger gains `n5`, an
  answer to comment 2.1 whose target is `n2:cache`
- **THEN** the strip reads nibbles 1 and 2, the answer card n5, nibbles 3
  and 4, then the ledger card, and the rail shows n5's segment third,
  marked as an answer

#### Scenario: Two answers to the same nibble
- **WHEN** `n5` and then `n6` answer comments on nibble 2
- **THEN** the strip reads nibble 2, n5, n6, nibble 3

#### Scenario: Answer to the ledger
- **WHEN** `n5` answers a comment targeting `ledger:src/a.ts`
- **THEN** n5 sits right after the ledger card

#### Scenario: Card and thread point at each other
- **WHEN** n5 answers comment 2.1
- **THEN** card 5 shows a chip for 2.1 that opens the chat on that thread,
  and the 2.1 thread shows a chip `n5` that moves the camera to card 5

#### Scenario: The questioned nibble links its answers
- **WHEN** n5 and n6 answer comments on nibble 3
- **THEN** card 3 reads `answered in n5 n6`, and activating `n6` moves the
  camera to card 6

#### Scenario: The answer takes the camera when it lands
- **WHEN** the reader is on card 4 and an answer card to a comment on
  nibble 2 lands
- **THEN** the card appears right after nibble 2 and the camera moves to it
