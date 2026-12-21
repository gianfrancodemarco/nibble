# protocol/refs-and-trust Specification

## Purpose
Defines how a nibble points at real code — the ref grammar for plain and diff
refs — and how a consumer decides, later, how much to trust that pointer:
the fingerprint stored at write time and the `exact`/`shifted`/`stale`
computation against the code as it is now.

## Requirements

### Requirement: Plain ref grammar

A ref SHALL be written as `<path>:<start>[-<end>]`, optionally followed by
`@<anchor>` (binding it to a visual element id) and a trailing note, where
`path` is relative to the plate's `repo` and `1 ≤ start ≤ end`.

#### Scenario: Plain ref with range and anchor
- **WHEN** parsing `src/cache/prices.ts:43-45 @cache the TTL lines`
- **THEN** it yields path `src/cache/prices.ts`, lines 43–45, anchor `cache`,
  note `the TTL lines`

#### Scenario: Reversed range rejected
- **WHEN** parsing `src/a.ts:45-43`
- **THEN** parsing fails with error code `ref.range`

#### Scenario: Escaping path rejected
- **WHEN** parsing `../secrets.env:1` or `/etc/passwd:1`
- **THEN** parsing fails with error code `ref.path`

#### Scenario: Malformed ref rejected
- **WHEN** parsing `src/a.ts` (no line part)
- **THEN** parsing fails with error code `ref.syntax`

### Requirement: Diff ref grammar

A diff ref SHALL be written as `diff:<path>@<side-spec>:<start>[-<end>]`,
where `<side-spec>` is `worktree`, or `<base>..<head>` followed by `#base`
or `#head` naming which side the lines are on. Anchor and note suffixes
apply as for plain refs.

#### Scenario: Worktree diff ref
- **WHEN** parsing `diff:src/db/pool.ts@worktree:12-18`
- **THEN** it yields a diff ref against the uncommitted working tree,
  lines 12–18

#### Scenario: Range diff ref with side
- **WHEN** parsing `diff:src/pay.ts@main..feat#head:5-9`
- **THEN** it yields a diff ref on the `head` side of `main..feat`, lines 5–9

#### Scenario: Range diff ref without side rejected
- **WHEN** parsing `diff:src/pay.ts@main..feat:5-9`
- **THEN** parsing fails with error code `ref.syntax`

### Requirement: Write-time validation

At write time, a ref SHALL be verified against the file it names: the file
must exist (else `ref.file.missing`) and the range must lie within the
file's line count (else `ref.range.beyond-eof`, naming the actual line
count). For a diff ref, the named side must contain the path (else
`ref.diff.side-missing`). Verification failures SHALL identify the ref and
be machine-readable, so a running agent can correct and retry.

#### Scenario: Range beyond end of file
- **WHEN** a ref names lines 12–90 of a 61-line file
- **THEN** validation fails with `ref.range.beyond-eof` and reports 61

### Requirement: Fingerprint

A validated ref SHALL store a fingerprint of the exact referenced lines plus
up to 2 lines of context on each side, after normalizing line endings
(CRLF → LF) and stripping trailing whitespace per line. The fingerprint SHALL
be deterministic: the same lines always produce the same fingerprint, on any
platform. Fingerprints SHALL be versioned (`fp1:` prefix) so the algorithm
can evolve.

#### Scenario: Determinism across platforms
- **WHEN** the same referenced lines are fingerprinted with LF and with CRLF
  line endings
- **THEN** the fingerprints are identical

### Requirement: Trust computation

Given a stored ref and the repository as it is now, trust SHALL be computed
as: `exact` when the stored range still matches the fingerprint; `shifted`
(with a signed line offset) when the fingerprinted content is found whole at
exactly one other location in the same file; `stale` when it is found
nowhere, at multiple locations, or the file is gone. Consumers SHALL receive
the trust level and, for `shifted`, the offset.

