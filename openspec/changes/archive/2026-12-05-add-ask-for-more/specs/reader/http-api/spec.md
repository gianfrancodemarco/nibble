# Spec Delta

## ADDED Requirements

### Requirement: The plate carries answer cards

`GET /api/plate` SHALL give every answer card its `answers` (the comment id
it answers). The plate SHALL carry `total` (the walkthrough's count, as
today) and `answers`, the number of answer cards; the nibbles array holds
the walkthrough followed by the answer cards in number order. An answer
card's refs carry computed trust like any nibble's.

#### Scenario: Sealed plate with an answer card
- **WHEN** `/api/plate` is fetched for a plate sealed at four nibbles with
  `n5.json` answering 2.1
- **THEN** the response has `total` 4, `answers` 1, and five nibbles, the
  fifth carrying `"answers": "2.1"`

#### Scenario: A plate without answer cards
- **WHEN** `/api/plate` is fetched for a plate with no answer cards
- **THEN** no nibble carries `answers` and the plate's `answers` is 0
