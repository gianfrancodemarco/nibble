// Map layout: pure geometry computed from the declarative document.

function mapFixture(): MapVisual {
  // 12 nodes — the protocol budget — across tiers, with a group and a focus.
  const nodes: MapNode[] = [
    { id: "cdn", label: "cdn", tier: "edge" },
    { id: "lb", label: "load balancer", tier: "edge" },
    { id: "api", label: "checkout-api", tier: "service", focus: true },
    { id: "auth", label: "auth", tier: "service", group: "platform" },
    { id: "rate", label: "rate limiter", tier: "service" },
    { id: "flags", label: "feature flags", tier: "service", group: "platform" },
    { id: "worker", label: "worker" },
    { id: "cache", label: "price cache", tier: "data" },
    { id: "db", label: "postgres", tier: "data" },
    { id: "queue", label: "queue", tier: "data" },
    { id: "blob", label: "blob store", tier: "data" },
    { id: "metrics", label: "metrics", tier: "data" },
  ];
  return {
    kind: "map",
    title: "twelve nodes",
    nodes: nodes as MapVisual["nodes"],
    edges: [
      { from: "cdn", to: "lb" },
      { from: "lb", to: "api", style: "flow" },
      { from: "api", to: "cache", style: "miss" },
      { from: "cache", to: "db" },
      { from: "api", to: "queue", style: "weak" },
    ],
  };
}

function box(l: MapLayout, id: string): LaidOutNode {
  const b = l.nodes.find((n) => n.id === id);
  if (!b) throw new Error(`no laid out node ${id}`);
  return b;
}

t("map tiers become columns, untiered nodes sit in the middle", () => {
  const l = layoutMap(mapFixture());
  ok(box(l, "cdn").x < box(l, "api").x, "edge left of service");
  ok(box(l, "api").x < box(l, "db").x, "service left of data");
  eq(box(l, "worker").x, box(l, "api").x, "untiered shares the service column");
});

t("map layout is deterministic", () => {
  const a = layoutMap(mapFixture());
  const b = layoutMap(mapFixture());
  eq(a, b);
});

t("map group members are vertically adjacent", () => {
  const l = layoutMap(mapFixture());
  const col = l.nodes
    .filter((n) => n.x === box(l, "auth").x)
    .sort((p, q) => p.y - q.y)
    .map((n) => n.id);
  const i = col.indexOf("auth");
  const j = col.indexOf("flags");
  eq(Math.abs(i - j), 1, `platform group split up in column ${col.join(",")}`);
});

t("map nodes never overlap at the 12-node budget", () => {
  const l = layoutMap(mapFixture());
  for (const a of l.nodes) {
    for (const b of l.nodes) {
      if (a.id === b.id) continue;
      const apart =
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      ok(apart, `${a.id} overlaps ${b.id}`);
    }
  }
});

// --- blast-radius ring layout ---

function ringFixture(): MapVisual {
  // 12 nodes — the budget — across all three rings, dependents grouped,
  // one standard-only dependent, edges crossing rings.
  const nodes: MapNode[] = [
    { id: "pool", label: "db/pool.ts", ring: "changed", focus: true },
    { id: "dbcfg", label: "database.yaml", ring: "changed" },
    { id: "orders", label: "orders-api", ring: "dependent", group: "callers" },
    { id: "billing", label: "billing worker", ring: "dependent", group: "callers" },
    { id: "retry", label: "retry helper", ring: "dependent", group: "callers", level: "standard" },
    { id: "pooltest", label: "pool.test.ts", ring: "dependent", group: "tests" },
    { id: "e2e", label: "checkout e2e", ring: "dependent", group: "tests" },
    { id: "chart", label: "helm chart", ring: "dependent", group: "configs" },
    { id: "auth", label: "auth-api", ring: "rest" },
    { id: "search", label: "search", ring: "rest" },
    { id: "docs", label: "runbook", ring: "rest" },
    { id: "metrics", label: "metrics", ring: "rest" },
  ];
  return {
    kind: "map",
    title: "blast radius",
    nodes: nodes as MapVisual["nodes"],
    edges: [
      { from: "orders", to: "pool", label: "getPool" },
      { from: "billing", to: "pool" },
      { from: "retry", to: "pool", level: "standard" },
      { from: "pooltest", to: "pool", style: "weak" },
      { from: "chart", to: "dbcfg", style: "weak" },
      { from: "pool", to: "dbcfg" },
      { from: "auth", to: "docs", style: "weak" },
    ],
  };
}

