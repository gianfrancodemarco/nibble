// map — services and modules as tiered columns. Layout is pure (tested in
// test/map.test.ts); rendering builds SVG on top of it and registers with
// the host.

interface LaidOutNode { id: string; x: number; y: number; w: number; h: number; }
interface RingZone { ring: "changed" | "dependent" | "rest"; x: number; y: number; w: number; h: number; }
interface MapLayout { w: number; h: number; nodes: LaidOutNode[]; zones?: RingZone[]; }

const MAP_TIERS = ["edge", "service", "data"] as const;
const MAP_NODE_H = 46;

function mapNodeW(n: MapNode): number {
  return Math.max(96, 20 + n.label.length * 7.5 + 40);
}

// Declaration order, with group members pulled together at the first
// member's position — the ordering discipline tiers and rings share.
function mapGroupOrder(list: MapNode[]): MapNode[] {
  const ordered: MapNode[] = [];
  const used = new Set<string>();
  for (const n of list) {
    if (used.has(n.id)) continue;
    if (n.group) {
      for (const m of list) {
        if (m.group === n.group && !used.has(m.id)) { ordered.push(m); used.add(m.id); }
      }
    } else {
      ordered.push(n);
      used.add(n.id);
    }
  }
  return ordered;
}

// mapBlocks: a list as blocks — a group is one block, a lone node its own —
// so an ordering pass moves groups whole and members stay contiguous.
function mapBlocks(list: MapNode[]): MapNode[][] {
  const blocks: MapNode[][] = [];
  const byGroup = new Map<string, MapNode[]>();
  for (const n of list) {
    if (!n.group) { blocks.push([n]); continue; }
    let b = byGroup.get(n.group);
    if (!b) { b = []; byGroup.set(n.group, b); blocks.push(b); }
    b.push(n);
  }
  return blocks;
}

function mapMean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

// mapNeighbours: the ids at the other end of every edge touching `id`.
function mapNeighbours(id: string, edges: readonly MapEdge[]): string[] {
  const out: string[] = [];
  for (const e of edges) {
    if (e.from === id) out.push(e.to);
    else if (e.to === id) out.push(e.from);
  }
  return out;
}

// mapSortBlocks: blocks in key order, stable — ties keep declaration order.
function mapSortBlocks(list: MapNode[], key: (n: MapNode) => number): MapNode[] {
  const keyed = mapBlocks(list).map((b, j) => ({ b, k: mapMean(b.map(key)), j }));
  keyed.sort((p, q) => p.k - q.k || p.j - q.j);
  return keyed.flatMap((x) => x.b);
}

// mapOrderColumns: rows follow their neighbours. Barycenter sweeps over the
// columns — left to right, then right to left, two rounds — reorder each
// column by the mean row of the nodes it connects to in the column just
// swept. A column is ordered as blocks (a group is one block, a lone node
// its own), so members stay contiguous; rows are measured from the column's
// centre, since columns are centred vertically; a node with no neighbour
// in that column keeps its own row as its key; the sort is stable, so ties
// keep declaration order. Pure and deterministic.
function mapOrderColumns(cols: MapNode[][], edges: readonly MapEdge[]): MapNode[][] {
  const colOf = new Map<string, number>();
  const row = new Map<string, number>(); // row measured from the column's centre
  const place = (c: MapNode[], i: number): void => {
    c.forEach((n, j) => { colOf.set(n.id, i); row.set(n.id, j - (c.length - 1) / 2); });
  };
  cols.forEach(place);
  const sweep = (i: number, ref: number): void => {
    const key = (n: MapNode): number => {
      const rows = mapNeighbours(n.id, edges).filter((o) => colOf.get(o) === ref).map((o) => row.get(o)!);
      return rows.length ? mapMean(rows) : row.get(n.id)!;
    };
    cols[i] = mapSortBlocks(cols[i], key);
    place(cols[i], i);
  };
  for (let round = 0; round < 2; round++) {
    for (let i = 1; i < cols.length; i++) sweep(i, i - 1);
    for (let i = cols.length - 2; i >= 0; i--) sweep(i, i + 1);
  }
  return cols;
}

function layoutMap(v: MapVisual): MapLayout {
  const PAD = 24, HGAP = 90, NODE_H = MAP_NODE_H;
  const nodeW = mapNodeW;
  const colOf = (n: MapNode) => n.tier ?? "service";
  const present = MAP_TIERS.filter((t) => v.nodes.some((n) => colOf(n) === t));

  const cols = mapOrderColumns(present.map((tier) => mapGroupOrder(v.nodes.filter((n) => colOf(n) === tier))), v.edges ?? []);

  // An edge between two nodes of the same column runs vertically through the
  // row gap, which then has to hold an arrowhead and a label beside the line;
  // a plain stack stays tight.
  const colIdx = new Map<string, number>();
  cols.forEach((c, i) => c.forEach((n) => colIdx.set(n.id, i)));
  const VGAP = (v.edges ?? []).some(
    (e) => colIdx.has(e.from) && colIdx.get(e.from) === colIdx.get(e.to),
  ) ? 58 : 22;

  const colW = cols.map((c) => Math.max(...c.map(nodeW)));
  const colH = cols.map((c) => c.length * NODE_H + (c.length - 1) * VGAP);
  const h = Math.max(...colH) + PAD * 2;
  const nodes: LaidOutNode[] = [];
  let x = PAD;
  cols.forEach((c, i) => {
    let y = Math.round((h - colH[i]) / 2);
    for (const n of c) {
      nodes.push({ id: n.id, x, y, w: nodeW(n), h: NODE_H });
      y += NODE_H + VGAP;
    }
    x += colW[i] + HGAP;
  });
  return { w: x - HGAP + PAD, h, nodes };
}

