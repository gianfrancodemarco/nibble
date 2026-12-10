# Tasks

## 1. The ELI5 variant in the protocol (TDD, Go)

- [x] 1.1 Red: `plate.go` / `prose.go` tests — a nibble and a header with
      `description.eli5` parse and keep it; an empty ELI5 variant and one
      with a code span (`` `getPrice` ``) are refused with
      `nibble.description` / `plate.description`, the message saying ELI5
      text names no code; an ELI5 anchor link to an undeclared element is
      `nibble.prose.anchor.dangling`; any link in the plate's ELI5 text is
      refused as for the other variants; a description without `eli5`
      round-trips unchanged; green: `Description.ELI5`, the checks in
      `validateDescription`, `eli5` in `proseVariants`; verify
      `go test ./...`
- [x] 1.2 Golden plates `eli5-description` (valid, header and nibble ELI5
      text) and `eli5-code-span` (`nibble.description`) with
      `expected.json`; `protocol/PROTOCOL.md` documents the variant, its
      fallback and the code-span rule; verify the golden test passes

## 2. The CLI writes it (TDD, Go)

- [x] 2.1 Red: `new` and `add` tests — `--description-eli5` stored under
      `description.eli5`; without `--description` refused with the
      description's code; a code span refused with nothing written; a
      151-word ELI5 text refused with `cli.budget` naming 150, accepted
      with `--because`; `/api/plate` carries `eli5` on the header and the
      nibble; green: the flag, `descriptionValue`, `checkDescriptionBudgets`;
      verify `go test ./...`
- [x] 2.2 Usage text and `cli/README.md` (commands and budgets) document
      `--description-eli5`; verify `nibble add --help` and a README example
      run against a scratch plate

## 3. The reader shows it (TDD, node suite + browser)

- [x] 3.1 Red: node tests — `visibleAt("eli5", …)` equals overview for
      every element level; `descriptionAt` at ELI5 returns `eli5`, falling
      back to `overview`; `dialNext` cycles eli5 → overview → standard →
      ELI5 when ELI5 is on and toggles overview ↔ standard when off;
      `hasELI5` over a header-only, a nibble-only and a plate without ELI5
      text; each kind's drawn set and `anchorDrawnAt` at ELI5 equal
      overview's; green: `host.ts` (and `shell.ts` for `hasELI5`); verify
      `npm test`
- [x] 3.2 The dial in the top bar and the phone dock gains a `eli5` button,
      shown only when `hasELI5`; `d` uses `dialNext`; the dial falls back to
      overview if ELI5 disappears; styles keep the dock within 390 px;
      verify `npm run build` and a browser run on a scratch plate with ELI5
      text on its header and one nibble: the ELI5 position shows, `d`
      cycles three positions, at ELI5 the header and that card show ELI5
      text, another card falls back to its overview, the visuals draw their
      overview layer (a standard-only node is hidden), an ELI5 prose link
      lights its node, a plate without ELI5 text shows two positions, the
      phone dock fits, no page errors

## 4. The skill teaches it

- [x] 4.1 `cli/skill/claude-code/SKILL.md`: the titles-and-descriptions
      section teaches the ELI5 variant (when, how, the 150-word budget, the
      code-span rule, the overview fallback, linking only overview elements);
      the authoring transcript's first `nibble add` passes
      `--description-eli5`; verify `skill_e2e_test.go` (extended to assert
      the nibble carries `eli5`) and the skill lint step

## 5. Site and integration

- [x] 5.1 `docs/demo/make.sh`: the demo plate's header and two nibbles gain
      ELI5 text; rebuild `docs/visuals` and check `docs/visuals/reader.html`
      in a browser: the dial shows ELI5 and the texts swap, no page errors
- [x] 5.2 `docs/guide/reading.html` (the dial section) describes the ELI5
      position; `docs/guide/agents.html` mentions `--description-eli5`;
      `docs/roadmap.html` marks "ELI5 version" done; rebuild the embedded UI
      and sync `docs/visuals/`; run the full Go and node suites and the drift
      `cmp`; verify all pass

## Workflow follow-up

- Archive the change (`/opsx:archive`) when shipping, per the project's
  close-out order, then commit, push and open the PR on request.