function zone(l: MapLayout, ring: string): RingZone {
  const z = l.zones?.find((x) => x.ring === ring);
  if (!z) throw new Error(`no ${ring} zone`);
  return z;
}

function inside(b: LaidOutNode, z: RingZone): boolean {
  return b.x >= z.x && b.y >= z.y && b.x + b.w <= z.x + z.w && b.y + b.h <= z.y + z.h;
}

function outside(b: LaidOutNode, z: RingZone): boolean {
  return b.x + b.w <= z.x || z.x + z.w <= b.x || b.y + b.h <= z.y || z.y + z.h <= b.y;
}

t("isRinged detects fully ringed maps only", () => {
  ok(isRinged(ringFixture()), "fully ringed");
  ok(!isRinged(mapFixture()), "unringed");
});

t("unringed maps still route to the tiered layout", () => {
  eq(mapLayoutOf(mapFixture()), layoutMap(mapFixture()), "same layout");
  ok(!mapLayoutOf(mapFixture()).zones, "no zones on a tiered map");
});

t("ring layout nests three named zones inside-out", () => {
  const l = layoutRingMap(ringFixture());
  eq(l.zones?.map((z) => z.ring).sort(), ["changed", "dependent", "rest"], "all three zones");
  const c = zone(l, "changed");
  const d = zone(l, "dependent");
  const r = zone(l, "rest");
  ok(c.x > d.x && c.y > d.y && c.x + c.w < d.x + d.w && c.y + c.h < d.y + d.h, "changed inside dependent");
  ok(d.x > r.x && d.y > r.y && d.x + d.w < r.x + r.w && d.y + d.h < r.y + r.h, "dependent inside rest");
});

t("every node sits in its ring's band", () => {
  const v = ringFixture();
  const l = layoutRingMap(v);
  const c = zone(l, "changed");
  const d = zone(l, "dependent");
  const r = zone(l, "rest");
  for (const n of v.nodes) {
    const b = box(l, n.id);
    if (n.ring === "changed") {
      ok(inside(b, c), `${n.id} in the changed zone`);
    } else if (n.ring === "dependent") {
      ok(inside(b, d) && outside(b, c), `${n.id} in the dependent band`);
    } else {
      ok(inside(b, r) && outside(b, d), `${n.id} in the rest band`);
    }
  }
});

t("ring layout keeps declaration order within a band when nothing pulls a node", () => {
  const v = ringFixture();
  const l = layoutRingMap(v);
  const declared = (ring: string) => v.nodes.filter((n) => n.ring === ring).map((n) => n.id);
  const reading = (ids: string[]) =>
    ids
      .map((id) => ({ id, b: box(l, id) }))
      .sort((p, q) => p.b.y - q.b.y || p.b.x - q.b.x)
      .map((p) => p.id);
  for (const ring of ["changed", "dependent", "rest"]) {
    eq(reading(declared(ring)), declared(ring), `${ring} reading order`);
  }
});

t("ring layout nodes never overlap at the 12-node budget", () => {
  const l = layoutRingMap(ringFixture());
  for (const a of l.nodes) {
    for (const b of l.nodes) {
      if (a.id === b.id) continue;
      const apart =
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      ok(apart, `${a.id} overlaps ${b.id}`);
    }
  }
});

t("ring layout is deterministic", () => {
  eq(layoutRingMap(ringFixture()), layoutRingMap(ringFixture()));
});

t("a crowded band wraps into rows instead of growing sideways", () => {
  // five changed nodes: more than one row's worth
  const nodes: MapNode[] = [
    { id: "c1", label: "alpha", ring: "changed" },
    { id: "c2", label: "beta", ring: "changed" },
    { id: "c3", label: "gamma", ring: "changed" },
    { id: "c4", label: "delta", ring: "changed" },
    { id: "c5", label: "epsilon", ring: "changed" },
    { id: "d1", label: "caller", ring: "dependent" },
    { id: "r1", label: "other", ring: "rest" },
  ];
  const v: MapVisual = { kind: "map", title: "wide", nodes: nodes as MapVisual["nodes"] };
  const l = layoutRingMap(v);
  const c = zone(l, "changed");
  const ys = new Set(["c1", "c2", "c3", "c4", "c5"].map((id) => box(l, id).y));
  ok(ys.size > 1, "changed band uses more than one row");
  for (const id of ["c1", "c2", "c3", "c4", "c5"]) {
    ok(inside(box(l, id), c), `${id} stays inside the changed zone`);
  }
  // reading order still follows declaration order
  const reading = ["c1", "c2", "c3", "c4", "c5"]
    .map((id) => ({ id, b: box(l, id) }))
    .sort((p, q) => p.b.y - q.b.y || p.b.x - q.b.x)
    .map((p) => p.id);
  eq(reading, ["c1", "c2", "c3", "c4", "c5"], "declaration order across wrapped rows");
  ok(l.w < 900, `canvas stays narrow enough to read (got ${l.w})`);
});