// isRinged: a blast-radius map is one where every node declares its ring.
// Validation makes rings all-or-nothing, so any mixed document (which the
// protocol rejects) falls back to the tiered layout.
function isRinged(v: MapVisual): boolean {
  return v.nodes.every((n) => n.ring !== undefined);
}

// mapLayoutOf: the one layout dispatch — concentric rings for a ringed map,
// tiered columns otherwise.
function mapLayoutOf(v: MapVisual): MapLayout {
  return isRinged(v) ? layoutRingMap(v) : layoutMap(v);
}

// layoutRingMap: three concentric rectangular bands read inside-out — changed
// at the centre, dependents around it, the rest outside. Bands are stacks of
// rows (at most RING_ROW nodes each, so a crowded ring wraps instead of
// growing sideways); declaration order within a ring, exactly like columns
// in the tiered layout.
const RING_ROW = 3;

function layoutRingMap(v: MapVisual): MapLayout {
  const PAD = 10, ZPAD = 18, LABEL_H = 26, VGAP = 20, HGAP = 52, NODE_H = MAP_NODE_H;
  const edges = v.edges ?? [];
  const ringOf = (ring: RingZone["ring"]) => mapGroupOrder(v.nodes.filter((n) => n.ring === ring));
  const chunk = (list: MapNode[]): MapNode[][] => {
    const out: MapNode[][] = [];
    for (let i = 0; i < list.length; i += RING_ROW) out.push(list.slice(i, i + RING_ROW));
    return out;
  };
  const rowW = (list: MapNode[]) =>
    list.length ? list.reduce((s, n) => s + mapNodeW(n), 0) + (list.length - 1) * HGAP : 0;

  // Ordering runs inside-out, in the frame every ring shares: each row
  // centred on 0, so a node's centre x is comparable across rings before
  // the overall width is known. A half's rows order by the mean centre x
  // of each node's neighbours in the ring inside it (groups whole, a node
  // with no neighbour there keeps the x it has in declaration order, ties
  // in declaration order). A rest block goes to the half holding the
  // majority of its dependent neighbours; a tie or no neighbour fills the
  // top half first, up to the balanced split.
  const centredX = (rows: MapNode[][]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const row of rows) {
      let x = -rowW(row) / 2;
      for (const n of row) { m.set(n.id, x + mapNodeW(n) / 2); x += mapNodeW(n) + HGAP; }
    }
    return m;
  };
  const orderBy = (list: MapNode[], inner: Map<string, number>): MapNode[] => {
    const own = centredX(chunk(list));
    return mapSortBlocks(list, (n) => {
      const xs = mapNeighbours(n.id, edges).filter((o) => inner.has(o)).map((o) => inner.get(o)!);
      return xs.length ? mapMean(xs) : own.get(n.id)!;
    });
  };
  const changed = chunk(ringOf("changed"));
  const changedX = centredX(changed);
  const deps = ringOf("dependent");
  const depHalf = Math.ceil(deps.length / 2);
  const depTopL = orderBy(deps.slice(0, depHalf), changedX);
  const depBotL = orderBy(deps.slice(depHalf), changedX);
  const depTop = chunk(depTopL);
  const depBot = chunk(depBotL);
  const depX = new Map([...centredX(depTop), ...centredX(depBot)]);
  const topIds = new Set(depTopL.map((n) => n.id));
  const rest = ringOf("rest");
  const restCap = Math.ceil(rest.length / 2);
  const restTopL: MapNode[] = [];
  const restBotL: MapNode[] = [];
  for (const block of mapBlocks(rest)) {
    let top = 0, bottom = 0;
    for (const n of block) {
      for (const o of mapNeighbours(n.id, edges)) {
        if (!depX.has(o)) continue;
        if (topIds.has(o)) top++; else bottom++;
      }
    }
    const goTop = top > bottom || (top === bottom && restTopL.length < restCap);
    (goTop ? restTopL : restBotL).push(...block);
  }
  const restTop = chunk(orderBy(restTopL, depX));
  const restBot = chunk(orderBy(restBotL, depX));
  const stackW = (rows: MapNode[][]) => Math.max(0, ...rows.map(rowW));

  // Widths inside-out: each zone wraps the widest row it holds.
  const cW = stackW(changed) + 2 * ZPAD;
  const dW = Math.max(cW, stackW(depTop), stackW(depBot)) + 2 * ZPAD;
  const rW = Math.max(dW, stackW(restTop), stackW(restBot)) + 2 * ZPAD;
  const w = rW + 2 * PAD;

  // Positions top-down: restTop / depTop / changed / depBot / restBot, each
  // row centered, each zone reserving room for its label. placeStack returns
  // the y just below what it placed.
  const nodes: LaidOutNode[] = [];
  const placeStack = (rows: MapNode[][], y: number): number => {
    for (const row of rows) {
      let x = (w - rowW(row)) / 2;
      for (const n of row) {
        nodes.push({ id: n.id, x: Math.round(x), y, w: mapNodeW(n), h: NODE_H });
        x += mapNodeW(n) + HGAP;
      }
      y += NODE_H + VGAP;
    }
    return rows.length ? y - VGAP : y;
  };
  const rTop = PAD;
  let y = rTop + LABEL_H;
  if (restTop.length) y = placeStack(restTop, y) + VGAP;
  const dTop = y;
  y += LABEL_H;
  if (depTop.length) y = placeStack(depTop, y) + VGAP;
  const cTop = y;
  y = placeStack(changed, cTop + LABEL_H) + ZPAD;
  const cBot = y;
  if (depBot.length) y = placeStack(depBot, y + VGAP);
  const dBot = y + ZPAD;
  y = dBot;
  if (restBot.length) y = placeStack(restBot, y + VGAP);
  const rBot = y + ZPAD;

  const zones: RingZone[] = [
    { ring: "rest", x: PAD, y: rTop, w: rW, h: rBot - rTop },
    { ring: "dependent", x: (w - dW) / 2, y: dTop, w: dW, h: dBot - dTop },
    { ring: "changed", x: (w - cW) / 2, y: cTop, w: cW, h: cBot - cTop },
  ];
  return { w, h: rBot + PAD, nodes, zones };
}

