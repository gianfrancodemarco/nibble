# skill/claude-code Specification

## Purpose

The Claude Code skill: the prompt content that teaches an agent when a plate
is worth building and how to author one that passes validation first try —
captions, visuals, refs, budgets, the serve/review loop. Prompt content, not
code: the CLI enforces what the skill teaches, and the skill's worked
examples are real protocol documents kept valid by CI.

## Requirements

### Requirement: Skill package shape

The skill SHALL live in the monorepo's `cli/skill/claude-code/` directory as a
Claude Code skill package: a `SKILL.md` whose frontmatter carries the skill
`name` and a `description` stating when to trigger, plus the worked-example
files it references by relative path. The package SHALL be installable as-is
(copying the directory yields a working skill) with no build step.

#### Scenario: Package is self-contained
- **WHEN** `cli/skill/claude-code/` is copied to `.claude/skills/nibble/` in any
  repository
- **THEN** `SKILL.md` parses with name and description frontmatter and every
  file it references resolves inside the copied directory

### Requirement: Teaches when a plate is worth building

`SKILL.md` SHALL state the trigger — explaining a change whose shape matters
(a PR or worktree review, an architecture or incident explanation) — and the
counter-cases where plain text is the right answer (a one-line fix, a rename,
an answer with no structure). It SHALL instruct the agent to tell the user a
plate is being built rather than silently switching output modes.

#### Scenario: Both sides of the trigger are taught
- **WHEN** `SKILL.md` is read
- **THEN** it names concrete cases to build a plate for and concrete cases to
  answer in plain text, not only the positive trigger

### Requirement: Teaches the authoring loop against real commands

`SKILL.md` SHALL teach the full loop with the real command surface: `nibble
new` (choosing `--about` for code, worktree and range plates), `nibble add`
with a caption, a visual file and `--ref` strings in the v1 grammar, `nibble
done`, and `nibble serve` blocking until the review, whose outcome is the
exit code (0 done, 2 comments to handle, 5 timeout).

#### Scenario: The loop is complete
- **WHEN** an agent follows the skill's transcript end to end in a git repo
- **THEN** every command it runs exits 0 and ends with a sealed, served plate

### Requirement: Teaches self-correction on rejection

`SKILL.md` SHALL teach that validation errors are machine-readable and
correctable: on exit 1, read the error code and message, fix the input, and
retry the same command — never abandon the plate over a rejection.

#### Scenario: Self-correction is taught
- **WHEN** `SKILL.md`'s error-handling section is read
- **THEN** it shows at least one real rejection (its code and message) and the
  corrected retry that follows

### Requirement: Teaches visual choice and authoring per kind

The skill SHALL teach how to choose among the four v1 kinds — map for
structure, sequence for interactions, timeline for behavior over time (with
precomputed what-if states), compare for before/after — and how to author
each: meaning only, never pixels; semantic hints (`focus`, `tier`, `group`,
edge `style`, event `weight`); stable element ids that refs anchor to with
`@<id>`.

#### Scenario: Every kind has a worked example
- **WHEN** the skill package is inspected
- **THEN** each of map, sequence, timeline and compare has a complete example
  visual JSON file, and `SKILL.md` says when to reach for that kind

### Requirement: Teaches budgets as discipline, not obstacles

The skill SHALL state the budgets (40-word captions, 7 nibbles for `code` and
`worktree` plates, 12 for `range` plates, 12 map nodes) as the product's
respect for the reader's attention, teach writing within them, and teach
`--because` as the honest override: used when the content genuinely needs
more, with a reason the reader will see — never as a reflex to silence the
error.

#### Scenario: Budget override is framed with its cost
- **WHEN** `SKILL.md`'s budget section is read
- **THEN** it gives a case where `--because` is right and one where trimming
  the plate is right

### Requirement: Teaches answering the review

The skill SHALL teach reading `serve`'s result: done vs comments from the
exit code, the review JSON from stdout, comment targets (`n<N>`,
`n<N>:<element-id>`, `ledger`, `ledger:<path>`) mapped back to the nibble
and element they point at, a line comment's location and quoted lines read
as the exact code the human means, and a follow-up's thread history read
as the conversation it continues. It SHALL instruct the agent to read the
round as a batch and answer every comment on the same plate with `nibble
reply` — deciding from each comment's text what it needs: a code change
made where the work happens and then explained in the reply, or an answer
— with refs to the lines that prove it, a line comment's reply pointing at
the lines it named or what replaced them; the open tab shows each reply as
it lands, because the page outlives serve's exit; to run `serve` again (it
reuses the address the tab is on) to wait for the next round; and to stop
when a round comes back done. It SHALL say that a reply never rebuilds the
plate.

