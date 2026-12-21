# Spec Delta

## MODIFIED Requirements

### Requirement: Adding a nibble

`nibble add <plate> --title <md> [--description <md>]
[--description-standard <md>] [--description-eli5 <md>] --visual <file.json> [--ref <ref>]...
[--answers <comment-id>]` SHALL validate the visual, validate and
fingerprint every ref against the real repository, and write the next
`n<N>.json` atomically (temp file + rename), with the description variants
stored under `description` when given. Without `--answers` it adds to the
walkthrough of an open plate. With `--answers` it adds an answer card to a
sealed plate, storing the comment id under `answers`: the id SHALL name a
comment of the plate's thread (`nibble.answers` otherwise) and the plate
SHALL be sealed (`nibble.answers` on an open plate, the message saying to
add to the walkthrough or seal first). The removed `--caption` flag SHALL be
a usage error (exit 2) whose message names `--title`.
`--description-standard` or `--description-eli5` without `--description`
SHALL be rejected (`nibble.description`), and so SHALL an ELI5 variant
carrying a code span. A map node, sequence actor or sequence step that a
`--ref` anchors to SHALL carry a real name from its refs in its label
(`ref.anchor.label` otherwise), for walkthrough nibbles and answer cards
alike. On any rejection nothing is written, the error code
and a fix-it message go to stderr (or structured `--json`), and the exit
code is 1.

#### Scenario: Add to a sealed plate
- **WHEN** `add` without `--answers` targets a plate whose `done` exists
- **THEN** exit 1 with `plate.sealed`, the message naming `--answers` for a
  card that answers a comment

#### Scenario: Answer card on a sealed plate
- **WHEN** `add --answers 2.1` targets a plate sealed at four nibbles whose
  round 2 has a comment 1
- **THEN** it exits 0, writes `n5.json` carrying `"answers": "2.1"`, and
  leaves `done` and `ledger.json` unchanged

#### Scenario: Answer to no comment
- **WHEN** `add --answers 4.1` targets a sealed plate whose thread has two
  rounds
- **THEN** exit 1 with `nibble.answers` and nothing is written

#### Scenario: Answer card on an open plate
- **WHEN** `add --answers 1.1` targets an open plate
- **THEN** exit 1 with `nibble.answers`, the message saying to add the
  nibble to the walkthrough or seal the plate first

#### Scenario: Valid nibble is appended
- **WHEN** `add` runs with a valid title, visual and refs on an open plate
- **THEN** it exits 0 and the plate gains a contiguous `n<N>.json` whose refs
  carry `fp1:` fingerprints

#### Scenario: Ref beyond end of file
- **WHEN** a `--ref` names lines past the file's end
- **THEN** exit 1 with `ref.range.beyond-eof` naming the actual line count,
  and no nibble file is written

#### Scenario: Descriptions stored on the nibble
- **WHEN** `add` runs with `--description "skim"` and
  `--description-standard "full"`
- **THEN** the written nibble's `description` carries both variants

#### Scenario: Old flag names the new one
- **WHEN** `add` runs with `--caption "the claim"`
- **THEN** exit 2 and the usage error names `--title`

#### Scenario: ELI5 variant stored on the nibble
- **WHEN** `add` runs with `--description "skim"` and `--description-eli5
  "in everyday words"`
- **THEN** the written nibble's `description` carries `overview` and `eli5`

#### Scenario: ELI5 variant with a code span refused
- **WHEN** `add` runs with ``--description-eli5 "the `cache` is cold"``
- **THEN** exit 1 with `nibble.description` and nothing is written

#### Scenario: Made-up anchored label refused
- **WHEN** `add` runs with a map whose node `api` is labelled `upload-api`
  and `--ref "src/upload/handler.ts:8-21 @api"`, and `upload-api` names
  nothing in that file or those lines
- **THEN** exit 1 with `ref.anchor.label`, the message listing real names
  from the ref such as `handler.ts`, and nothing is written

#### Scenario: Real-named anchored label accepted
- **WHEN** the same `add` runs with the node labelled `handler.ts`
- **THEN** it exits 0 and the nibble is written

#### Scenario: Answer card held to the same rule
- **WHEN** `add --answers 2.1` runs on a sealed plate with an anchored node
  whose label names nothing in its ref
- **THEN** exit 1 with `ref.anchor.label` and nothing is written