// mapUnvisitedIds: the dependent nodes still carrying a badge — unvisited
// dependents of a ringed map, in declaration order. Only dependents badge:
// changed is what you came to read, rest is context; level plays no part,
// badge state is derived from the full document and the visited set alone.
function mapUnvisitedIds(v: MapVisual, visited: ReadonlySet<string>): string[] {
  if (!isRinged(v)) return [];
  return v.nodes.filter((n) => n.ring === "dependent" && !visited.has(n.id)).map((n) => n.id);
}

// unvisitedCounter: the text pinned to the dependents zone label. Null when
// the map is not ringed or has no dependents; reads done at zero.
function unvisitedCounter(v: MapVisual, visited: ReadonlySet<string>): string | null {
  if (!isRinged(v)) return null;
  const deps = v.nodes.filter((n) => n.ring === "dependent").length;
  if (deps === 0) return null;
  const un = mapUnvisitedIds(v, visited).length;
  return un > 0 ? `${un} of ${deps} unvisited` : "all visited ✓";
}

// mapDrawnBoxes: the laid-out boxes drawn at a dial level. Layout is always
// computed from the full document, so a box never moves between levels — the
// dial only changes which boxes are drawn.
function mapDrawnBoxes(v: MapVisual, level: DialLevel): LaidOutNode[] {
  const drawn = new Set(v.nodes.filter((n) => visibleAt(level, n.level)).map((n) => n.id));
  return mapLayoutOf(v).nodes.filter((b) => drawn.has(b.id));
}

// mapDrawnEdgeIdx: indices into v.edges of the edges drawn at a dial level —
// the edge's own level, and both endpoints, must be visible.
function mapDrawnEdgeIdx(v: MapVisual, level: DialLevel): number[] {
  const drawn = new Set(v.nodes.filter((n) => visibleAt(level, n.level)).map((n) => n.id));
  const out: number[] = [];
  (v.edges ?? []).forEach((e, i) => {
    if (visibleAt(level, e.level) && drawn.has(e.from) && drawn.has(e.to)) out.push(i);
  });
  return out;
}

// --- zoom and pan: the pure model behind the view transform ---

// The picture is drawn inside one group carrying translate(tx ty) scale(k)
// in the root SVG's user units; k = 1 is fit, the picture as the viewBox
// shows it. The view is the user-space rect the root SVG currently shows —
// the viewBox plus whatever `meet` leaves around it on the unbound axis.
interface ZoomState { k: number; tx: number; ty: number; }
interface ZoomView { x: number; y: number; w: number; h: number; }
interface ZoomContent { w: number; h: number; }

const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const ZOOM_STEP = 1.5; // one press of + or −

// clampPan keeps the picture in view: at fit it sits where the viewBox puts
// it; zoomed, a picture larger than the view on an axis must cover the view
// there, a smaller one must stay inside it — so no drag can lose it.
function clampPan(s: ZoomState, view: ZoomView, content: ZoomContent): ZoomState {
  if (s.k <= ZOOM_MIN) return { k: ZOOM_MIN, tx: 0, ty: 0 };
  const axis = (t: number, size: number, v0: number, vlen: number): number => {
    const scaled = s.k * size;
    const lo = Math.min(v0, v0 + vlen - scaled);
    const hi = Math.max(v0, v0 + vlen - scaled);
    return Math.min(hi, Math.max(lo, t));
  };
  return {
    k: s.k,
    tx: axis(s.tx, content.w, view.x, view.w),
    ty: axis(s.ty, content.h, view.y, view.h),
  };
}

// zoomAt scales by `factor` about the user-space point (px, py) — the
// content point under that point stays under it — then clamps.
function zoomAt(s: ZoomState, factor: number, px: number, py: number, view: ZoomView, content: ZoomContent): ZoomState {
  const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s.k * factor));
  const r = k / s.k;
  return clampPan({ k, tx: px - (px - s.tx) * r, ty: py - (py - s.ty) * r }, view, content);
}

function panBy(s: ZoomState, dx: number, dy: number, view: ZoomView, content: ZoomContent): ZoomState {
  return clampPan({ k: s.k, tx: s.tx + dx, ty: s.ty + dy }, view, content);
}

// zoomLabel: the control's reading — a multiplier, one decimal at most.
function zoomLabel(k: number): string {
  return `${Math.round(k * 10) / 10}×`;
}

// --- rendering ---

