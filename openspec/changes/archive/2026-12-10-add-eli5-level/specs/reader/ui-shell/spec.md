# Spec Delta

## MODIFIED Requirements

### Requirement: Detail dial
The shell SHALL offer one plate-wide detail dial with the positions
`overview` and `standard`, preceded by `eli5` when the plate has ELI5 text
(a `eli5` variant on its header's or any nibble's description), opening at
standard. It SHALL be visible — in the top bar and, on a phone, in the dock —
show the active level, and be turned by the `d` key, which cycles eli5 →
overview → standard → eli5 when ELI5 exists and toggles overview and
standard otherwise. Changing the level SHALL redraw
every card's visual in place on the same canvas with the camera unmoved —
never a navigation, a scroll jump, or a per-nibble setting — and SHALL apply
to nibbles that stream in afterwards.

#### Scenario: Plate opens at standard
- **WHEN** a plate is opened
- **THEN** the dial shows standard and every visual is drawn in full

#### Scenario: Toggling with the keyboard
- **WHEN** the reader presses `d`
- **THEN** every card redraws at overview, the camera does not move, and the
  dial control shows overview; pressing `d` again returns to standard

#### Scenario: Live nibbles respect the dial
- **WHEN** a new nibble arrives over the event stream while the dial is at
  overview
- **THEN** its card renders at overview

#### Scenario: No ELI5 text, no ELI5 position
- **WHEN** a plate has no `eli5` variant anywhere
- **THEN** the dial shows overview and standard only, and `d` toggles them

#### Scenario: ELI5 position on a plate with ELI5 text
- **WHEN** a plate's header or any nibble carries a `eli5` variant
- **THEN** the dial shows eli5, overview and standard, and pressing `d` at
  standard goes to ELI5, then overview, then standard

### Requirement: Descriptions follow the dial

The shell SHALL show the plate's description under the plate header and each
nibble's description under its title, choosing the variant by the dial level:
`eli5` at ELI5, `overview` at overview, `standard` at standard, falling
back to `overview` when the level's variant does not exist. Both read as body text, with the active
card's description visible without scrolling; no description means no empty
text region. Turning the dial SHALL swap the texts in place — no navigation,
no camera move.

#### Scenario: Standard shows the fuller text
- **WHEN** a nibble has both description variants and the dial is at standard
- **THEN** the card shows the `standard` text under the title

#### Scenario: Overview shows the skim text
- **WHEN** the dial turns to overview
- **THEN** the same card swaps to the `overview` text without a page change

#### Scenario: Downward fallback
- **WHEN** a plate's description has only `overview` and the dial is at
  standard
- **THEN** the header shows the `overview` text

#### Scenario: No description, no region
- **WHEN** a nibble carries no `description`
- **THEN** its card shows title and visual only, with no empty description
  element

#### Scenario: ELI5 shows the ELI5 text
- **WHEN** the dial turns to ELI5 and a nibble carries a `eli5` variant
- **THEN** the card shows the ELI5 text under the title, and the header
  shows the plate's ELI5 text when it has one

#### Scenario: ELI5 falls back to the overview
- **WHEN** the dial is at ELI5 and a nibble has only `overview`
- **THEN** that card shows the overview text

### Requirement: Prose links follow the dial

A prose link whose target element is not drawn at the current dial level
SHALL render as plain emphasized text: readable, but with no hover glow, no
pointer affordance and no selection on click. Turning the dial SHALL
re-evaluate the links, since the descriptions and the drawn set both change
with it. At ELI5, links resolve against the overview layer, which is what
the visual draws there.

#### Scenario: Undrawn target goes inert
- **WHEN** the dial is at overview and a description phrase links to a
  standard-only element
- **THEN** the phrase renders as ELI5 text with no highlight on hover and no
  selection on click

#### Scenario: Dial turn revives the link
- **WHEN** the dial turns from overview to standard and the element is now
  drawn
- **THEN** the same phrase is interactive again

#### Scenario: ELI5 links resolve at the overview layer
- **WHEN** the dial is at ELI5 and an ELI5 phrase links to an overview node
- **THEN** the phrase lights and selects that node; a phrase linking to a
  standard-only element is inert