t("badges mark exactly the unvisited dependents", () => {
  const v = ringFixture();
  const deps = ["orders", "billing", "retry", "pooltest", "e2e", "chart"];
  eq(mapUnvisitedIds(v, new Set()), deps, "all dependents start unvisited");
  eq(
    mapUnvisitedIds(v, new Set(["orders", "pooltest"])),
    ["billing", "retry", "e2e", "chart"],
    "visited dependents lose the badge",
  );
  eq(
    mapUnvisitedIds(v, new Set(["pool", "auth", "docs"])),
    deps,
    "changed and rest ids never badge, visited or not",
  );
  eq(mapUnvisitedIds(mapFixture(), new Set()), [], "unringed maps badge nothing");
});

t("the unvisited count follows visits and reads done at zero", () => {
  const v = ringFixture();
  eq(unvisitedCounter(v, new Set()), "6 of 6 unvisited", "fresh");
  eq(unvisitedCounter(v, new Set(["orders", "billing", "retry"])), "3 of 6 unvisited", "half-way");
  eq(
    unvisitedCounter(v, new Set(["orders", "billing", "retry", "pooltest", "e2e", "chart"])),
    "all visited ✓",
    "done",
  );
  eq(unvisitedCounter(mapFixture(), new Set()), null, "no counter on an unringed map");
});

t("visiting re-badges in place: boxes never move", () => {
  const v = ringFixture();
  const before = layoutRingMap(v).nodes;
  // badge state is derived from the visited set alone; layout takes no part
  mapUnvisitedIds(v, new Set(["orders"]));
  eq(layoutRingMap(v).nodes, before, "layout unchanged by visits");
});

t("badge state is level-independent: a fresh render at any dial level badges the same ids", () => {
  const v = ringFixture();
  const visited = new Set(["billing"]);
  const unvisited = mapUnvisitedIds(v, visited);
  ok(unvisited.includes("retry"), "the standard-only dependent still counts");
  ok(!unvisited.includes("billing"), "visited stays visited across levels");
  // layout (hence badge anchoring) is computed from the full document at
  // every level, so the drawn subset never changes badge decisions
  const std = mapDrawnBoxes(v, "standard").map((b) => b.id);
  for (const id of unvisited) ok(std.includes(id), `${id} anchored at standard`);
});

t("the dial hides ringed nodes without moving the rest", () => {
  const v = ringFixture();
  const std = mapDrawnBoxes(v, "standard");
  const ovw = mapDrawnBoxes(v, "overview");
  ok(!ovw.some((b) => b.id === "retry"), "overview hides the standard-only dependent");
  for (const b of ovw) {
    eq(b, std.find((n) => n.id === b.id), `box ${b.id} moved between levels`);
  }
});

t("opposite edges between the same two nodes bend apart; a lone edge stays straight", () => {
  const edges = [
    { from: "api", to: "cache" },
    { from: "cache", to: "api" },
    { from: "api", to: "db" },
  ];
  eq(mapEdgeSide(edges, 0), -1, "the first of a pair bends one way");
  eq(mapEdgeSide(edges, 1), 1, "its twin bends the other way");
  eq(mapEdgeSide(edges, 2), 0, "a lone edge is straight");
});

// --- zoom and pan: the pure model behind the map's view transform ---

const ZV = { x: 0, y: 0, w: 600, h: 400 }; // a view exactly the content's size
const ZC = { w: 600, h: 400 };

t("zoom is bounded to 1× … 4×", () => {
  const fit: ZoomState = { k: 1, tx: 0, ty: 0 };
  eq(zoomAt(fit, 0.5, 300, 200, ZV, ZC).k, 1, "cannot zoom out at fit");
  let s = fit;
  for (let i = 0; i < 20; i++) s = zoomAt(s, 1.5, 300, 200, ZV, ZC);
  eq(s.k, 4, "stops at 4×");
});