function mapEdgeEnds(a: LaidOutNode, b: LaidOutNode): { x1: number; y1: number; x2: number; y2: number; horizontal: boolean } {
  if (b.x >= a.x + a.w) return { x1: a.x + a.w, y1: a.y + a.h / 2, x2: b.x - 7, y2: b.y + b.h / 2, horizontal: true };
  if (a.x >= b.x + b.w) return { x1: a.x, y1: a.y + a.h / 2, x2: b.x + b.w + 7, y2: b.y + b.h / 2, horizontal: true };
  if (b.y > a.y) return { x1: a.x + a.w / 2, y1: a.y + a.h, x2: b.x + b.w / 2, y2: b.y - 7, horizontal: false };
  return { x1: a.x + a.w / 2, y1: a.y, x2: b.x + b.w / 2, y2: b.y + b.h + 7, horizontal: false };
}

// mapEdgeSide: an edge that has a twin running the other way between the
// same two nodes bends to one side (-1 or 1, the earlier-declared one
// first) so the pair reads as two arrows instead of one line drawn twice,
// with the labels on opposite sides. A lone edge is straight (0).
function mapEdgeSide(edges: readonly { from: string; to: string }[], ei: number): -1 | 0 | 1 {
  const e = edges[ei];
  const twin = edges.findIndex((o, i) => i !== ei && o.from === e.to && o.to === e.from);
  if (twin < 0) return 0;
  return twin > ei ? -1 : 1;
}

// --- routing: edges bend around boxes that are not their endpoints ---

interface Pt { x: number; y: number; }
interface Cubic { p0: Pt; c1: Pt; c2: Pt; p3: Pt; }
// A routed edge is one or more cubic segments. A bow route is one segment
// (a zero bow is the straight edge drawn today); a grid route — taken when
// no bow clears — is a rounded polyline, one segment per straight run and
// per corner.
interface RoutedEdge { segs: Cubic[]; horizontal: boolean; side: -1 | 0 | 1; bow: number; }

const ROUTE_STEP = 32; // one bow step, in user units
const ROUTE_MAX = 5; // bow steps tried on a side
const ROUTE_PAD = 4; // the clearance every route keeps from a foreign box
const ROUTE_GRID = 8; // the grid router's cell
const ROUTE_CORNER = 12; // a grid route's corner radius

function cubicAt(c: Cubic, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return {
    x: a * c.p0.x + b * c.c1.x + d * c.c2.x + e * c.p3.x,
    y: a * c.p0.y + b * c.c1.y + d * c.c2.y + e * c.p3.y,
  };
}

function straightCubic(p: Pt, q: Pt): Cubic {
  return { p0: p, c1: { x: p.x + (q.x - p.x) / 3, y: p.y + (q.y - p.y) / 3 }, c2: { x: p.x + 2 * (q.x - p.x) / 3, y: p.y + 2 * (q.y - p.y) / 3 }, p3: q };
}

// mapRoutePoints: the route sampled — 23 interior points per segment plus
// the joints — for clearance checks and tests.
function mapRoutePoints(segs: readonly Cubic[]): Pt[] {
  const out: Pt[] = [];
  segs.forEach((c, i) => {
    for (let s = i === 0 ? 1 : 0; s < 24; s++) out.push(cubicAt(c, s / 24));
  });
  return out;
}

// mapRouteMid: the route's middle — the point halfway along its sampled
// length, with the direction there — where a label goes.
function mapRouteMid(segs: readonly Cubic[]): { p: Pt; dir: Pt } {
  const pts = mapRoutePoints(segs);
  const lens: number[] = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const half = lens[lens.length - 1] / 2;
  let i = 1;
  while (i < pts.length - 1 && lens[i] < half) i++;
  return { p: pts[i], dir: { x: pts[i].x - pts[i - 1].x, y: pts[i].y - pts[i - 1].y } };
}

function ptInBox(p: Pt, b: LaidOutNode, pad: number): boolean {
  return p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad;
}

// mapSegsClear: do the sampled segments stay out of every box but the
// endpoints' (inflated by ROUTE_PAD)?
function mapSegsClear(segs: readonly Cubic[], boxes: readonly LaidOutNode[], from: string, to: string, pad = ROUTE_PAD): boolean {
  for (const p of mapRoutePoints(segs)) {
    for (const b of boxes) {
      if (b.id === from || b.id === to) continue;
      if (ptInBox(p, b, pad)) return false;
    }
  }
  return true;
}

// mapEdgeCurve: the cubic between two boxes with a signed bow. The control
// points move out by the bow, the ends by half of it, capped so they stay
// on the box side they leave from; a zero bow is the straight curve.
function mapEdgeCurve(a: LaidOutNode, b: LaidOutNode, bow: number): { curve: Cubic; horizontal: boolean } {
  const { x1, y1, x2, y2, horizontal } = mapEdgeEnds(a, b);
  if (horizontal) {
    const cap = Math.min(a.h, b.h) / 2 - 10;
    const end = Math.max(-cap, Math.min(cap, bow / 2));
    const mx = (x1 + x2) / 2;
    return { horizontal, curve: { p0: { x: x1, y: y1 + end }, c1: { x: mx, y: y1 + bow }, c2: { x: mx, y: y2 + bow }, p3: { x: x2, y: y2 + end } } };
  }
  const cap = Math.min(a.w, b.w) / 2 - 10;
  const end = Math.max(-cap, Math.min(cap, bow / 2));
  const my = (y1 + y2) / 2;
  return { horizontal, curve: { p0: { x: x1 + end, y: y1 }, c1: { x: x1 + bow, y: my }, c2: { x: x2 + bow, y: my }, p3: { x: x2 + end, y: y2 } } };
}

