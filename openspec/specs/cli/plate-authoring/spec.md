# cli/plate-authoring Specification

## Purpose
The agent-facing command surface for writing plates: create, grow, seal, lint.
Strict validation with machine-readable, correctable errors is the product
promise — an agent mid-run must be able to read a rejection and fix itself.

## Requirements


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

### Requirement: Diff-ref sides resolve through git

For diff refs, `add` SHALL resolve the named side through git: `worktree` is
the file as it is on disk (against `HEAD` as base), and `<base>..<head>#side`
reads `git show <side>:<path>`. A side that does not contain the path SHALL
reject with `ref.diff.side-missing`.

#### Scenario: Worktree diff ref resolves
- **WHEN** a `--ref "diff:<path>@worktree:…"` names a file modified on disk
- **THEN** the ref validates against the worktree side and is fingerprinted
  from it

#### Scenario: Path absent from the base side
- **WHEN** a `--ref "diff:<path>@main..feat#base:…"` names a file that only
  exists on `feat`
- **THEN** exit 1 with `ref.diff.side-missing`

### Requirement: Sealing a plate

`nibble done <plate>` SHALL write the `done` marker with the current nibble
count as `{"total": N}`. On a plate whose `about` names a diff the CLI can
resolve (`worktree`, `range`), it SHALL first compute the not-shown ledger
and write `ledger.json`, and its output SHALL report the not-shown count
(`--json` includes the full ledger). Sealing an empty plate SHALL be rejected
(`cli.plate.empty`); sealing twice SHALL be idempotent (exit 0, no change,
ledger left as sealed).

#### Scenario: Seal then re-seal
- **WHEN** `done` runs twice on a plate with 3 nibbles
- **THEN** both runs exit 0 and `done` reads `{"total": 3}`

#### Scenario: Sealing a worktree plate writes the ledger
- **WHEN** `done` runs on an `about: worktree` plate whose nibbles cover only
  part of the uncommitted diff
- **THEN** `ledger.json` lists the uncovered hunks, and the success line
  reports how many of the diff's hunks were not shown

#### Scenario: Sealing a code plate stays ledger-free
- **WHEN** `done` runs on an `about: code` plate
- **THEN** the plate is sealed with no `ledger.json` and no coverage output

### Requirement: Coverage computation

At seal (and `--check`) time the CLI SHALL compute the diff itself via git —
`worktree`: `HEAD` against the working tree plus untracked files as fully
added hunks; `range`: `<base>` against `<head>` — and SHALL mark a hunk
covered when any ref of any nibble names the same path and overlaps its
lines on the matching side. The agent never computes the ledger. Hunks that
only add or change lines live on the `head` side; hunks that only remove
lines live on the `base` side.

#### Scenario: Overlapping ref covers a hunk
- **WHEN** a hunk changes `src/a.ts` lines 10–14 and some nibble carries
  `src/a.ts:12-30` or `diff:src/a.ts@worktree:14` or a head-side range ref
  overlapping it
- **THEN** the hunk is covered and stays out of the ledger

#### Scenario: Untouched file in the diff is uncovered
- **WHEN** the diff also changes `src/b.ts`, which no ref in any nibble names
- **THEN** the ledger lists `src/b.ts`'s hunks

#### Scenario: Untracked file counts as diff
- **WHEN** an `about: worktree` plate seals while a new untracked file exists
- **THEN** that file appears as a fully added hunk, covered only if a ref
  names it

#### Scenario: Pure deletion covered at its seam
- **WHEN** a hunk only removes base lines and a head-side ref spans the line
  where the removal happened
- **THEN** the deletion hunk is covered — the reader saw the seam the code
  disappeared from

### Requirement: Coverage preview without sealing

`nibble done <plate> --check` SHALL compute and print the would-be ledger
(the same output `done` would report, full ledger with `--json`) and write
nothing — no `ledger.json`, no `done` marker — exiting 0, so an agent can
see what it missed while the plate is still open to another `add`. On an
`about: code` plate `--check` SHALL say there is nothing to check and write
nothing. `--check` on a sealed plate SHALL report the sealed ledger as it is.

#### Scenario: Check leaves the plate open
- **WHEN** `done --check` runs on an open worktree plate with uncovered hunks
- **THEN** it exits 0, prints the uncovered hunks, and the plate still
  accepts `nibble add`

#### Scenario: Check then cover then seal
- **WHEN** an agent runs `done --check`, adds a nibble reffing the reported
  hunk, and runs `done`
- **THEN** the sealed `ledger.json` no longer lists that hunk

### Requirement: Coverage failures are correctable errors

When the ledger cannot be computed — the repo is gone, git fails, a range
side no longer resolves — `done` SHALL reject with a machine-readable error
and seal nothing, so a plate never silently seals without the coverage check
its `about` promises. The message SHALL name what failed and how to proceed.

#### Scenario: Range side gone
- **WHEN** `done` runs on an `about: main..feat` plate after `feat` was
  deleted
- **THEN** it exits 1 with an error naming the unresolvable side, and neither
  `done` nor `ledger.json` is written

### Requirement: Standalone visual linting

`nibble lint <visual.json>` SHALL validate a visual document exactly as `add`
would, without requiring a plate, printing the protocol error code and message
on failure. Exit 0 on valid, 1 on invalid.

#### Scenario: Linting a pixel-smuggling map
- **WHEN** `lint` runs on a map whose node carries an `x` field
- **THEN** exit 1 with `visual.field.unknown`

### Requirement: Output and exit conventions

Every command SHALL support `--json` (one JSON object on stdout; errors as
`{"error": {"code", "message"}}`). Exit codes SHALL be: 0 success, 1
validation or protocol error, 2 usage error (unknown flag or subcommand,
missing required argument). Diagnostics never go to stdout.

#### Scenario: Unknown subcommand
- **WHEN** `nibble frobnicate` runs
- **THEN** exit 2 with usage on stderr and nothing on stdout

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