t("at 1× the pan is locked to the origin", () => {
  eq(clampPan({ k: 1, tx: 40, ty: -30 }, ZV, ZC), { k: 1, tx: 0, ty: 0 });
  eq(panBy({ k: 1, tx: 0, ty: 0 }, 60, 0, ZV, ZC), { k: 1, tx: 0, ty: 0 }, "a drag at fit moves nothing");
});

t("zooming about a point keeps that point under the cursor", () => {
  const s0: ZoomState = { k: 1, tx: 0, ty: 0 };
  const q = { x: 450, y: 100 }; // cursor, in the root's user space
  const s1 = zoomAt(s0, 2, q.x, q.y, ZV, ZC);
  eq(s1.k, 2);
  // the content point under the cursor: (q − t) / k
  eq((q.x - s1.tx) / s1.k, (q.x - s0.tx) / s0.k, "x stays");
  eq((q.y - s1.ty) / s1.k, (q.y - s0.ty) / s0.k, "y stays");
  const s2 = zoomAt(s1, 1.25, 100, 300, ZV, ZC);
  eq((100 - s2.tx) / s2.k, (100 - s1.tx) / s1.k, "x stays on the second zoom");
});

t("pan is clamped so the picture never leaves the view", () => {
  const s: ZoomState = { k: 2, tx: 0, ty: 0 }; // content 1200×800 in a 600×400 view
  const left = panBy(s, 5000, 0, ZV, ZC);
  eq(left.tx, 0, "left edge stops at the view's left edge");
  const right = panBy(s, -5000, 0, ZV, ZC);
  eq(right.tx, -600, "right edge stops at the view's right edge");
  eq(panBy(s, 0, -5000, ZV, ZC).ty, -400, "bottom edge stops at the view's bottom edge");
  eq(panBy(s, -100, -50, ZV, ZC), { k: 2, tx: -100, ty: -50 }, "an in-bounds pan is applied as is");
});

t("a picture smaller than the view on an axis stays inside it", () => {
  // a wide view: the content is width-bound, with room above and below
  const view = { x: 0, y: -200, w: 600, h: 800 };
  const s: ZoomState = { k: 1.5, tx: 0, ty: 0 }; // content 900×600 inside 600×800
  eq(panBy(s, 0, 5000, view, ZC).ty, 0, "dragged down, the bottom stops at the view's bottom");
  eq(panBy(s, 0, -5000, view, ZC).ty, -200, "dragged up, the top stops at the view's top");
});

t("zoomLabel reads as a multiplier with at most one decimal", () => {
  eq(zoomLabel(1), "1×");
  eq(zoomLabel(1.5), "1.5×");
  eq(zoomLabel(2.25), "2.3×");
  eq(zoomLabel(4), "4×");
});

// --- row ordering: tiered columns follow their neighbours ---

function tiered(nodes: MapNode[], edges: MapEdge[]): MapVisual {
  return { kind: "map", title: "t", nodes: nodes as MapVisual["nodes"], edges };
}

t("a tiered node sits level with its only neighbour", () => {
  // declared the wrong way round: worker first, api last
  const v = tiered([
    { id: "cdn", label: "cdn", tier: "edge" },
    { id: "lb", label: "lb", tier: "edge" },
    { id: "worker", label: "worker", tier: "service" },
    { id: "auth", label: "auth", tier: "service" },
    { id: "api", label: "api", tier: "service" },
  ], [{ from: "lb", to: "worker" }, { from: "cdn", to: "api" }]);
  const l = layoutMap(v);
  ok(box(l, "api").y < box(l, "worker").y, "api beside cdn (top), worker beside lb (bottom)");
  const sign = (a: number) => Math.sign(a);
  eq(sign(box(l, "cdn").y - box(l, "lb").y), sign(box(l, "api").y - box(l, "worker").y), "no crossing between the columns");
});

t("tiered group members stay contiguous when neighbours pull them apart", () => {
  const v = tiered([
    { id: "top", label: "top", tier: "edge" },
    { id: "bottom", label: "bottom", tier: "edge" },
    { id: "g1", label: "g1", tier: "service", group: "G" },
    { id: "mid", label: "mid", tier: "service" },
    { id: "g2", label: "g2", tier: "service", group: "G" },
  ], [{ from: "top", to: "g2" }, { from: "bottom", to: "g1" }]);
  const l = layoutMap(v);
  const col = l.nodes.filter((n) => n.x === box(l, "g1").x).sort((p, q) => p.y - q.y).map((n) => n.id);
  eq(Math.abs(col.indexOf("g1") - col.indexOf("g2")), 1, `group split in ${col.join(",")}`);
});

