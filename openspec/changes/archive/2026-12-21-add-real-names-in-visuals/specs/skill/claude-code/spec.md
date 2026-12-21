# Spec Delta

## ADDED Requirements

### Requirement: Teaches real names in labels

`SKILL.md` SHALL teach that a visual's labels use the code's own names: a
node or step that stands for code is labelled with its file or function
name, and its role in plain words goes in `detail`. It SHALL say that
anchored labels are checked (`ref.anchor.label`), which elements are
exempt, and that labels stay real at every dial level, with the ELI5
description doing the translating.

#### Scenario: The rule is taught with an example
- **WHEN** `SKILL.md`'s visual-authoring section is read
- **THEN** it shows a node labelled with a real file or function name and
  its role in `detail`, and names `ref.anchor.label`

#### Scenario: Correcting the rejection is taught
- **WHEN** `SKILL.md`'s error-handling section is read
- **THEN** it shows a `ref.anchor.label` rejection and the retry that
  relabels the element with one of the names the message lists

### Requirement: Worked examples carry real names

The skill's example visuals and worked transcript SHALL label every
anchored element with a real name from its refs, so that running the
transcript through the real CLI passes the anchored-label check.

#### Scenario: Transcript passes the check
- **WHEN** the skill's worked transcript is executed against its fixture
  repository
- **THEN** every `nibble add` in it exits 0

#### Scenario: Example labels are real names
- **WHEN** the map and sequence examples are inspected
- **THEN** each element the transcript anchors to is labelled with a file or
  identifier name from the code it points at