// mapGridPath: the shortest path from `start` to `end` over a grid of
// ROUTE_GRID cells, every cell inside a foreign box (inflated so a move
// between free cells keeps ROUTE_PAD) blocked; diagonal moves never cut a
// blocked corner. The cell path is then thinned to the points that still
// see each other straight. Null when the grid holds no path. Deterministic:
// ties fall to the earlier-queued cell.
function mapGridPath(boxes: readonly LaidOutNode[], from: string, to: string, w: number, h: number, start: Pt, end: Pt): Pt[] | null {
  const G = ROUTE_GRID;
  const cols = Math.ceil(w / G) + 4, rows = Math.ceil(h / G) + 4; // two cells of margin each side
  const cx = (i: number) => (i - 1.5) * G, cy = (j: number) => (j - 1.5) * G;
  const cell = (p: Pt) => ({ i: Math.max(0, Math.min(cols - 1, Math.round(p.x / G + 1.5))), j: Math.max(0, Math.min(rows - 1, Math.round(p.y / G + 1.5))) });
  const foreign = boxes.filter((b) => b.id !== from && b.id !== to);
  const blocked = new Uint8Array(cols * rows);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const p = { x: cx(i), y: cy(j) };
    if (foreign.some((b) => ptInBox(p, b, ROUTE_PAD + G * 0.75))) blocked[i + j * cols] = 1;
  }
  const s = cell(start), e = cell(end);
  blocked[s.i + s.j * cols] = 0;
  blocked[e.i + e.j * cols] = 0;
  const dist = new Float64Array(cols * rows).fill(Infinity);
  const prev = new Int32Array(cols * rows).fill(-1);
  // a binary heap of [cost, order, idx]: cost first, then arrival order
  const heap: [number, number, number][] = [];
  const push = (it: [number, number, number]) => {
    heap.push(it);
    let k = heap.length - 1;
    while (k > 0) {
      const par = (k - 1) >> 1;
      if (heap[par][0] < heap[k][0] || (heap[par][0] === heap[k][0] && heap[par][1] < heap[k][1])) break;
      [heap[par], heap[k]] = [heap[k], heap[par]];
      k = par;
    }
  };
  const pop = (): [number, number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        const less = (a: number, b: number) => heap[a][0] < heap[b][0] || (heap[a][0] === heap[b][0] && heap[a][1] < heap[b][1]);
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  let order = 0;
  const si = s.i + s.j * cols, ei = e.i + e.j * cols;
  dist[si] = 0;
  push([0, order++, si]);
  const moves = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.length) {
    const [d, , idx] = pop();
    if (d > dist[idx]) continue;
    if (idx === ei) break;
    const i = idx % cols, j = (idx - i) / cols;
    for (const [di, dj] of moves) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const nidx = ni + nj * cols;
      if (blocked[nidx]) continue;
      if (di && dj && (blocked[i + nj * cols] || blocked[ni + j * cols])) continue;
      const nd = d + (di && dj ? Math.SQRT2 : 1);
      if (nd < dist[nidx]) { dist[nidx] = nd; prev[nidx] = idx; push([nd, order++, nidx]); }
    }
  }
  if (dist[ei] === Infinity) return null;
  const cells: Pt[] = [];
  for (let idx = ei; idx !== -1; idx = prev[idx]) cells.push({ x: cx(idx % cols), y: cy((idx - (idx % cols)) / cols) });
  cells.reverse();
  const pts = [start, ...cells.slice(1, -1), end];
  // thin: from each kept point, jump to the farthest later point it sees —
  // with room to spare, so the corners can still be rounded
  const kept: Pt[] = [pts[0]];
  let at = 0;
  while (at < pts.length - 1) {
    let far = at + 1;
    for (let k = pts.length - 1; k > at + 1; k--) {
      if (mapSegsClear([straightCubic(pts[at], pts[k])], boxes, from, to, ROUTE_PAD + 4)) { far = k; break; }
    }
    kept.push(pts[far]);
    at = far;
  }
  return kept;
}

// mapPolyCurves: a polyline as cubic segments, corners rounded with radius
// r (shrunk to fit short runs); r = 0 keeps the corners sharp.
function mapPolyCurves(pts: readonly Pt[], r: number): Cubic[] {
  if (pts.length < 3) return [straightCubic(pts[0], pts[pts.length - 1])];
  const segs: Cubic[] = [];
  let cur = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const din = { x: p.x - pts[i - 1].x, y: p.y - pts[i - 1].y };
    const dout = { x: pts[i + 1].x - p.x, y: pts[i + 1].y - p.y };
    const lin = Math.hypot(din.x, din.y), lout = Math.hypot(dout.x, dout.y);
    const rr = Math.min(r, lin / 2, lout / 2);
    if (rr <= 0) { segs.push(straightCubic(cur, p)); cur = p; continue; }
    const a = { x: p.x - din.x / lin * rr, y: p.y - din.y / lin * rr };
    const b = { x: p.x + dout.x / lout * rr, y: p.y + dout.y / lout * rr };
    if (a.x !== cur.x || a.y !== cur.y) segs.push(straightCubic(cur, a));
    // the quadratic arc a → b with control p, as a cubic
    segs.push({ p0: a, c1: { x: a.x + 2 / 3 * (p.x - a.x), y: a.y + 2 / 3 * (p.y - a.y) }, c2: { x: b.x + 2 / 3 * (p.x - b.x), y: b.y + 2 / 3 * (p.y - b.y) }, p3: b });
    cur = b;
  }
  segs.push(straightCubic(cur, pts[pts.length - 1]));
  return segs;
}