#### Scenario: Untouched file
- **WHEN** the file has not changed since write time
- **THEN** trust is `exact`

#### Scenario: Lines moved down
- **WHEN** 3 lines were inserted above the referenced range and the range
  itself is unchanged
- **THEN** trust is `shifted` with offset +3

#### Scenario: Content rewritten
- **WHEN** the referenced lines were edited so the fingerprint no longer
  matches anywhere in the file
- **THEN** trust is `stale`

#### Scenario: Ambiguous match
- **WHEN** the fingerprinted content now appears at two locations in the file
- **THEN** trust is `stale` (never a guess between the two)

### Requirement: Anchored labels name the code

At write time, a map node, sequence actor or sequence step that one or more
refs anchor to (`@id`) SHALL have a label containing a real name from those
refs: the referenced file's name, with or without its extension, or an
identifier that appears in the referenced lines. Otherwise the write SHALL
fail with `ref.anchor.label`, naming the element, quoting its label and
listing candidate names from its refs.

#### Scenario: Label is the file name
- **WHEN** a ref `src/worker/resize.ts:1-18 @worker` anchors to a map node
  labelled `resize.ts`
- **THEN** the write succeeds

#### Scenario: Label is the file name without its extension
- **WHEN** the same ref anchors to a node labelled `resize worker`
- **THEN** the write succeeds, because `resize` is the file's name without
  its extension

#### Scenario: Label carries an identifier from the lines
- **WHEN** a ref anchors to a sequence step labelled `enqueue {id, sizes}`
  and the referenced lines contain the identifier `enqueue`
- **THEN** the write succeeds

#### Scenario: Made-up label rejected
- **WHEN** a ref `src/upload/handler.ts:8-21 @api` anchors to a node
  labelled `upload-api`, and neither `upload` nor `api` is the file's name
  or an identifier in lines 8–21
- **THEN** the write fails with `ref.anchor.label`, and the message names
  `api`, quotes `upload-api` and lists `handler.ts` among the candidates

#### Scenario: Any anchored ref suffices
- **WHEN** two refs anchor to the same node, and its label names something
  only in the second ref
- **THEN** the write succeeds

### Requirement: What a real name is

A file name SHALL match a label when it appears in the label at word
boundaries. An identifier SHALL match when it equals a whole identifier
token of the label, case-sensitively. Identifiers shorter than 3 characters
and common language keywords SHALL NOT count as real names. For a diff
ref, the lines SHALL be read from the side the ref names.

#### Scenario: Case matters for identifiers
- **WHEN** the referenced lines contain `getPrice` and the anchored label is
  `GetPrice`
- **THEN** the write fails with `ref.anchor.label`

#### Scenario: Keywords are not names
- **WHEN** the anchored label is `return value` and `return` is the only
  label token found in the lines
- **THEN** the write fails with `ref.anchor.label`

#### Scenario: Diff ref reads its named side
- **WHEN** `diff:src/a.ts@head:3-9 @svc` anchors to a node whose label names
  an identifier present on the head side but not the base side
- **THEN** the write succeeds

### Requirement: Labels the rule leaves free

Elements no ref anchors to SHALL keep any label. Timeline lanes, events and
states, compare sides and nodes of a map nested in a compare SHALL be exempt
even when anchored. The rule SHALL be checked only at write time: reading a
stored plate SHALL NOT re-check labels, so plates written before the rule
stay valid.

#### Scenario: Unanchored node keeps a free label
- **WHEN** a map has a node labelled `browser` that no ref anchors to
- **THEN** the write succeeds

#### Scenario: Timeline lane exempt
- **WHEN** a ref anchors to a timeline lane labelled `cache hits`, a name
  found neither in the file's name nor in its lines
- **THEN** the write succeeds

#### Scenario: Old plate still reads
- **WHEN** a stored plate's nibble anchors a ref to a node labelled
  `checkout-api`, a name its code does not contain
- **THEN** parsing the plate succeeds
