// The code drawer's fold model: the drawer holds a whole file but shows
// only its open ranges — at first the context window the server reports
// (`shown`) — and folds the rest into rows that name how many lines they
// hide. Pure: app.ts renders the rows this returns.

// DrawerRange is a 1-based, inclusive run of open lines.
interface DrawerRange { start: number; end: number }
type FoldWhere = "above" | "below" | "between";
interface DrawerFold { from: number; to: number; where: FoldWhere }
type DrawerRow = { kind: "line"; no: number } | ({ kind: "fold" } & DrawerFold);

// UNFOLD_STEP: how many lines a plain activation of a fold row opens at
// each end it unfolds from.
const UNFOLD_STEP = 40;

// mergeRanges: sorted by start, overlapping or adjacent ranges joined.
function mergeRanges(open: readonly DrawerRange[]): DrawerRange[] {
  const out: DrawerRange[] = [];
  for (const r of [...open].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + 1) last.end = Math.max(last.end, r.end);
    else out.push({ start: r.start, end: r.end });
  }
  return out;
}

// drawerRows: the rows of a file of `total` lines with `open` ranges — a
// fold before the first range unless it starts at line 1, one between
// consecutive ranges, one after the last unless it ends the file, and a
// line row for every open line.
function drawerRows(total: number, open: readonly DrawerRange[]): DrawerRow[] {
  if (total <= 0) return [];
  const ranges = mergeRanges(open)
    .map((r) => ({ start: Math.max(1, r.start), end: Math.min(total, r.end) }))
    .filter((r) => r.start <= r.end);
  const rows: DrawerRow[] = [];
  let next = 1; // the first line not yet drawn or folded
  ranges.forEach((r, i) => {
    if (r.start > next) rows.push({ kind: "fold", from: next, to: r.start - 1, where: i === 0 ? "above" : "between" });
    for (let no = r.start; no <= r.end; no++) rows.push({ kind: "line", no });
    next = r.end + 1;
  });
  if (ranges.length && next <= total) rows.push({ kind: "fold", from: next, to: total, where: "below" });
  return rows;
}

// unfold: the open ranges after activating a fold. With shift the whole
// fold opens; otherwise `above` opens the step of lines nearest the code
// under it, `below` the step nearest the code over it, and `between` a step
// at each end — or the whole stretch when two steps would cover it.
function unfold(open: readonly DrawerRange[], fold: DrawerFold, shift: boolean): DrawerRange[] {
  const hidden = fold.to - fold.from + 1;
  const add: DrawerRange[] = [];
  if (shift || hidden <= (fold.where === "between" ? 2 * UNFOLD_STEP : UNFOLD_STEP)) {
    add.push({ start: fold.from, end: fold.to });
  } else {
    if (fold.where !== "above") add.push({ start: fold.from, end: fold.from + UNFOLD_STEP - 1 });
    if (fold.where !== "below") add.push({ start: fold.to - UNFOLD_STEP + 1, end: fold.to });
  }
  return mergeRanges([...open, ...add]);
}

// foldText: what a fold row reads — `⋯ 36 lines above`, `⋯ 57 lines`.
function foldText(fold: DrawerFold): string {
  const n = fold.to - fold.from + 1;
  const where = fold.where === "between" ? "" : ` ${fold.where}`;
  return `⋯ ${n} line${n === 1 ? "" : "s"}${where}`;
}
