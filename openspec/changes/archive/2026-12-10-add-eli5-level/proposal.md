# Proposal

## Why

A plate is written for someone who knows the codebase: titles and
descriptions name functions, files and protocols, and the dial only goes
down to overview, which is shorter but just as technical. A product
manager, a new hire or a reviewer from another team cannot read it. The
v0.2 roadmap item "ELI5 version" asks for a plate that is readable with no
knowledge of the codebase: a dial level below overview that explains each
step in plain words.

## What Changes

- **Protocol — an ELI5 variant.** A `description` (on the plate header and
  on any nibble) MAY carry `eli5`: non-empty markdown that explains the
  same thing with no knowledge of the codebase. It is optional, so every
  existing plate stays valid and reads as before. An ELI5 variant SHALL NOT
  contain inline code spans (`` `…` ``) — code names are what plain words
  replace — and is rejected with the description's error code otherwise.
- **CLI.** `nibble new` and `nibble add` take `--description-eli5 <md>`,
  stored under `description.eli5`. Like `--description-standard`, it needs
  `--description` (the overview stays the required variant). It has its
  own budget of 150 words, overridden with `--because` like the others.
- **Reader.** The dial gains a position **ELI5**, below overview, shown
  only when the plate has ELI5 text (on its header or on any nibble).
  At ELI5, the plate header and every card show their ELI5 description,
  falling back to the overview text where a nibble has none; visuals draw
  their overview layer, so the picture is the simplest one; prose links in
  ELI5 text resolve against that layer. `d` cycles eli5 → overview →
  standard when ELI5 exists, as today otherwise. The phone dock carries
  the same positions.
- **Skill.** The skill teaches when to write an ELI5 variant (a plate a
  non-developer will read, or the human asks for one), how (no code names,
  no file paths, an everyday analogy where it helps, one idea per sentence)
  and that it is optional.
- **Site.** The guide describes the ELI5 position; the demo plate gains
  ELI5 text on its header and nibbles; the roadmap item is marked done.

Out of scope: ELI5 variants of titles (the title stays the claim, at every
level); ELI5 labels on visual elements (the "Real names in visuals" item is
about labels); a separate ELI5 visual; checking the ELI5 text's
vocabulary beyond code spans (only the agent can judge plainness);
generating ELI5 text on demand through the chat (the reader can ask for
more, as for anything).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `protocol/plate-format`: levelled descriptions gain the optional `eli5`
  variant and its no-code-spans rule.
- `cli/plate-authoring`: `--description-eli5` on `new` and `add`, and its
  word budget.
- `reader/ui-shell`: the dial's ELI5 position, descriptions and prose
  links at ELI5.
- `reader/visual-kinds`: what a visual draws at the ELI5 level.
- `skill/claude-code`: teaching the ELI5 variant.

## Impact

- `protocol/PROTOCOL.md`, golden plates under `protocol/golden/plates/`
  (new: `eli5-description`, `eli5-code-span`).
- `cli/internal/protocol/plate.go` (`Description.ELI5`, the code-span
  check), `cli/internal/cmd/new.go`, `add.go` (flag, budget), `http.go`
  (passes the variant through with the description).
- `reader/src/visual/host.ts` (`DialLevel` gains `eli5`, drawn at the
  overview layer; `descriptionAt` and the dial cycle), `reader/src/app.ts`
  (dial buttons in the top bar and dock), `cli/internal/cmd/ui/index.html`,
  `style.css`.
- `cli/skill/claude-code/SKILL.md`.
- `docs/guide`, `docs/demo/make.sh` + `docs/visuals`, `docs/roadmap.html`.
- Plates without ELI5 text read exactly as before, with a two-position
  dial.