t("tiered ordering breaks ties by declaration order", () => {
  const v = tiered([
    { id: "a", label: "a", tier: "edge" },
    { id: "z", label: "z", tier: "service" },
    { id: "y", label: "y", tier: "service" },
    { id: "x", label: "x", tier: "service" },
  ], [{ from: "a", to: "z" }, { from: "a", to: "y" }, { from: "a", to: "x" }]);
  const l = layoutMap(v);
  const col = l.nodes.filter((n) => n.x === box(l, "z").x).sort((p, q) => p.y - q.y).map((n) => n.id);
  eq(col, ["z", "y", "x"]);
});

t("tiered ordering is deterministic on the crowded fixture", () => {
  eq(layoutMap(crowdedTieredFixture), layoutMap(crowdedTieredFixture));
  // and every node still has its column: edges left, data right
  const l = layoutMap(crowdedTieredFixture);
  ok(box(l, "cdn").x < box(l, "api").x && box(l, "api").x < box(l, "db").x, "tiers stay columns");
});

// --- row ordering: ring halves and rows follow their neighbours ---

function ringed(nodes: MapNode[], edges: MapEdge[]): MapVisual {
  return { kind: "map", title: "r", nodes: nodes as MapVisual["nodes"], edges };
}

t("a rest node joins the half its dependents are on", () => {
  const v = ringed([
    { id: "c", label: "c", ring: "changed" },
    { id: "d1", label: "d1", ring: "dependent" },
    { id: "d2", label: "d2", ring: "dependent" },
    { id: "d3", label: "d3", ring: "dependent" },
    { id: "d4", label: "d4", ring: "dependent" },
    { id: "r1", label: "r1", ring: "rest" },
    { id: "r2", label: "r2", ring: "rest" },
    { id: "r3", label: "r3", ring: "rest" },
    { id: "r4", label: "r4", ring: "rest" },
  ], [{ from: "r1", to: "d4" }, { from: "r2", to: "d1" }]);
  const l = layoutRingMap(v);
  const mid = box(l, "c").y;
  ok(box(l, "d1").y < mid && box(l, "d4").y > mid, "dependents split top / bottom in declaration order");
  ok(box(l, "r1").y > mid, "r1 follows d4 to the bottom half");
  ok(box(l, "r2").y < mid, "r2 follows d1 to the top half");
  ok(box(l, "r3").y < mid, "an unconnected rest node fills the top first");
  ok(box(l, "r4").y > mid, "then the bottom, keeping the halves balanced");
});

t("ring rows order by their neighbours' horizontal position", () => {
  const v = ringed([
    { id: "c1", label: "c1", ring: "changed" },
    { id: "c2", label: "c2", ring: "changed" },
    { id: "dA", label: "dA", ring: "dependent" },
    { id: "dB", label: "dB", ring: "dependent" },
    { id: "dC", label: "dC", ring: "dependent" },
    { id: "dD", label: "dD", ring: "dependent" },
  ], [{ from: "dA", to: "c2" }, { from: "dB", to: "c1" }, { from: "dC", to: "c2" }, { from: "dD", to: "c1" }]);
  const l = layoutRingMap(v);
  ok(box(l, "c1").x < box(l, "c2").x, "changed row in declaration order");
  ok(box(l, "dB").x < box(l, "dA").x, "top row: dB sits towards c1, dA towards c2");
  ok(box(l, "dD").x < box(l, "dC").x, "bottom row too");
});

t("ring ordering keeps every node in its band on the cross-ring fixture", () => {
  const v = ringedCrossFixture;
  const l = layoutRingMap(v);
  eq(l, layoutRingMap(v), "deterministic");
  const c = zone(l, "changed");
  const d = zone(l, "dependent");
  const r = zone(l, "rest");
  for (const n of v.nodes) {
    const b = box(l, n.id);
    if (n.ring === "changed") ok(inside(b, c), `${n.id} in the changed zone`);
    else if (n.ring === "dependent") ok(inside(b, d) && outside(b, c), `${n.id} in the dependent band`);
    else ok(inside(b, r) && outside(b, d), `${n.id} in the rest band`);
  }
  // main.go's only edge is to checkout_api.go, a top-half dependent
  ok(box(l, "main").y < box(l, "pricing").y, "main joins its dependent's half");
});

