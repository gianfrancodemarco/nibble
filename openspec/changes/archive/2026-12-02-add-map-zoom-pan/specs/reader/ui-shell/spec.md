# Spec Delta

## ADDED Requirements

### Requirement: Zoom keys reach the active map
`+` (also `=`) and `−` SHALL zoom the active card's map in and out, and `0`
SHALL return it to fit, through the same path the map's own controls take.
On a card whose visual is not a map the keys SHALL do nothing. The keys
SHALL follow the single-key rules the other shortcuts follow: inert inside a
text field, and a chord with `⌘`, `ctrl` or `alt` passes to the browser
untouched. The help popover SHALL list them.

#### Scenario: Keys zoom the active map
- **WHEN** the active card shows a map and the reader presses `+` twice
  and then `0`
- **THEN** the map is at the zoom two `+` steps give, then back at fit

#### Scenario: Browser zoom is untouched
- **WHEN** the reader presses `⌘`+`+`
- **THEN** the browser zooms the page and the map's zoom is unchanged

#### Scenario: A sequence card ignores the keys
- **WHEN** the active card shows a sequence and the reader presses `+`
- **THEN** nothing changes
