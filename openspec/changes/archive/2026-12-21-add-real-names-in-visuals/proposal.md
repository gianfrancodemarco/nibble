# Proposal

## Why

A visual's labels are free text, so the agent names things however it
likes: `checkout-api`, `price cache`, `resize-worker`. Those names don't
exist in the code. A reader who sees `resize-worker` on the map has to open
the drawer to learn that it's `src/worker/resize.ts`, and a reviewer can't
grep for it. The skill's own example teaches this: the label is
`upload-api`, and the real path is moved into `detail`. The v0.2 roadmap
item "Real names in visuals" asks that node and step labels use the real
filenames and function names from the code.

A visual element that a ref anchors to (`@id`) is the agent claiming that
these lines are that element. The CLI already reads those lines to
fingerprint them, so it can check that the label names something in them.

## What Changes

- **Protocol: anchored labels name the code.** When a ref anchors to a map
  node, a sequence actor or a sequence step, that element's label SHALL
  contain a real name from the ref: the referenced file's name (with or
  without its extension) or an identifier that appears in the referenced
  lines. When several refs anchor to the same element, a name from any of
  them is enough. A new stable error code, `ref.anchor.label`, rejects the
  nibble. Its message names the element, quotes the label and lists
  candidate real names from the ref as the fix.
- **Checked at write time.** `nibble add` runs the check after verifying the
  refs, since the referenced lines are in hand only at that point. A stored
  plate keeps fingerprints, not the code, so `ParsePlate` does not re-check
  labels. Plates written before this change stay valid and read as before.
- **Unanchored elements stay free.** `browser`, `object store` or a
  third-party service have no lines behind them, so they keep any label.
  Timeline lanes and events, timeline states, compare sides and maps nested
  in a compare are exempt even when anchored. They describe behaviour,
  scenarios or before/after, not a code entity with a name (design D2).
- **Skill.** The skill teaches real names in labels: the file or function
  as the label, and `detail` for the role in plain words
  (`resize.ts`, detail "drains the resize queue"). The map, sequence and
  ring-map examples and the worked transcript are rewritten to match and
  must pass the new check. The skill also teaches self-correction on
  `ref.anchor.label`.
- **ELI5 is unaffected.** Labels stay real at every dial level, ELI5
  included. The ELI5 description is what translates them into plain words,
  and it may still link to a real-named element in plain words
  ("a [separate helper](@worker)").
- **Site.** The demo plate (`docs/demo`) gets real names in its labels, the
  guide's agent page mentions the rule, and the roadmap item is marked
  done.

Out of scope:
- Checking unanchored elements. There is no ground truth for them, and
  guessing from the repo would mean dependency analysis, which nibble
  leaves to the agent.
- Checking labels at parse time or in `nibble lint`. Neither has the code.
- Checking edge labels, timeline labels and `detail`.
- Plain-word ELI5 labels on visual elements.
- Rewriting labels automatically or having the reader show the ref's
  filename under a label.
- Language-aware symbol extraction. Identifiers are matched lexically
  (design D3).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `protocol/refs-and-trust`: write-time validation gains the anchored-label
  rule and the `ref.anchor.label` code.
- `cli/plate-authoring`: `nibble add` rejects an anchored element whose
  label names nothing in its refs, and writes nothing.
- `skill/claude-code`: teaches real names in labels and correcting
  `ref.anchor.label`. The worked examples carry real names.

## Impact

- `protocol/PROTOCOL.md`: the rule under Refs and Visuals, and the error
  code index.
- `cli/internal/protocol`: a label-candidates helper (file name and
  identifiers from lines), the anchored-label check, labels collected per
  checked anchor, and the `CodeRefAnchorLabel` constant.
- `cli/internal/cmd/add.go`: candidates are accumulated per anchor across
  refs, and the check runs before anything is written.
- `cli/skill/claude-code/SKILL.md` and `examples/*.json`. The skill e2e
  transcript test exercises the new rule through the real CLI.
- `docs/demo/visuals/*.json`, `docs/demo/make.sh`, `docs/guide/agents.html`
  and `docs/roadmap.html`.
- Agents with the old skill installed will now see `ref.anchor.label` on
  plates they used to write without error. The message lists the fix, so
  the agent can retry. `nibble setup` installs the updated skill.
