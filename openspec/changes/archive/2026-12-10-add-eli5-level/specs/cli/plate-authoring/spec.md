# Spec Delta

## MODIFIED Requirements

### Requirement: Creating a plate

`nibble new --title <t> [--description <md>] [--description-standard <md>]
[--description-eli5 <md>] [--about code|worktree|<base>..<head>]` SHALL create a fresh plate directory
under `$NIBBLE_HOME/plates` (default `~/.nibble/plates`), write a valid
`plate.json` (version 1, repo root and `head_sha` discovered from the working
directory's git repository, `about` defaulting to `code`, the description
variants stored under `description` when given), and print the plate path as
the only stdout line (or `{"plate": "<path>"}` with `--json`).
`--description-standard` or `--description-eli5` without `--description`
SHALL be rejected (`plate.description`): the overview variant is what makes
a description skimmable. An ELI5 variant carrying a code span SHALL be
rejected (`plate.description`) before anything is written.

#### Scenario: New plate in a git repo
- **WHEN** `nibble new --title "Why checkout slows"` runs inside a git repo
- **THEN** it exits 0 and prints a path whose `plate.json` parses as a valid
  open plate about `code`

#### Scenario: Range about
- **WHEN** `nibble new --title t --about main..feat` runs
- **THEN** `plate.json` carries `{"range": "main..feat"}`

#### Scenario: Outside a git repo
- **WHEN** `nibble new` runs outside any git repository
- **THEN** it exits 1 with error code `cli.repo.missing`

#### Scenario: Plate description stored
- **WHEN** `nibble new --title t --description "the gist"
  --description-standard "the full story"` runs
- **THEN** `plate.json` carries both variants under `description`

#### Scenario: Standard variant alone rejected
- **WHEN** `nibble new --title t --description-standard "only long"` runs
- **THEN** exit 1 with `plate.description` and a message asking for the
  overview variant

#### Scenario: ELI5 variant stored
- **WHEN** `nibble new --title t --description "the gist"
  --description-eli5 "what it means for the shop"` runs
- **THEN** `plate.json` carries `overview` and `eli5` under `description`

#### Scenario: ELI5 variant alone rejected
- **WHEN** `nibble new --title t --description-eli5 "only ELI5"` runs
- **THEN** exit 1 with `plate.description` and a message asking for the
  overview variant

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
carrying a code span. On any rejection nothing is written, the error code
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

### Requirement: Text and count budgets with a reason

`new` and `add` SHALL enforce the authoring budgets — title ≤ 40 words,
description `overview` ≤ 100 words, description `standard` ≤ 250 words,
description `eli5` ≤ 150 words,
nibble count ≤ the plate's budget (7 for `code`/`worktree`, 12 for `range`) —
rejecting with `cli.budget` unless `--because "<reason>"` is given, which
stores the reason in the written file's `because` field. The rejection names
the exceeded budget, its limit, and the override. The nibble count budget
counts the walkthrough only: answer cards do not count toward it and are
not limited by it; their text budgets apply as to any nibble.

#### Scenario: Over-long title rejected with fix-it
- **WHEN** `add` runs with a 41-word title and no `--because`
- **THEN** exit 1 with `cli.budget`, the message naming 40 as the limit and
  `--because` as the override

#### Scenario: Over-long overview description rejected
- **WHEN** `add` runs with a 101-word `--description` and no `--because`
- **THEN** exit 1 with `cli.budget`, the message naming the overview
  description budget of 100

#### Scenario: Over-long standard description rejected
- **WHEN** `new` runs with a 251-word `--description-standard` and no
  `--because`
- **THEN** exit 1 with `cli.budget`, the message naming the standard
  description budget of 250

#### Scenario: Reason is stored
- **WHEN** an over-budget `add` runs with `--because "the race needs three
  actors"`
- **THEN** it exits 0 and the written nibble's `because` equals the reason

#### Scenario: Answer cards outside the count
- **WHEN** a `code` plate sealed at seven nibbles takes `add --answers 1.1`
  without `--because`
- **THEN** it exits 0: the eighth nibble is an answer card, not the
  walkthrough's eighth

#### Scenario: Over-long ELI5 description rejected
- **WHEN** `add` runs with a 151-word `--description-eli5` and no
  `--because`
- **THEN** exit 1 with `cli.budget`, the message naming the ELI5
  description budget of 150

