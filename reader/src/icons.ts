// The reader's icons: one stroke family (24-unit grid, 1.75 stroke, round
// caps), inlined as SVG strings so buttons carry drawn glyphs instead of
// unicode stand-ins. Colour follows the button's text (currentColor).

const ICON_PATHS = {
  chevronLeft: "M15 5l-7 7 7 7",
  chevronRight: "M9 5l7 7-7 7",
  chevronDown: "M6 9l6 6 6-6",
  close: "M6 6l12 12M18 6L6 18",
  expand: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
  chat: "M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  flip: "M4 8h14l-3.5-3.5M20 16H6l3.5 3.5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
} as const;

type IconName = keyof typeof ICON_PATHS;

// icon: the markup for one icon, decorative (the button names the action).
function icon(name: IconName, size = 18): string {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;
}
