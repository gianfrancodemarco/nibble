# Spec Delta

## MODIFIED Requirements

### Requirement: Code drawer endpoint

`GET /api/code?n=<N>&ref=<I>` SHALL return the lines of nibble N's ref I from
the live repository (diff sides via git), at the trust-resolved position when
shifted, with up to 3 context lines on each side, each line carrying its
1-based number and whether it is inside the referenced range. With
`whole=1` the response SHALL instead hold every line of the file, the
referenced range marked in-range the same way. Every response SHALL carry
`total`, the file's line count, and `shown`, the 1-based inclusive line
range(s) the context window covers, so a client holding the whole file can
fold it to the excerpt the endpoint shows by default; a response that
carries no lines (the file missing, the code unavailable) SHALL carry
`total` 0 and no `shown` range. Unknown nibble or ref index SHALL be 404.
`GET /api/code?round=<K>&comment=<I>&ref=<J>` SHALL serve ref J of round K's
reply to comment I the same way, with unknown round, comment or ref index
404, and `whole=1` SHALL apply to every form of the endpoint, the
comment-id form included.

#### Scenario: Drawer content with context
- **WHEN** `/api/code` is fetched for a ref covering lines 3-4 of a 6-line
  file
- **THEN** the response holds lines 1-6 (3 context each side, clamped), lines
  3 and 4 marked in-range, `total` 6 and `shown` `[[1, 6]]`

#### Scenario: Window inside a long file
- **WHEN** `/api/code` is fetched for a ref covering lines 40-42 of a
  200-line file
- **THEN** the response holds lines 37-45 with 40-42 marked in-range,
  `total` 200 and `shown` `[[37, 45]]`

#### Scenario: Whole file on request
- **WHEN** `/api/code?…&whole=1` is fetched for that same ref
- **THEN** the response holds all 200 lines, 40-42 marked in-range, `total`
  200 and `shown` `[[37, 45]]`

#### Scenario: Whole file follows a shifted ref
- **WHEN** a ref on lines 16-18 resolves `shifted +2` and `whole=1` is
  fetched
- **THEN** lines 18-20 are the ones marked in-range and `shown` is
  `[[15, 23]]`

#### Scenario: Reply ref in the drawer
- **WHEN** round 1's reply to comment 1 carries one ref and
  `/api/code?round=1&comment=1&ref=0` is fetched
- **THEN** the response carries that ref's lines, context and trust exactly
  as a nibble ref's would

#### Scenario: Unavailable code has no window
- **WHEN** the ref's code is unavailable (a diff side without git) or the
  file is missing
- **THEN** the response carries no lines, `total` 0 and an empty `shown`,
  with `whole=1` or without

### Requirement: Ledger file code endpoint

`GET /api/ledger?file=<path>&side=<head|base>` (side defaults to `head`)
SHALL return all of that file-and-side's uncovered hunks as one code view in
the shape of `/api/code`: ±3-line segments around each hunk (covered ones
included), merged where they meet, each line marked in-range only when an
uncovered hunk holds it. With `whole=1` the response SHALL hold every line
of the file instead, marked the same way. Every response SHALL carry
`total` and `shown` as `/api/code` does, `shown` listing each merged
segment in file order. Resolution and degradation follow refs. No matching
hunks, or no ledger, SHALL be 404.

#### Scenario: Head-side file served from the worktree
- **WHEN** the ledger lists two head-side hunks in `src/b.ts` and
  `/api/ledger?file=src/b.ts` is fetched with the repo present
- **THEN** the response carries both hunks' lines with context, every
  hunk line marked in-range, and no line repeated

#### Scenario: Whole file with two windows
- **WHEN** the ledger lists uncovered hunks at lines 10-12 and 80-81 of a
  100-line `src/b.ts` and `/api/ledger?file=src/b.ts&whole=1` is fetched
- **THEN** the response holds all 100 lines, 10-12 and 80-81 marked
  in-range, `total` 100 and `shown` `[[7, 15], [77, 84]]`

#### Scenario: Base-side file without git
- **WHEN** the plate's root is a plain directory (no git) and the file's
  uncovered lines are on the `base` side
- **THEN** the response carries a reason the code is unavailable instead of
  lines, and the reader can still comment on the file

#### Scenario: No ledger
- **WHEN** `/api/ledger?file=src/b.ts` is fetched for a plate without
  `ledger.json`
- **THEN** the response is 404
