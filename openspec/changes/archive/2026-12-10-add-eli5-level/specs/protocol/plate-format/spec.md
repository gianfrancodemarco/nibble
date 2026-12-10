# Spec Delta

## MODIFIED Requirements

### Requirement: Levelled descriptions

A plate header and a nibble MAY each carry `description`: an object with
`overview` (required, non-empty markdown), `standard` (optional, non-empty
markdown) and `eli5` (optional, non-empty markdown). The variants follow
the detail dial: `overview` is the skim text, `standard` the fuller text
shown at the standard level, falling back to `overview` when absent, and
`eli5` the same explanation for a reader with no knowledge of the
codebase, shown at the ELI5 level, falling back to `overview` when absent.
A `eli5` variant SHALL NOT contain an inline code span (`` `…` ``): code
names are what plain words replace. A `description` that is not such an object, or whose `eli5` variant is
empty or carries a code span, SHALL be invalid: `plate.description` on the
header, `nibble.description` on a nibble.

#### Scenario: Overview-only description
- **WHEN** a nibble carries `"description": {"overview": "why this matters"}`
- **THEN** it is valid, and every dial level reads the overview text

#### Scenario: Description without overview rejected
- **WHEN** a nibble carries `"description": {"standard": "only the long form"}`
- **THEN** validation fails with error code `nibble.description`

#### Scenario: Malformed plate description rejected
- **WHEN** `plate.json` carries `"description": "just a string"`
- **THEN** parsing fails with error code `plate.description`

#### Scenario: ELI5 variant accepted
- **WHEN** a nibble carries `"description": {"overview": "TTL expiry
  stampede", "eli5": "Every saved price runs out at the same moment, so
  the shop asks the database for all of them at once."}`
- **THEN** it is valid and carries the ELI5 variant

#### Scenario: ELI5 variant with a code span rejected
- **WHEN** a nibble's `eli5` variant reads ``"the `getPrice` call is slow"``
- **THEN** validation fails with `nibble.description`, the message saying
  ELI5 text names no code

#### Scenario: A plate without ELI5 text is unchanged
- **WHEN** a plate written before the ELI5 variant existed is parsed
- **THEN** it is valid and no description carries `eli5`