// mapRouteEdges: one route per edge. Straight first, then bows of growing
// size on alternating sides, the first that clears every foreign box wins;
// a twin pair tries its own side only, so the two stay apart. When no bow
// clears, the grid router finds a path — rounded corners if they still
// clear, sharp otherwise — and only a document with no path at all keeps
// the widest bow on the preferred side rather than a straight line
// through a box. Deterministic.
function mapRouteEdges(l: MapLayout, edges: readonly MapEdge[]): RoutedEdge[] {
  const byId = new Map(l.nodes.map((n) => [n.id, n]));
  return edges.map((e, ei) => {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) return { segs: [straightCubic({ x: 0, y: 0 }, { x: 0, y: 0 })], horizontal: true, side: 0, bow: 0 };
    const twin = mapEdgeSide(edges, ei);
    const candidates: number[] = [];
    if (twin === 0) {
      candidates.push(0);
      for (let n = 1; n <= ROUTE_MAX; n++) candidates.push(-n * ROUTE_STEP, n * ROUTE_STEP);
    } else {
      for (let n = 1; n <= ROUTE_MAX; n++) candidates.push(twin * n * ROUTE_STEP);
    }
    for (const bow of candidates) {
      const { curve, horizontal } = mapEdgeCurve(a, b, bow);
      if (mapSegsClear([curve], l.nodes, e.from, e.to)) {
        return { segs: [curve], horizontal, side: Math.sign(bow) as -1 | 0 | 1, bow };
      }
    }
    const { curve, horizontal } = mapEdgeCurve(a, b, 0);
    const path = mapGridPath(l.nodes, e.from, e.to, l.w, l.h, curve.p0, curve.p3);
    if (path) {
      const rounded = mapPolyCurves(path, ROUTE_CORNER);
      const segs = mapSegsClear(rounded, l.nodes, e.from, e.to) ? rounded : mapPolyCurves(path, 0);
      return { segs, horizontal, side: 0, bow: 0 };
    }
    const last = candidates[candidates.length - 1];
    const widest = mapEdgeCurve(a, b, last);
    return { segs: [widest.curve], horizontal: widest.horizontal, side: Math.sign(last) as -1 | 0 | 1, bow: last };
  });
}

// --- labels: an edge label is drawn only where it clears everything ---

interface MapLabel { x: number; y: number; anchor: "middle" | "start" | "end"; text: string; box: { x: number; y: number; w: number; h: number }; }

const LABEL_CHAR = 6.5; // a label character's width, as the fit check assumed
const LABEL_H = 12;

// placeMapLabels: one placement per edge, null when the edge has no label,
// is not drawn, or its label box at the route's middle would overlap a node
// or a label placed before it (edge order). A label along a mostly
// horizontal run sits above it (below for a route bowed downwards); along a
// mostly vertical run it sits beside it, on the bow's side. `drawn` is the
// set of drawn edge indices; null means every edge.
function placeMapLabels(routes: readonly RoutedEdge[], edges: readonly MapEdge[], boxes: readonly LaidOutNode[], drawn: ReadonlySet<number> | null): (MapLabel | null)[] {
  const placed: MapLabel[] = [];
  const apart = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  return edges.map((e, i) => {
    if (!e.label || (drawn && !drawn.has(i))) return null;
    const r = routes[i];
    const { p, dir } = mapRouteMid(r.segs);
    const w = e.label.length * LABEL_CHAR;
    let lab: MapLabel;
    if (Math.abs(dir.x) >= Math.abs(dir.y)) {
      const y = p.y + (r.side > 0 ? 14 : -7);
      lab = { x: p.x, y, anchor: "middle", text: e.label, box: { x: p.x - w / 2, y: y - 10, w, h: LABEL_H } };
    } else {
      const left = r.side < 0;
      const x = p.x + (left ? -8 : 8);
      lab = { x, y: p.y + 3.5, anchor: left ? "end" : "start", text: e.label, box: { x: left ? x - w : x, y: p.y - 6, w, h: LABEL_H } };
    }
    if (boxes.some((b) => !apart(lab.box, b)) || placed.some((o) => !apart(lab.box, o.box))) return null;
    placed.push(lab);
    return lab;
  });
}

