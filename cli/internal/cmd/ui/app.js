"use strict";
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
};
// icon: the markup for one icon, decorative (the button names the action).
function icon(name, size = 18) {
    return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;
}
// Per-language syntax highlighting: the seam between the served file path
// and the vendored highlight.js bundle. Pure and DOM-free so the node test
// build exercises it against the real grammars. The path decides the
// language — never content sniffing — and anything unmapped renders as
// plain escaped text.
// langOf: the highlight.js language name for a file path, or null for
// anything the reader does not highlight. Curation lives here: the bundle
// carries more grammars, but only these ten are ever used.
const HL_LANGS = {
    go: "go",
    ts: "typescript", tsx: "typescript",
    js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
    py: "python",
    json: "json",
    yaml: "yaml", yml: "yaml",
    md: "markdown",
    sh: "bash", bash: "bash", zsh: "bash",
    css: "css",
    html: "xml", htm: "xml", xml: "xml",
    sql: "sql",
};
function langOf(path) {
    const dot = path.lastIndexOf(".");
    if (dot <= 0 || dot === path.length - 1)
        return null;
    return HL_LANGS[path.slice(dot + 1).toLowerCase()] ?? null;
}
function escPlain(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
// splitHighlighted: hljs highlights the excerpt whole (that is what keeps a
// multi-line comment or raw string colored on every line), but the drawer
// renders line divs. Walk the flat span markup, close the open spans at each
// newline and reopen them on the next line, so every returned line is
// well-formed HTML on its own.
function splitHighlighted(html) {
    const lines = [];
    const open = [];
    let cur = "";
    let i = 0;
    while (i < html.length) {
        const ch = html[i];
        if (ch === "\n") {
            lines.push(cur + "</span>".repeat(open.length));
            cur = open.join("");
            i++;
        }
        else if (ch === "<") {
            const end = html.indexOf(">", i);
            const tag = html.slice(i, end + 1);
            if (tag.startsWith("</"))
                open.pop();
            else
                open.push(tag);
            cur += tag;
            i = end + 1;
        }
        else {
            cur += ch;
            i++;
        }
    }
    lines.push(cur + "</span>".repeat(open.length));
    return lines;
}
// highlightLines: one call per contiguous excerpt — cross-line state lives
// inside the single hljs call, and an elided gap resets it because the next
// segment is its own call. Any doubt (no language, no bundle, a line-count
// mismatch) returns plainly escaped lines: line numbers must never shift.
// An empty line comes back as a single space so its row keeps its height.
function highlightLines(path, lines) {
    const lang = langOf(path);
    const engine = globalThis.hljs;
    const plain = () => lines.map((l) => escPlain(l) || " ");
    if (!lang || !engine || !engine.getLanguage(lang))
        return plain();
    const out = splitHighlighted(engine.highlight(lines.join("\n"), { language: lang, ignoreIllegals: true }).value);
    return out.length === lines.length ? out.map((l) => l || " ") : plain();
}
// Prose — the reader's tiny markdown, now with anchor links. Nibble titles
// and descriptions may name visual elements with [phrase](@id) (validated
// against the visual by the CLI; the reader trusts what it is served). This
// file is pure string logic, part of the node test build: no DOM access.
function esc(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
// inline formatting over escaped text: bold/code/italic only, by design.
function mdLite(s) {
    return esc(s)
        .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*([^*]+)\*/g, "<i>$1</i>");
}
// One grammar with the Go validator (protocol prose.go): [phrase](@id), the
// id in the ref-anchor charset; backtick code spans shield their content.
const PROSE_LINK_RE = /\[([^\]]*)\]\(@([A-Za-z0-9_-]+)\)/g;
const CODE_SPAN_RE = /`[^`]*`/g;
// maskCodeSpans blanks code spans without shifting offsets, so link matches
// can be read back out of the original string.
function maskCodeSpans(md) {
    return md.replace(CODE_SPAN_RE, (m) => " ".repeat(m.length));
}
// linkIds: the anchor ids a prose string links, in order.
function linkIds(md) {
    const out = [];
    const masked = maskCodeSpans(md);
    for (const m of masked.matchAll(PROSE_LINK_RE))
        out.push(m[2]);
    return out;
}
// proseToHtml renders nibble prose: mdLite plus the link rule. A link whose
// element is drawn at the current dial level becomes an interactive phrase;
// an undrawn one stays readable but inert (spec: prose links follow the
// dial). The id charset is attribute-safe by construction.
function proseToHtml(md, drawn) {
    const masked = maskCodeSpans(md);
    let out = "";
    let at = 0;
    for (const m of masked.matchAll(PROSE_LINK_RE)) {
        const start = m.index;
        out += mdLite(md.slice(at, start));
        const phrase = mdLite(md.slice(start + 1, start + 1 + m[1].length));
        out += drawn(m[2])
            ? `<a class="plink" data-link-anchor="${m[2]}" tabindex="0">${phrase}</a>`
            : `<span class="plink-inert">${phrase}</span>`;
        at = start + m[0].length;
    }
    return out + mdLite(md.slice(at));
}
// The visual host — the seam between the shell and the per-kind renderers.
// Renderers register themselves in visualRenderers (one file per kind,
// concatenated by tsc in tsconfig order), mark addressable elements with
// data-anchor, and ask the host for code chips. Selection, comment targets
// and the drawer affordance are wired once, here. No top-level DOM access:
// this file is also part of the node-run test build.
const DIAL_DEFAULT = "standard";
function dialToggle(level) {
    return level === "standard" ? "overview" : "standard";
}
// dialNext: what `d` turns to — eli5 → overview → standard → eli5 when the
// plate has ELI5 text, overview ↔ standard otherwise.
function dialNext(level, eli5On) {
    if (!eli5On)
        return dialToggle(level === "eli5" ? "standard" : level);
    return level === "standard" ? "eli5" : level === "eli5" ? "overview" : "standard";
}
// visibleAt: is an element with this `level` hint drawn at the dial level?
// Absent means overview — drawn everywhere.
function visibleAt(level, elLevel) {
    return level === "standard" || elLevel === undefined;
}
// descriptionAt picks the description variant for a dial level. Standard and
// eli5 fall back to the overview; the overview never shows another variant.
// Null means nothing to show.
function descriptionAt(d, level) {
    if (!d)
        return null;
    if (level === "standard")
        return d.standard ?? d.overview;
    if (level === "eli5")
        return d.eli5 ?? d.overview;
    return d.overview;
}
// --- visited dependents: session state, never persisted, never posted ---
// One set for the whole session: the same element id on two nibbles is the
// same thing looked at once. Renderers read it through RenderCtx.visited and
// re-badge in place on the "visitedchange" event; it never reaches the plate
// or the review.
const hostVisited = new Set();
// markVisited records that the reader looked at an element. Returns whether
// that changed anything, so callers only re-badge on first visits.
function markVisited(id) {
    if (hostVisited.has(id))
        return false;
    hostVisited.add(id);
    return true;
}
// selectAndVisit: the selection click path. Selecting an element counts as
// looking at it — even a toggle-off looked first.
function selectAndVisit(cur, card, id) {
    markVisited(id);
    return nextSelection(cur, card, id);
}
// openAndVisit: the code-chip path. Opening an element's code counts as
// looking at it; an id without code resolves to nothing and visits nothing.
function openAndVisit(ctx, id) {
    const act = codeActivation(ctx, id);
    if (act)
        markVisited(id);
    return act;
}
// reviewBody builds the exact JSON the review POST sends: the comments,
// nothing else — visited state stays in this tab. No comments means done.
function reviewBody(comments) {
    return JSON.stringify({ comments });
}
const visualRenderers = {};
// --- pure seam logic (covered by test/host.test.ts) ---
function anchorRefIndex(refs) {
    const m = new Map();
    refs.forEach((r, i) => {
        if (r.anchor && !m.has(r.anchor))
            m.set(r.anchor, i);
    });
    return m;
}
function nextSelection(cur, card, id) {
    if (cur && cur.card === card && cur.id === id)
        return null;
    return { card, id };
}
function commentTarget(n, sel, card) {
    return sel && sel.card === card ? `n${n}:${sel.id}` : `n${n}`;
}
// anchorDrawnAt: is the element with this stable id drawn at the dial level?
// Ids that never carry a level (actors, compare sides, state names) are
// always drawn; an id the visual does not declare is not drawn.
function anchorDrawnAt(v, id, level) {
    if (v.kind === "map") {
        const n = v.nodes.find((x) => x.id === id);
        return n !== undefined && visibleAt(level, n.level);
    }
    if (v.kind === "sequence") {
        if (v.actors.some((a) => a.id === id))
            return true;
        const s = v.steps.find((x) => x.id === id);
        return s !== undefined && visibleAt(level, s.level);
    }
    if (v.kind === "timeline") {
        const lane = v.lanes.find((l) => l.id === id);
        if (lane)
            return visibleAt(level, lane.level);
        const laneHidden = (laneId) => {
            const l = v.lanes.find((x) => x.id === laneId);
            return l !== undefined && !visibleAt(level, l.level);
        };
        const inSet = (events) => events?.find((e) => e.id === id);
        const e = inSet(v.events) ?? v.states?.reduce((hit, s) => hit ?? inSet(s.events), undefined);
        if (e)
            return visibleAt(level, e.level) && !laneHidden(e.lane);
        return v.states?.some((s) => s.name === id) ?? false;
    }
    return id === "before" || id === "after";
}
// selectionAfterDial: a selection survives a dial turn only while its element
// is still drawn; otherwise it clears (and the comment target falls back).
function selectionAfterDial(sel, visualOf, level) {
    if (!sel)
        return null;
    const v = visualOf(sel.card);
    if (!v)
        return null;
    return anchorDrawnAt(v, sel.id, level) ? sel : null;
}
// --- prose ↔ visual links: the two-way hover handshake ---
// hoverCounterpart: what the other side of the handshake is, as a selector
// scoped to the hovered node's card. A prose phrase (data-link-anchor)
// lights its element; an addressable element (data-anchor) lights every
// phrase that names it; anything else lights nothing. Ids are in the
// ref-anchor charset, so they are selector-safe.
function hoverCounterpart(linkAnchor, anchor) {
    if (linkAnchor)
        return `[data-anchor="${linkAnchor}"]`;
    if (anchor)
        return `.plink[data-link-anchor="${anchor}"]`;
    return null;
}
// --- SVG helpers shared by the renderers ---
const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}, text) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs))
        el.setAttribute(k, String(v));
    if (text !== undefined)
        el.textContent = text;
    return el;
}
// codeChipSelector: the card-scoped selector for an anchored element's code
// chip. Chips carry data-for so the chip is findable from the element's id
// alone — the compare renderer places its chip beside, not inside, the
// [data-anchor] node. Ids share the ref-anchor charset: selector-safe.
function codeChipSelector(id) {
    return `[data-code][data-for="${id}"]`;
}
// What activating an element's code affordance resolves to: the exact
// (nibble, ref index) pair the drawer endpoint takes, or null when the id
// carries no anchored ref.
function codeActivation(ctx, id) {
    const refIdx = ctx.anchored.get(id);
    return refIdx === undefined ? null : { n: ctx.n, ref: refIdx };
}
// A small "code" pill renderers place inside an element whose id a nibble
// ref anchors. Clicking it opens the drawer on that ref (wired below);
// returns null when the id carries no code.
function codeChip(ctx, id, x, y) {
    const act = codeActivation(ctx, id);
    if (!act)
        return null;
    const g = svgEl("g", {
        class: "code-chip", "data-code": act.ref, "data-n": act.n, "data-for": id,
        transform: `translate(${x} ${y})`, role: "button", tabindex: 0,
    });
    g.appendChild(svgEl("title", {}, "open the code this element references"));
    g.appendChild(svgEl("rect", { x: 0, y: -9, width: 26, height: 15, rx: 7.5 }));
    g.appendChild(svgEl("text", { x: 13, y: 3, "text-anchor": "middle" }, "</>"));
    return g;
}
// HTML flavour of the code chip, for renderers whose chrome is HTML.
function codeChipHTML(ctx, id) {
    const act = codeActivation(ctx, id);
    if (!act)
        return null;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "code-chip-h";
    b.dataset.code = String(act.ref);
    b.dataset.n = String(act.n);
    b.dataset.for = id;
    b.textContent = "</>";
    b.title = "open the code this side references";
    return b;
}
// --- dispatch + shell wiring ---
function renderVisualBody(v, ctx) {
    const r = visualRenderers[v.kind];
    return r ? r(v, ctx) : null;
}
let hostSelection = null;
function applySelection(strip) {
    strip.querySelectorAll(".nibble").forEach((card) => {
        const idx = Number(card.dataset.i);
        const selId = hostSelection && hostSelection.card === idx ? hostSelection.id : null;
        card.classList.toggle("has-sel", selId !== null);
        card.querySelectorAll("[data-anchor]").forEach((el) => {
            el.classList.toggle("sel", selId !== null && el.getAttribute("data-anchor") === selId);
        });
        // linked phrases follow the selection, so prose and picture read as one
        card.querySelectorAll(".plink").forEach((el) => {
            el.classList.toggle("sel", selId !== null && el.getAttribute("data-link-anchor") === selId);
        });
        const body = card.querySelector(".visual-body");
        if (body)
            body.dispatchEvent(new CustomEvent("anchorselection", { detail: { id: selId } }));
    });
}
// applyVisited: tell every rendered visual to re-badge in place — class
// toggles on fixed positions, never a re-render.
function applyVisited(strip) {
    strip.querySelectorAll(".visual-body").forEach((body) => {
        body.dispatchEvent(new CustomEvent("visitedchange", { detail: { visited: hostVisited } }));
    });
}
function clearVisualSelection(strip, wiring) {
    if (!hostSelection)
        return;
    hostSelection = null;
    applySelection(strip);
    wiring.onTarget();
}
function wireVisualHost(strip, wiring) {
    // selectId: the one selection path — element clicks and prose-link clicks
    // both land here, so targets and visited state cannot diverge.
    const selectId = (card, id, force = false) => {
        const idx = Number(card.dataset.i);
        if (force && hostSelection && hostSelection.card === idx && hostSelection.id === id)
            return;
        const first = !hostVisited.has(id);
        hostSelection = selectAndVisit(hostSelection, idx, id);
        applySelection(strip);
        if (first)
            applyVisited(strip);
        wiring.onTarget();
        // a fresh selection also opens the element's code, when it carries any;
        // a toggle-off never does, and the chip's own path stays select-free
        if (hostSelection)
            openCodeOf(card, id);
    };
    // openCodeOf: open the code an element carries, if any
    const openCodeOf = (card, id) => {
        const chip = card.querySelector(codeChipSelector(id));
        if (chip)
            wiring.openRef(Number(chip.getAttribute("data-n")), Number(chip.getAttribute("data-code")));
    };
    // A sequence step revealed — by click, space or the ▸ ◂ controls — is
    // selected and its code opens, every time: a step is a place in the
    // story and its code comes with it, even when the step was already the
    // selection or the drawer had been closed.
    strip.addEventListener("seqstep", (e) => {
        const id = e.detail.id;
        const card = e.target?.closest?.(".nibble");
        if (!id || !card)
            return;
        const idx = Number(card.dataset.i);
        const again = hostSelection !== null && hostSelection.card === idx && hostSelection.id === id;
        selectId(card, id, true);
        if (again)
            openCodeOf(card, id);
    });
    strip.addEventListener("click", (e) => {
        if (e.defaultPrevented)
            return; // a renderer handled the click itself
        const t = e.target;
        if (!t)
            return;
        const chip = t.closest("[data-code]");
        if (chip) {
            e.stopPropagation();
            const anchorId = chip.closest("[data-anchor]")?.getAttribute("data-anchor");
            if (anchorId && markVisited(anchorId))
                applyVisited(strip);
            wiring.openRef(Number(chip.getAttribute("data-n")), Number(chip.getAttribute("data-code")));
            return;
        }
        // either side of the prose ↔ visual handshake selects the element
        const el = t.closest("[data-anchor]") ?? t.closest(".plink[data-link-anchor]");
        const card = t.closest(".nibble");
        if (!card)
            return;
        if (el) {
            const id = el.getAttribute("data-anchor") ?? el.getAttribute("data-link-anchor");
            if (id)
                selectId(card, id);
        }
        else if (hostSelection && hostSelection.card === Number(card.dataset.i)) {
            // background click inside the card clears its selection
            clearVisualSelection(strip, wiring);
        }
    });
    strip.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ")
            return;
        const t = e.target;
        const chip = t?.closest?.("[data-code]");
        if (chip) {
            e.preventDefault();
            const anchorId = chip.closest("[data-anchor]")?.getAttribute("data-anchor");
            if (anchorId && markVisited(anchorId))
                applyVisited(strip);
            wiring.openRef(Number(chip.getAttribute("data-n")), Number(chip.getAttribute("data-code")));
            return;
        }
        // Enter on a focused prose link selects, like clicking it (a .plink is
        // an <a> without href, so the browser gives it no default activation)
        if (e.key !== "Enter")
            return;
        const pl = t?.closest?.(".plink[data-link-anchor]");
        const card = t?.closest?.(".nibble");
        const id = pl?.getAttribute("data-link-anchor");
        if (pl && card && id) {
            e.preventDefault();
            selectId(card, id);
        }
    });
    // The two-way hover: a prose phrase lights its element, an element lights
    // its phrases. Idempotent relight (clear, then mark) on delegated events,
    // so rebuilt cards and live arrivals need no re-wiring; keyboard focus
    // takes the same path as the pointer.
    let litNode = null;
    const hoverNode = (t) => t instanceof Element ? t.closest("[data-link-anchor], [data-anchor]") : null;
    const relight = (node) => {
        if (node === litNode)
            return;
        strip.querySelectorAll(".lit").forEach((el) => el.classList.remove("lit"));
        litNode = node;
        if (!node)
            return;
        const sel = hoverCounterpart(node.getAttribute("data-link-anchor"), node.getAttribute("data-anchor"));
        const card = node.closest(".nibble");
        if (!sel || !card)
            return;
        card.querySelectorAll(sel).forEach((el) => el.classList.add("lit"));
    };
    strip.addEventListener("mouseover", (e) => relight(hoverNode(e.target)));
    strip.addEventListener("mouseout", (e) => {
        if (!hoverNode(e.relatedTarget))
            relight(null);
    });
    strip.addEventListener("focusin", (e) => relight(hoverNode(e.target)));
    strip.addEventListener("focusout", (e) => {
        if (!hoverNode(e.relatedTarget))
            relight(null);
    });
    return { select: selectId };
}
// map — services and modules as tiered columns. Layout is pure (tested in
// test/map.test.ts); rendering builds SVG on top of it and registers with
// the host.
const MAP_TIERS = ["edge", "service", "data"];
const MAP_NODE_H = 46;
function mapNodeW(n) {
    return Math.max(96, 20 + n.label.length * 7.5 + 40);
}
// Declaration order, with group members pulled together at the first
// member's position — the ordering discipline tiers and rings share.
function mapGroupOrder(list) {
    const ordered = [];
    const used = new Set();
    for (const n of list) {
        if (used.has(n.id))
            continue;
        if (n.group) {
            for (const m of list) {
                if (m.group === n.group && !used.has(m.id)) {
                    ordered.push(m);
                    used.add(m.id);
                }
            }
        }
        else {
            ordered.push(n);
            used.add(n.id);
        }
    }
    return ordered;
}
// mapBlocks: a list as blocks — a group is one block, a lone node its own —
// so an ordering pass moves groups whole and members stay contiguous.
function mapBlocks(list) {
    const blocks = [];
    const byGroup = new Map();
    for (const n of list) {
        if (!n.group) {
            blocks.push([n]);
            continue;
        }
        let b = byGroup.get(n.group);
        if (!b) {
            b = [];
            byGroup.set(n.group, b);
            blocks.push(b);
        }
        b.push(n);
    }
    return blocks;
}
function mapMean(xs) {
    return xs.reduce((a, b) => a + b, 0) / xs.length;
}
// mapNeighbours: the ids at the other end of every edge touching `id`.
function mapNeighbours(id, edges) {
    const out = [];
    for (const e of edges) {
        if (e.from === id)
            out.push(e.to);
        else if (e.to === id)
            out.push(e.from);
    }
    return out;
}
// mapSortBlocks: blocks in key order, stable — ties keep declaration order.
function mapSortBlocks(list, key) {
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
function mapOrderColumns(cols, edges) {
    const colOf = new Map();
    const row = new Map(); // row measured from the column's centre
    const place = (c, i) => {
        c.forEach((n, j) => { colOf.set(n.id, i); row.set(n.id, j - (c.length - 1) / 2); });
    };
    cols.forEach(place);
    const sweep = (i, ref) => {
        const key = (n) => {
            const rows = mapNeighbours(n.id, edges).filter((o) => colOf.get(o) === ref).map((o) => row.get(o));
            return rows.length ? mapMean(rows) : row.get(n.id);
        };
        cols[i] = mapSortBlocks(cols[i], key);
        place(cols[i], i);
    };
    for (let round = 0; round < 2; round++) {
        for (let i = 1; i < cols.length; i++)
            sweep(i, i - 1);
        for (let i = cols.length - 2; i >= 0; i--)
            sweep(i, i + 1);
    }
    return cols;
}
function layoutMap(v) {
    const PAD = 24, HGAP = 90, NODE_H = MAP_NODE_H;
    const nodeW = mapNodeW;
    const colOf = (n) => n.tier ?? "service";
    const present = MAP_TIERS.filter((t) => v.nodes.some((n) => colOf(n) === t));
    const cols = mapOrderColumns(present.map((tier) => mapGroupOrder(v.nodes.filter((n) => colOf(n) === tier))), v.edges ?? []);
    // An edge between two nodes of the same column runs vertically through the
    // row gap, which then has to hold an arrowhead and a label beside the line;
    // a plain stack stays tight.
    const colIdx = new Map();
    cols.forEach((c, i) => c.forEach((n) => colIdx.set(n.id, i)));
    const VGAP = (v.edges ?? []).some((e) => colIdx.has(e.from) && colIdx.get(e.from) === colIdx.get(e.to)) ? 58 : 22;
    const colW = cols.map((c) => Math.max(...c.map(nodeW)));
    const colH = cols.map((c) => c.length * NODE_H + (c.length - 1) * VGAP);
    const h = Math.max(...colH) + PAD * 2;
    const nodes = [];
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
function isRinged(v) {
    return v.nodes.every((n) => n.ring !== undefined);
}
// mapLayoutOf: the one layout dispatch — concentric rings for a ringed map,
// tiered columns otherwise.
function mapLayoutOf(v) {
    return isRinged(v) ? layoutRingMap(v) : layoutMap(v);
}
// layoutRingMap: three concentric rectangular bands read inside-out — changed
// at the centre, dependents around it, the rest outside. Bands are stacks of
// rows (at most RING_ROW nodes each, so a crowded ring wraps instead of
// growing sideways); declaration order within a ring, exactly like columns
// in the tiered layout.
const RING_ROW = 3;
function layoutRingMap(v) {
    const PAD = 10, ZPAD = 18, LABEL_H = 26, VGAP = 20, HGAP = 52, NODE_H = MAP_NODE_H;
    const edges = v.edges ?? [];
    const ringOf = (ring) => mapGroupOrder(v.nodes.filter((n) => n.ring === ring));
    const chunk = (list) => {
        const out = [];
        for (let i = 0; i < list.length; i += RING_ROW)
            out.push(list.slice(i, i + RING_ROW));
        return out;
    };
    const rowW = (list) => list.length ? list.reduce((s, n) => s + mapNodeW(n), 0) + (list.length - 1) * HGAP : 0;
    // Ordering runs inside-out, in the frame every ring shares: each row
    // centred on 0, so a node's centre x is comparable across rings before
    // the overall width is known. A half's rows order by the mean centre x
    // of each node's neighbours in the ring inside it (groups whole, a node
    // with no neighbour there keeps the x it has in declaration order, ties
    // in declaration order). A rest block goes to the half holding the
    // majority of its dependent neighbours; a tie or no neighbour fills the
    // top half first, up to the balanced split.
    const centredX = (rows) => {
        const m = new Map();
        for (const row of rows) {
            let x = -rowW(row) / 2;
            for (const n of row) {
                m.set(n.id, x + mapNodeW(n) / 2);
                x += mapNodeW(n) + HGAP;
            }
        }
        return m;
    };
    const orderBy = (list, inner) => {
        const own = centredX(chunk(list));
        return mapSortBlocks(list, (n) => {
            const xs = mapNeighbours(n.id, edges).filter((o) => inner.has(o)).map((o) => inner.get(o));
            return xs.length ? mapMean(xs) : own.get(n.id);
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
    const restTopL = [];
    const restBotL = [];
    for (const block of mapBlocks(rest)) {
        let top = 0, bottom = 0;
        for (const n of block) {
            for (const o of mapNeighbours(n.id, edges)) {
                if (!depX.has(o))
                    continue;
                if (topIds.has(o))
                    top++;
                else
                    bottom++;
            }
        }
        const goTop = top > bottom || (top === bottom && restTopL.length < restCap);
        (goTop ? restTopL : restBotL).push(...block);
    }
    const restTop = chunk(orderBy(restTopL, depX));
    const restBot = chunk(orderBy(restBotL, depX));
    const stackW = (rows) => Math.max(0, ...rows.map(rowW));
    // Widths inside-out: each zone wraps the widest row it holds.
    const cW = stackW(changed) + 2 * ZPAD;
    const dW = Math.max(cW, stackW(depTop), stackW(depBot)) + 2 * ZPAD;
    const rW = Math.max(dW, stackW(restTop), stackW(restBot)) + 2 * ZPAD;
    const w = rW + 2 * PAD;
    // Positions top-down: restTop / depTop / changed / depBot / restBot, each
    // row centered, each zone reserving room for its label. placeStack returns
    // the y just below what it placed.
    const nodes = [];
    const placeStack = (rows, y) => {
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
    if (restTop.length)
        y = placeStack(restTop, y) + VGAP;
    const dTop = y;
    y += LABEL_H;
    if (depTop.length)
        y = placeStack(depTop, y) + VGAP;
    const cTop = y;
    y = placeStack(changed, cTop + LABEL_H) + ZPAD;
    const cBot = y;
    if (depBot.length)
        y = placeStack(depBot, y + VGAP);
    const dBot = y + ZPAD;
    y = dBot;
    if (restBot.length)
        y = placeStack(restBot, y + VGAP);
    const rBot = y + ZPAD;
    const zones = [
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
function mapUnvisitedIds(v, visited) {
    if (!isRinged(v))
        return [];
    return v.nodes.filter((n) => n.ring === "dependent" && !visited.has(n.id)).map((n) => n.id);
}
// unvisitedCounter: the text pinned to the dependents zone label. Null when
// the map is not ringed or has no dependents; reads done at zero.
function unvisitedCounter(v, visited) {
    if (!isRinged(v))
        return null;
    const deps = v.nodes.filter((n) => n.ring === "dependent").length;
    if (deps === 0)
        return null;
    const un = mapUnvisitedIds(v, visited).length;
    return un > 0 ? `${un} of ${deps} unvisited` : "all visited ✓";
}
// mapDrawnBoxes: the laid-out boxes drawn at a dial level. Layout is always
// computed from the full document, so a box never moves between levels — the
// dial only changes which boxes are drawn.
function mapDrawnBoxes(v, level) {
    const drawn = new Set(v.nodes.filter((n) => visibleAt(level, n.level)).map((n) => n.id));
    return mapLayoutOf(v).nodes.filter((b) => drawn.has(b.id));
}
// mapDrawnEdgeIdx: indices into v.edges of the edges drawn at a dial level —
// the edge's own level, and both endpoints, must be visible.
function mapDrawnEdgeIdx(v, level) {
    const drawn = new Set(v.nodes.filter((n) => visibleAt(level, n.level)).map((n) => n.id));
    const out = [];
    (v.edges ?? []).forEach((e, i) => {
        if (visibleAt(level, e.level) && drawn.has(e.from) && drawn.has(e.to))
            out.push(i);
    });
    return out;
}
const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const ZOOM_STEP = 1.5; // one press of + or −
// clampPan keeps the picture in view: at fit it sits where the viewBox puts
// it; zoomed, a picture larger than the view on an axis must cover the view
// there, a smaller one must stay inside it — so no drag can lose it.
function clampPan(s, view, content) {
    if (s.k <= ZOOM_MIN)
        return { k: ZOOM_MIN, tx: 0, ty: 0 };
    const axis = (t, size, v0, vlen) => {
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
function zoomAt(s, factor, px, py, view, content) {
    const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s.k * factor));
    const r = k / s.k;
    return clampPan({ k, tx: px - (px - s.tx) * r, ty: py - (py - s.ty) * r }, view, content);
}
function panBy(s, dx, dy, view, content) {
    return clampPan({ k: s.k, tx: s.tx + dx, ty: s.ty + dy }, view, content);
}
// zoomLabel: the control's reading — a multiplier, one decimal at most.
function zoomLabel(k) {
    return `${Math.round(k * 10) / 10}×`;
}
// --- rendering ---
function mapEdgeEnds(a, b) {
    if (b.x >= a.x + a.w)
        return { x1: a.x + a.w, y1: a.y + a.h / 2, x2: b.x - 7, y2: b.y + b.h / 2, horizontal: true };
    if (a.x >= b.x + b.w)
        return { x1: a.x, y1: a.y + a.h / 2, x2: b.x + b.w + 7, y2: b.y + b.h / 2, horizontal: true };
    if (b.y > a.y)
        return { x1: a.x + a.w / 2, y1: a.y + a.h, x2: b.x + b.w / 2, y2: b.y - 7, horizontal: false };
    return { x1: a.x + a.w / 2, y1: a.y, x2: b.x + b.w / 2, y2: b.y + b.h + 7, horizontal: false };
}
// mapEdgeSide: an edge that has a twin running the other way between the
// same two nodes bends to one side (-1 or 1, the earlier-declared one
// first) so the pair reads as two arrows instead of one line drawn twice,
// with the labels on opposite sides. A lone edge is straight (0).
function mapEdgeSide(edges, ei) {
    const e = edges[ei];
    const twin = edges.findIndex((o, i) => i !== ei && o.from === e.to && o.to === e.from);
    if (twin < 0)
        return 0;
    return twin > ei ? -1 : 1;
}
const ROUTE_STEP = 32; // one bow step, in user units
const ROUTE_MAX = 5; // bow steps tried on a side
const ROUTE_PAD = 4; // the clearance every route keeps from a foreign box
const ROUTE_GRID = 8; // the grid router's cell
const ROUTE_CORNER = 12; // a grid route's corner radius
function cubicAt(c, t) {
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
    return {
        x: a * c.p0.x + b * c.c1.x + d * c.c2.x + e * c.p3.x,
        y: a * c.p0.y + b * c.c1.y + d * c.c2.y + e * c.p3.y,
    };
}
function straightCubic(p, q) {
    return { p0: p, c1: { x: p.x + (q.x - p.x) / 3, y: p.y + (q.y - p.y) / 3 }, c2: { x: p.x + 2 * (q.x - p.x) / 3, y: p.y + 2 * (q.y - p.y) / 3 }, p3: q };
}
// mapRoutePoints: the route sampled — 23 interior points per segment plus
// the joints — for clearance checks and tests.
function mapRoutePoints(segs) {
    const out = [];
    segs.forEach((c, i) => {
        for (let s = i === 0 ? 1 : 0; s < 24; s++)
            out.push(cubicAt(c, s / 24));
    });
    return out;
}
// mapRouteMid: the route's middle — the point halfway along its sampled
// length, with the direction there — where a label goes.
function mapRouteMid(segs) {
    const pts = mapRoutePoints(segs);
    const lens = [0];
    for (let i = 1; i < pts.length; i++)
        lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const half = lens[lens.length - 1] / 2;
    let i = 1;
    while (i < pts.length - 1 && lens[i] < half)
        i++;
    return { p: pts[i], dir: { x: pts[i].x - pts[i - 1].x, y: pts[i].y - pts[i - 1].y } };
}
function ptInBox(p, b, pad) {
    return p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad;
}
// mapSegsClear: do the sampled segments stay out of every box but the
// endpoints' (inflated by ROUTE_PAD)?
function mapSegsClear(segs, boxes, from, to, pad = ROUTE_PAD) {
    for (const p of mapRoutePoints(segs)) {
        for (const b of boxes) {
            if (b.id === from || b.id === to)
                continue;
            if (ptInBox(p, b, pad))
                return false;
        }
    }
    return true;
}
// mapEdgeCurve: the cubic between two boxes with a signed bow. The control
// points move out by the bow, the ends by half of it, capped so they stay
// on the box side they leave from; a zero bow is the straight curve.
function mapEdgeCurve(a, b, bow) {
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
function mapGridPath(boxes, from, to, w, h, start, end) {
    const G = ROUTE_GRID;
    const cols = Math.ceil(w / G) + 4, rows = Math.ceil(h / G) + 4; // two cells of margin each side
    const cx = (i) => (i - 1.5) * G, cy = (j) => (j - 1.5) * G;
    const cell = (p) => ({ i: Math.max(0, Math.min(cols - 1, Math.round(p.x / G + 1.5))), j: Math.max(0, Math.min(rows - 1, Math.round(p.y / G + 1.5))) });
    const foreign = boxes.filter((b) => b.id !== from && b.id !== to);
    const blocked = new Uint8Array(cols * rows);
    for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) {
            const p = { x: cx(i), y: cy(j) };
            if (foreign.some((b) => ptInBox(p, b, ROUTE_PAD + G * 0.75)))
                blocked[i + j * cols] = 1;
        }
    const s = cell(start), e = cell(end);
    blocked[s.i + s.j * cols] = 0;
    blocked[e.i + e.j * cols] = 0;
    const dist = new Float64Array(cols * rows).fill(Infinity);
    const prev = new Int32Array(cols * rows).fill(-1);
    // a binary heap of [cost, order, idx]: cost first, then arrival order
    const heap = [];
    const push = (it) => {
        heap.push(it);
        let k = heap.length - 1;
        while (k > 0) {
            const par = (k - 1) >> 1;
            if (heap[par][0] < heap[k][0] || (heap[par][0] === heap[k][0] && heap[par][1] < heap[k][1]))
                break;
            [heap[par], heap[k]] = [heap[k], heap[par]];
            k = par;
        }
    };
    const pop = () => {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length) {
            heap[0] = last;
            let k = 0;
            for (;;) {
                const l = 2 * k + 1, r = l + 1;
                let m = k;
                const less = (a, b) => heap[a][0] < heap[b][0] || (heap[a][0] === heap[b][0] && heap[a][1] < heap[b][1]);
                if (l < heap.length && less(l, m))
                    m = l;
                if (r < heap.length && less(r, m))
                    m = r;
                if (m === k)
                    break;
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
        if (d > dist[idx])
            continue;
        if (idx === ei)
            break;
        const i = idx % cols, j = (idx - i) / cols;
        for (const [di, dj] of moves) {
            const ni = i + di, nj = j + dj;
            if (ni < 0 || nj < 0 || ni >= cols || nj >= rows)
                continue;
            const nidx = ni + nj * cols;
            if (blocked[nidx])
                continue;
            if (di && dj && (blocked[i + nj * cols] || blocked[ni + j * cols]))
                continue;
            const nd = d + (di && dj ? Math.SQRT2 : 1);
            if (nd < dist[nidx]) {
                dist[nidx] = nd;
                prev[nidx] = idx;
                push([nd, order++, nidx]);
            }
        }
    }
    if (dist[ei] === Infinity)
        return null;
    const cells = [];
    for (let idx = ei; idx !== -1; idx = prev[idx])
        cells.push({ x: cx(idx % cols), y: cy((idx - (idx % cols)) / cols) });
    cells.reverse();
    const pts = [start, ...cells.slice(1, -1), end];
    // thin: from each kept point, jump to the farthest later point it sees —
    // with room to spare, so the corners can still be rounded
    const kept = [pts[0]];
    let at = 0;
    while (at < pts.length - 1) {
        let far = at + 1;
        for (let k = pts.length - 1; k > at + 1; k--) {
            if (mapSegsClear([straightCubic(pts[at], pts[k])], boxes, from, to, ROUTE_PAD + 4)) {
                far = k;
                break;
            }
        }
        kept.push(pts[far]);
        at = far;
    }
    return kept;
}
// mapPolyCurves: a polyline as cubic segments, corners rounded with radius
// r (shrunk to fit short runs); r = 0 keeps the corners sharp.
function mapPolyCurves(pts, r) {
    if (pts.length < 3)
        return [straightCubic(pts[0], pts[pts.length - 1])];
    const segs = [];
    let cur = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const din = { x: p.x - pts[i - 1].x, y: p.y - pts[i - 1].y };
        const dout = { x: pts[i + 1].x - p.x, y: pts[i + 1].y - p.y };
        const lin = Math.hypot(din.x, din.y), lout = Math.hypot(dout.x, dout.y);
        const rr = Math.min(r, lin / 2, lout / 2);
        if (rr <= 0) {
            segs.push(straightCubic(cur, p));
            cur = p;
            continue;
        }
        const a = { x: p.x - din.x / lin * rr, y: p.y - din.y / lin * rr };
        const b = { x: p.x + dout.x / lout * rr, y: p.y + dout.y / lout * rr };
        if (a.x !== cur.x || a.y !== cur.y)
            segs.push(straightCubic(cur, a));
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
function mapRouteEdges(l, edges) {
    const byId = new Map(l.nodes.map((n) => [n.id, n]));
    return edges.map((e, ei) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        if (!a || !b)
            return { segs: [straightCubic({ x: 0, y: 0 }, { x: 0, y: 0 })], horizontal: true, side: 0, bow: 0 };
        const twin = mapEdgeSide(edges, ei);
        const candidates = [];
        if (twin === 0) {
            candidates.push(0);
            for (let n = 1; n <= ROUTE_MAX; n++)
                candidates.push(-n * ROUTE_STEP, n * ROUTE_STEP);
        }
        else {
            for (let n = 1; n <= ROUTE_MAX; n++)
                candidates.push(twin * n * ROUTE_STEP);
        }
        for (const bow of candidates) {
            const { curve, horizontal } = mapEdgeCurve(a, b, bow);
            if (mapSegsClear([curve], l.nodes, e.from, e.to)) {
                return { segs: [curve], horizontal, side: Math.sign(bow), bow };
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
        return { segs: [widest.curve], horizontal: widest.horizontal, side: Math.sign(last), bow: last };
    });
}
const LABEL_CHAR = 6.5; // a label character's width, as the fit check assumed
const LABEL_H = 12;
// placeMapLabels: one placement per edge, null when the edge has no label,
// is not drawn, or its label box at the route's middle would overlap a node
// or a label placed before it (edge order). A label along a mostly
// horizontal run sits above it (below for a route bowed downwards); along a
// mostly vertical run it sits beside it, on the bow's side. `drawn` is the
// set of drawn edge indices; null means every edge.
function placeMapLabels(routes, edges, boxes, drawn) {
    const placed = [];
    const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    return edges.map((e, i) => {
        if (!e.label || (drawn && !drawn.has(i)))
            return null;
        const r = routes[i];
        const { p, dir } = mapRouteMid(r.segs);
        const w = e.label.length * LABEL_CHAR;
        let lab;
        if (Math.abs(dir.x) >= Math.abs(dir.y)) {
            const y = p.y + (r.side > 0 ? 14 : -7);
            lab = { x: p.x, y, anchor: "middle", text: e.label, box: { x: p.x - w / 2, y: y - 10, w, h: LABEL_H } };
        }
        else {
            const left = r.side < 0;
            const x = p.x + (left ? -8 : 8);
            lab = { x, y: p.y + 3.5, anchor: left ? "end" : "start", text: e.label, box: { x: left ? x - w : x, y: p.y - 6, w, h: LABEL_H } };
        }
        if (boxes.some((b) => !apart(lab.box, b)) || placed.some((o) => !apart(lab.box, o.box)))
            return null;
        placed.push(lab);
        return lab;
    });
}
// mapBounds: the picture's box — the layout plus whatever routing and
// labels put outside it, with a small margin — which the viewBox shows.
function mapBounds(l, routes, labels) {
    const M = 6;
    let x0 = 0, y0 = 0, x1 = l.w, y1 = l.h;
    for (const r of routes) {
        for (const p of mapRoutePoints(r.segs)) {
            x0 = Math.min(x0, p.x);
            y0 = Math.min(y0, p.y);
            x1 = Math.max(x1, p.x);
            y1 = Math.max(y1, p.y);
        }
    }
    for (const lab of labels) {
        if (!lab)
            continue;
        x0 = Math.min(x0, lab.box.x);
        y0 = Math.min(y0, lab.box.y);
        x1 = Math.max(x1, lab.box.x + lab.box.w);
        y1 = Math.max(y1, lab.box.y + lab.box.h);
    }
    return { x: x0 - M, y: y0 - M, w: x1 - x0 + 2 * M, h: y1 - y0 + 2 * M };
}
let mapIdSeq = 0;
// renderMapVisual: the body is a wrapper holding the SVG and the zoom
// controls. The SVG's viewBox is the picture's bounds and `meet` keeps the
// fit picture centred; everything drawn sits in one `g.view` carrying the
// zoom transform, so a zoom or a pan moves nothing in the layout. The
// controls are HTML, so they stay pixel-sized at any zoom.
function renderMapVisual(v, ctx) {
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
    for (const [name, cls] of [["arr", "arr"], ["arrhl", "arr hl"]]) {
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
    const visited = ctx.visited ?? new Set();
    const unvisited = new Set(mapUnvisitedIds(v, visited));
    let counterEl = null;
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
        if (!drawnEdges.has(ei))
            return;
        const r = routes[ei];
        const d = `M ${r.segs[0].p0.x} ${r.segs[0].p0.y} ` + r.segs.map((c) => `C ${c.c1.x} ${c.c1.y}, ${c.c2.x} ${c.c2.y}, ${c.p3.x} ${c.p3.y}`).join(" ");
        const g = svgEl("g", { class: `edge ${e.style ?? "flow"}`, "data-from": e.from, "data-to": e.to });
        g.appendChild(svgEl("path", { d, "marker-end": `url(#${uid}-arr)` }));
        g.appendChild(svgEl("title", {}, e.label ?? ""));
        const lab = labels[ei];
        if (lab)
            g.appendChild(svgEl("text", { x: lab.x, y: lab.y, "text-anchor": lab.anchor, class: "elabel" }, lab.text));
        edgesG.appendChild(g);
    });
    pic.appendChild(edgesG);
    const byId = new Map(l.nodes.map((n) => [n.id, n]));
    const nodesG = svgEl("g");
    for (const n of v.nodes) {
        if (!drawnNodes.has(n.id))
            continue;
        const b = byId.get(n.id);
        if (!b)
            continue;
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
        if (chip)
            g.appendChild(chip);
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
    const mkBtn = (cls, text, title, glyph) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = cls;
        if (glyph) {
            b.innerHTML = icon(glyph, 15);
            b.ariaLabel = title;
        }
        else
            b.textContent = text;
        b.title = title;
        ctrl.appendChild(b);
        return b;
    };
    const zout = mkBtn("zout", "−", "zoom out (−)", "minus");
    const zfit = mkBtn("zfit", zoomLabel(1), "fit (0)");
    const zin = mkBtn("zin", "+", "zoom in (+)", "plus");
    wrap.appendChild(ctrl);
    // Zoom and pan: the pure model, applied as the view group's transform.
    const content = { w: bounds.w, h: bounds.h };
    let z = { k: 1, tx: 0, ty: 0 };
    // the user-space rect the SVG shows: the viewBox plus what `meet` leaves
    // around it on the unbound axis
    const viewRect = () => {
        const r = svg.getBoundingClientRect();
        if (!r.width || !r.height)
            return { x: 0, y: 0, w: bounds.w, h: bounds.h };
        const scale = Math.min(r.width / bounds.w, r.height / bounds.h);
        const vw = r.width / scale, vh = r.height / scale;
        return { x: (bounds.w - vw) / 2, y: (bounds.h - vh) / 2, w: vw, h: vh };
    };
    const toUser = (clientX, clientY) => {
        const m = svg.getScreenCTM();
        if (!m)
            return { x: 0, y: 0 };
        const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
        return { x: p.x, y: p.y };
    };
    const apply = () => {
        view.setAttribute("transform", `translate(${z.tx} ${z.ty}) scale(${z.k})`);
        zfit.textContent = zoomLabel(z.k);
        wrap.classList.toggle("zoomed", z.k > 1);
        zout.disabled = z.k <= ZOOM_MIN;
        zin.disabled = z.k >= ZOOM_MAX;
    };
    const zoomCentre = (factor) => {
        const vr = viewRect();
        z = zoomAt(z, factor, vr.x + vr.w / 2, vr.y + vr.h / 2, vr, content);
        apply();
    };
    const fit = () => { z = { k: 1, tx: 0, ty: 0 }; apply(); };
    zin.addEventListener("click", (e) => { e.stopPropagation(); zoomCentre(ZOOM_STEP); });
    zout.addEventListener("click", (e) => { e.stopPropagation(); zoomCentre(1 / ZOOM_STEP); });
    zfit.addEventListener("click", (e) => { e.stopPropagation(); fit(); });
    // the keys, relayed by the shell to the active card's body
    wrap.addEventListener("zoomvisual", (e) => {
        const delta = e.detail.delta;
        if (delta === 0)
            fit();
        else
            zoomCentre(delta > 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
    });
    // pinch (ctrl+wheel) and ⌘+wheel zoom about the cursor; a plain wheel
    // is the strip's swipe and passes untouched
    wrap.addEventListener("wheel", (e) => {
        if (!e.ctrlKey && !e.metaKey)
            return;
        e.preventDefault();
        const p = toUser(e.clientX, e.clientY);
        z = zoomAt(z, Math.exp(-e.deltaY * 0.01), p.x, p.y, viewRect(), content);
        apply();
    }, { passive: false });
    // a pointer drag pans; past the threshold the sequence is a drag, and
    // the click it ends with is swallowed before the host can select
    let drag = null;
    let dragged = false;
    wrap.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button"))
            return;
        dragged = false;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    });
    wrap.addEventListener("pointermove", (e) => {
        if (!drag || e.pointerId !== drag.id)
            return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved) {
            if (Math.hypot(dx, dy) < 4)
                return;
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
    const endDrag = (e) => {
        if (!drag || e.pointerId !== drag.id)
            return;
        dragged = drag.moved;
        drag = null;
        wrap.classList.remove("dragging");
    };
    wrap.addEventListener("pointerup", endDrag);
    wrap.addEventListener("pointercancel", endDrag);
    wrap.addEventListener("click", (e) => {
        if (!dragged)
            return;
        dragged = false;
        e.preventDefault();
        e.stopPropagation();
    }, true);
    apply();
    // Re-badge in place on visits: class toggles and the counter text — the
    // layout, and so every box position, stays exactly as rendered.
    wrap.addEventListener("visitedchange", (e) => {
        const vis = e.detail.visited;
        const un = new Set(mapUnvisitedIds(v, vis));
        svg.querySelectorAll(".node.dep").forEach((g) => {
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
        const id = e.detail.id;
        svg.querySelectorAll(".edge").forEach((g) => {
            const incident = id !== null && (g.dataset.from === id || g.dataset.to === id);
            g.classList.toggle("hl", incident);
            g.classList.toggle("dim", id !== null && !incident);
            g.querySelector("path")?.setAttribute("marker-end", `url(#${uid}-${incident ? "arrhl" : "arr"})`);
        });
    });
    return wrap;
}
visualRenderers.map = renderMapVisual;
// sequence — lifelines and messages, stepped one at a time. Layout and the
// step-state machine are pure (tested in test/sequence.test.ts).
const SEQ_TOP = 46;
const SEQ_STEP_GAP = 46;
function seqAdvance(shown, delta, total) {
    return Math.max(0, Math.min(total, shown + delta));
}
// seqCurrentId: the anchor of the step just revealed — the last of the
// `shown` drawn steps — or null before the first reveal or when that step
// carries no id. The host selects it and opens its code on every reveal.
function seqCurrentId(shown, drawn, steps) {
    if (shown <= 0 || shown > drawn.length)
        return null;
    return steps[drawn[shown - 1]]?.id ?? null;
}
// seqDrawnSteps: indices into v.steps of the steps drawn at a dial level.
// Stepping advances through these only; positions come from the full layout.
function seqDrawnSteps(v, level) {
    const out = [];
    v.steps.forEach((s, i) => {
        if (visibleAt(level, s.level))
            out.push(i);
    });
    return out;
}
function layoutSequence(v) {
    const PAD = 24;
    let x = PAD;
    const actors = v.actors.map((a) => {
        const w = Math.max(104, a.label.length * 7.5 + 28);
        const cx = x + w / 2;
        x += w + 40;
        return { id: a.id, label: a.label, x: cx, w };
    });
    const steps = v.steps.map((_, i) => ({ y: SEQ_TOP + 34 + i * SEQ_STEP_GAP }));
    return {
        w: x - 40 + PAD,
        h: SEQ_TOP + 34 + v.steps.length * SEQ_STEP_GAP + PAD,
        topH: SEQ_TOP,
        actors,
        steps,
    };
}
let seqIdSeq = 0;
function renderSequenceVisual(v, ctx) {
    const level = ctx.level ?? "standard";
    const l = layoutSequence(v); // full document: step rows never move
    const drawn = seqDrawnSteps(v, level);
    const posOf = new Map(drawn.map((idx, pos) => [idx, pos]));
    const uid = `seq${++seqIdSeq}`;
    const svg = svgEl("svg", {
        viewBox: `0 0 ${l.w} ${l.h}`, class: "vis-seq",
        preserveAspectRatio: "xMidYMid meet", role: "img",
    });
    const defs = svgEl("defs");
    const marker = (name, path, cls) => {
        const m = svgEl("marker", {
            id: `${uid}-${name}`, viewBox: "0 0 10 10", refX: 9, refY: 5,
            markerWidth: 7.5, markerHeight: 7.5, orient: "auto-start-reverse",
        });
        m.appendChild(svgEl("path", { d: path, class: cls }));
        defs.appendChild(m);
    };
    marker("call", "M 0 0 L 10 5 L 0 10 z", "arr fill");
    marker("async", "M 0 0 L 10 5 L 0 10", "arr open");
    svg.appendChild(defs);
    const byId = new Map(l.actors.map((a) => [a.id, a]));
    const bottom = l.h - 16;
    // lifelines + actor boxes
    const actorsG = svgEl("g");
    for (const a of l.actors) {
        actorsG.appendChild(svgEl("line", { x1: a.x, y1: SEQ_TOP, x2: a.x, y2: bottom, class: "lifeline" }));
        const g = svgEl("g", { class: "actor", "data-anchor": a.id, transform: `translate(${a.x - a.w / 2} ${SEQ_TOP - 34})` });
        g.appendChild(svgEl("title", {}, a.label));
        g.appendChild(svgEl("rect", { width: a.w, height: 30, rx: 8 }));
        g.appendChild(svgEl("text", { x: a.w / 2, y: 19.5, "text-anchor": "middle" }, a.label));
        const chip = codeChip(ctx, a.id, a.w - 32, 15);
        if (chip)
            g.appendChild(chip);
        actorsG.appendChild(g);
    }
    svg.appendChild(actorsG);
    // steps
    const stepsG = svgEl("g");
    v.steps.forEach((s, i) => {
        if (!posOf.has(i))
            return; // hidden at this dial level
        const a = byId.get(s.from);
        const b = byId.get(s.to);
        const y = l.steps[i].y;
        if (!a || !b)
            return; // validation forbids dangling steps
        const g = svgEl("g", { class: `step ${s.kind ?? "call"}`, "data-step": i });
        if (s.id)
            g.setAttribute("data-anchor", s.id);
        const end = s.kind === "async" ? "async" : "call";
        if (a.id === b.id) {
            // self message: a small loop to the right
            const d = `M ${a.x} ${y - 10} C ${a.x + 46} ${y - 12}, ${a.x + 46} ${y + 12}, ${a.x + 7} ${y + 10}`;
            g.appendChild(svgEl("path", { d, class: "msg", "marker-end": `url(#${uid}-${end})` }));
        }
        else {
            const dir = b.x > a.x ? 1 : -1;
            g.appendChild(svgEl("line", {
                x1: a.x, y1: y, x2: b.x - 7 * dir, y2: y, class: "msg", "marker-end": `url(#${uid}-${end})`,
            }));
        }
        const mx = a.id === b.id ? a.x + 52 : (a.x + b.x) / 2;
        const anchor = a.id === b.id ? "start" : "middle";
        g.appendChild(svgEl("text", { x: mx, y: y - 7, "text-anchor": anchor, class: "slabel" }, s.label));
        if (s.alt) {
            g.appendChild(svgEl("text", { x: mx, y: y + 15, "text-anchor": anchor, class: "alt" }, `⑂ ${s.alt}`));
        }
        const chip = codeChip(ctx, s.id ?? "", Math.min(a.x, b.x) - 44, y);
        if (chip)
            g.appendChild(chip);
        stepsG.appendChild(g);
    });
    svg.appendChild(stepsG);
    // step control: an HTML bar under the picture — back, the count and the
    // current step's label, forward — sized for a finger at any zoom; clicking
    // a step jumps to it. Stepping walks the drawn subset only.
    let shown = 0;
    const total = drawn.length;
    const wrap = document.createElement("div");
    wrap.className = "vis-seq-body";
    wrap.appendChild(svg);
    const ctrl = document.createElement("div");
    ctrl.className = "seq-ctrl";
    const mkBtn = (cls, label, name) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = cls;
        b.title = b.ariaLabel = label;
        b.innerHTML = icon(name, 16);
        return b;
    };
    const back = mkBtn("seq-back", "previous step (shift+space)", "chevronLeft");
    const fwd = mkBtn("seq-fwd", "next step (space)", "chevronRight");
    const counter = document.createElement("span");
    counter.className = "count";
    const now = document.createElement("span");
    now.className = "now";
    ctrl.append(back, counter, fwd, now);
    wrap.appendChild(ctrl);
    const apply = () => {
        stepsG.querySelectorAll(".step").forEach((g) => {
            const pos = posOf.get(Number(g.getAttribute("data-step"))) ?? -1;
            g.classList.toggle("done", pos >= 0 && pos < shown);
            g.classList.toggle("cur", pos === shown - 1);
        });
        counter.textContent = `${shown}/${total}`;
        const cur = shown > 0 ? v.steps[drawn[shown - 1]] : undefined;
        now.textContent = cur ? cur.label : total ? "step through the calls" : "";
        back.disabled = shown <= 0;
        fwd.disabled = shown >= total;
    };
    // every reveal — a click, space, the step buttons — names the current
    // step to the host, which selects it and opens its code
    const announce = () => {
        svg.dispatchEvent(new CustomEvent("seqstep", { bubbles: true, detail: { id: seqCurrentId(shown, drawn, v.steps) } }));
    };
    const step = (delta) => { shown = seqAdvance(shown, delta, total); apply(); announce(); };
    back.addEventListener("click", (e) => { e.stopPropagation(); step(-1); });
    fwd.addEventListener("click", (e) => { e.stopPropagation(); step(1); });
    stepsG.addEventListener("click", (e) => {
        const g = e.target.closest(".step");
        if (!g)
            return;
        const pos = posOf.get(Number(g.getAttribute("data-step")));
        if (pos === undefined)
            return;
        e.preventDefault(); // handled here: the host must not toggle the selection off again
        shown = pos + 1;
        apply();
        announce();
    });
    wrap.addEventListener("stepvisual", (e) => {
        step(e.detail.delta);
    });
    apply();
    return wrap;
}
visualRenderers.sequence = renderSequenceVisual;
// timeline — lanes on one shared clock, a scrubber, precomputed what-if
// states. Axis math and state normalization are pure (test/timeline.test.ts).
function tlParseAt(at) {
    if (typeof at === "number")
        return at;
    const m = /^(\d+):(\d\d):(\d\d)$/.exec(at);
    if (m)
        return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    const n = Number(at);
    return Number.isFinite(n) ? n : 0;
}
function tlStatesOf(v) {
    if (!v.states || v.states.length === 0) {
        return {
            states: [{ name: "all", label: "", events: v.events ?? [] }],
            defaultIndex: 0,
        };
    }
    const states = v.states.map((s) => ({ name: s.name, label: s.label ?? s.name, events: s.events }));
    const di = v.states.findIndex((s) => s.default === true);
    return { states, defaultIndex: di >= 0 ? di : 0 };
}
function tlAxis(v) {
    const times = [];
    for (const s of tlStatesOf(v).states)
        for (const e of s.events)
            times.push(tlParseAt(e.at));
    if (times.length === 0)
        return { min: 0, max: 1 };
    const min = Math.min(...times);
    const max = Math.max(...times);
    return { min, max: max > min ? max : min + 1 };
}
// tlDrawnLanes: the lanes drawn at a dial level. Lane rows keep the full
// document's positions; a hidden lane leaves its row empty.
function tlDrawnLanes(v, level) {
    return v.lanes.filter((l) => visibleAt(level, l.level));
}
// tlDrawnEvents: the events of one event set drawn at a dial level — the
// event's own level, and its lane, must be visible. The scrubber and space
// stepping walk these only.
function tlDrawnEvents(v, events, level) {
    const hiddenLanes = new Set(v.lanes.filter((l) => !visibleAt(level, l.level)).map((l) => l.id));
    return events.filter((e) => visibleAt(level, e.level) && !hiddenLanes.has(e.lane));
}
function tlWeightR(weight, maxWeight) {
    const FLOOR = 4;
    if (!weight || weight <= 0 || maxWeight <= 0)
        return FLOOR;
    return FLOOR + 10 * Math.sqrt(weight / maxWeight);
}
function tlFmt(seconds, clock) {
    if (!clock)
        return String(Math.round(seconds * 100) / 100);
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
// --- rendering ---
function renderTimelineVisual(v, ctx) {
    const level = ctx.level ?? "standard";
    const { states, defaultIndex } = tlStatesOf(v);
    // Geometry (axis, lane rows) comes from the full document, so nothing
    // moves when the dial turns; the level only filters what is drawn.
    const axis = tlAxis(v);
    const drawnLaneIds = new Set(tlDrawnLanes(v, level).map((l) => l.id));
    const clock = states.some((s) => s.events.some((e) => typeof e.at === "string" && e.at.includes(":")));
    const maxWeight = Math.max(0, ...states.flatMap((s) => s.events.map((e) => e.weight ?? 0)));
    const PADL = 16, LANE_H = 64, TOP = 14;
    const labelW = Math.max(...v.lanes.map((l) => l.label.length)) * 7 + 24;
    const plotW = 560;
    const w = PADL + labelW + plotW + 30;
    const h = TOP + v.lanes.length * LANE_H + 30;
    const x = (tsec) => PADL + labelW + ((tsec - axis.min) / (axis.max - axis.min)) * plotW;
    const laneY = new Map(v.lanes.map((l, i) => [l.id, TOP + i * LANE_H + LANE_H / 2]));
    const wrap = document.createElement("div");
    wrap.className = "vis-tl";
    // what-if state toggle (only when the document declares states)
    let stateIdx = defaultIndex;
    let cursor = axis.max;
    const head = document.createElement("div");
    head.className = "tl-head";
    if (v.states && states.length > 1) {
        states.forEach((s, i) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "tl-state";
            b.textContent = s.label;
            b.addEventListener("click", (e) => {
                e.stopPropagation();
                stateIdx = i;
                drawEvents();
                applyCursor();
                head.querySelectorAll(".tl-state").forEach((el, j) => el.classList.toggle("on", j === stateIdx));
            });
            head.appendChild(b);
        });
    }
    wrap.appendChild(head);
    const svg = svgEl("svg", {
        viewBox: `0 0 ${w} ${h}`, class: "tl-plot",
        preserveAspectRatio: "xMidYMid meet", role: "img",
    });
    // lanes
    const lanesG = svgEl("g");
    v.lanes.forEach((l) => {
        if (!drawnLaneIds.has(l.id))
            return; // hidden at this dial level
        const y = laneY.get(l.id);
        lanesG.appendChild(svgEl("line", { x1: PADL + labelW, y1: y, x2: PADL + labelW + plotW, y2: y, class: "lane" }));
        lanesG.appendChild(svgEl("text", { x: PADL, y: y + 4, class: "lane-label" }, l.label));
    });
    svg.appendChild(lanesG);
    // axis ticks
    const axisG = svgEl("g", { class: "axis" });
    const tickY = TOP + v.lanes.length * LANE_H + 12;
    axisG.appendChild(svgEl("text", { x: PADL + labelW, y: tickY, "text-anchor": "start" }, tlFmt(axis.min, clock)));
    axisG.appendChild(svgEl("text", { x: PADL + labelW + plotW, y: tickY, "text-anchor": "end" }, tlFmt(axis.max, clock)));
    svg.appendChild(axisG);
    // cursor line
    const cursorLine = svgEl("line", { y1: TOP - 6, y2: TOP + v.lanes.length * LANE_H, class: "cursor" });
    svg.appendChild(cursorLine);
    const eventsG = svgEl("g");
    svg.appendChild(eventsG);
    function drawEvents() {
        eventsG.innerHTML = "";
        for (const e of tlDrawnEvents(v, states[stateIdx].events, level)) {
            const y = laneY.get(e.lane);
            if (y === undefined)
                continue; // validation forbids dangling lanes
            const ex = x(tlParseAt(e.at));
            const g = svgEl("g", { class: "ev", "data-at": tlParseAt(e.at) });
            if (e.id)
                g.setAttribute("data-anchor", e.id);
            g.appendChild(svgEl("title", {}, `${tlFmt(tlParseAt(e.at), clock)} — ${e.label}${e.weight ? ` (${e.weight})` : ""}`));
            g.appendChild(svgEl("circle", { cx: ex, cy: y, r: tlWeightR(e.weight, maxWeight) }));
            const above = y - tlWeightR(e.weight, maxWeight) - 6;
            // A centred label would clip past the plot edges near either end of the
            // axis, so it flips to grow inward instead.
            const half = e.label.length * 3.4;
            const right = PADL + labelW + plotW;
            const anchor = ex + half > right + 24 ? "end" : ex - half < PADL + labelW - 8 ? "start" : "middle";
            g.appendChild(svgEl("text", { x: ex, y: above, "text-anchor": anchor, class: "ev-label" }, e.label));
            if (e.id) {
                // the chip sits to the event's right unless that would leave the plot
                const chip = codeChip(ctx, e.id, ex + 34 > right + 24 ? ex - 34 : ex + 8, y + 16);
                if (chip)
                    g.appendChild(chip);
            }
            eventsG.appendChild(g);
        }
    }
    function applyCursor() {
        const cx = x(cursor);
        cursorLine.setAttribute("x1", String(cx));
        cursorLine.setAttribute("x2", String(cx));
        eventsG.querySelectorAll(".ev").forEach((g) => {
            const at = Number(g.getAttribute("data-at"));
            g.classList.toggle("pending", at > cursor);
        });
        range.value = String(cursor);
    }
    wrap.appendChild(svg);
    // the scrubber: a native range input over the same axis
    const range = document.createElement("input");
    range.type = "range";
    range.className = "tl-scrub";
    range.min = String(axis.min);
    range.max = String(axis.max);
    range.step = String((axis.max - axis.min) / 200);
    range.value = String(cursor);
    range.title = "scrub time";
    range.style.marginLeft = `${((PADL + labelW) / w) * 100}%`;
    range.style.width = `${(plotW / w) * 100}%`;
    range.addEventListener("input", () => {
        cursor = Number(range.value);
        applyCursor();
    });
    range.addEventListener("click", (e) => e.stopPropagation());
    wrap.appendChild(range);
    // space steps the cursor between distinct event times
    wrap.addEventListener("stepvisual", (e) => {
        const delta = e.detail.delta;
        const times = [...new Set(tlDrawnEvents(v, states[stateIdx].events, level).map((ev) => tlParseAt(ev.at)))].sort((a, b) => a - b);
        const next = delta > 0 ? times.find((t) => t > cursor) : [...times].reverse().find((t) => t < cursor);
        cursor = next ?? (delta > 0 ? axis.max : axis.min);
        applyCursor();
    });
    if (head.firstElementChild)
        head.children[stateIdx].classList.add("on");
    drawEvents();
    applyCursor();
    return wrap;
}
visualRenderers.timeline = renderTimelineVisual;
// compare — before vs after, visually paired with a flip. Metric alignment
// and content-kind detection are pure (test/compare.test.ts). Ref sides show
// the code of the nibble ref anchored to the side's id ("before"/"after"),
// fetched from the same endpoint the drawer uses.
function cmpContentKind(side) {
    const c = side.content;
    if ("ref" in c)
        return "ref";
    if ("map" in c)
        return "map";
    return "metrics";
}
function cmpMetricsOf(side) {
    const c = side.content;
    return Array.isArray(c.metrics) ? c.metrics : [];
}
function cmpMetricRows(before, after) {
    const b = cmpMetricsOf(before);
    const a = cmpMetricsOf(after);
    const afterByName = new Map(a.map((m) => [m.name, m]));
    const rows = b.map((m) => ({ name: m.name, before: m, after: afterByName.get(m.name) }));
    for (const m of a) {
        if (!b.some((x) => x.name === m.name))
            rows.push({ name: m.name, after: m });
    }
    return rows;
}
// --- rendering ---
function cmpEsc(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function cmpMetricCell(m) {
    if (!m)
        return `<span class="none">—</span>`;
    return `<b>${cmpEsc(String(m.value))}</b>${m.unit ? ` <span class="unit">${cmpEsc(m.unit)}</span>` : ""}`;
}
function cmpSideHead(id, side, ctx) {
    const head = document.createElement("div");
    head.className = "cmp-label";
    const name = document.createElement("span");
    name.setAttribute("data-anchor", id);
    name.textContent = side.label;
    head.appendChild(name);
    const meta = ctx.anchored.has(id) ? ctx.refs[ctx.anchored.get(id)] : undefined;
    if (meta?.trust) {
        const b = document.createElement("span");
        b.className = `trust ${meta.trust.level}`;
        b.textContent = meta.trust.level === "shifted"
            ? `shifted ${meta.trust.shift > 0 ? "+" : ""}${meta.trust.shift}`
            : meta.trust.level;
        head.appendChild(b);
    }
    const chip = codeChipHTML(ctx, id);
    if (chip)
        head.appendChild(chip);
    return head;
}
function cmpPane(id, v, ctx) {
    const side = v[id];
    const pane = document.createElement("div");
    pane.className = `cmp-pane ${id}`;
    pane.appendChild(cmpSideHead(id, side, ctx));
    const kind = cmpContentKind(side);
    if (kind === "map") {
        // nested map, rendered by the map renderer at pane size
        const m = side.content.map;
        if (Array.isArray(m.nodes))
            pane.appendChild(renderMapVisual(m, ctx));
    }
    else if (kind === "ref") {
        const refStr = side.content.ref;
        const body = document.createElement("div");
        body.className = "cmp-code mono";
        const refIdx = ctx.anchored.get(id);
        if (refIdx === undefined) {
            // no nibble ref anchored to this side: the bare ref text
            body.classList.add("bare");
            body.textContent = refStr;
        }
        else {
            body.textContent = refStr; // placeholder until the fetch lands
            void fetch(`api/code?n=${ctx.n}&ref=${refIdx}`)
                .then((r) => (r.ok ? r.json() : null))
                .then((resp) => {
                if (!resp)
                    return;
                if (resp.why) {
                    body.textContent = `⚠ ${resp.why}`;
                    return;
                }
                const hl = highlightLines(resp.path, resp.lines.map((l) => l.text));
                body.innerHTML = resp.lines
                    .map((l, i) => `<div class="ln${l.in ? " in" : ""}"><span class="no">${l.no}</span><span>${hl[i]}</span></div>`)
                    .join("");
            })
                .catch(() => undefined);
        }
        pane.appendChild(body);
    }
    else {
        // metrics: this side's column of the shared rows, aligned by row order
        const rows = cmpMetricRows(v.before, v.after);
        const grid = document.createElement("div");
        grid.className = "cmp-metrics";
        grid.innerHTML = rows
            .map((r) => `<div class="mrow"><span class="mname">${cmpEsc(r.name)}</span><span class="mval">${cmpMetricCell(r[id])}</span></div>`)
            .join("");
        pane.appendChild(grid);
    }
    return pane;
}
function renderCompareVisual(v, ctx) {
    const wrap = document.createElement("div");
    wrap.className = "vis-cmp";
    const panes = document.createElement("div");
    panes.className = "cmp-panes";
    panes.appendChild(cmpPane("before", v, ctx));
    panes.appendChild(cmpPane("after", v, ctx));
    wrap.appendChild(panes);
    // the flip: shifts attention between the sides (before → after → both)
    const flip = document.createElement("button");
    flip.type = "button";
    flip.className = "cmp-flip";
    flip.innerHTML = `${icon("flip", 15)}<span>flip</span>`;
    const order = ["after", "before", null];
    let i = -1;
    flip.addEventListener("click", (e) => {
        e.stopPropagation();
        i = (i + 1) % order.length;
        panes.classList.toggle("focus-before", order[i] === "before");
        panes.classList.toggle("focus-after", order[i] === "after");
    });
    wrap.appendChild(flip);
    wrap.addEventListener("stepvisual", () => flip.click());
    return wrap;
}
visualRenderers.compare = renderCompareVisual;
// The not-shown ledger card — the last card of a diff plate: the hunks no
// nibble referenced, grouped by file, each openable in the drawer and open
// to review comments. Pure seam functions up top (covered by
// test/ledger.test.ts); DOM rendering below, used by the shell only.
// fileRowId is a row's stable id on the card — also the second half of its
// comment target, so the agent reads `ledger:src/b.ts` straight back to a
// file of the diff. Deleted-lines rows carry #base: same file, other side.
function fileRowId(row) {
    return row.side === "base" ? `${row.path}#base` : row.path;
}
// ledgerFileLabel is the row's summary: side, the uncovered hunks' line
// ranges (first three, then a count), summed +/− over the whole file. A
// fully covered row lists no ranges; binary files have no lines to range.
function ledgerFileLabel(row) {
    if (row.binary)
        return `${row.side} · binary`;
    const range = (h) => h.end > h.start ? `${h.start}–${h.end}` : `${h.start}`;
    const unshown = row.hunks.filter((h) => !h.covered);
    let ranges = unshown.slice(0, 3).map(range).join(", ");
    if (unshown.length > 3)
        ranges += ` +${unshown.length - 3} more`;
    const where = ranges ? ` ${ranges}` : "";
    return `${row.side}${where} · +${row.added} −${row.removed}`;
}
// ledgerBadge marks how much of a row the walkthrough showed: everything,
// a part, or nothing (no badge — the row speaks for itself).
function ledgerBadge(row) {
    if (row.coveredCount === row.hunks.length)
        return "shown";
    if (row.coveredCount > 0)
        return `${row.coveredCount}/${row.hunks.length} shown`;
    return "";
}
// ledgerTree nests the file rows under their directories, first-appearance
// order, collapsing every directory that holds nothing but one directory.
function ledgerTree(rows) {
    const root = { name: "", dirs: [], files: [] };
    for (const row of rows) {
        const parts = row.path.split("/");
        let dir = root;
        for (const part of parts.slice(0, -1)) {
            let next = dir.dirs.find((d) => d.name === part);
            if (!next) {
                next = { name: part, dirs: [], files: [] };
                dir.dirs.push(next);
            }
            dir = next;
        }
        dir.files.push({ name: parts[parts.length - 1], row });
    }
    const collapse = (dir) => {
        while (dir.dirs.length === 1 && dir.files.length === 0 && dir.name !== "") {
            dir = { ...dir.dirs[0], name: `${dir.name}/${dir.dirs[0].name}` };
        }
        dir.dirs = dir.dirs.map(collapse);
        return dir;
    };
    root.dirs = root.dirs.map(collapse);
    return root;
}
// ledgerFileRows groups hunks into one row per (path, side) pair,
// first-appearance order.
function ledgerFileRows(hunks) {
    const rows = [];
    const byKey = new Map();
    for (const hunk of hunks) {
        const key = `${hunk.side}\n${hunk.path}`;
        let row = byKey.get(key);
        if (!row) {
            row = { path: hunk.path, side: hunk.side, binary: false, added: 0, removed: 0, coveredCount: 0, hunks: [] };
            byKey.set(key, row);
            rows.push(row);
        }
        row.hunks.push(hunk);
        row.added += hunk.added;
        row.removed += hunk.removed;
        row.binary = row.binary || hunk.binary === true;
        if (hunk.covered)
            row.coveredCount++;
    }
    return rows;
}
function ledgerFullyCovered(l) {
    return l.shown === l.total;
}
// cardCount: the strip's cards — the nibbles, plus the ledger card when the
// plate carries a ledger (even an empty one: full coverage is still said).
function cardCount(nibbles, ledger) {
    return nibbles + (ledger ? 1 : 0);
}
// ledgerCommentTarget: comments pin to the ledger as a whole, or to one
// file row selected on the ledger card.
function ledgerCommentTarget(sel, ledgerCard) {
    return sel && sel.card === ledgerCard ? `ledger:${sel.id}` : "ledger";
}
// --- rendering (DOM; the shell appends the result to the strip) ---
// renderLedgerBody builds the ledger card's content. File rows carry
// data-anchor (the host's selection/comment wiring picks them up) and a
// data-ledger-path chip the shell wires to the ledger drawer.
function renderLedgerBody(l) {
    const body = document.createElement("div");
    body.className = "ledger-body";
    const count = document.createElement("p");
    count.className = "ledger-count";
    if (ledgerFullyCovered(l)) {
        count.textContent = l.total === 0
            ? "the diff was empty — nothing to show"
            : `every hunk of the diff was shown (${l.shown} of ${l.total})`;
        count.classList.add("covered");
        body.appendChild(count);
        if (l.hunks.length > 0) {
            body.appendChild(renderLedgerDir(ledgerTree(ledgerFileRows(l.hunks)), true));
        }
        return body;
    }
    count.textContent = `${l.total - l.shown} of ${l.total} hunks never came up — worth a look before you answer`;
    body.appendChild(count);
    body.appendChild(renderLedgerDir(ledgerTree(ledgerFileRows(l.hunks)), true));
    return body;
}
// renderLedgerDir renders one directory of the ledger tree: its name, its
// subdirectories, then its file rows.
function renderLedgerDir(dir, root) {
    const el = document.createElement("div");
    el.className = root ? "ledger-tree" : "ledger-dir";
    if (!root) {
        const name = document.createElement("div");
        name.className = "ledger-dirname mono";
        name.textContent = dir.name + "/";
        el.appendChild(name);
    }
    for (const sub of dir.dirs)
        el.appendChild(renderLedgerDir(sub, false));
    for (const f of dir.files) {
        const row = document.createElement("div");
        row.className = "ledger-file";
        row.setAttribute("data-anchor", fileRowId(f.row));
        row.setAttribute("role", "button");
        row.setAttribute("tabindex", "0");
        const name = document.createElement("span");
        name.className = "ledger-path mono";
        name.textContent = f.name + (f.row.side === "base" ? " (deleted lines)" : "");
        row.appendChild(name);
        const badge = ledgerBadge(f.row);
        if (badge) {
            const b = document.createElement("span");
            b.className = "ledger-badge" + (badge === "shown" ? " covered" : "");
            b.textContent = badge;
            row.appendChild(b);
        }
        const label = document.createElement("span");
        label.className = "ledger-meta";
        label.textContent = ledgerFileLabel(f.row);
        row.appendChild(label);
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "code-chip-h";
        chip.dataset.ledgerPath = f.row.path;
        chip.dataset.ledgerSide = f.row.side;
        chip.textContent = "</>";
        chip.title = "open this file's hunks";
        row.appendChild(chip);
        el.appendChild(row);
    }
    return el;
}
// Live reading: the pure decisions behind streaming, kept out of the DOM so
// the node test build can exercise them. app.ts owns the wiring.
// nibbles counts the walkthrough; answers, the answer cards added after the
// seal.
function progressLabel(open, nibbles, total, answers = 0) {
    if (open) {
        return { text: `${nibbles} nibble${nibbles === 1 ? "" : "s"} · still being written`, live: true };
    }
    const more = answers > 0 ? ` · ${answers} answer${answers === 1 ? "" : "s"}` : "";
    return { text: `${nibbles} of ${total} · sealed${more}`, live: false };
}
function plateShape(nibbles, open, thread, ledger) {
    return { nibbles: nibbles.map((n) => JSON.stringify(n)), open, thread: JSON.stringify(thread ?? null), ledger };
}
// arrivalPlan: append only when the shown plate is a strict prefix of the
// new one — new nibbles at the end, or the ledger card (and sealed state)
// arriving at the seal. A reload where only the thread differs (a reply, a
// new round) patches the conversation in place; the strip is untouched.
// Anything else that differs rebuilds wholesale; identical shapes do
// nothing.
function arrivalPlan(prev, next) {
    if (!prev)
        return "rebuild";
    const threadMoved = prev.thread !== next.thread;
    const cardsPlan = cardsArrivalPlan(prev, next);
    if (!threadMoved)
        return cardsPlan;
    return cardsPlan === "none" ? "thread" : "rebuild";
}
function cardsArrivalPlan(prev, next) {
    if (next.nibbles.length < prev.nibbles.length)
        return "rebuild";
    for (let i = 0; i < prev.nibbles.length; i++) {
        if (prev.nibbles[i] !== next.nibbles[i])
            return "rebuild";
    }
    if (prev.ledger && !next.ledger)
        return "rebuild";
    // The ledger card sits after the last nibble: nibbles arriving once it is
    // on screen would land at its index, so that malformed stream rebuilds.
    if (prev.ledger && next.nibbles.length > prev.nibbles.length)
        return "rebuild";
    const grew = next.nibbles.length > prev.nibbles.length || (!prev.ledger && next.ledger);
    if (grew || prev.open !== next.open)
        return "append";
    return "none";
}
function latestWins() {
    let seq = 0;
    return {
        begin: () => ++seq,
        isCurrent: (token) => token === seq,
    };
}
// --- stepping the camera ---
// stepCard: the card a step lands on — clamped to the strip, and 0 on an
// empty strip (the ghost holds the camera until the first card lands).
function stepCard(active, delta, count) {
    if (count <= 0)
        return 0;
    return Math.max(0, Math.min(count - 1, active + delta));
}
// The chat: the pure decisions behind the conversation panel — reassembling
// threads from the server's rounds, placing drafts, mapping targets to
// cards and elements, counting badges, and wording the turn. No DOM here:
// the node test build exercises it; app.ts owns the rendering.
const NEW_THREAD = "new:";
// buildThreads reassembles the conversation: one thread per opener in the
// order the openers were written, replies and follow-ups interleaved round
// by round, drafts appended to the thread they continue — or grouped by
// target into a new thread at the end when no sent thread exists for it.
function buildThreads(thread, drafts) {
    const out = [];
    const index = new Map();
    const agentTurn = thread?.turn === "agent";
    for (const r of thread?.rounds ?? []) {
        r.comments.forEach((c, i) => {
            const key = c.thread ?? c.id;
            let ti = index.get(key);
            if (ti === undefined) {
                ti = out.length;
                index.set(key, ti);
                const th = { key, id: key, target: c.target ?? "", messages: [], awaiting: false };
                if (c.ref) {
                    th.ref = c.ref;
                    th.lines = c.ref.ref;
                }
                out.push(th);
            }
            const th = out[ti];
            th.messages.push({ from: "reader", round: r.n, id: c.id, text: c.text });
            if (c.reply) {
                th.messages.push({
                    from: "agent", round: r.n, text: c.reply.text, refs: c.reply.refs,
                    because: c.reply.because, at: { round: r.n, comment: i + 1 },
                });
                th.awaiting = false;
            }
            else {
                th.awaiting = agentTurn;
            }
        });
    }
    for (const d of drafts) {
        let ti;
        if (d.thread !== undefined)
            ti = index.get(d.thread);
        if (ti === undefined) {
            const key = d.thread !== undefined ? d.thread : NEW_THREAD + (d.target ?? "") + "|" + (d.ref ?? "");
            ti = index.get(key);
            if (ti === undefined) {
                ti = out.length;
                index.set(key, ti);
                const th = { key, id: null, target: d.target ?? "", messages: [], awaiting: false };
                if (d.ref)
                    th.lines = d.ref;
                out.push(th);
            }
        }
        out[ti].messages.push({ from: "draft", text: d.text, draftKey: d.key });
    }
    return out;
}
// sentThreadOn: the sent thread (opener id) a place already has, if any — a
// new message there continues it rather than opening a second. A place is
// a target plus the lines: other lines of the same element are elsewhere.
function sentThreadOn(threads, target, lines) {
    for (const th of threads) {
        if (th.id !== null && th.target === target && (th.lines ?? "") === (lines ?? ""))
            return th.id;
    }
    return null;
}
// draftComments turns drafts into the review's comments: a follow-up carries
// its thread and no target of its own; an opener carries its target and, on
// lines, the ref the reader built — the server verifies and fingerprints it.
function draftComments(drafts) {
    return drafts.map((d) => {
        if (d.thread !== undefined)
            return { thread: d.thread, text: d.text };
        return { ...(d.target ? { target: d.target } : {}), ...(d.ref ? { ref: { ref: d.ref } } : {}), text: d.text };
    });
}
// selectLine: the gutter's reducer. A click selects one line; with shift it
// extends the selection to a contiguous range either way; clicking the
// only selected line clears; clicking inside a range narrows to that line.
function selectLine(cur, no, extend) {
    if (cur && extend)
        return { start: Math.min(cur.start, no), end: Math.max(cur.end, no) };
    if (cur && cur.start === no && cur.end === no)
        return null;
    return { start: no, end: no };
}
// lineRef: the ref string for selected lines of a drawer — its address
// (from the server) and the numbers it showed; the server parses it.
function lineRef(at, sel) {
    return sel.end > sel.start ? `${at}:${sel.start}-${sel.end}` : `${at}:${sel.start}`;
}
// linesLabel: `<path>:<range>` out of a ref string, for a chip or a label —
// the only grammar the reader reads, and only to show it.
function linesLabel(ref) {
    const m = /^diff:([^@\s]+)@[^:\s]*:(\d+(?:-\d+)?)/.exec(ref);
    if (m)
        return `${m[1]}:${m[2]}`;
    const i = ref.indexOf(" ");
    return i > 0 ? ref.slice(0, i) : ref;
}
// destinationLabel: what the composer says it writes — a new thread on the
// lines in the target, or a reply in the thread there.
function destinationLabel(kind, target, lines) {
    const name = target || "plate";
    if (kind === "reply")
        return lines ? `reply in ${name} · ${linesLabel(lines)}` : `reply in ${name}`;
    return lines ? `new thread on ${linesLabel(lines)} in ${name}` : `new thread on ${name}`;
}
// drawerBadges: for a drawer showing `at`'s lines, the threads on lines of
// it — badged on the first shown line of each thread's trust-resolved
// range (shifted follows the code; stale keeps the original range, which is
// what the drawer shows for it too).
function drawerBadges(threads, at, shown) {
    const out = new Map();
    for (const th of threads) {
        const r = th.ref;
        if (!r || r.at !== at)
            continue;
        const start = r.trust.level === "shifted" ? r.trust.line : r.start;
        const end = start + (r.end - r.start);
        const first = shown.find((no) => no >= start && no <= end);
        if (first === undefined)
            continue;
        const cur = out.get(first);
        if (cur)
            cur.count += th.messages.length;
        else
            out.set(first, { count: th.messages.length, key: th.key });
    }
    return out;
}
// stripOrder: the cards in reading order — the walkthrough's nibbles and
// the ledger that ends a diff plate's walkthrough, with each answer card
// (a nibble carrying `answers`) right after the card its comment is on:
// targetOf maps the answered comment's id to its thread's target. Answers
// to the same card follow it in number order; an answer whose target names
// no card (untargeted, unknown) goes last. A card's index on the strip is
// its index here.
function stripOrder(nibbles, hasLedger, targetOf) {
    const out = [];
    nibbles.forEach((nb, i) => { if (!nb.answers)
        out.push({ kind: "nibble", nibble: i }); });
    if (hasLedger)
        out.push({ kind: "ledger" });
    const after = new Map(); // inserted answer card → the card index it hangs off (by identity)
    nibbles.forEach((nb, i) => {
        if (!nb.answers)
            return;
        const card = { kind: "nibble", nibble: i };
        const target = targetOf(nb.answers);
        const anchor = target ? cardOfTarget(target, out) : null; // untargeted: no card to hang off
        if (anchor === null) {
            out.push(card);
            return;
        }
        // skip the answers already hanging off the same card
        let at = anchor + 1;
        const anchorCard = out[anchor];
        while (at < out.length && out[at].kind === "nibble" && after.get(out[at].nibble) === cardKey(anchorCard))
            at++;
        out.splice(at, 0, card);
        after.set(i, cardKey(anchorCard));
    });
    return out;
}
// cardKey: a stable name for a card — its nibble index, or -1 for the ledger.
function cardKey(c) {
    return c.kind === "ledger" ? -1 : c.nibble;
}
// cardOfNibble: the card holding the nibble at index i, or null.
function cardOfNibble(order, i) {
    const c = order.findIndex((x) => x.kind === "nibble" && x.nibble === i);
    return c < 0 ? null : c;
}
// cardOfTarget: which card a target lives on — nibble N's card for n<N>…,
// the ledger card for ledger…, the first card for an untargeted comment,
// null for a nibble the plate does not have.
function cardOfTarget(target, order) {
    if (!target)
        return order.length > 0 ? 0 : null;
    if (target.startsWith("ledger")) {
        const c = order.findIndex((x) => x.kind === "ledger");
        return c < 0 ? null : c;
    }
    const m = /^n(\d+)(?::|$)/.exec(target);
    if (!m)
        return null;
    return cardOfNibble(order, Number(m[1]) - 1);
}
// answersOnNibble: the numbers of the answer cards written to answer a
// comment on nibble n (the whole card or one of its elements), in number
// order — what the questioned card links to.
function answersOnNibble(n, nibbles, targetOf) {
    return nibbles.filter((nb) => {
        if (!nb.answers)
            return false;
        const m = /^n(\d+)(?::|$)/.exec(targetOf(nb.answers) ?? "");
        return m !== null && Number(m[1]) === n;
    }).map((nb) => nb.n);
}
// threadOfComment: the key of the thread holding the reader's comment id —
// an opener's own, or its opener's for a follow-up — or null.
function threadOfComment(threads, id) {
    const th = threads.find((t) => t.messages.some((m) => m.from === "reader" && m.id === id));
    return th ? th.key : null;
}
// answerCardsFor: the numbers of the answer cards written to answer any
// comment of the thread, in number order.
function answerCardsFor(th, nibbles) {
    const ids = new Set(th.messages.filter((m) => m.from === "reader" && m.id).map((m) => m.id));
    return nibbles.filter((nb) => nb.answers !== undefined && ids.has(nb.answers)).map((nb) => nb.n);
}
// anchorOfTarget: the element id a target names on its card, or null for a
// whole-card target (n2, ledger, untargeted).
function anchorOfTarget(target) {
    if (!target)
        return null;
    if (target.startsWith("ledger:"))
        return target.slice("ledger:".length) || null;
    const i = target.indexOf(":");
    return i > 0 ? target.slice(i + 1) || null : null;
}
function badgeCounts(threads, order) {
    const cards = new Map();
    const elements = new Map();
    const keys = new Map();
    for (const th of threads) {
        const card = cardOfTarget(th.target, order);
        if (card === null)
            continue;
        const n = th.messages.length;
        cards.set(card, (cards.get(card) ?? 0) + n);
        const id = anchorOfTarget(th.target);
        if (id) {
            const k = `${card}:${id}`;
            elements.set(k, (elements.get(k) ?? 0) + n);
            if (!keys.has(k))
                keys.set(k, th.key);
        }
    }
    return { cards, elements, keys };
}
// Worded as a chat, not a ledger: no round numbers, just whose turn it is.
function turnLabel(thread, justSent) {
    const last = thread && thread.rounds.length ? thread.rounds[thread.rounds.length - 1] : null;
    if (!thread || !last)
        return { text: "write on anything, then send", locked: false };
    if (last.comments.length === 0) {
        // done is no end: the agent moved on, the chat stays open
        return { text: justSent ? "sent done — the agent moved on; write again any time" : "done was sent — write again any time", locked: false };
    }
    if (thread.turn === "agent") {
        const of = last.comments.length;
        const answered = last.comments.filter((c) => c.reply).length;
        const head = justSent ? "sent — the agent is answering" : "the agent is answering";
        return { text: `${head} · ${answered} of ${of}`, locked: true };
    }
    return { text: "your turn — reply, or write elsewhere", locked: false };
}
// sendLabel: what the send button does right now — this message, plus any
// held drafts. There is no done button: silence is done.
function sendLabel(drafts) {
    return drafts ? `Send ${drafts > 1 ? `+${drafts}` : "+1"}` : "Send";
}
// composerLock: before the first card lands there is nothing to write on,
// whatever the turn says — the composer waits, locked, and says why.
function composerLock(cards, turn) {
    if (cards === 0)
        return { text: "the first nibble hasn't landed yet — the chat opens with it", locked: true };
    return turn;
}
// railSegments: the top bar's rail — each card as a numbered, clickable
// segment: the active one marked, the visited ones distinct from those
// still ahead, and the card's message count as a badge.
function railSegments(cards, active, read, counts) {
    return cards.map((c, i) => {
        const badge = counts.get(i) ?? 0;
        return {
            label: c.label,
            state: i === active ? "on" : read.has(i) ? "read" : "",
            badge,
            title: badge ? `${c.name} · ${badge} message${badge > 1 ? "s" : ""}` : c.name,
        };
    });
}
// The shell's pure decisions, kept out of the DOM so the node test build
// can exercise them: what esc closes first, the fullscreen stage's
// controls, and the fold on the plate description. app.ts owns the wiring.
// escAction: the outermost thing esc closes — the help first, then what the
// drawer holds, the drawer itself, the fullscreen stage, and last the
// selection (which is the reading, not a layer over it).
function escAction(l) {
    if (l.help)
        return "help";
    if (l.lines)
        return "lines";
    if (l.drawer)
        return "drawer";
    if (l.fullscreen)
        return "fullscreen";
    if (l.selection)
        return "selection";
    return "none";
}
// fsStage: the stage's own controls — where the card stands in the strip,
// and whether there is a card either side. The caption is the card's own
// title: nothing is copied.
function fsStage(active, cards) {
    if (cards <= 0)
        return { count: "", prevDisabled: true, nextDisabled: true };
    const i = Math.max(0, Math.min(cards - 1, active));
    return { count: `${i + 1} / ${cards}`, prevDisabled: i <= 0, nextDisabled: i >= cards - 1 };
}
// --- the plate description's fold ---
// foldLabel: the toggle beside the one-line plate description — none when
// the text fits its line, else what pressing it does. The shell measures
// the overflow; the decision lives here.
function foldLabel(open, overflows) {
    if (open)
        return "less";
    return overflows ? "more" : null;
}
function shortcutKey(e, inField) {
    if (inField || e.metaKey || e.ctrlKey || e.altKey)
        return null;
    return e.key;
}
// zoomKeyDelta: what a single key asks of the active card's map — in (+ or
// =), out (−), back to fit (0); null for any other key.
function zoomKeyDelta(key) {
    if (key === "+" || key === "=")
        return 1;
    if (key === "-")
        return -1;
    if (key === "0")
        return 0;
    return null;
}
// hasELI5: does the plate carry any ELI5 text — on its header or on any
// nibble? The dial shows its eli5 position only then.
function hasELI5(header, nibbles) {
    return !!header?.eli5 || nibbles.some((nb) => !!nb.description?.eli5);
}
// The code drawer's fold model: the drawer holds a whole file but shows
// only its open ranges — at first the context window the server reports
// (`shown`) — and folds the rest into rows that name how many lines they
// hide. Pure: app.ts renders the rows this returns.
// UNFOLD_STEP: how many lines a plain activation of a fold row opens at
// each end it unfolds from.
const UNFOLD_STEP = 40;
// mergeRanges: sorted by start, overlapping or adjacent ranges joined.
function mergeRanges(open) {
    const out = [];
    for (const r of [...open].sort((a, b) => a.start - b.start)) {
        const last = out[out.length - 1];
        if (last && r.start <= last.end + 1)
            last.end = Math.max(last.end, r.end);
        else
            out.push({ start: r.start, end: r.end });
    }
    return out;
}
// drawerRows: the rows of a file of `total` lines with `open` ranges — a
// fold before the first range unless it starts at line 1, one between
// consecutive ranges, one after the last unless it ends the file, and a
// line row for every open line.
function drawerRows(total, open) {
    if (total <= 0)
        return [];
    const ranges = mergeRanges(open)
        .map((r) => ({ start: Math.max(1, r.start), end: Math.min(total, r.end) }))
        .filter((r) => r.start <= r.end);
    const rows = [];
    let next = 1; // the first line not yet drawn or folded
    ranges.forEach((r, i) => {
        if (r.start > next)
            rows.push({ kind: "fold", from: next, to: r.start - 1, where: i === 0 ? "above" : "between" });
        for (let no = r.start; no <= r.end; no++)
            rows.push({ kind: "line", no });
        next = r.end + 1;
    });
    if (ranges.length && next <= total)
        rows.push({ kind: "fold", from: next, to: total, where: "below" });
    return rows;
}
// unfold: the open ranges after activating a fold. With shift the whole
// fold opens; otherwise `above` opens the step of lines nearest the code
// under it, `below` the step nearest the code over it, and `between` a step
// at each end — or the whole stretch when two steps would cover it.
function unfold(open, fold, shift) {
    const hidden = fold.to - fold.from + 1;
    const add = [];
    if (shift || hidden <= (fold.where === "between" ? 2 * UNFOLD_STEP : UNFOLD_STEP)) {
        add.push({ start: fold.from, end: fold.to });
    }
    else {
        if (fold.where !== "above")
            add.push({ start: fold.from, end: fold.from + UNFOLD_STEP - 1 });
        if (fold.where !== "below")
            add.push({ start: fold.to - UNFOLD_STEP + 1, end: fold.to });
    }
    return mergeRanges([...open, ...add]);
}
// foldText: what a fold row reads — `⋯ 36 lines above`, `⋯ 57 lines`.
function foldText(fold) {
    const n = fold.to - fold.from + 1;
    const where = fold.where === "between" ? "" : ` ${fold.where}`;
    return `⋯ ${n} line${n === 1 ? "" : "s"}${where}`;
}
// nibble reader shell — pure presentation over the Go server's JSON API.
// Protocol logic (refs, trust, validation) never happens here: the server
// hands us computed trust and resolved code. Hand-written types below cover
// the server's response shapes only; the visual types are generated from
// the protocol JSON Schemas (src/visual/types.gen.d.ts, `npm run gen`).
function flash(msg) {
    const el = document.getElementById("notice");
    if (!el)
        return;
    el.hidden = false;
    el.textContent = msg;
}
const $ = (sel) => {
    const el = document.querySelector(sel);
    if (!el)
        throw new Error(`missing ${sel}`);
    return el;
};
let plate = null;
let active = 0;
let justSent = false;
let dialLevel = DIAL_DEFAULT;
// the chat: drafts typed but not sent, the focused thread, the panel state
const drafts = [];
let draftSeq = 0;
let focusedThread = null;
let chatOpen = true; // the chat is a full-height column; it collapses to a rail
// the drawer: the address of the lines it shows (for naming a range and
// matching threads to it), which target its lines belong to, and the
// reader's line selection — all reset when the content changes
let drawerAt = null;
let drawerTarget = null; // a reply ref's drawer belongs to its thread's target
let drawerLines = null;
let drawerQuery = null; // what the drawer shows; re-opening the same code keeps the selection
// drawerFile: the whole file the drawer holds and the ranges of it unfolded;
// re-opening the same code keeps them, as it keeps the selection
let drawerFile = null;
const read = new Set(); // cards visited, for the rail only
// compact: a phone-sized window — one column, the dock at the bottom, the
// chat a sheet over the plate rather than a column beside it.
const compactQuery = matchMedia("(max-width: 720px)");
const compact = () => compactQuery.matches;
let knownCards = 0; // cards already on screen, for the arrival animation
let painted = false; // first paint done — later cards are arrivals, animated
let fsOn = false; // fullscreen: the active card covers the window
let plateDescOpen = false; // the plate description unfolded from its one line
// a navigation in flight: the card the camera is heading for, so the cards
// it passes on the way never become active
let scrollTarget = null;
let scrollTimer = 0;
// The strip's cards: the walkthrough, the ledger, then answer cards — a card
// index is a nibble index only up to the ledger, so every lookup goes
// through the order.
// An answer card sits right after the card its comment is on, so the order
// needs each comment's thread target; it is derived once per loaded plate.
let orderMemo = null;
const plateOrder = () => {
    if (!plate)
        return { order: [], targets: new Map() };
    if (orderMemo?.of !== plate) {
        const targets = new Map(); // comment id → its thread's target
        for (const th of buildThreads(plate.thread, [])) {
            for (const m of th.messages)
                if (m.from === "reader" && m.id)
                    targets.set(m.id, th.target);
        }
        orderMemo = { of: plate, order: stripOrder(plate.nibbles, plate.ledger != null, (id) => targets.get(id)), targets };
    }
    return orderMemo;
};
const order = () => plateOrder().order;
const nibbleOfCard = (card) => {
    const c = order()[card];
    return c && c.kind === "nibble" ? plate?.nibbles[c.nibble] ?? null : null;
};
const visualOfCard = (card) => nibbleOfCard(card)?.visual ?? null;
// cards: the nibbles plus the ledger card when the plate carries a ledger
const cards = () => (plate ? cardCount(plate.nibbles.length, plate.ledger) : 0);
const isLedgerCard = (i) => order()[i]?.kind === "ledger";
// tiny markdown (esc, mdLite) and anchor-linked prose live in src/prose.ts,
// shared with the node test build.
// --- visual summary: typed card standing in for per-kind rendering ---
function visualSummary(v) {
    let detail = "";
    let anchors = [];
    if (v.kind === "map") {
        detail = `${v.nodes.length} nodes · ${v.edges?.length ?? 0} edges`;
        anchors = v.nodes.map((n) => n.id);
    }
    else if (v.kind === "sequence") {
        detail = `${v.actors.length} actors · ${v.steps.length} steps`;
        anchors = v.actors.map((a) => a.id);
    }
    else if (v.kind === "timeline") {
        const states = v.states?.map((s) => s.name) ?? [];
        detail = `${v.lanes.length} lanes` + (states.length ? ` · states: ${states.join(", ")}` : "");
        anchors = v.lanes.map((l) => l.id);
    }
    else {
        detail = "before / after";
        anchors = ["before", "after"];
    }
    return { kind: v.kind, title: v.title, detail, anchors };
}
// --- render ---
function trustBadge(t) {
    const label = t.level === "shifted" ? `shifted ${t.shift > 0 ? "+" : ""}${t.shift}` : t.level;
    return `<span class="trust ${t.level}">${label}</span>`;
}
function aboutLabel(p) {
    const a = p.about;
    if (a.kind === "pr")
        return `PR #${a.pr}`;
    if (a.kind === "range")
        return a.range ?? "range";
    return a.kind;
}
// buildNibbleCard: one card — the visual on the left and a lateral bar on
// the right: the nibble number, the title (the claim) and its description.
// Code is reached through the visual's </> chips, so there is no ref list.
function buildNibbleCard(nb, i) {
    const vs = visualSummary(nb.visual);
    const desc = descriptionAt(nb.description, dialLevel);
    // Prose anchor links resolve against what the dial actually draws: an
    // undrawn target renders inert, and a dial turn rebuilds the strip, so
    // links re-evaluate for free.
    const drawn = (id) => anchorDrawnAt(nb.visual, id, dialLevel);
    const tpl = document.createElement("template");
    tpl.innerHTML = `<article class="nibble${nb.answers ? " answer" : ""}${i === active ? " active" : ""}${fsOn && i === active ? " fs" : ""}" data-i="${i}">
    <div class="nbody">
      <div class="visual">
        ${expandButton()}
        <span class="soon">${esc(vs.detail)} — this build has no ${esc(vs.kind)} renderer</span>
        ${vs.anchors.length ? `<div class="anchors">${vs.anchors.map((a) => `<span class="anchor">${esc(a)}</span>`).join("")}</div>` : ""}
      </div>
      <aside class="nside">
        <div class="ntop"><span class="nno" title="nibble ${nb.n}">${nb.n}</span><h2 class="ntitle"><span class="vh">nibble ${nb.n}: </span>${proseToHtml(nb.title, drawn)}</h2></div>
        ${desc !== null ? `<p class="desc">${proseToHtml(desc, drawn)}</p>` : ""}
        ${nb.because ? `<p class="because">over budget because: ${esc(nb.because)}</p>` : ""}
        <div class="nmeta"><span class="nkind">${esc(vs.kind)}</span>${nb.answers
        ? `<button type="button" class="answers-chip" data-answers="${esc(nb.answers)}" title="the comment this card answers — open its thread">answers ${esc(nb.answers)}</button>`
        : ""}${answeredIn(nb.n)}</div>
      </aside>
    </div>
  </article>`;
    return tpl.content.firstElementChild;
}
// answeredIn: on a card someone asked more about, chips to the answer cards
// the agent added for it.
function answeredIn(n) {
    if (!plate)
        return "";
    const { targets } = plateOrder();
    const cards = answersOnNibble(n, plate.nibbles, (id) => targets.get(id));
    if (!cards.length)
        return "";
    return `<span class="answered-in">answered in ${cards.map((c) => `<button type="button" class="answered-chip" data-to-nibble="${c}" title="an answer card the agent added — go to it">n${c}</button>`).join(" ")}</span>`;
}
// expandButton: ⤢ on a visual — fullscreen (f)
function expandButton() {
    return `<button type="button" class="expand" title="fullscreen (f)" aria-label="fullscreen">${icon("expand", 16)}</button>`;
}
function buildLedgerCard(ledger, i) {
    const card = document.createElement("article");
    card.className = "nibble ledger" + (active === i ? " active" : "") + (fsOn && active === i ? " fs" : "");
    card.dataset.i = String(i);
    const nbody = document.createElement("div");
    nbody.className = "nbody";
    const slot = document.createElement("div");
    slot.className = "visual rendered";
    slot.innerHTML = expandButton();
    const body = renderLedgerBody(ledger);
    body.classList.add("visual-body");
    slot.appendChild(body);
    nbody.appendChild(slot);
    const side = document.createElement("aside");
    side.className = "nside";
    side.innerHTML = `<div class="ntop"><span class="nno" title="not-shown ledger">${icon("list", 16)}</span><h2 class="ntitle"><span class="vh">not-shown ledger: </span>${ledger.hunks.length === 0
        ? "Every hunk of the diff was shown."
        : "What this walkthrough never showed — the rest of the diff, open to comments."}</h2></div>
    <div class="nmeta"><span class="nkind">not-shown ledger</span></div>`;
    nbody.appendChild(side);
    card.appendChild(nbody);
    return card;
}
// buildCards: the strip's cards from index `from` on, in strip order.
function buildCards(from) {
    if (!plate)
        return [];
    return order().slice(from).map((c, k) => c.kind === "ledger"
        ? buildLedgerCard(plate.ledger, from + k)
        : buildNibbleCard(plate.nibbles[c.nibble], from + k));
}
// mountCard: the per-card wiring — click to activate, and the per-kind
// renderer swapping the fallback summary for the rendered visual when one
// is registered for its kind.
function mountCard(card) {
    card.addEventListener("click", () => setActive(Number(card.dataset.i)));
    const nb = nibbleOfCard(Number(card.dataset.i));
    if (!nb)
        return; // the ledger card renders its own body in buildLedgerCard
    const body = renderVisualBody(nb.visual, { n: nb.n, anchored: anchorRefIndex(nb.refs), refs: nb.refs, level: dialLevel, visited: hostVisited });
    if (!body)
        return;
    const slot = card.querySelector(".visual");
    if (!slot)
        return;
    slot.classList.add("rendered");
    slot.querySelector(".soon")?.remove();
    slot.querySelector(".anchors")?.remove();
    body.classList.add("visual-body");
    slot.appendChild(body);
}
// syncGhost: while the agent is still writing, the strip ends with one
// non-interactive skeleton card — where the next nibble will land. It is not
// a .nibble, so the rail, the counts and navigation never see it; arrivals
// insert before it and the seal removes it.
function syncGhost() {
    const strip = $("#strip");
    let g = strip.querySelector(".ghost");
    if (!plate?.open) {
        g?.remove();
        return;
    }
    if (!g) {
        g = document.createElement("article");
        g.className = "ghost";
        g.setAttribute("aria-hidden", "true");
        g.innerHTML = `<div class="gmap">
        <span class="gnode"></span><span class="gedge"></span><span class="gnode"></span><span class="gedge"></span><span class="gnode"></span>
      </div>
      <div class="gbars"><span class="gbar"></span><span class="gbar short"></span></div>
      <p class="gnote"><span class="pulse"></span>the agent is writing the next nibble…</p>`;
    }
    strip.appendChild(g); // re-appending keeps it last after arrivals
}
// renderProgress: where the plate stands — a pulsing live marker while the
// agent is still writing, the final count once sealed.
function renderProgress() {
    if (!plate)
        return;
    const answers = plate.answers ?? 0;
    const pl = progressLabel(plate.open, plate.nibbles.length - answers, plate.total, answers);
    $("#progress").innerHTML = (pl.live ? `<span class="pulse"></span>` : "") + esc(pl.text);
}
function render() {
    if (!plate)
        return;
    closeDrawer(); // the strip rebuild would destroy a drawer left in a card
    $("#plate-title").textContent = plate.title;
    $("#plate-meta").textContent = `${aboutLabel(plate)} · ${plate.head_sha.slice(0, 7)}`;
    syncELI5Dial();
    const plateDesc = descriptionAt(plate.description, dialLevel);
    $("#plate-desc").hidden = plateDesc === null;
    $("#plate-desc-text").innerHTML = plateDesc === null ? "" : mdLite(plateDesc);
    foldPlateDesc();
    const notice = $("#notice");
    if (!plate.source.found) {
        notice.hidden = false;
        notice.textContent = `refs unverified — the plate’s root ${plate.source.path} isn’t on this machine; text and visuals only`;
    }
    else if (!plate.source.git && plate.nibbles.some((nb) => nb.refs.some((r) => r.trust.level === "unverified"))) {
        notice.hidden = false;
        notice.textContent = `${plate.source.path} isn’t a git repository — base..head refs are unverified`;
    }
    else {
        notice.hidden = true;
    }
    renderProgress();
    const strip = $("#strip");
    watcher.disconnect(); // the old cards go with the strip
    strip.innerHTML = "";
    // The not-shown ledger ends a diff plate's walkthrough; answer cards follow.
    for (const card of buildCards(0))
        strip.appendChild(card);
    // A selection survives the rebuild only while its element is drawn at the
    // dial level. (a ledger-card selection has no dial levels to survive)
    hostSelection = hostSelection && isLedgerCard(hostSelection.card)
        ? hostSelection
        : selectionAfterDial(hostSelection, visualOfCard, dialLevel);
    strip.querySelectorAll(".nibble").forEach(mountCard);
    watchCards();
    // A card that streamed in after the first paint slides into place — only
    // indexes beyond the known count are new. The camera stays where it is:
    // arrivals never steal it. (live arrivals take appendCards instead; this
    // covers a rebuild that also carries new cards)
    const total = cards();
    if (painted && total > knownCards) {
        const all = strip.querySelectorAll(".nibble");
        for (let i = knownCards; i < total; i++)
            all[i]?.classList.add("in");
        requestAnimationFrame(() => requestAnimationFrame(() => {
            all.forEach((c) => c.classList.remove("in"));
        }));
    }
    knownCards = total;
    painted = true;
    syncGhost();
    applySelection(strip);
    renderChat();
    camera();
}
// foldPlateDesc: the plate description is one line under the header, with a
// `more` toggle when it is clipped — so turning the dial, which swaps the
// text, never changes the canvas height under the camera.
function foldPlateDesc() {
    const el = $("#plate-desc");
    const text = $("#plate-desc-text");
    el.classList.toggle("open", plateDescOpen);
    const label = foldLabel(plateDescOpen, text.scrollWidth > text.clientWidth);
    const btn = $("#plate-desc-more");
    btn.hidden = label === null;
    if (label)
        btn.textContent = label;
}
// --- the detail dial: one plate-wide level, same canvas, same camera ---
function setDial(level) {
    if (level === dialLevel)
        return;
    dialLevel = level;
    document.querySelectorAll(".dial-pos").forEach((b) => {
        b.classList.toggle("on", b.dataset.level === level);
    });
    render(); // redraw in place: layout is computed from the full document
}
// syncELI5Dial: the eli5 position exists only on a plate with ELI5 text; a
// plate without it (or one that lost it) reads at overview instead.
function syncELI5Dial() {
    const on = !!plate && hasELI5(plate.description, plate.nibbles);
    document.querySelectorAll('.dial-pos[data-level="eli5"]').forEach((b) => { b.hidden = !on; });
    if (!on && dialLevel === "eli5") {
        dialLevel = "overview";
        document.querySelectorAll(".dial-pos").forEach((b) => b.classList.toggle("on", b.dataset.level === dialLevel));
    }
}
// --- camera: an animated transform, never a navigation ---
// currentTarget: what a comment pins to right now — the selected element on
// the active card, or the card itself.
function currentTarget() {
    if (!plate)
        return `n${active + 1}`;
    if (isLedgerCard(active))
        return ledgerCommentTarget(hostSelection, active);
    const nb = nibbleOfCard(active);
    return nb ? commentTarget(nb.n, hostSelection, active) : ""; // an empty strip: nothing to point at yet
}
// currentLines: the ref string of the drawer's selected lines, if any —
// the most specific pointer the reader has made.
function currentLines() {
    return drawerAt !== null && drawerLines ? lineRef(drawerAt, drawerLines) : undefined;
}
// placeTarget: the target a new thread would open on — while lines are
// selected in the drawer, the drawer's own target when it has a fixed one
// (a thread's, a ledger file's side), else the live selection or the card.
function placeTarget() {
    return drawerLines && drawerTarget !== null ? drawerTarget : currentTarget();
}
// onSelectionMoved: the chat follows the selection — the thread on the
// selected thing (and lines) is focused, or the composer offers a new one
// there.
function onSelectionMoved() {
    if (!plate)
        return;
    const target = placeTarget();
    const lines = currentLines();
    const th = buildThreads(plate.thread, drafts).find((t) => t.target === target && (t.lines ?? "") === (lines ?? ""));
    focusedThread = th ? th.key : null;
    renderChat();
}
// setActive: the card becomes the active one. By default the camera goes to
// it; `move` is false when the camera is already there — the reader scrolled
// the strip and the watcher is telling us which card they landed on.
function setActive(i, move = true) {
    if (!plate)
        return;
    const next = stepCard(i, 0, cards());
    const moved = next !== active;
    if (moved)
        closeDrawer(); // the drawer shows the active card's code
    active = next;
    document.querySelectorAll(".nibble").forEach((card, idx) => {
        card.classList.toggle("active", idx === active);
        card.classList.toggle("fs", fsOn && idx === active);
    });
    // The chat follows the camera, not a click on the card already in view:
    // re-activating the active card must not drop a focused thread.
    if (moved)
        onSelectionMoved();
    if (move)
        camera();
    else
        rail();
    if (fsOn)
        paintStage();
}
// camera: the canvas's scroll position. A navigation scrolls smoothly to
// the card and the snap points hold it there; a relayout (the chat changing
// width, the window resizing) jumps, because the card must stay centred
// through the resize rather than lurch and slide back. In fullscreen the
// active card is out of the strip's flow: the camera catches up when the
// card comes back.
function camera(animate = true) {
    rail();
    if (fsOn)
        return;
    const strip = $("#strip");
    // An empty strip still has the ghost: center it, or the placeholder hugs
    // the left edge until the first nibble lands.
    const card = document.querySelectorAll(".nibble")[active]
        ?? strip.querySelector(".ghost");
    if (!card)
        return;
    const canvas = $("#canvas");
    const left = card.offsetLeft + card.offsetWidth / 2 - canvas.clientWidth / 2;
    const smooth = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (smooth) {
        scrollTarget = active;
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(settleCamera, 1200);
    }
    canvas.scrollTo({ left, behavior: smooth ? "smooth" : "instant" });
}
// settleCamera: once a scroll has ended (the browser says so, or the timer
// gives up waiting), the camera and the active card must agree. A smooth
// navigation can be cut short — the browser's own focus scroll lands on top
// of it when the reader tabs into a neighbour, and the strip snaps to
// whatever card is nearest. Keyboard focus in the active card means the
// reader meant that card: recentre it. Otherwise the card nearest the
// centre is where the reader scrolled to: it becomes active.
function settleCamera() {
    clearTimeout(scrollTimer);
    scrollTarget = null;
    if (fsOn || !plate)
        return;
    const canvas = $("#canvas");
    const mid = canvas.scrollLeft + canvas.clientWidth / 2;
    let nearest = -1;
    let gap = Infinity;
    document.querySelectorAll(".nibble").forEach((c, i) => {
        const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
        if (d < gap) {
            gap = d;
            nearest = i;
        }
    });
    if (nearest < 0)
        return;
    const activeCard = document.querySelectorAll(".nibble")[active];
    const focusInActive = !!activeCard && activeCard.contains(document.activeElement);
    if (nearest !== active && !focusInActive)
        setActive(nearest, false);
    else if (nearest !== active || gap > 2)
        camera(false);
}
// The watcher: whichever card is mostly in view is the active one — a swipe,
// a drag or a focus scroll move the camera, and the shell follows. A
// navigation in flight is ignored until it lands, so the cards passed on
// the way never flash active.
const watcher = new IntersectionObserver((entries) => {
    if (fsOn)
        return;
    for (const en of entries) {
        if (!en.isIntersecting || en.intersectionRatio < 0.6)
            continue;
        const i = Number(en.target.dataset.i);
        if (scrollTarget !== null) {
            if (i === scrollTarget)
                scrollTarget = null;
            continue;
        }
        if (i !== active)
            setActive(i, false);
    }
}, { root: $("#canvas"), threshold: [0.6] });
function watchCards() {
    document.querySelectorAll("#strip .nibble").forEach((c) => watcher.observe(c));
}
// cardLabel: how the rail and the step buttons name a card.
function cardLabel(i) {
    if (!plate)
        return "";
    if (isLedgerCard(i))
        return "not-shown ledger";
    const nb = nibbleOfCard(i);
    return nb?.answers ? `nibble ${nb.n} · answers ${nb.answers}` : `nibble ${nb?.n ?? i + 1}`;
}
// cardShort: the rail's one-glyph name for a card — the nibble's number,
// a list mark for the ledger.
function cardShort(i) {
    if (!plate)
        return "";
    return isLedgerCard(i) ? "≡" : String(nibbleOfCard(i)?.n ?? i + 1);
}
// rail: one numbered segment per card in the top bar — read, active, or
// still ahead, with the card's message count as a badge; each one a button
// that takes the camera there. Segments reconcile in place: rewriting them
// would kill their transitions, and an arriving card's segment must join
// without the others flashing. The step buttons at the canvas edges follow
// the same count.
function rail() {
    read.add(active);
    const el = $("#rail");
    const want = cards();
    while (el.children.length > want)
        el.lastElementChild.remove();
    while (el.children.length < want) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.card = String(el.children.length);
        el.appendChild(b);
    }
    const counts = plate ? badgeCounts(threads(), order()).cards : new Map();
    const names = Array.from({ length: want }, (_, i) => ({ label: cardShort(i), name: cardLabel(i) }));
    railSegments(names, active, read, counts).forEach((seg, i) => {
        const b = el.children[i];
        b.className = [seg.state, nibbleOfCard(i)?.answers ? "answer" : ""].filter(Boolean).join(" ");
        b.title = b.ariaLabel = seg.title;
        if (isLedgerCard(i))
            b.innerHTML = icon("list", 14);
        else
            b.textContent = seg.label;
        if (seg.badge) {
            const badge = document.createElement("span");
            badge.className = "rail-badge";
            badge.textContent = String(seg.badge);
            b.appendChild(badge);
        }
    });
    $("#prev").disabled = active <= 0;
    $("#next").disabled = active >= want - 1;
    $("#dock-prev").disabled = active <= 0;
    $("#dock-next").disabled = active >= want - 1;
    $("#dock-count").textContent = want ? `${Math.min(active, want - 1) + 1} / ${want}` : "";
}
// --- fullscreen: the active card over the whole window ---
// The card itself leaves the strip's flow and covers the window: nothing is
// moved or copied, so the visual's state — a sequence step, the timeline
// cursor, a selection, the open drawer — is exactly what it was, and chips,
// badges and prose links keep their wiring. Stepping hands the class to the
// next card; the strip underneath catches up when the mode ends.
function setFullscreen(on) {
    if (on === fsOn || !plate || cards() === 0)
        return;
    fsOn = on;
    document.body.classList.toggle("fs", on);
    document.querySelectorAll(".nibble").forEach((card, idx) => card.classList.toggle("fs", on && idx === active));
    if (on) {
        paintStage();
        if (document.fullscreenEnabled && !document.fullscreenElement)
            document.documentElement.requestFullscreen().catch(() => { });
    }
    else {
        camera(false); // the card is back in the flow where it was: recentre on the spot
        if (document.fullscreenElement)
            document.exitFullscreen().catch(() => { });
    }
}
// paintStage: the stage's own controls — the count, the edge buttons.
function paintStage() {
    const st = fsStage(active, cards());
    $("#fs-count").textContent = st.count;
    $("#fs-prev").disabled = st.prevDisabled;
    $("#fs-next").disabled = st.nextDisabled;
}
// --- code drawer: one element, mounted inside the active card while open ---
// attachDrawer moves the drawer into the active card, so the evidence reads
// as part of the nibble rather than a panel over it.
function attachDrawer() {
    const d = $("#drawer");
    const card = document.querySelector(".nibble.active");
    if (card)
        card.appendChild(d);
    d.hidden = false;
    // on a phone the drawer is the card's last section: bring it into view
    if (compact())
        requestAnimationFrame(() => d.scrollIntoView({ block: "nearest", behavior: "smooth" }));
}
// closeDrawer re-homes the drawer to the body: a strip rebuild or a card
// change must never destroy the one drawer element.
function closeDrawer() {
    const d = $("#drawer");
    d.hidden = true;
    document.body.appendChild(d);
    drawerQuery = null;
    drawerFile = null;
    resetDrawerLines(null, null);
}
// resetDrawerLines: new content, no selection — and the composer follows.
function resetDrawerLines(at, target) {
    const had = drawerLines !== null;
    drawerAt = at;
    drawerTarget = target;
    drawerLines = null;
    if (had)
        onSelectionMoved();
}
async function openDrawer(n, ref) {
    await openCode(`n=${n}&ref=${ref}`, null); // lines here follow the card's live selection
}
// openReplyRef: a reply's ref opens in the drawer inside the thread's card;
// lines selected there belong to the thread's target.
async function openReplyRef(card, round, comment, ref, target, key) {
    setActive(card);
    await openCode(`round=${round}&comment=${comment}&ref=${ref}`, target);
    focusThread(key); // the camera move must not drop the thread being read
}
// openCommentLines: a line thread's chip opens the drawer on the lines the
// comment is about, inside the thread's card.
async function openCommentLines(th) {
    if (!th.id)
        return;
    await openCode(`comment=${th.id}`, th.target);
}
// openCode fills the drawer from /api/code. target is what lines selected
// in it belong to when that is fixed (a thread's target); null means the
// card's live selection — the nibble, or the selected element.
async function openCode(query, target) {
    let resp;
    try {
        resp = await fetch(`api/code?${query}&whole=1`);
    }
    catch {
        flash("⚠ the plate’s server is gone — serve has exited; re-run nibble serve and reload");
        return;
    }
    if (!resp.ok)
        return;
    const c = (await resp.json());
    $("#drawer-path").textContent = c.path;
    const lit = c.lines.filter((l) => l.in);
    $("#drawer-range").textContent = lit.length === 0 ? ""
        : lit[0].no === lit[lit.length - 1].no ? String(lit[0].no)
            : `${lit[0].no}–${lit[lit.length - 1].no}`;
    $("#drawer-trust").outerHTML = trustBadge(c.trust).replace('class="trust', 'id="drawer-trust" class="trust');
    const note = $("#drawer-note");
    if (c.why) {
        note.hidden = false;
        note.textContent = `⚠ ${c.why}`;
    }
    else if (c.missing) {
        note.hidden = false;
        note.textContent = "⚠ this file no longer exists in the worktree";
    }
    else if (c.trust.level === "stale") {
        note.hidden = false;
        note.textContent = "⚠ stale: the referenced code has been rewritten — showing what is at the original range now";
    }
    else if (c.trust.level === "shifted") {
        note.hidden = false;
        note.textContent = `code moved to line ${c.trust.line}; showing it there`;
    }
    else {
        note.hidden = true;
    }
    const again = holdDrawerFile(query, c);
    paintDrawer();
    if (again)
        paintDrawerLines(); // the same code again: keep the lines
    else
        resetDrawerLines(c.at, target);
    drawerQuery = query;
    attachDrawer();
    applyDrawerBadges();
    if (!again)
        scrollDrawerToLit();
}
// openLedgerDrawer shows one file's not-shown hunks, served by /api/ledger
// from the side (worktree, base rev, range revs) the hunks live on: the
// whole file, folded to the hunks' windows, the hunk lines highlighted.
async function openLedgerDrawer(path, side) {
    let resp;
    try {
        resp = await fetch(`api/ledger?file=${encodeURIComponent(path)}&side=${encodeURIComponent(side)}&whole=1`);
    }
    catch {
        flash("⚠ the plate’s server is gone — serve has exited; re-run nibble serve and reload");
        return;
    }
    if (!resp.ok)
        return;
    const c = (await resp.json());
    $("#drawer-path").textContent = c.path;
    $("#drawer-range").textContent = "";
    $("#drawer-trust").outerHTML = `<span id="drawer-trust" class="trust unverified">not shown · ${esc(c.side)}</span>`;
    const note = $("#drawer-note");
    if (c.why) {
        note.hidden = false;
        note.textContent = `⚠ ${c.why}`;
    }
    else if (c.missing) {
        note.hidden = false;
        note.textContent = "⚠ this file is no longer there";
    }
    else {
        note.hidden = false;
        const anyIn = c.lines.some((l) => l.in);
        note.textContent = !anyIn
            ? "every changed line in this file was shown by the walkthrough"
            : c.side === "base"
                ? "removed code, shown as it was on the base side"
                : "no nibble referenced the highlighted lines";
    }
    const query = `ledger:${path}#${side}`;
    const again = holdDrawerFile(query, c);
    paintDrawer();
    if (again)
        paintDrawerLines();
    else
        resetDrawerLines(c.at, `ledger:${path}${side === "base" ? "#base" : ""}`);
    drawerQuery = query;
    attachDrawer();
    applyDrawerBadges();
    if (!again)
        scrollDrawerToLit();
}
// --- the whole file, folded: what the drawer holds and how it unfolds ---
// holdDrawerFile keeps the fetched file for the drawer: re-opening the code
// the drawer already shows keeps its unfolded ranges (and says so), any
// other code starts folded to the server's context window.
function holdDrawerFile(query, c) {
    const again = drawerQuery === query && !$("#drawer").hidden && drawerFile !== null;
    const open = again ? drawerFile.open : c.shown.map(([start, end]) => ({ start, end }));
    drawerFile = { path: c.path, lines: new Map(c.lines.map((l) => [l.no, l])), total: c.total, open };
    return again;
}
// paintDrawer renders the drawer's rows from the fold model: each run of
// open lines highlighted as one segment — a fold starts a fresh highlighting
// state, so a construct cut by it cannot discolor what follows — and a fold
// row for each hidden stretch. Selection and badges are re-applied, so they
// survive an unfold.
function paintDrawer() {
    const f = drawerFile;
    const code = $("#drawer-code");
    if (!f) {
        code.innerHTML = "";
        return;
    }
    const parts = [];
    let run = [];
    const flush = () => {
        if (run.length === 0)
            return;
        const hl = highlightLines(f.path, run.map((l) => l.text));
        run.forEach((l, i) => parts.push(`<div class="ln${l.in ? " in" : ""}" data-no="${l.no}"><span class="no" role="button" tabindex="0" title="select this line to comment on it (shift-click for a range)">${l.no}</span><span>${hl[i]}</span></div>`));
        run = [];
    };
    for (const row of drawerRows(f.total, f.open)) {
        if (row.kind === "line") {
            const l = f.lines.get(row.no);
            if (l)
                run.push(l);
            continue;
        }
        flush();
        parts.push(`<div class="ln fold" role="button" tabindex="0" data-from="${row.from}" data-to="${row.to}" data-where="${row.where}" title="show ${Math.min(row.to - row.from + 1, UNFOLD_STEP)} more (shift: all ${row.to - row.from + 1})"><span class="no"></span><span>${foldText(row)}</span></div>`);
    }
    flush();
    code.innerHTML = parts.join("");
    paintDrawerLines();
    applyDrawerBadges();
}
// unfoldRow opens a fold row (all of it with shift). Unfolding above or
// between anchors the row right under the fold: whatever the reader was
// looking at stays where it was on screen while lines appear over it.
function unfoldRow(el, shift) {
    const f = drawerFile;
    if (!f)
        return;
    const fold = { from: Number(el.dataset.from), to: Number(el.dataset.to), where: el.dataset.where };
    const code = $("#drawer-code");
    const anchorNo = fold.where === "below" ? null : fold.to + 1;
    const before = anchorNo === null ? 0 : code.querySelector(`.ln[data-no="${anchorNo}"]`)?.getBoundingClientRect().top ?? 0;
    f.open = unfold(f.open, fold, shift);
    paintDrawer();
    if (anchorNo !== null) {
        const after = code.querySelector(`.ln[data-no="${anchorNo}"]`)?.getBoundingClientRect().top;
        if (after !== undefined)
            code.scrollTop += after - before;
    }
    // keyboard focus stays on what is left of the fold, when anything is
    const rest = Array.from(code.querySelectorAll(".ln.fold"))
        .find((r) => Number(r.dataset.from) >= fold.from && Number(r.dataset.to) <= fold.to);
    if (document.activeElement === el || el.contains(document.activeElement))
        (rest ?? code).focus?.();
}
// scrollDrawerToLit: a freshly opened drawer shows its lit lines — the first
// one a few rows under the top, so the fold and the context above stay in
// view.
function scrollDrawerToLit() {
    const code = $("#drawer-code");
    const row = code.querySelector(".ln.in") ?? code.querySelector(".ln[data-no]");
    if (!row)
        return;
    const top = row.getBoundingClientRect().top - code.getBoundingClientRect().top + code.scrollTop;
    code.scrollTop = Math.max(0, top - 3 * row.offsetHeight);
}
// --- the review gutter: lines selected in the drawer, threads on lines ---
// toggleLine: the gutter's click — select, extend with shift, clear.
function toggleLine(no, extend) {
    drawerLines = selectLine(drawerLines, no, extend);
    paintDrawerLines();
    onSelectionMoved();
}
function paintDrawerLines() {
    document.querySelectorAll("#drawer-code .ln[data-no]").forEach((row) => {
        const no = Number(row.dataset.no);
        row.classList.toggle("sel", drawerLines !== null && no >= drawerLines.start && no <= drawerLines.end);
    });
}
// applyDrawerBadges: a message count in the gutter on the first shown line
// of every thread on lines of what the drawer shows — derived on each
// render, never stored.
function applyDrawerBadges() {
    const code = $("#drawer-code");
    code.querySelectorAll(".msg-badge").forEach((b) => b.remove());
    if (drawerAt === null || !plate)
        return;
    const rows = Array.from(code.querySelectorAll(".ln[data-no]"));
    const shown = rows.map((r) => Number(r.dataset.no));
    const badges = drawerBadges(threads(), drawerAt, shown);
    for (const row of rows) {
        const b = badges.get(Number(row.dataset.no));
        if (!b)
            continue;
        const el = document.createElement("button");
        el.type = "button";
        el.className = "msg-badge msg-badge-h gutter-badge";
        el.textContent = String(b.count);
        el.title = `${b.count} message${b.count > 1 ? "s" : ""} on these lines — open the thread`;
        el.dataset.badgeKey = b.key;
        row.querySelector(".no").appendChild(el);
    }
}
// --- the chat: threads pinned to things, the agent's replies in place ---
function threads() {
    return plate ? buildThreads(plate.thread, drafts) : [];
}
// setChatOpen: open is a full-height column, closed a slim rail. The canvas
// takes the width either way; the camera recentres once the panel settles.
// On a phone the chat is a sheet: open covers the plate under a scrim, and
// the keyboard stays down until the reader taps into the composer.
function setChatOpen(open) {
    if (open === chatOpen)
        return;
    chatOpen = open;
    $("#chat").classList.toggle("collapsed", !open);
    $("#scrim").hidden = !(open && compact());
    $("#dock-chat").setAttribute("aria-expanded", String(open));
    renderChat();
    if (open && !compact())
        $("#composer-text").focus();
}
// leaveSheet: on a phone, a jump from the chat to the plate closes the sheet
// so the reader sees where they landed.
function leaveSheet() {
    if (compact())
        setChatOpen(false);
}
// focusComposer: `c` opens the chat if needed and puts the cursor in it.
function focusComposer() {
    setChatOpen(true);
    $("#composer-text").focus();
}
// focusThread: the thread the composer writes into, scrolled into view.
function focusThread(key) {
    focusedThread = key;
    renderChat();
    if (key)
        document.querySelector(`#threads .thread[data-key="${key}"]`)?.scrollIntoView({ block: "nearest" });
}
// goToThread: a thread's chip moves the camera to its card and selects its
// element, exactly as clicking the element would.
function goToThread(th) {
    if (!plate)
        return;
    const card = cardOfTarget(th.target, order());
    if (card === null)
        return;
    setActive(card);
    const id = anchorOfTarget(th.target);
    const cardEl = document.querySelectorAll(".nibble")[card];
    if (id && cardEl && cardEl.querySelector(`[data-anchor="${id}"]`))
        host.select(cardEl, id, true);
    if (th.ref)
        void openCommentLines(th);
    focusThread(th.key);
}
// composerDestination: what a typed message becomes — a follow-up in the
// focused (or the selection's) sent thread, or an opener on the selection.
function composerDestination() {
    const ths = threads();
    if (focusedThread) {
        const th = ths.find((t) => t.key === focusedThread);
        if (th) {
            if (th.id)
                return { label: destinationLabel("reply", th.target, th.lines), thread: th.id };
            const d = { label: destinationLabel("new", th.target, th.lines), target: th.target };
            if (th.lines)
                d.ref = th.lines;
            return d;
        }
    }
    const target = placeTarget();
    const lines = currentLines();
    const sent = sentThreadOn(ths, target, lines);
    if (sent)
        return { label: destinationLabel("reply", target, lines), thread: sent };
    const d = { label: destinationLabel("new", target, lines), target };
    if (lines)
        d.ref = lines;
    return d;
}
// holdDraft keeps the typed message as a draft bubble; the send button
// posts the round.
// composerTurn: whose move it is, and whether there is anything to write on.
function composerTurn() {
    return composerLock(cards(), turnLabel(plate?.thread ?? null, justSent));
}
function holdDraft() {
    const ta = $("#composer-text");
    const text = ta.value.trim();
    if (!text || !plate || composerTurn().locked)
        return false;
    const dest = composerDestination();
    const d = { key: ++draftSeq, text };
    if (dest.thread !== undefined)
        d.thread = dest.thread;
    else {
        if (dest.target)
            d.target = dest.target;
        if (dest.ref)
            d.ref = dest.ref;
    }
    drafts.push(d);
    ta.value = "";
    focusedThread = dest.thread ?? (dest.target !== undefined ? NEW_THREAD + dest.target + "|" + (dest.ref ?? "") : null);
    const sent = threads().find((t) => t.id === dest.thread);
    if (sent)
        focusedThread = sent.key;
    renderChat();
    return true;
}
// sendNow: this message and every held draft go out as the round, at once.
// There is no done button: with nothing typed and nothing held, nothing
// happens — silence is done.
function sendNow() {
    if (holdDraft() || drafts.length)
        void submit();
}
function removeDraft(key) {
    const i = drafts.findIndex((d) => d.key === key);
    if (i >= 0)
        drafts.splice(i, 1);
    renderChat();
}
// renderChat draws the panel — header, threads, composer — and the badges
// on the plate. Thread-only reloads call it alone: the strip, the camera,
// the selection and the drawer are never touched here.
function renderChat() {
    if (!plate)
        return;
    const ths = threads();
    const turn = composerTurn();
    const strip = order();
    $("#chat-turn").textContent = turn.text;
    const send = $("#composer-send");
    send.innerHTML = `${esc(sendLabel(drafts.length))} <small>⌘⏎</small>`;
    send.disabled = turn.locked;
    send.title = turn.locked ? turn.text : "send this message and every draft; the agent wakes (⌘⏎)";
    // the header: the count and a live marker while the agent is answering
    const total = ths.reduce((n, t) => n + t.messages.length, 0);
    for (const id of ["#chat-count", "#rail-count", "#dock-count-chat"]) {
        const count = $(id);
        count.hidden = total === 0;
        count.textContent = String(total);
    }
    for (const id of ["#chat-live", "#rail-live", "#dock-live"])
        $(id).hidden = plate.thread.turn !== "agent";
    const list = $("#threads");
    const scroll = list.scrollTop;
    list.innerHTML = "";
    if (ths.length === 0) {
        list.innerHTML = `<p class="chat-empty">Nothing here yet. Select a node, a step or a file row and write below — or comment on the whole nibble.</p>`;
    }
    for (const th of ths) {
        const card = cardOfTarget(th.target, strip);
        const el = document.createElement("section");
        el.className = "thread" + (th.key === focusedThread ? " focused" : "");
        el.dataset.key = th.key;
        if (card !== null)
            el.dataset.card = String(card);
        const drawn = (id) => {
            const v = card === null ? null : visualOfCard(card);
            return v !== null && anchorDrawnAt(v, id, dialLevel);
        };
        const lines = th.ref
            ? `<button type="button" class="mref tlines" title="${esc(th.ref.ref)} — open these lines in the drawer"><span class="mono">${esc(th.ref.path)}:${th.ref.start}${th.ref.end > th.ref.start ? `–${th.ref.end}` : ""}</span>${trustBadge(th.ref.trust)}</button>`
            : th.lines ? `<span class="mref tlines unsent" title="${esc(th.lines)}"><span class="mono">${esc(linesLabel(th.lines))}</span></span>` : "";
        const answered = answerCardsFor(th, plate.nibbles)
            .map((n) => `<button type="button" class="tchip to-card mono" data-to-nibble="${n}" title="the card the agent added to answer this — go to it">n${n}</button>`).join("");
        const head = `<header><button type="button" class="tchip mono" title="go to it on the plate">${esc(th.target || "plate")}</button>${lines}${answered}</header>`;
        const msgs = th.messages.map((m) => {
            if (m.from === "draft") {
                return `<div class="msg draft"><span class="who">you · unsent</span><p>${esc(m.text)}</p><button type="button" class="rm" data-draft="${m.draftKey}" title="remove this draft" aria-label="remove this draft">${icon("close", 14)}</button></div>`;
            }
            if (m.from === "reader") {
                return `<div class="msg reader"><span class="who">you</span><p>${esc(m.text)}</p></div>`;
            }
            const refs = (m.refs ?? []).map((r, i) => `<button type="button" class="mref" data-round="${m.at?.round}" data-comment="${m.at?.comment}" data-ref="${i}" title="${esc(r.ref)}"><span class="mono">${esc(r.path)}:${r.start}${r.end > r.start ? `–${r.end}` : ""}</span>${trustBadge(r.trust)}</button>`).join("");
            return `<div class="msg agent"><span class="who">agent</span><div class="mtext">${proseToHtml(m.text, drawn)}</div>${refs ? `<div class="mrefs">${refs}</div>` : ""}${m.because ? `<p class="because">over budget because: ${esc(m.because)}</p>` : ""}</div>`;
        }).join("");
        const awaiting = th.awaiting ? `<div class="msg awaiting"><span class="pulse"></span>awaiting the agent's reply…</div>` : "";
        el.innerHTML = head + `<div class="msgs">${msgs}${awaiting}</div>`;
        list.appendChild(el);
    }
    list.scrollTop = scroll;
    const dest = composerDestination();
    $("#composer-on").textContent = turn.locked ? turn.text : dest.label;
    const ta = $("#composer-text");
    ta.disabled = turn.locked;
    ta.placeholder = turn.locked ? "the agent is answering…" : "disagree on the thing itself…";
    $("#composer-hold").disabled = turn.locked;
    applyBadges(ths);
    applyDrawerBadges();
    rail(); // the segments wear the counts
}
// applyBadges: a message count on every element and card with a thread —
// derived on each render, never stored, never posted.
function applyBadges(ths) {
    if (!plate)
        return;
    const strip = $("#strip");
    strip.querySelectorAll(".msg-badge").forEach((b) => b.remove());
    const counts = badgeCounts(ths, order());
    strip.querySelectorAll(".nibble").forEach((card) => {
        const i = Number(card.dataset.i);
        const n = counts.cards.get(i) ?? 0;
        const meta = card.querySelector(".nside .nmeta");
        if (meta && n) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "msg-badge card-badge";
            b.textContent = `${n} message${n > 1 ? "s" : ""}`;
            b.title = "open the conversation on this card";
            b.dataset.badgeCard = String(i);
            meta.appendChild(b);
        }
        counts.elements.forEach((count, k) => {
            const sep = k.indexOf(":");
            if (Number(k.slice(0, sep)) !== i)
                return;
            const id = k.slice(sep + 1);
            const el = card.querySelector(`.visual-body [data-anchor="${id}"]`);
            if (!el)
                return;
            const key = counts.keys.get(k) ?? "";
            if (el instanceof SVGGraphicsElement) {
                const bb = el.getBBox();
                // on the element's top-right corner, inset so the border stays whole
                const g = svgEl("g", { class: "msg-badge", "data-badge-key": key, transform: `translate(${bb.x + bb.width - 6} ${bb.y + 6})`, role: "button", tabindex: 0 });
                g.appendChild(svgEl("title", {}, `${count} message${count > 1 ? "s" : ""} — open the thread`));
                g.appendChild(svgEl("circle", { r: 8 }));
                g.appendChild(svgEl("text", { y: 3.5, "text-anchor": "middle" }, String(count)));
                el.appendChild(g);
            }
            else {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "msg-badge msg-badge-h";
                b.textContent = String(count);
                b.title = `${count} message${count > 1 ? "s" : ""} — open the thread`;
                b.dataset.badgeKey = key;
                el.appendChild(b);
            }
        });
    });
}
async function submit() {
    if (!plate || drafts.length === 0 || composerTurn().locked)
        return;
    let resp;
    try {
        resp = await fetch("api/review", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: reviewBody(draftComments(drafts)),
        });
    }
    catch {
        flash("⚠ could not send — serve has exited; re-run nibble serve and reload");
        return;
    }
    if (resp.ok || resp.status === 409) {
        // The round ended serve; the agent is awake. The tab stays: it
        // reconnects when the plate is served again on this address.
        drafts.length = 0;
        justSent = true;
        await loadPlate();
    }
    else {
        const body = await resp.text();
        flash(`⚠ review rejected: ${body.slice(0, 200)}`);
    }
}
// --- data + live events ---
// Reloads are latest-wins: every SSE event fires one, and an older response
// resolving last must not paint — the count would walk backwards.
const loads = latestWins();
let shownShape = null; // the plate the strip currently shows
async function loadPlate() {
    const token = loads.begin();
    const resp = await fetch("api/plate");
    if (!resp.ok)
        return;
    const next = (await resp.json());
    if (!loads.isCurrent(token))
        return;
    const prev = shownShape;
    shownShape = plateShape(next.nibbles, next.open, next.thread, next.ledger != null);
    const plan = arrivalPlan(prev, shownShape);
    const prevCards = prev ? prev.nibbles.length + (prev.ledger ? 1 : 0) : 0;
    plate = next;
    // An answer card the reader asked for lands beside the nibble it answers,
    // mid-strip: rebuild, then take the camera to it — the one arrival that
    // does, because the reader is waiting for it.
    const landed = prev ? next.nibbles.slice(prev.nibbles.length).filter((nb) => nb.answers) : [];
    if (landed.length) {
        render();
        const card = cardOfNibble(order(), next.nibbles.indexOf(landed[landed.length - 1]));
        if (card !== null)
            setActive(card);
        return;
    }
    if (plan === "none")
        return;
    if (plan === "thread") {
        // only the conversation moved: the panel and the badges, nothing else
        renderChat();
        return;
    }
    if (plan === "append") {
        appendCards(prevCards);
        renderChat();
        return;
    }
    active = Math.min(active, Math.max(0, cards() - 1));
    render();
}
// appendCards: new cards at the end of a live plate join the strip in place.
// Nothing else is touched — the drawer, the selection, the popover and the
// camera all survive the arrival. (the mockups: "arrivals never steal the
// camera — you keep reading")
function appendCards(from) {
    if (!plate)
        return;
    const strip = $("#strip");
    const fresh = buildCards(from);
    const ghost = strip.querySelector(".ghost");
    for (const card of fresh) {
        card.classList.add("in");
        strip.insertBefore(card, ghost); // a null ghost appends
        mountCard(card);
    }
    watchCards();
    requestAnimationFrame(() => requestAnimationFrame(() => {
        for (const card of fresh)
            card.classList.remove("in");
    }));
    knownCards = cards();
    syncGhost();
    renderProgress();
    rail();
    // There was nothing to read yet, so there is no camera to steal: the first
    // card claims it from the ghost.
    if (from === 0)
        camera();
}
function listen() {
    const es = new EventSource("api/events");
    es.addEventListener("nibble", () => void loadPlate());
    es.addEventListener("sealed", () => void loadPlate());
    es.addEventListener("review", () => void loadPlate());
    // The EventSource retries forever and errors on every transient reconnect,
    // so the error alone proves nothing. Probe the plate once per episode: a
    // dead fetch means serve is gone — say so instead of silently going
    // stale, then keep probing: when the plate is served again on this
    // address (the agent re-serving after its replies), pick it up.
    let probing = false;
    let dead = false;
    let dropped = false; // the stream broke at least once since it last opened
    const back = () => {
        dead = false;
        const el = document.getElementById("notice");
        if (el) {
            el.hidden = true;
            el.textContent = "";
        }
        void loadPlate();
    };
    es.addEventListener("error", () => {
        dropped = true;
        if (probing || dead)
            return;
        probing = true;
        fetch("api/plate").then(() => { probing = false; }, // still there — a reconnect, stay quiet
        () => {
            probing = false;
            dead = true;
            flash(justSent
                ? "the agent is awake and has your round — this tab reconnects when it serves the plate again (if it relays a new link, open that instead)"
                : "⚠ the plate’s server is gone — serve has exited; re-run nibble serve and this tab reconnects");
            const poll = setInterval(() => {
                fetch("api/plate").then((r) => { if (r.ok) {
                    clearInterval(poll);
                    back();
                } }, () => { });
            }, 2000);
        });
    });
    // a stream that reopens after a drop missed whatever was emitted while
    // it was down — a reply landing right after the serve → keeper hand-over,
    // typically — so reload once, whether or not the plate ever looked dead
    es.addEventListener("open", () => {
        if (dead)
            back();
        else if (dropped)
            void loadPlate();
        dropped = false;
    });
}
// --- wire up ---
document.querySelectorAll(".dial-pos").forEach((btn) => {
    btn.addEventListener("click", () => setDial(btn.dataset.level));
});
// The help: a popover over the canvas — ? or the button up top; esc, the
// button again or a click elsewhere closes it.
const help = $("#help");
function toggleHelp(on = help.hidden) {
    help.hidden = !on;
    $("#helpbtn").setAttribute("aria-expanded", String(on));
}
$("#helpbtn").addEventListener("click", () => toggleHelp());
document.addEventListener("click", (e) => {
    if (!help.hidden && !e.target?.closest?.("#help, #helpbtn"))
        toggleHelp(false);
});
$("#plate-desc-more").addEventListener("click", () => {
    plateDescOpen = !plateDescOpen;
    foldPlateDesc();
});
$("#drawer-close").addEventListener("click", closeDrawer);
// The review gutter: a line number selects the line, shift extends the
// range; a badge in the gutter opens its thread instead.
$("#drawer-code").addEventListener("click", (e) => {
    const t = e.target;
    const badge = t?.closest?.(".gutter-badge");
    if (badge) {
        e.preventDefault();
        setChatOpen(true);
        focusThread(badge.dataset.badgeKey ?? null);
        return;
    }
    const fold = t?.closest?.(".ln.fold");
    if (fold) {
        e.preventDefault(); // a shift-click must not select text
        unfoldRow(fold, e.shiftKey);
        return;
    }
    const no = t?.closest?.(".ln[data-no] .no");
    if (!no)
        return;
    e.preventDefault(); // a shift-click must not select text
    toggleLine(Number(no.closest(".ln").dataset.no), e.shiftKey);
});
$("#drawer-code").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ")
        return;
    const fold = e.target?.closest?.(".ln.fold");
    if (fold) {
        e.preventDefault();
        unfoldRow(fold, e.shiftKey);
        return;
    }
    const no = e.target?.closest?.(".ln[data-no] .no");
    if (!no || e.target.closest(".gutter-badge"))
        return;
    e.preventDefault();
    toggleLine(Number(no.closest(".ln").dataset.no), e.shiftKey);
});
// The composer: send posts this message and every held draft (⌘⏎, the
// default) — that is what wakes the agent; hold keeps a draft for the next
// send (⇧⌘⏎). There is no done button: silence is done.
$("#chat-rail").addEventListener("click", () => setChatOpen(true));
$("#chat-close").addEventListener("click", () => setChatOpen(false));
$("#composer-hold").addEventListener("click", () => { holdDraft(); });
$("#composer-send").addEventListener("click", sendNow);
$("#composer-text").addEventListener("keydown", (e) => {
    if (e.key === "Escape")
        setChatOpen(false);
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (e.shiftKey)
            holdDraft();
        else
            sendNow();
    }
});
// Inside the panel: chips go to the plate, drafts can be removed, reply refs
// open the drawer, reply links light and select the thread's visual.
const threadList = $("#threads");
const cardOfThreadEl = (el) => {
    const idx = el.closest(".thread")?.dataset.card;
    return idx === undefined ? null : document.querySelectorAll(".nibble")[Number(idx)] ?? null;
};
threadList.addEventListener("click", (e) => {
    const t = e.target;
    if (!t)
        return;
    const section = t.closest(".thread");
    if (!section)
        return;
    const th = threads().find((x) => x.key === section.dataset.key);
    const rm = t.closest("[data-draft]");
    if (rm) {
        removeDraft(Number(rm.dataset.draft));
        return;
    }
    const toCard = t.closest(".to-card");
    if (toCard) {
        const card = cardOfNibble(order(), Number(toCard.dataset.toNibble) - 1);
        if (card !== null) {
            leaveSheet();
            setActive(card);
            focusThread(section.dataset.key ?? null);
        }
        return;
    }
    if (t.closest(".tchip")) {
        if (th) {
            leaveSheet();
            goToThread(th);
        }
        return;
    }
    if (t.closest(".tlines")) {
        if (th && th.ref) {
            leaveSheet();
            goToThread(th);
        }
        return;
    }
    const mref = t.closest(".mref");
    if (mref && section.dataset.card !== undefined && th) {
        leaveSheet();
        void openReplyRef(Number(section.dataset.card), Number(mref.dataset.round), Number(mref.dataset.comment), Number(mref.dataset.ref), th.target, th.key);
        return;
    }
    const link = t.closest(".plink[data-link-anchor]");
    const cardEl = cardOfThreadEl(t);
    if (link && cardEl) {
        const id = link.getAttribute("data-link-anchor");
        if (id) {
            leaveSheet();
            setActive(Number(cardEl.dataset.i));
            host.select(cardEl, id, true);
        }
        return;
    }
    focusThread(section.dataset.key ?? null);
});
// hovering a reply's phrase lights the element on the thread's card
const lightFromPanel = (t, on) => {
    const link = t instanceof Element ? t.closest(".plink[data-link-anchor]") : null;
    if (!link)
        return;
    const cardEl = cardOfThreadEl(link);
    const id = link.getAttribute("data-link-anchor");
    if (!cardEl || !id)
        return;
    cardEl.querySelectorAll(`[data-anchor="${id}"]`).forEach((el) => el.classList.toggle("lit", on));
};
threadList.addEventListener("mouseover", (e) => lightFromPanel(e.target, true));
threadList.addEventListener("mouseout", (e) => lightFromPanel(e.target, false));
// Stepping: the arrow keys, home/end, the buttons at the canvas edges and
// on the stage, the rail's segments — every one a camera move. A trackpad
// swipe scrolls the strip natively, the snap points stop it one card on,
// and the watcher makes that card active.
$("#prev").addEventListener("click", () => setActive(active - 1));
$("#next").addEventListener("click", () => setActive(active + 1));
$("#dock-prev").addEventListener("click", () => setActive(active - 1));
$("#dock-next").addEventListener("click", () => setActive(active + 1));
$("#dock-chat").addEventListener("click", () => setChatOpen(!chatOpen));
$("#scrim").addEventListener("click", () => setChatOpen(false));
$("#fs-prev").addEventListener("click", () => setActive(active - 1));
$("#fs-next").addEventListener("click", () => setActive(active + 1));
$("#fs-close").addEventListener("click", () => setFullscreen(false));
$("#rail").addEventListener("click", (e) => {
    const seg = e.target?.closest?.("[data-card]");
    if (seg)
        setActive(Number(seg.dataset.card));
});
// A neighbour peeking at the edge is a button: a click on it anywhere brings
// it in and does nothing else — its chips and nodes answer once it is the
// active card. (capture: the click never reaches them)
$("#strip").addEventListener("click", (e) => {
    const card = e.target?.closest?.(".nibble");
    if (card && Number(card.dataset.i) !== active) {
        e.stopPropagation();
        setActive(Number(card.dataset.i));
    }
}, true);
// Keyboard focus landing in another card (tabbing through its chips) takes
// the camera there — on the next frame, after the browser's own focus
// scroll, which would otherwise land on top of ours and leave the canvas
// snapped to the wrong card.
$("#strip").addEventListener("focusin", (e) => {
    const card = e.target?.closest?.(".nibble");
    if (card && Number(card.dataset.i) !== active)
        requestAnimationFrame(() => setActive(Number(card.dataset.i)));
});
// Fullscreen: ⤢ on the visual, or a double-click on it (not on a thing in it).
$("#strip").addEventListener("dblclick", (e) => {
    const t = e.target;
    if (!t?.closest?.(".visual") || t.closest("[data-anchor], [data-code], .plink, button, input, a"))
        return;
    setFullscreen(!fsOn);
});
document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && fsOn)
        setFullscreen(false); // the browser's exit leaves ours too
});
// The single-key shortcuts. A chord with ⌘, ctrl or alt is the browser's
// (copy, paste, find, save), so it passes through untouched: a `c` with ⌘
// held must copy the selection, not focus the composer.
document.addEventListener("keydown", (e) => {
    const key = shortcutKey(e, e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement);
    if (key === null)
        return;
    if (key === "ArrowLeft")
        setActive(active - 1);
    if (key === "ArrowRight")
        setActive(active + 1);
    if (key === "Home")
        setActive(0);
    if (key === "End")
        setActive(cards() - 1);
    if (key === " ") {
        // space steps the active visual (sequence steps, etc.), shift reverses
        const body = document.querySelector(".nibble.active .visual-body");
        if (body) {
            e.preventDefault();
            body.dispatchEvent(new CustomEvent("stepvisual", { detail: { delta: e.shiftKey ? -1 : 1 } }));
        }
    }
    const zoom = zoomKeyDelta(key);
    if (zoom !== null) {
        // + − 0 zoom the active card's map; any other body ignores the event
        const body = document.querySelector(".nibble.active .visual-body");
        if (body)
            body.dispatchEvent(new CustomEvent("zoomvisual", { detail: { delta: zoom } }));
    }
    if (key === "d")
        setDial(dialNext(dialLevel, !!plate && hasELI5(plate.description, plate.nibbles)));
    if (key === "c") {
        e.preventDefault(); // or the c itself lands in the focused textarea
        focusComposer();
    }
    if (key === "f")
        setFullscreen(!fsOn);
    if (key === "?")
        toggleHelp();
    if (key === "s")
        void submit();
    if (key === "Escape" && compact() && chatOpen) {
        setChatOpen(false);
        return;
    }
    if (key === "Escape") {
        const act = escAction({ help: !help.hidden, lines: drawerLines !== null, drawer: !$("#drawer").hidden, fullscreen: fsOn, selection: hostSelection !== null });
        if (act === "help")
            toggleHelp(false);
        else if (act === "lines") {
            drawerLines = null;
            paintDrawerLines();
            onSelectionMoved();
        }
        else if (act === "drawer")
            closeDrawer();
        else if (act === "fullscreen")
            setFullscreen(false);
        else if (act === "selection")
            clearVisualSelection($("#strip"), hostWiring);
    }
});
// Any relayout of the canvas — the window or the chat column changing
// width — recentres the active card on the spot, every frame of a width
// transition included; only navigation animates the strip. The plate
// description's fold follows the width too.
new ResizeObserver(() => { camera(false); foldPlateDesc(); }).observe($("#canvas"));
$("#canvas").addEventListener("scrollend", settleCamera);
const hostWiring = {
    openRef: (n, ref) => void openDrawer(n, ref),
    onTarget: onSelectionMoved,
};
// Ledger chips open the ledger drawer, message badges open the chat on
// their thread; both registered before the host wiring so
// stopImmediatePropagation keeps the click from toggling a selection,
// mirroring how code chips behave inside visuals.
$("#strip").addEventListener("click", (e) => {
    const t = e.target;
    if (t?.closest?.(".expand")) {
        e.stopImmediatePropagation();
        setFullscreen(!fsOn);
        return;
    }
    const answeredChip = t?.closest?.(".answered-chip");
    if (answeredChip) {
        e.stopImmediatePropagation();
        const card = cardOfNibble(order(), Number(answeredChip.dataset.toNibble) - 1);
        if (card !== null)
            setActive(card);
        return;
    }
    const answersChip = t?.closest?.(".answers-chip");
    if (answersChip) {
        e.stopImmediatePropagation();
        setChatOpen(true);
        focusThread(threadOfComment(threads(), answersChip.dataset.answers ?? ""));
        return;
    }
    const chip = t?.closest?.("[data-ledger-path]");
    if (chip) {
        e.stopImmediatePropagation();
        void openLedgerDrawer(chip.getAttribute("data-ledger-path"), chip.getAttribute("data-ledger-side") ?? "head");
        return;
    }
    const badge = t?.closest?.(".msg-badge");
    if (!badge)
        return;
    e.stopImmediatePropagation();
    const key = badge.getAttribute("data-badge-key");
    const cardIdx = badge.getAttribute("data-badge-card");
    setChatOpen(true);
    if (key)
        focusThread(key);
    else if (cardIdx !== null && plate) {
        const th = threads().find((x) => cardOfTarget(x.target, order()) === Number(cardIdx));
        focusThread(th ? th.key : null);
    }
});
const host = wireVisualHost($("#strip"), hostWiring);
if (compact())
    setChatOpen(false);
compactQuery.addEventListener("change", () => { $("#scrim").hidden = !(chatOpen && compact()); });
void loadPlate();
listen();
