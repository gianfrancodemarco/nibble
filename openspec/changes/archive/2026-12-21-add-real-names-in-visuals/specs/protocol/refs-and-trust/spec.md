# Spec Delta

## ADDED Requirements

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
