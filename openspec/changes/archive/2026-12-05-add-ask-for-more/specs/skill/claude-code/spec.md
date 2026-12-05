# Spec Delta

## ADDED Requirements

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