// --- edge routing: edges bend around boxes that are not their endpoints ---

function insideBox(p: { x: number; y: number }, b: LaidOutNode, pad = 0): boolean {
  return p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad;
}

// every sampled point of every routed edge clears every box but the two
// endpoints' (inflated by 4, the margin routing promises)
function assertRoutesClear(v: MapVisual): void {
  const l = mapLayoutOf(v);
  const routes = mapRouteEdges(l, v.edges ?? []);
  (v.edges ?? []).forEach((e, i) => {
    for (const p of mapRoutePoints(routes[i].segs)) {
      for (const b of l.nodes) {
        if (b.id === e.from || b.id === e.to) continue;
        ok(!insideBox(p, b, 4), `${e.from} → ${e.to} runs through ${b.id} at ${Math.round(p.x)},${Math.round(p.y)}`);
      }
    }
  });
}

t("routed edges clear every foreign box on the crowded tiered fixture", () => {
  assertRoutesClear(crowdedTieredFixture);
});

t("routed edges clear every foreign box on the cross-ring fixture", () => {
  assertRoutesClear(ringedCrossFixture);
});

t("an edge with nothing in its way stays straight", () => {
  const v = tiered([
    { id: "a", label: "a", tier: "edge" },
    { id: "b", label: "b", tier: "service" },
  ], [{ from: "a", to: "b" }]);
  const r = mapRouteEdges(layoutMap(v), v.edges!);
  eq(r[0].bow, 0);
});

t("a column-skipping edge bends around the middle column", () => {
  const v = tiered([
    { id: "cdn", label: "cdn", tier: "edge" },
    { id: "rate", label: "rate limiter", tier: "service" },
    { id: "blob", label: "blob store", tier: "data" },
  ], [{ from: "cdn", to: "blob" }]);
  const l = layoutMap(v);
  eq(box(l, "cdn").y, box(l, "rate").y, "level: a straight line would cross rate");
  const r = mapRouteEdges(l, v.edges!);
  ok(r[0].bow !== 0 || r[0].segs.length > 1, "bent");
  for (const p of mapRoutePoints(r[0].segs)) ok(!insideBox(p, box(l, "rate"), 4), "clears rate");
});

t("a same-column edge bows out past the rows between", () => {
  const v = tiered([
    { id: "api", label: "checkout-api", tier: "service" },
    { id: "auth", label: "auth", tier: "service" },
    { id: "rate", label: "rate limiter", tier: "service" },
  ], [{ from: "api", to: "rate" }]);
  const l = layoutMap(v);
  const r = mapRouteEdges(l, v.edges!);
  ok(!r[0].horizontal, "a vertical edge");
  const auth = box(l, "auth");
  for (const p of mapRoutePoints(r[0].segs)) ok(!insideBox(p, auth, 4), "clears auth");
  const apex = mapRouteMid(r[0].segs).p;
  ok(apex.x < auth.x - 4 || apex.x > auth.x + auth.w + 4, "the apex is beside the column, not over it");
});

t("a twin pair keeps bending to opposite sides", () => {
  const v = crowdedTieredFixture;
  const l = layoutMap(v);
  const r = mapRouteEdges(l, v.edges!);
  const i = v.edges!.findIndex((e) => e.from === "auth" && e.to === "flags");
  const j = v.edges!.findIndex((e) => e.from === "flags" && e.to === "auth");
  ok(r[i].bow !== 0 && r[j].bow !== 0, "both bent");
  ok(Math.sign(r[i].bow) !== Math.sign(r[j].bow), "opposite sides");
});

t("routing is deterministic", () => {
  const l = mapLayoutOf(ringedCrossFixture);
  eq(mapRouteEdges(l, ringedCrossFixture.edges!), mapRouteEdges(l, ringedCrossFixture.edges!));
});

// --- labels: drawn only where they clear every box and every other label ---

