# Spec Delta

## ADDED Requirements

### Requirement: Teaches the ELI5 variant

The skill SHALL teach the optional ELI5 variant of a description
(`--description-eli5`): when to write one — the plate will be read by
someone who does not know the codebase, or the human asks for it — and how:
no code names, file paths or jargon, an everyday comparison where it helps,
the effect on users or the business before the mechanism, one idea per
sentence, within 150 words. It SHALL say that the CLI refuses inline code in
ELI5 text (the description's error code), that a nibble without ELI5 text
falls back to its overview at the ELI5 level, and that the ELI5 level
draws the overview layer of the visual, so an ELI5 text should only link
elements drawn at overview. One worked example SHALL carry an ELI5 variant.

#### Scenario: ELI5 variant taught
- **WHEN** the skill's titles-and-descriptions section is read
- **THEN** it shows a nibble added with `--description` and
  `--description-eli5`, says when an ELI5 variant is worth writing, and
  shows an ELI5 text with no code names next to its overview

#### Scenario: The worked example carries ELI5 text
- **WHEN** the skill's authoring transcript is executed
- **THEN** one `nibble add` in it passes `--description-eli5` and the
  resulting nibble carries the ELI5 variant