#### Scenario: Targets are decoded
- **WHEN** the skill's review section is read
- **THEN** it shows a review with an element-targeted comment (`n2:cache`
  style) and what the agent should do with it

#### Scenario: Line comments are decoded
- **WHEN** the skill's review section is read
- **THEN** it shows a comment printed with a location (`src/upload/handler.ts:16-18`)
  and quoted lines, says those lines are what the comment is about, and
  shows the reply carrying a `--ref` on them

#### Scenario: The loop is taught end to end
- **WHEN** the skill's review section is read
- **THEN** it shows `nibble reply` with `--to`, `--text` and `--ref`,
  the re-serve that picks the address back up, a round-2 follow-up
  printed with its history, and the three outcomes of a round (done, more
  comments, timeout)

### Requirement: Worked examples are valid protocol documents

Every example visual in the skill SHALL validate (as `nibble lint` validates
it), and the worked transcript's commands SHALL be consistent with the
examples. CI SHALL lint the skill's example JSON so the skill cannot drift
from the protocol.

#### Scenario: Examples lint clean
- **WHEN** `nibble lint` runs over every `*.json` example visual in the skill
  package
- **THEN** every file exits 0

#### Scenario: Drift fails CI
- **WHEN** a skill example visual is edited to carry an unknown field
- **THEN** the CI lint step fails naming that file

### Requirement: Teaches prose anchor links

The skill SHALL teach that nibble prose names visual elements with
`[phrase](@id)` anchor links — when to link (the first mention of an element
the picture draws), when not to (don't link every noun), and that a link must
name an id of the nibble's own visual or validation rejects it. At least one
worked example's title or description SHALL carry an anchor link that
resolves against its example visual.

#### Scenario: Linking guidance present
- **WHEN** an agent reads the skill's authoring guidance
- **THEN** it finds the `[phrase](@id)` form, the restraint rule, and the
  dangling-anchor failure named with its error code

#### Scenario: Worked example links prose to its visual
- **WHEN** the worked examples are read alongside their visuals
- **THEN** at least one example's prose carries `[phrase](@id)` where `id` is
  an element of that example's visual

### Requirement: Reply transcript is executed

The skill SHALL carry a worked conversation — the round-1 review that came
back from the authoring transcript's plate, the `nibble reply` commands
answering it, a round-2 follow-up and a round-2 line comment with their
replies — and CI SHALL execute that transcript against the authoring
transcript's plate, so the taught commands cannot drift from the CLI.

#### Scenario: Reply transcript runs clean
- **WHEN** the reply transcript's commands run on the plate the authoring
  transcript built, with the shown reviews written as `review.json` and
  `review.2.json` at the points the transcript shows them
- **THEN** every command exits 0 and the plate ends with two answered
  rounds, the second holding a comment with a ref

### Requirement: Teaches answering a request for more

The skill SHALL teach the agent to recognise a comment that asks for more —
a picture the plate does not show, the next step of a flow, a closer look at
one element — and to choose from the comment between two answers: an answer
card, written with `nibble add --answers <comment-id>`, when a new visual
says it better than words; or an answer in words, as for any comment. It
SHALL say that an answer card lands right after the nibble the comment is
on, that the reader's view switches to it, that it does not
count against the nibble budget, that it is only possible once the plate is
sealed, and that the comment still gets its reply with `nibble reply`,
saying what was added (`answer card n5 shows the retry path`).

#### Scenario: Both answers are taught
- **WHEN** the skill's review section is read
- **THEN** it shows a comment asking for more answered with `nibble add
  --answers` and a reply naming the card, and says when words alone are the
  answer

#### Scenario: The worked conversation adds a card
- **WHEN** the skill's worked conversation is executed
- **THEN** one round has the reader ask for more, the agent runs `nibble add
  --answers` with an example visual that lints clean, and replies naming the
  new card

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
