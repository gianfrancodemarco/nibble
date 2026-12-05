# Spec Delta

## MODIFIED Requirements

### Requirement: Plate lifecycle

A plate SHALL be append-only while open: nibble files are added with
increasing numbers and never renumbered. The `done` file seals the plate and
SHALL carry the final count of the walkthrough as `{"total": N}` (an empty
marker could not detect later additions); a nibble file numbered beyond
`total` SHALL make the plate invalid (`plate.sealed`) unless it is an answer
card — a nibble carrying `answers` — in which case it follows the
walkthrough. Answer cards exist only on sealed plates, after the
walkthrough: a nibble carrying `answers` on an open plate, or numbered
within `total`, SHALL make the plate invalid (`nibble.answers`). Nibble files
are never rewritten. The review thread — rounds of
the reader's comments and the agent's replies — marks the plate answered
round by round; a review round with no comments means done — nothing to
address now, never an end: a later round may follow. A reader SHALL be able
to consume a plate that has nibbles but no `done` yet.

#### Scenario: Reading while writing
- **WHEN** a plate has `n1.json` and `n2.json` and no `done`
- **THEN** it parses as a valid, open plate with two nibbles

#### Scenario: Malformed review
- **WHEN** `review.json` carries a comment without text, or is not a review
  object
- **THEN** parsing fails with error code `review.malformed`

#### Scenario: Answer card after the seal
- **WHEN** a plate is sealed at `{"total": 4}` and `n5.json` carries
  `"answers": "2.1"`, a comment of round 2
- **THEN** it parses as a valid sealed plate with four walkthrough nibbles
  and one answer card

#### Scenario: Plain nibble after the seal
- **WHEN** a plate is sealed at `{"total": 4}` and `n5.json` carries no
  `answers`
- **THEN** parsing fails with `plate.sealed`

#### Scenario: Answer card inside the walkthrough
- **WHEN** a plate is sealed at `{"total": 4}` and `n3.json` carries
  `answers`
- **THEN** parsing fails with `nibble.answers`: answer cards follow the
  walkthrough

#### Scenario: Answer card on an open plate
- **WHEN** an open plate's `n3.json` carries `answers`
- **THEN** parsing fails with `nibble.answers`

### Requirement: Nibble files

Each nibble file SHALL carry: `title` (markdown string — the nibble's claim,
renamed from protocol drafts' `caption`, which is no longer accepted),
`visual` (a visual document per the visual-schemas capability), optional
`description` per the levelled description requirement, optional `view`
(camera hint), and `refs` (array, MAY be empty, each entry per the
refs-and-trust capability). A nibble whose `visual` is absent SHALL be
invalid, with error code `nibble.visual.missing`. An optional `because`
(string) field is reserved for over-budget reasons and SHALL round-trip
untouched. An optional `answers` (string) names the review comment, by id
(`<round>.<index>`), that the nibble was written to answer; a nibble whose
`answers` names no comment of the thread SHALL be invalid
(`nibble.answers`).

#### Scenario: Nibble without a visual
- **WHEN** a nibble file has a title and refs but no `visual`
- **THEN** validation fails with error code `nibble.visual.missing`

#### Scenario: Contiguous numbering
- **WHEN** a plate contains `n1.json` and `n3.json` but no `n2.json`
- **THEN** validation fails with error code `plate.nibbles.gap`

#### Scenario: Old caption field refused
- **WHEN** a nibble file carries `caption` and no `title`
- **THEN** validation fails with error code `nibble.title.missing`, and the
  message names the rename

#### Scenario: Answers a comment that does not exist
- **WHEN** `n5.json` carries `"answers": "3.1"` and the thread has two
  rounds
- **THEN** validation fails with `nibble.answers`