// mapBounds: the picture's box — the layout plus whatever routing and
// labels put outside it, with a small margin — which the viewBox shows.
function mapBounds(l: MapLayout, routes: readonly RoutedEdge[], labels: readonly (MapLabel | null)[]): { x: number; y: number; w: number; h: number } {
  const M = 6;
  let x0 = 0, y0 = 0, x1 = l.w, y1 = l.h;
  for (const r of routes) {
    for (const p of mapRoutePoints(r.segs)) {
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
  }
  for (const lab of labels) {
    if (!lab) continue;
    x0 = Math.min(x0, lab.box.x); y0 = Math.min(y0, lab.box.y);
    x1 = Math.max(x1, lab.box.x + lab.box.w); y1 = Math.max(y1, lab.box.y + lab.box.h);
  }
  return { x: x0 - M, y: y0 - M, w: x1 - x0 + 2 * M, h: y1 - y0 + 2 * M };
}

let mapIdSeq = 0;

// renderMapVisual: the body is a wrapper holding the SVG and the zoom
// controls. The SVG's viewBox is the picture's bounds and `meet` keeps the
// fit picture centred; everything drawn sits in one `g.view` carrying the
// zoom transform, so a zoom or a pan moves nothing in the layout. The
// controls are HTML, so they stay pixel-sized at any zoom.
function renderMapVisual(v: MapVisual, ctx: RenderCtx): Element {
  const level = ctx.level ?? "standard";
  const l = mapLayoutOf(v); // full document: positions never depend on the dial
  const drawnNodes = new Set(mapDrawnBoxes(v, level).map((b) => b.id));
  const drawnEdges = new Set(mapDrawnEdgeIdx(v, level));
  // Routed clear of every box, labelled only where the label clears
  // everything — the tooltip always carries the label.
  const routes = mapRouteEdges(l, v.edges ?? []);
  const labels = placeMapLabels(routes, v.edges ?? [], l.nodes, drawnEdges);
  const bounds = mapBounds(l, routes, labels);
  const uid = `map${++mapIdSeq}`;
  const svg = svgEl("svg", {
    viewBox: `0 0 ${bounds.w} ${bounds.h}`, class: "vis-map",
    preserveAspectRatio: "xMidYMid meet", role: "img",
  });

  const defs = svgEl("defs");
  for (const [name, cls] of [["arr", "arr"], ["arrhl", "arr hl"]] as const) {
    const m = svgEl("marker", {
      id: `${uid}-${name}`, viewBox: "0 0 10 10", refX: 9, refY: 5,
      markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse",
    });
    m.appendChild(svgEl("path", { d: "M 0 0 L 10 5 L 0 10 z", class: cls }));
    defs.appendChild(m);
  }
  svg.appendChild(defs);

  // the zoom group, and inside it the picture moved so its bounds start at 0
  const view = svgEl("g", { class: "view" });
  const pic = svgEl("g", { transform: `translate(${-bounds.x} ${-bounds.y})` });
  view.appendChild(pic);
  svg.appendChild(view);

  // Ring zones: labelled rounded rects behind everything, outermost first.
  // The dependents label carries the unvisited counter, updated in place.
  const visited = ctx.visited ?? new Set<string>();
  const unvisited = new Set(mapUnvisitedIds(v, visited));
  let counterEl: SVGTextElement | null = null;
  if (l.zones) {
    const zonesG = svgEl("g", { class: "zones" });
    for (const z of l.zones) {
      const g = svgEl("g", { class: `zone ${z.ring}` });
      g.appendChild(svgEl("rect", { x: z.x, y: z.y, width: z.w, height: z.h, rx: 12 }));
      const label = z.ring === "dependent" ? "dependents" : z.ring;
      const labelEl = svgEl("text", { x: z.x + 12, y: z.y + 17, class: "zlabel" }, label);
      g.appendChild(labelEl);
      if (z.ring === "dependent") {
        const count = unvisitedCounter(v, visited);
        if (count) {
          counterEl = svgEl("text", {
            x: z.x + z.w - 12, y: z.y + 17, "text-anchor": "end",
            class: "zcount" + (unvisited.size === 0 ? " done" : ""),
          }, count);
          g.appendChild(counterEl);
        }
      }
      zonesG.appendChild(g);
    }
    pic.appendChild(zonesG);
  }

  const edgesG = svgEl("g");
  (v.edges ?? []).forEach((e, ei) => {
    if (!drawnEdges.has(ei)) return;
    const r = routes[ei];
    const d = `M ${r.segs[0].p0.x} ${r.segs[0].p0.y} ` + r.segs.map((c) => `C ${c.c1.x} ${c.c1.y}, ${c.c2.x} ${c.c2.y}, ${c.p3.x} ${c.p3.y}`).join(" ");
    const g = svgEl("g", { class: `edge ${e.style ?? "flow"}`, "data-from": e.from, "data-to": e.to });
    g.appendChild(svgEl("path", { d, "marker-end": `url(#${uid}-arr)` }));
    g.appendChild(svgEl("title", {}, e.label ?? ""));
    const lab = labels[ei];
    if (lab) g.appendChild(svgEl("text", { x: lab.x, y: lab.y, "text-anchor": lab.anchor, class: "elabel" }, lab.text));
    edgesG.appendChild(g);
  });
  pic.appendChild(edgesG);

  const byId = new Map(l.nodes.map((n) => [n.id, n]));
  const nodesG = svgEl("g");
  for (const n of v.nodes) {
    if (!drawnNodes.has(n.id)) continue;
    const b = byId.get(n.id);
    if (!b) continue;
    const dep = l.zones !== undefined && n.ring === "dependent";
    const g = svgEl("g", {
      class: "node" + (n.focus ? " focus" : "") + (dep ? " dep" : "") + (dep && unvisited.has(n.id) ? " unvisited" : ""),
      "data-anchor": n.id,
      transform: `translate(${b.x} ${b.y})`,
    });
    g.appendChild(svgEl("title", {}, n.detail ? `${n.label} — ${n.detail}` : n.label));
    g.appendChild(svgEl("rect", { width: b.w, height: b.h, rx: 10 }));
    g.appendChild(svgEl("text", { x: 12, y: b.h / 2 + 4.5 }, n.label));
    if (dep) {
      // the unvisited badge: shown by CSS only while the node is .unvisited
      const badge = svgEl("g", { class: "badge" });
      badge.appendChild(svgEl("title", {}, "not looked at yet"));
      badge.appendChild(svgEl("circle", { cx: b.w - 1, cy: 1, r: 5.5 }));
      g.appendChild(badge);
    }
    const chip = codeChip(ctx, n.id, b.w - 34, b.h / 2);
    if (chip) g.appendChild(chip);
    nodesG.appendChild(g);
  }
  pic.appendChild(nodesG);

  // The body: the SVG and, bottom-right, the − n× + controls.
  const wrap = document.createElement("div");
  wrap.className = "vis-map-body";
  // the picture's proportions: a phone sizes the slot to them instead of
  // floating a wide map in a tall box
  wrap.style.setProperty("--ar", `${bounds.w} / ${bounds.h}`);
  // in a slot the body fills it; where nothing sizes it (a compare pane)
  // the picture's own aspect gives it its height, as the bare SVG did
  wrap.style.aspectRatio = `${bounds.w} / ${bounds.h}`;
  wrap.appendChild(svg);
  const ctrl = document.createElement("div");
  ctrl.className = "map-zoom";
  const mkBtn = (cls: string, text: string, title: string, glyph?: Parameters<typeof icon>[0]): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    if (glyph) {
      b.innerHTML = icon(glyph, 15);
      b.ariaLabel = title;
    } else b.textContent = text;
    b.title = title;
    ctrl.appendChild(b);
    return b;
  };
  const zout = mkBtn("zout", "−", "zoom out (−)", "minus");
  const zfit = mkBtn("zfit", zoomLabel(1), "fit (0)");
  const zin = mkBtn("zin", "+", "zoom in (+)", "plus");
  wrap.appendChild(ctrl);

  // Zoom and pan: the pure model, applied as the view group's transform.
  const content: ZoomContent = { w: bounds.w, h: bounds.h };
  let z: ZoomState = { k: 1, tx: 0, ty: 0 };
  // the user-space rect the SVG shows: the viewBox plus what `meet` leaves
  // around it on the unbound axis
  const viewRect = (): ZoomView => {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return { x: 0, y: 0, w: bounds.w, h: bounds.h };
    const scale = Math.min(r.width / bounds.w, r.height / bounds.h);
    const vw = r.width / scale, vh = r.height / scale;
    return { x: (bounds.w - vw) / 2, y: (bounds.h - vh) / 2, w: vw, h: vh };
  };
  const toUser = (clientX: number, clientY: number): Pt => {
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const apply = (): void => {
    view.setAttribute("transform", `translate(${z.tx} ${z.ty}) scale(${z.k})`);
    zfit.textContent = zoomLabel(z.k);
    wrap.classList.toggle("zoomed", z.k > 1);
    zout.disabled = z.k <= ZOOM_MIN;
    zin.disabled = z.k >= ZOOM_MAX;
  };
  const zoomCentre = (factor: number): void => {
    const vr = viewRect();
    z = zoomAt(z, factor, vr.x + vr.w / 2, vr.y + vr.h / 2, vr, content);
    apply();
  };
  const fit = (): void => { z = { k: 1, tx: 0, ty: 0 }; apply(); };
  zin.addEventListener("click", (e) => { e.stopPropagation(); zoomCentre(ZOOM_STEP); });
  zout.addEventListener("click", (e) => { e.stopPropagation(); zoomCentre(1 / ZOOM_STEP); });
  zfit.addEventListener("click", (e) => { e.stopPropagation(); fit(); });
  // the keys, relayed by the shell to the active card's body
  wrap.addEventListener("zoomvisual", (e) => {
    const delta = (e as CustomEvent<{ delta: number }>).detail.delta;
    if (delta === 0) fit();
    else zoomCentre(delta > 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
  });
  // pinch (ctrl+wheel) and ⌘+wheel zoom about the cursor; a plain wheel
  // is the strip's swipe and passes untouched
  wrap.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const p = toUser(e.clientX, e.clientY);
    z = zoomAt(z, Math.exp(-e.deltaY * 0.01), p.x, p.y, viewRect(), content);
    apply();
  }, { passive: false });
  // a pointer drag pans; past the threshold the sequence is a drag, and
  // the click it ends with is swallowed before the host can select
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  let dragged = false;
  wrap.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || (e.target as Element).closest("button")) return;
    dragged = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  wrap.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      wrap.setPointerCapture(e.pointerId);
      wrap.classList.add("dragging");
    }
    const m = svg.getScreenCTM();
    const scale = m ? m.a : 1; // client px per user unit
    z = panBy(z, dx / scale, dy / scale, viewRect(), content);
    apply();
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const endDrag = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    dragged = drag.moved;
    drag = null;
    wrap.classList.remove("dragging");
  };
  wrap.addEventListener("pointerup", endDrag);
  wrap.addEventListener("pointercancel", endDrag);
  wrap.addEventListener("click", (e) => {
    if (!dragged) return;
    dragged = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  apply();

  // Re-badge in place on visits: class toggles and the counter text — the
  // layout, and so every box position, stays exactly as rendered.
  wrap.addEventListener("visitedchange", (e) => {
    const vis = (e as CustomEvent<{ visited: ReadonlySet<string> }>).detail.visited;
    const un = new Set(mapUnvisitedIds(v, vis));
    svg.querySelectorAll<SVGGElement>(".node.dep").forEach((g) => {
      const id = g.getAttribute("data-anchor");
      g.classList.toggle("unvisited", id !== null && un.has(id));
    });
    if (counterEl) {
      counterEl.textContent = unvisitedCounter(v, vis);
      counterEl.classList.toggle("done", un.size === 0);
    }
  });

  // Neighbourhood highlight: the host dims non-selected nodes; edges are
  // ours (they are not addressable anchors).
  wrap.addEventListener("anchorselection", (e) => {
    const id = (e as CustomEvent<{ id: string | null }>).detail.id;
    svg.querySelectorAll<SVGGElement>(".edge").forEach((g) => {
      const incident = id !== null && (g.dataset.from === id || g.dataset.to === id);
      g.classList.toggle("hl", incident);
      g.classList.toggle("dim", id !== null && !incident);
      g.querySelector("path")?.setAttribute("marker-end", `url(#${uid}-${incident ? "arrhl" : "arr"})`);
    });
  });

  return wrap;
}

visualRenderers.map = renderMapVisual;