function labelBoxesClear(v: MapVisual): void {
  const l = mapLayoutOf(v);
  const edges = v.edges ?? [];
  const routes = mapRouteEdges(l, edges);
  const labels = placeMapLabels(routes, edges, l.nodes, null);
  const drawn = labels.filter((x): x is MapLabel => x !== null);
  ok(drawn.length > 0, "some labels are drawn");
  const apart = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  for (const lab of drawn) {
    for (const n of l.nodes) ok(apart(lab.box, n), `label "${lab.text}" overlaps ${n.id}`);
    for (const other of drawn) if (other !== lab) ok(apart(lab.box, other.box), `label "${lab.text}" overlaps "${other.text}"`);
  }
}

t("every drawn label clears every node and label on the crowded tiered fixture", () => {
  labelBoxesClear(crowdedTieredFixture);
});

t("every drawn label clears every node and label on the cross-ring fixture", () => {
  labelBoxesClear(ringedCrossFixture);
});

t("a label whose box would overlap a node is not drawn", () => {
  const boxes: LaidOutNode[] = [
    { id: "a", x: 0, y: 30, w: 60, h: 40 },
    { id: "x", x: 130, y: 10, w: 60, h: 40 }, // right where the label would go
    { id: "b", x: 260, y: 30, w: 60, h: 40 },
  ];
  const route: RoutedEdge = { segs: [straightCubic({ x: 60, y: 50 }, { x: 253, y: 50 })], horizontal: true, side: 0, bow: 0 };
  const edges: MapEdge[] = [{ from: "a", to: "b", label: "verify" }];
  eq(placeMapLabels([route], edges, boxes, null), [null]);
  // the same route with the box out of the way draws the label
  boxes[1].y = 200;
  const [lab] = placeMapLabels([route], edges, boxes, null);
  ok(lab !== null && lab.text === "verify" && lab.anchor === "middle", "drawn above the line");
});

t("two labels at one spot keep only the first", () => {
  const boxes: LaidOutNode[] = [
    { id: "a", x: 0, y: 30, w: 60, h: 40 },
    { id: "b", x: 260, y: 30, w: 60, h: 40 },
  ];
  const seg = straightCubic({ x: 60, y: 50 }, { x: 253, y: 50 });
  const routes: RoutedEdge[] = [
    { segs: [seg], horizontal: true, side: 0, bow: 0 },
    { segs: [seg], horizontal: true, side: 0, bow: 0 },
  ];
  const edges: MapEdge[] = [{ from: "a", to: "b", label: "calls" }, { from: "a", to: "b", label: "loads" }];
  const out = placeMapLabels(routes, edges, boxes, null);
  ok(out[0] !== null && out[1] === null, "first drawn, second omitted");
});

t("undrawn edges neither get nor block labels", () => {
  const boxes: LaidOutNode[] = [
    { id: "a", x: 0, y: 30, w: 60, h: 40 },
    { id: "b", x: 260, y: 30, w: 60, h: 40 },
  ];
  const seg = straightCubic({ x: 60, y: 50 }, { x: 253, y: 50 });
  const routes: RoutedEdge[] = [
    { segs: [seg], horizontal: true, side: 0, bow: 0 },
    { segs: [seg], horizontal: true, side: 0, bow: 0 },
  ];
  const edges: MapEdge[] = [{ from: "a", to: "b", label: "calls", level: "standard" }, { from: "a", to: "b", label: "loads" }];
  const out = placeMapLabels(routes, edges, boxes, new Set([1]));
  ok(out[0] === null && out[1] !== null, "only the drawn edge's label, unblocked by the hidden one");
});

// --- bounds: the picture's box covers whatever routing put outside the layout ---

t("map bounds cover every route point and drawn label", () => {
  for (const v of [crowdedTieredFixture, ringedCrossFixture]) {
    const l = mapLayoutOf(v);
    const routes = mapRouteEdges(l, v.edges!);
    const labels = placeMapLabels(routes, v.edges!, l.nodes, null);
    const b = mapBounds(l, routes, labels);
    ok(b.x <= 0 && b.y <= 0 && b.x + b.w >= l.w && b.y + b.h >= l.h, "covers the layout");
    for (const r of routes) for (const p of mapRoutePoints(r.segs)) {
      ok(p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h, `route point ${Math.round(p.x)},${Math.round(p.y)} outside ${JSON.stringify(b)}`);
    }
    for (const lab of labels) if (lab) {
      ok(lab.box.x >= b.x && lab.box.x + lab.box.w <= b.x + b.w && lab.box.y >= b.y && lab.box.y + lab.box.h <= b.y + b.h, `label ${lab.text} outside`);
    }
  }
});
