// nibble reader shell — pure presentation over the Go server's JSON API.
// Protocol logic (refs, trust, validation) never happens here: the server
// hands us computed trust and resolved code. Hand-written types below cover
// the server's response shapes only; the visual types are generated from
// the protocol JSON Schemas (src/visual/types.gen.d.ts, `npm run gen`).

// Trust and Ref live in src/chat.ts, shared with the node test build.
interface NibbleData {
  n: number; title: string; description?: LevelledText; because?: string;
  visual: Visual; refs: Ref[];
  answers?: string; // an answer card: the comment id it answers
}
interface Plate {
  title: string; description?: LevelledText; repo: string; head_sha: string;
  about: { kind: string; pr?: number; range?: string };
  source: { path: string; found: boolean; git: boolean };
  open: boolean; total: number; thread: ThreadData; ledger?: LedgerData | null;
  nibbles: NibbleData[];
  answers?: number; // answer cards after the walkthrough
}
interface CodeLine { no: number; text: string; in: boolean; }
// total and shown: the file's line count and the context window(s) the
// endpoint shows by default — the drawer asks for the whole file (whole=1)
// and folds it to `shown`.
interface CodeResponse { ref: string; path: string; at: string; missing: boolean; why?: string; trust: Trust; lines: CodeLine[]; total: number; shown: [number, number][]; }

function flash(msg: string): void {
  const el = document.getElementById("notice");
  if (!el) return;
  el.hidden = false;
  el.textContent = msg;
}

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el as T;
};

let plate: Plate | null = null;
let active = 0;
let justSent = false;
let dialLevel: DialLevel = DIAL_DEFAULT;
// the chat: drafts typed but not sent, the focused thread, the panel state
const drafts: Draft[] = [];
let draftSeq = 0;
let focusedThread: string | null = null;
let chatOpen = true; // the chat is a full-height column; it collapses to a rail
// the drawer: the address of the lines it shows (for naming a range and
// matching threads to it), which target its lines belong to, and the
// reader's line selection — all reset when the content changes
let drawerAt: string | null = null;
let drawerTarget: string | null = null; // a reply ref's drawer belongs to its thread's target
let drawerLines: LineSel | null = null;
let drawerQuery: string | null = null; // what the drawer shows; re-opening the same code keeps the selection
// drawerFile: the whole file the drawer holds and the ranges of it unfolded;
// re-opening the same code keeps them, as it keeps the selection
let drawerFile: { path: string; lines: Map<number, CodeLine>; total: number; open: DrawerRange[] } | null = null;
const read = new Set<number>(); // cards visited, for the rail only

// compact: a phone-sized window — one column, the dock at the bottom, the
// chat a sheet over the plate rather than a column beside it.
const compactQuery = matchMedia("(max-width: 720px)");
const compact = (): boolean => compactQuery.matches;
let knownCards = 0; // cards already on screen, for the arrival animation
let painted = false; // first paint done — later cards are arrivals, animated
let fsOn = false; // fullscreen: the active card covers the window
let plateDescOpen = false; // the plate description unfolded from its one line
// a navigation in flight: the card the camera is heading for, so the cards
// it passes on the way never become active
let scrollTarget: number | null = null;
let scrollTimer = 0;

// The strip's cards: the walkthrough, the ledger, then answer cards — a card
// index is a nibble index only up to the ledger, so every lookup goes
// through the order.
// An answer card sits right after the card its comment is on, so the order
// needs each comment's thread target; it is derived once per loaded plate.
let orderMemo: { of: Plate; order: StripCard[]; targets: Map<string, string> } | null = null;
const plateOrder = (): { order: StripCard[]; targets: Map<string, string> } => {
  if (!plate) return { order: [], targets: new Map() };
  if (orderMemo?.of !== plate) {
    const targets = new Map<string, string>(); // comment id → its thread's target
    for (const th of buildThreads(plate.thread, [])) {
      for (const m of th.messages) if (m.from === "reader" && m.id) targets.set(m.id, th.target);
    }
    orderMemo = { of: plate, order: stripOrder(plate.nibbles, plate.ledger != null, (id) => targets.get(id)), targets };
  }
  return orderMemo;
};
const order = (): StripCard[] => plateOrder().order;
const nibbleOfCard = (card: number): NibbleData | null => {
  const c = order()[card];
  return c && c.kind === "nibble" ? plate?.nibbles[c.nibble] ?? null : null;
};
const visualOfCard = (card: number): Visual | null => nibbleOfCard(card)?.visual ?? null;
// cards: the nibbles plus the ledger card when the plate carries a ledger
const cards = (): number => (plate ? cardCount(plate.nibbles.length, plate.ledger) : 0);
const isLedgerCard = (i: number): boolean => order()[i]?.kind === "ledger";

// tiny markdown (esc, mdLite) and anchor-linked prose live in src/prose.ts,
// shared with the node test build.

// --- visual summary: typed card standing in for per-kind rendering ---

function visualSummary(v: Visual): { kind: string; title: string; detail: string; anchors: string[] } {
  let detail = "";
  let anchors: string[] = [];
  if (v.kind === "map") {
    detail = `${v.nodes.length} nodes · ${v.edges?.length ?? 0} edges`;
    anchors = v.nodes.map((n) => n.id);
  } else if (v.kind === "sequence") {
    detail = `${v.actors.length} actors · ${v.steps.length} steps`;
    anchors = v.actors.map((a) => a.id);
  } else if (v.kind === "timeline") {
    const states = v.states?.map((s) => s.name) ?? [];
    detail = `${v.lanes.length} lanes` + (states.length ? ` · states: ${states.join(", ")}` : "");
    anchors = v.lanes.map((l) => l.id);
  } else {
    detail = "before / after";
    anchors = ["before", "after"];
  }
  return { kind: v.kind, title: v.title, detail, anchors };
}

// --- render ---

function trustBadge(t: Trust): string {
  const label = t.level === "shifted" ? `shifted ${t.shift > 0 ? "+" : ""}${t.shift}` : t.level;
  return `<span class="trust ${t.level}">${label}</span>`;
}

function aboutLabel(p: Plate): string {
  const a = p.about;
  if (a.kind === "pr") return `PR #${a.pr}`;
  if (a.kind === "range") return a.range ?? "range";
  return a.kind;
}

// buildNibbleCard: one card — the visual on the left and a lateral bar on
// the right: the nibble number, the title (the claim) and its description.
// Code is reached through the visual's </> chips, so there is no ref list.
function buildNibbleCard(nb: NibbleData, i: number): HTMLElement {
  const vs = visualSummary(nb.visual);
  const desc = descriptionAt(nb.description, dialLevel);
  // Prose anchor links resolve against what the dial actually draws: an
  // undrawn target renders inert, and a dial turn rebuilds the strip, so
  // links re-evaluate for free.
  const drawn = (id: string): boolean => anchorDrawnAt(nb.visual, id, dialLevel);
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
  return tpl.content.firstElementChild as HTMLElement;
}

// answeredIn: on a card someone asked more about, chips to the answer cards
// the agent added for it.
function answeredIn(n: number): string {
  if (!plate) return "";
  const { targets } = plateOrder();
  const cards = answersOnNibble(n, plate.nibbles, (id) => targets.get(id));
  if (!cards.length) return "";
  return `<span class="answered-in">answered in ${cards.map((c) =>
    `<button type="button" class="answered-chip" data-to-nibble="${c}" title="an answer card the agent added — go to it">n${c}</button>`).join(" ")}</span>`;
}

// expandButton: ⤢ on a visual — fullscreen (f)
function expandButton(): string {
  return `<button type="button" class="expand" title="fullscreen (f)" aria-label="fullscreen">${icon("expand", 16)}</button>`;
}

function buildLedgerCard(ledger: LedgerData, i: number): HTMLElement {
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
function buildCards(from: number): HTMLElement[] {
  if (!plate) return [];
  return order().slice(from).map((c, k) => c.kind === "ledger"
    ? buildLedgerCard(plate!.ledger!, from + k)
    : buildNibbleCard(plate!.nibbles[c.nibble], from + k));
}

// mountCard: the per-card wiring — click to activate, and the per-kind
// renderer swapping the fallback summary for the rendered visual when one
// is registered for its kind.
function mountCard(card: HTMLElement): void {
  card.addEventListener("click", () => setActive(Number(card.dataset.i)));
  const nb = nibbleOfCard(Number(card.dataset.i));
  if (!nb) return; // the ledger card renders its own body in buildLedgerCard
  const body = renderVisualBody(nb.visual, { n: nb.n, anchored: anchorRefIndex(nb.refs), refs: nb.refs, level: dialLevel, visited: hostVisited });
  if (!body) return;
  const slot = card.querySelector(".visual");
  if (!slot) return;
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
function syncGhost(): void {
  const strip = $("#strip");
  let g = strip.querySelector<HTMLElement>(".ghost");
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
function renderProgress(): void {
  if (!plate) return;
  const answers = plate.answers ?? 0;
  const pl = progressLabel(plate.open, plate.nibbles.length - answers, plate.total, answers);
  $("#progress").innerHTML = (pl.live ? `<span class="pulse"></span>` : "") + esc(pl.text);
}

function render(): void {
  if (!plate) return;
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
  } else if (!plate.source.git && plate.nibbles.some((nb) => nb.refs.some((r) => r.trust.level === "unverified"))) {
    notice.hidden = false;
    notice.textContent = `${plate.source.path} isn’t a git repository — base..head refs are unverified`;
  } else {
    notice.hidden = true;
  }
  renderProgress();

  const strip = $("#strip");
  watcher.disconnect(); // the old cards go with the strip
  strip.innerHTML = "";
  // The not-shown ledger ends a diff plate's walkthrough; answer cards follow.
  for (const card of buildCards(0)) strip.appendChild(card);

  // A selection survives the rebuild only while its element is drawn at the
  // dial level. (a ledger-card selection has no dial levels to survive)
  hostSelection = hostSelection && isLedgerCard(hostSelection.card)
    ? hostSelection
    : selectionAfterDial(hostSelection, visualOfCard, dialLevel);
  strip.querySelectorAll<HTMLElement>(".nibble").forEach(mountCard);
  watchCards();
  // A card that streamed in after the first paint slides into place — only
  // indexes beyond the known count are new. The camera stays where it is:
  // arrivals never steal it. (live arrivals take appendCards instead; this
  // covers a rebuild that also carries new cards)
  const total = cards();
  if (painted && total > knownCards) {
    const all = strip.querySelectorAll<HTMLElement>(".nibble");
    for (let i = knownCards; i < total; i++) all[i]?.classList.add("in");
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
function foldPlateDesc(): void {
  const el = $("#plate-desc");
  const text = $("#plate-desc-text");
  el.classList.toggle("open", plateDescOpen);
  const label = foldLabel(plateDescOpen, text.scrollWidth > text.clientWidth);
  const btn = $<HTMLButtonElement>("#plate-desc-more");
  btn.hidden = label === null;
  if (label) btn.textContent = label;
}

// --- the detail dial: one plate-wide level, same canvas, same camera ---

function setDial(level: DialLevel): void {
  if (level === dialLevel) return;
  dialLevel = level;
  document.querySelectorAll<HTMLButtonElement>(".dial-pos").forEach((b) => {
    b.classList.toggle("on", b.dataset.level === level);
  });
  render(); // redraw in place: layout is computed from the full document
}

// syncELI5Dial: the eli5 position exists only on a plate with ELI5 text; a
// plate without it (or one that lost it) reads at overview instead.
function syncELI5Dial(): void {
  const on = !!plate && hasELI5(plate.description, plate.nibbles);
  document.querySelectorAll<HTMLButtonElement>('.dial-pos[data-level="eli5"]').forEach((b) => { b.hidden = !on; });
  if (!on && dialLevel === "eli5") {
    dialLevel = "overview";
    document.querySelectorAll<HTMLButtonElement>(".dial-pos").forEach((b) => b.classList.toggle("on", b.dataset.level === dialLevel));
  }
}

// --- camera: an animated transform, never a navigation ---

// currentTarget: what a comment pins to right now — the selected element on
// the active card, or the card itself.
function currentTarget(): string {
  if (!plate) return `n${active + 1}`;
  if (isLedgerCard(active)) return ledgerCommentTarget(hostSelection, active);
  const nb = nibbleOfCard(active);
  return nb ? commentTarget(nb.n, hostSelection, active) : ""; // an empty strip: nothing to point at yet
}

// currentLines: the ref string of the drawer's selected lines, if any —
// the most specific pointer the reader has made.
function currentLines(): string | undefined {
  return drawerAt !== null && drawerLines ? lineRef(drawerAt, drawerLines) : undefined;
}

// placeTarget: the target a new thread would open on — while lines are
// selected in the drawer, the drawer's own target when it has a fixed one
// (a thread's, a ledger file's side), else the live selection or the card.
function placeTarget(): string {
  return drawerLines && drawerTarget !== null ? drawerTarget : currentTarget();
}

// onSelectionMoved: the chat follows the selection — the thread on the
// selected thing (and lines) is focused, or the composer offers a new one
// there.
function onSelectionMoved(): void {
  if (!plate) return;
  const target = placeTarget();
  const lines = currentLines();
  const th = buildThreads(plate.thread, drafts).find((t) => t.target === target && (t.lines ?? "") === (lines ?? ""));
  focusedThread = th ? th.key : null;
  renderChat();
}

// setActive: the card becomes the active one. By default the camera goes to
// it; `move` is false when the camera is already there — the reader scrolled
// the strip and the watcher is telling us which card they landed on.
function setActive(i: number, move = true): void {
  if (!plate) return;
  const next = stepCard(i, 0, cards());
  const moved = next !== active;
  if (moved) closeDrawer(); // the drawer shows the active card's code
  active = next;
  document.querySelectorAll<HTMLElement>(".nibble").forEach((card, idx) => {
    card.classList.toggle("active", idx === active);
    card.classList.toggle("fs", fsOn && idx === active);
  });
  // The chat follows the camera, not a click on the card already in view:
  // re-activating the active card must not drop a focused thread.
  if (moved) onSelectionMoved();
  if (move) camera();
  else rail();
  if (fsOn) paintStage();
}

// camera: the canvas's scroll position. A navigation scrolls smoothly to
// the card and the snap points hold it there; a relayout (the chat changing
// width, the window resizing) jumps, because the card must stay centred
// through the resize rather than lurch and slide back. In fullscreen the
// active card is out of the strip's flow: the camera catches up when the
// card comes back.
function camera(animate = true): void {
  rail();
  if (fsOn) return;
  const strip = $("#strip");
  // An empty strip still has the ghost: center it, or the placeholder hugs
  // the left edge until the first nibble lands.
  const card = document.querySelectorAll<HTMLElement>(".nibble")[active]
    ?? strip.querySelector<HTMLElement>(".ghost");
  if (!card) return;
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
function settleCamera(): void {
  clearTimeout(scrollTimer);
  scrollTarget = null;
  if (fsOn || !plate) return;
  const canvas = $("#canvas");
  const mid = canvas.scrollLeft + canvas.clientWidth / 2;
  let nearest = -1;
  let gap = Infinity;
  document.querySelectorAll<HTMLElement>(".nibble").forEach((c, i) => {
    const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
    if (d < gap) { gap = d; nearest = i; }
  });
  if (nearest < 0) return;
  const activeCard = document.querySelectorAll<HTMLElement>(".nibble")[active];
  const focusInActive = !!activeCard && activeCard.contains(document.activeElement);
  if (nearest !== active && !focusInActive) setActive(nearest, false);
  else if (nearest !== active || gap > 2) camera(false);
}

// The watcher: whichever card is mostly in view is the active one — a swipe,
// a drag or a focus scroll move the camera, and the shell follows. A
// navigation in flight is ignored until it lands, so the cards passed on
// the way never flash active.
const watcher = new IntersectionObserver((entries) => {
  if (fsOn) return;
  for (const en of entries) {
    if (!en.isIntersecting || en.intersectionRatio < 0.6) continue;
    const i = Number((en.target as HTMLElement).dataset.i);
    if (scrollTarget !== null) {
      if (i === scrollTarget) scrollTarget = null;
      continue;
    }
    if (i !== active) setActive(i, false);
  }
}, { root: $("#canvas"), threshold: [0.6] });

function watchCards(): void {
  document.querySelectorAll<HTMLElement>("#strip .nibble").forEach((c) => watcher.observe(c));
}

// cardLabel: how the rail and the step buttons name a card.
function cardLabel(i: number): string {
  if (!plate) return "";
  if (isLedgerCard(i)) return "not-shown ledger";
  const nb = nibbleOfCard(i);
  return nb?.answers ? `nibble ${nb.n} · answers ${nb.answers}` : `nibble ${nb?.n ?? i + 1}`;
}

// cardShort: the rail's one-glyph name for a card — the nibble's number,
// a list mark for the ledger.
function cardShort(i: number): string {
  if (!plate) return "";
  return isLedgerCard(i) ? "≡" : String(nibbleOfCard(i)?.n ?? i + 1);
}

// rail: one numbered segment per card in the top bar — read, active, or
// still ahead, with the card's message count as a badge; each one a button
// that takes the camera there. Segments reconcile in place: rewriting them
// would kill their transitions, and an arriving card's segment must join
// without the others flashing. The step buttons at the canvas edges follow
// the same count.
function rail(): void {
  read.add(active);
  const el = $("#rail");
  const want = cards();
  while (el.children.length > want) el.lastElementChild!.remove();
  while (el.children.length < want) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.card = String(el.children.length);
    el.appendChild(b);
  }
  const counts = plate ? badgeCounts(threads(), order()).cards : new Map<number, number>();
  const names = Array.from({ length: want }, (_, i) => ({ label: cardShort(i), name: cardLabel(i) }));
  railSegments(names, active, read, counts).forEach((seg, i) => {
    const b = el.children[i] as HTMLButtonElement;
    b.className = [seg.state, nibbleOfCard(i)?.answers ? "answer" : ""].filter(Boolean).join(" ");
    b.title = b.ariaLabel = seg.title;
    if (isLedgerCard(i)) b.innerHTML = icon("list", 14);
    else b.textContent = seg.label;
    if (seg.badge) {
      const badge = document.createElement("span");
      badge.className = "rail-badge";
      badge.textContent = String(seg.badge);
      b.appendChild(badge);
    }
  });
  $<HTMLButtonElement>("#prev").disabled = active <= 0;
  $<HTMLButtonElement>("#next").disabled = active >= want - 1;
  $<HTMLButtonElement>("#dock-prev").disabled = active <= 0;
  $<HTMLButtonElement>("#dock-next").disabled = active >= want - 1;
  $("#dock-count").textContent = want ? `${Math.min(active, want - 1) + 1} / ${want}` : "";
}

// --- fullscreen: the active card over the whole window ---

// The card itself leaves the strip's flow and covers the window: nothing is
// moved or copied, so the visual's state — a sequence step, the timeline
// cursor, a selection, the open drawer — is exactly what it was, and chips,
// badges and prose links keep their wiring. Stepping hands the class to the
// next card; the strip underneath catches up when the mode ends.
function setFullscreen(on: boolean): void {
  if (on === fsOn || !plate || cards() === 0) return;
  fsOn = on;
  document.body.classList.toggle("fs", on);
  document.querySelectorAll<HTMLElement>(".nibble").forEach((card, idx) => card.classList.toggle("fs", on && idx === active));
  if (on) {
    paintStage();
    if (document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  } else {
    camera(false); // the card is back in the flow where it was: recentre on the spot
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
}

// paintStage: the stage's own controls — the count, the edge buttons.
function paintStage(): void {
  const st = fsStage(active, cards());
  $("#fs-count").textContent = st.count;
  $<HTMLButtonElement>("#fs-prev").disabled = st.prevDisabled;
  $<HTMLButtonElement>("#fs-next").disabled = st.nextDisabled;
}

// --- code drawer: one element, mounted inside the active card while open ---

// attachDrawer moves the drawer into the active card, so the evidence reads
// as part of the nibble rather than a panel over it.
function attachDrawer(): void {
  const d = $("#drawer");
  const card = document.querySelector(".nibble.active");
  if (card) card.appendChild(d);
  d.hidden = false;
  // on a phone the drawer is the card's last section: bring it into view
  if (compact()) requestAnimationFrame(() => d.scrollIntoView({ block: "nearest", behavior: "smooth" }));
}

// closeDrawer re-homes the drawer to the body: a strip rebuild or a card
// change must never destroy the one drawer element.
function closeDrawer(): void {
  const d = $("#drawer");
  d.hidden = true;
  document.body.appendChild(d);
  drawerQuery = null;
  drawerFile = null;
  resetDrawerLines(null, null);
}

// resetDrawerLines: new content, no selection — and the composer follows.
function resetDrawerLines(at: string | null, target: string | null): void {
  const had = drawerLines !== null;
  drawerAt = at;
  drawerTarget = target;
  drawerLines = null;
  if (had) onSelectionMoved();
}

async function openDrawer(n: number, ref: number): Promise<void> {
  await openCode(`n=${n}&ref=${ref}`, null); // lines here follow the card's live selection
}

// openReplyRef: a reply's ref opens in the drawer inside the thread's card;
// lines selected there belong to the thread's target.
async function openReplyRef(card: number, round: number, comment: number, ref: number, target: string, key: string): Promise<void> {
  setActive(card);
  await openCode(`round=${round}&comment=${comment}&ref=${ref}`, target);
  focusThread(key); // the camera move must not drop the thread being read
}

// openCommentLines: a line thread's chip opens the drawer on the lines the
// comment is about, inside the thread's card.
async function openCommentLines(th: ChatThread): Promise<void> {
  if (!th.id) return;
  await openCode(`comment=${th.id}`, th.target);
}

// openCode fills the drawer from /api/code. target is what lines selected
// in it belong to when that is fixed (a thread's target); null means the
// card's live selection — the nibble, or the selected element.
async function openCode(query: string, target: string | null): Promise<void> {
  let resp: Response;
  try {
    resp = await fetch(`api/code?${query}&whole=1`);
  } catch {
    flash("⚠ the plate’s server is gone — serve has exited; re-run nibble serve and reload");
    return;
  }
  if (!resp.ok) return;
  const c = (await resp.json()) as CodeResponse;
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
  } else if (c.missing) {
    note.hidden = false;
    note.textContent = "⚠ this file no longer exists in the worktree";
  } else if (c.trust.level === "stale") {
    note.hidden = false;
    note.textContent = "⚠ stale: the referenced code has been rewritten — showing what is at the original range now";
  } else if (c.trust.level === "shifted") {
    note.hidden = false;
    note.textContent = `code moved to line ${c.trust.line}; showing it there`;
  } else {
    note.hidden = true;
  }
  const again = holdDrawerFile(query, c);
  paintDrawer();
  if (again) paintDrawerLines(); // the same code again: keep the lines
  else resetDrawerLines(c.at, target);
  drawerQuery = query;
  attachDrawer();
  applyDrawerBadges();
  if (!again) scrollDrawerToLit();
}

// openLedgerDrawer shows one file's not-shown hunks, served by /api/ledger
// from the side (worktree, base rev, range revs) the hunks live on: the
// whole file, folded to the hunks' windows, the hunk lines highlighted.
async function openLedgerDrawer(path: string, side: string): Promise<void> {
  let resp: Response;
  try {
    resp = await fetch(`api/ledger?file=${encodeURIComponent(path)}&side=${encodeURIComponent(side)}&whole=1`);
  } catch {
    flash("⚠ the plate’s server is gone — serve has exited; re-run nibble serve and reload");
    return;
  }
  if (!resp.ok) return;
  const c = (await resp.json()) as { path: string; side: string; at: string; missing: boolean; why?: string; lines: CodeLine[]; total: number; shown: [number, number][] };
  $("#drawer-path").textContent = c.path;
  $("#drawer-range").textContent = "";
  $("#drawer-trust").outerHTML = `<span id="drawer-trust" class="trust unverified">not shown · ${esc(c.side)}</span>`;
  const note = $("#drawer-note");
  if (c.why) {
    note.hidden = false;
    note.textContent = `⚠ ${c.why}`;
  } else if (c.missing) {
    note.hidden = false;
    note.textContent = "⚠ this file is no longer there";
  } else {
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
  if (again) paintDrawerLines();
  else resetDrawerLines(c.at, `ledger:${path}${side === "base" ? "#base" : ""}`);
  drawerQuery = query;
  attachDrawer();
  applyDrawerBadges();
  if (!again) scrollDrawerToLit();
}

// --- the whole file, folded: what the drawer holds and how it unfolds ---

// holdDrawerFile keeps the fetched file for the drawer: re-opening the code
// the drawer already shows keeps its unfolded ranges (and says so), any
// other code starts folded to the server's context window.
function holdDrawerFile(query: string, c: { path: string; lines: CodeLine[]; total: number; shown: [number, number][] }): boolean {
  const again = drawerQuery === query && !$("#drawer").hidden && drawerFile !== null;
  const open = again ? drawerFile!.open : c.shown.map(([start, end]) => ({ start, end }));
  drawerFile = { path: c.path, lines: new Map(c.lines.map((l) => [l.no, l])), total: c.total, open };
  return again;
}

// paintDrawer renders the drawer's rows from the fold model: each run of
// open lines highlighted as one segment — a fold starts a fresh highlighting
// state, so a construct cut by it cannot discolor what follows — and a fold
// row for each hidden stretch. Selection and badges are re-applied, so they
// survive an unfold.
function paintDrawer(): void {
  const f = drawerFile;
  const code = $("#drawer-code");
  if (!f) { code.innerHTML = ""; return; }
  const parts: string[] = [];
  let run: CodeLine[] = [];
  const flush = (): void => {
    if (run.length === 0) return;
    const hl = highlightLines(f.path, run.map((l) => l.text));
    run.forEach((l, i) => parts.push(`<div class="ln${l.in ? " in" : ""}" data-no="${l.no}"><span class="no" role="button" tabindex="0" title="select this line to comment on it (shift-click for a range)">${l.no}</span><span>${hl[i]}</span></div>`));
    run = [];
  };
  for (const row of drawerRows(f.total, f.open)) {
    if (row.kind === "line") {
      const l = f.lines.get(row.no);
      if (l) run.push(l);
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
function unfoldRow(el: HTMLElement, shift: boolean): void {
  const f = drawerFile;
  if (!f) return;
  const fold: DrawerFold = { from: Number(el.dataset.from), to: Number(el.dataset.to), where: el.dataset.where as FoldWhere };
  const code = $("#drawer-code");
  const anchorNo = fold.where === "below" ? null : fold.to + 1;
  const before = anchorNo === null ? 0 : code.querySelector(`.ln[data-no="${anchorNo}"]`)?.getBoundingClientRect().top ?? 0;
  f.open = unfold(f.open, fold, shift);
  paintDrawer();
  if (anchorNo !== null) {
    const after = code.querySelector(`.ln[data-no="${anchorNo}"]`)?.getBoundingClientRect().top;
    if (after !== undefined) code.scrollTop += after - before;
  }
  // keyboard focus stays on what is left of the fold, when anything is
  const rest = Array.from(code.querySelectorAll<HTMLElement>(".ln.fold"))
    .find((r) => Number(r.dataset.from) >= fold.from && Number(r.dataset.to) <= fold.to);
  if (document.activeElement === el || el.contains(document.activeElement)) (rest ?? code).focus?.();
}

// scrollDrawerToLit: a freshly opened drawer shows its lit lines — the first
// one a few rows under the top, so the fold and the context above stay in
// view.
function scrollDrawerToLit(): void {
  const code = $("#drawer-code");
  const row = code.querySelector<HTMLElement>(".ln.in") ?? code.querySelector<HTMLElement>(".ln[data-no]");
  if (!row) return;
  const top = row.getBoundingClientRect().top - code.getBoundingClientRect().top + code.scrollTop;
  code.scrollTop = Math.max(0, top - 3 * row.offsetHeight);
}

// --- the review gutter: lines selected in the drawer, threads on lines ---

// toggleLine: the gutter's click — select, extend with shift, clear.
function toggleLine(no: number, extend: boolean): void {
  drawerLines = selectLine(drawerLines, no, extend);
  paintDrawerLines();
  onSelectionMoved();
}

function paintDrawerLines(): void {
  document.querySelectorAll<HTMLElement>("#drawer-code .ln[data-no]").forEach((row) => {
    const no = Number(row.dataset.no);
    row.classList.toggle("sel", drawerLines !== null && no >= drawerLines.start && no <= drawerLines.end);
  });
}

// applyDrawerBadges: a message count in the gutter on the first shown line
// of every thread on lines of what the drawer shows — derived on each
// render, never stored.
function applyDrawerBadges(): void {
  const code = $("#drawer-code");
  code.querySelectorAll(".msg-badge").forEach((b) => b.remove());
  if (drawerAt === null || !plate) return;
  const rows = Array.from(code.querySelectorAll<HTMLElement>(".ln[data-no]"));
  const shown = rows.map((r) => Number(r.dataset.no));
  const badges = drawerBadges(threads(), drawerAt, shown);
  for (const row of rows) {
    const b = badges.get(Number(row.dataset.no));
    if (!b) continue;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "msg-badge msg-badge-h gutter-badge";
    el.textContent = String(b.count);
    el.title = `${b.count} message${b.count > 1 ? "s" : ""} on these lines — open the thread`;
    el.dataset.badgeKey = b.key;
    row.querySelector(".no")!.appendChild(el);
  }
}

// --- the chat: threads pinned to things, the agent's replies in place ---

function threads(): ChatThread[] {
  return plate ? buildThreads(plate.thread, drafts) : [];
}

// setChatOpen: open is a full-height column, closed a slim rail. The canvas
// takes the width either way; the camera recentres once the panel settles.
// On a phone the chat is a sheet: open covers the plate under a scrim, and
// the keyboard stays down until the reader taps into the composer.
function setChatOpen(open: boolean): void {
  if (open === chatOpen) return;
  chatOpen = open;
  $("#chat").classList.toggle("collapsed", !open);
  $("#scrim").hidden = !(open && compact());
  $("#dock-chat").setAttribute("aria-expanded", String(open));
  renderChat();
  if (open && !compact()) $<HTMLTextAreaElement>("#composer-text").focus();
}

// leaveSheet: on a phone, a jump from the chat to the plate closes the sheet
// so the reader sees where they landed.
function leaveSheet(): void {
  if (compact()) setChatOpen(false);
}

// focusComposer: `c` opens the chat if needed and puts the cursor in it.
function focusComposer(): void {
  setChatOpen(true);
  $<HTMLTextAreaElement>("#composer-text").focus();
}

// focusThread: the thread the composer writes into, scrolled into view.
function focusThread(key: string | null): void {
  focusedThread = key;
  renderChat();
  if (key) document.querySelector(`#threads .thread[data-key="${key}"]`)?.scrollIntoView({ block: "nearest" });
}

// goToThread: a thread's chip moves the camera to its card and selects its
// element, exactly as clicking the element would.
function goToThread(th: ChatThread): void {
  if (!plate) return;
  const card = cardOfTarget(th.target, order());
  if (card === null) return;
  setActive(card);
  const id = anchorOfTarget(th.target);
  const cardEl = document.querySelectorAll<HTMLElement>(".nibble")[card];
  if (id && cardEl && cardEl.querySelector(`[data-anchor="${id}"]`)) host.select(cardEl, id, true);
  if (th.ref) void openCommentLines(th);
  focusThread(th.key);
}

// composerDestination: what a typed message becomes — a follow-up in the
// focused (or the selection's) sent thread, or an opener on the selection.
function composerDestination(): { label: string; thread?: string; target?: string; ref?: string } {
  const ths = threads();
  if (focusedThread) {
    const th = ths.find((t) => t.key === focusedThread);
    if (th) {
      if (th.id) return { label: destinationLabel("reply", th.target, th.lines), thread: th.id };
      const d: { label: string; target: string; ref?: string } = { label: destinationLabel("new", th.target, th.lines), target: th.target };
      if (th.lines) d.ref = th.lines;
      return d;
    }
  }
  const target = placeTarget();
  const lines = currentLines();
  const sent = sentThreadOn(ths, target, lines);
  if (sent) return { label: destinationLabel("reply", target, lines), thread: sent };
  const d: { label: string; target: string; ref?: string } = { label: destinationLabel("new", target, lines), target };
  if (lines) d.ref = lines;
  return d;
}

// holdDraft keeps the typed message as a draft bubble; the send button
// posts the round.
// composerTurn: whose move it is, and whether there is anything to write on.
function composerTurn(): TurnLabel {
  return composerLock(cards(), turnLabel(plate?.thread ?? null, justSent));
}

function holdDraft(): boolean {
  const ta = $<HTMLTextAreaElement>("#composer-text");
  const text = ta.value.trim();
  if (!text || !plate || composerTurn().locked) return false;
  const dest = composerDestination();
  const d: Draft = { key: ++draftSeq, text };
  if (dest.thread !== undefined) d.thread = dest.thread;
  else {
    if (dest.target) d.target = dest.target;
    if (dest.ref) d.ref = dest.ref;
  }
  drafts.push(d);
  ta.value = "";
  focusedThread = dest.thread ?? (dest.target !== undefined ? NEW_THREAD + dest.target + "|" + (dest.ref ?? "") : null);
  const sent = threads().find((t) => t.id === dest.thread);
  if (sent) focusedThread = sent.key;
  renderChat();
  return true;
}

// sendNow: this message and every held draft go out as the round, at once.
// There is no done button: with nothing typed and nothing held, nothing
// happens — silence is done.
function sendNow(): void {
  if (holdDraft() || drafts.length) void submit();
}

function removeDraft(key: number): void {
  const i = drafts.findIndex((d) => d.key === key);
  if (i >= 0) drafts.splice(i, 1);
  renderChat();
}

// renderChat draws the panel — header, threads, composer — and the badges
// on the plate. Thread-only reloads call it alone: the strip, the camera,
// the selection and the drawer are never touched here.
function renderChat(): void {
  if (!plate) return;
  const ths = threads();
  const turn = composerTurn();
  const strip = order();

  $("#chat-turn").textContent = turn.text;
  const send = $<HTMLButtonElement>("#composer-send");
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
  for (const id of ["#chat-live", "#rail-live", "#dock-live"]) ($(id) as HTMLElement).hidden = plate.thread.turn !== "agent";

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
    if (card !== null) el.dataset.card = String(card);
    const drawn = (id: string): boolean => {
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
      const refs = (m.refs ?? []).map((r, i) =>
        `<button type="button" class="mref" data-round="${m.at?.round}" data-comment="${m.at?.comment}" data-ref="${i}" title="${esc(r.ref)}"><span class="mono">${esc(r.path)}:${r.start}${r.end > r.start ? `–${r.end}` : ""}</span>${trustBadge(r.trust)}</button>`).join("");
      return `<div class="msg agent"><span class="who">agent</span><div class="mtext">${proseToHtml(m.text, drawn)}</div>${refs ? `<div class="mrefs">${refs}</div>` : ""}${m.because ? `<p class="because">over budget because: ${esc(m.because)}</p>` : ""}</div>`;
    }).join("");
    const awaiting = th.awaiting ? `<div class="msg awaiting"><span class="pulse"></span>awaiting the agent's reply…</div>` : "";
    el.innerHTML = head + `<div class="msgs">${msgs}${awaiting}</div>`;
    list.appendChild(el);
  }
  list.scrollTop = scroll;

  const dest = composerDestination();
  $("#composer-on").textContent = turn.locked ? turn.text : dest.label;
  const ta = $<HTMLTextAreaElement>("#composer-text");
  ta.disabled = turn.locked;
  ta.placeholder = turn.locked ? "the agent is answering…" : "disagree on the thing itself…";
  $<HTMLButtonElement>("#composer-hold").disabled = turn.locked;

  applyBadges(ths);
  applyDrawerBadges();
  rail(); // the segments wear the counts
}

// applyBadges: a message count on every element and card with a thread —
// derived on each render, never stored, never posted.
function applyBadges(ths: readonly ChatThread[]): void {
  if (!plate) return;
  const strip = $("#strip");
  strip.querySelectorAll(".msg-badge").forEach((b) => b.remove());
  const counts = badgeCounts(ths, order());
  strip.querySelectorAll<HTMLElement>(".nibble").forEach((card) => {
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
      if (Number(k.slice(0, sep)) !== i) return;
      const id = k.slice(sep + 1);
      const el = card.querySelector(`.visual-body [data-anchor="${id}"]`);
      if (!el) return;
      const key = counts.keys.get(k) ?? "";
      if (el instanceof SVGGraphicsElement) {
        const bb = el.getBBox();
        // on the element's top-right corner, inset so the border stays whole
        const g = svgEl("g", { class: "msg-badge", "data-badge-key": key, transform: `translate(${bb.x + bb.width - 6} ${bb.y + 6})`, role: "button", tabindex: 0 });
        g.appendChild(svgEl("title", {}, `${count} message${count > 1 ? "s" : ""} — open the thread`));
        g.appendChild(svgEl("circle", { r: 8 }));
        g.appendChild(svgEl("text", { y: 3.5, "text-anchor": "middle" }, String(count)));
        el.appendChild(g);
      } else {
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

async function submit(): Promise<void> {
  if (!plate || drafts.length === 0 || composerTurn().locked) return;
  let resp: Response;
  try {
    resp = await fetch("api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: reviewBody(draftComments(drafts)),
    });
  } catch {
    flash("⚠ could not send — serve has exited; re-run nibble serve and reload");
    return;
  }
  if (resp.ok || resp.status === 409) {
    // The round ended serve; the agent is awake. The tab stays: it
    // reconnects when the plate is served again on this address.
    drafts.length = 0;
    justSent = true;
    await loadPlate();
  } else {
    const body = await resp.text();
    flash(`⚠ review rejected: ${body.slice(0, 200)}`);
  }
}

// --- data + live events ---

// Reloads are latest-wins: every SSE event fires one, and an older response
// resolving last must not paint — the count would walk backwards.
const loads = latestWins();
let shownShape: PlateShape | null = null; // the plate the strip currently shows

async function loadPlate(): Promise<void> {
  const token = loads.begin();
  const resp = await fetch("api/plate");
  if (!resp.ok) return;
  const next = (await resp.json()) as Plate;
  if (!loads.isCurrent(token)) return;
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
    if (card !== null) setActive(card);
    return;
  }
  if (plan === "none") return;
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
function appendCards(from: number): void {
  if (!plate) return;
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
    for (const card of fresh) card.classList.remove("in");
  }));
  knownCards = cards();
  syncGhost();
  renderProgress();
  rail();
  // There was nothing to read yet, so there is no camera to steal: the first
  // card claims it from the ghost.
  if (from === 0) camera();
}

function listen(): void {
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
  const back = (): void => {
    dead = false;
    const el = document.getElementById("notice");
    if (el) { el.hidden = true; el.textContent = ""; }
    void loadPlate();
  };
  es.addEventListener("error", () => {
    dropped = true;
    if (probing || dead) return;
    probing = true;
    fetch("api/plate").then(
      () => { probing = false; }, // still there — a reconnect, stay quiet
      () => {
        probing = false;
        dead = true;
        flash(justSent
          ? "the agent is awake and has your round — this tab reconnects when it serves the plate again (if it relays a new link, open that instead)"
          : "⚠ the plate’s server is gone — serve has exited; re-run nibble serve and this tab reconnects");
        const poll = setInterval(() => {
          fetch("api/plate").then((r) => { if (r.ok) { clearInterval(poll); back(); } }, () => {});
        }, 2000);
      },
    );
  });
  // a stream that reopens after a drop missed whatever was emitted while
  // it was down — a reply landing right after the serve → keeper hand-over,
  // typically — so reload once, whether or not the plate ever looked dead
  es.addEventListener("open", () => {
    if (dead) back();
    else if (dropped) void loadPlate();
    dropped = false;
  });
}

// --- wire up ---

document.querySelectorAll<HTMLButtonElement>(".dial-pos").forEach((btn) => {
  btn.addEventListener("click", () => setDial(btn.dataset.level as DialLevel));
});
// The help: a popover over the canvas — ? or the button up top; esc, the
// button again or a click elsewhere closes it.
const help = $("#help");
function toggleHelp(on = help.hidden): void {
  help.hidden = !on;
  $("#helpbtn").setAttribute("aria-expanded", String(on));
}
$("#helpbtn").addEventListener("click", () => toggleHelp());
document.addEventListener("click", (e) => {
  if (!help.hidden && !(e.target as Element | null)?.closest?.("#help, #helpbtn")) toggleHelp(false);
});
$("#plate-desc-more").addEventListener("click", () => {
  plateDescOpen = !plateDescOpen;
  foldPlateDesc();
});
$("#drawer-close").addEventListener("click", closeDrawer);
// The review gutter: a line number selects the line, shift extends the
// range; a badge in the gutter opens its thread instead.
$("#drawer-code").addEventListener("click", (e) => {
  const t = e.target as Element | null;
  const badge = t?.closest?.<HTMLElement>(".gutter-badge");
  if (badge) {
    e.preventDefault();
    setChatOpen(true);
    focusThread(badge.dataset.badgeKey ?? null);
    return;
  }
  const fold = t?.closest?.<HTMLElement>(".ln.fold");
  if (fold) {
    e.preventDefault(); // a shift-click must not select text
    unfoldRow(fold, e.shiftKey);
    return;
  }
  const no = t?.closest?.<HTMLElement>(".ln[data-no] .no");
  if (!no) return;
  e.preventDefault(); // a shift-click must not select text
  toggleLine(Number(no.closest<HTMLElement>(".ln")!.dataset.no), e.shiftKey);
});
$("#drawer-code").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const fold = (e.target as Element | null)?.closest?.<HTMLElement>(".ln.fold");
  if (fold) {
    e.preventDefault();
    unfoldRow(fold, e.shiftKey);
    return;
  }
  const no = (e.target as Element | null)?.closest?.<HTMLElement>(".ln[data-no] .no");
  if (!no || (e.target as Element).closest(".gutter-badge")) return;
  e.preventDefault();
  toggleLine(Number(no.closest<HTMLElement>(".ln")!.dataset.no), e.shiftKey);
});
// The composer: send posts this message and every held draft (⌘⏎, the
// default) — that is what wakes the agent; hold keeps a draft for the next
// send (⇧⌘⏎). There is no done button: silence is done.
$("#chat-rail").addEventListener("click", () => setChatOpen(true));
$("#chat-close").addEventListener("click", () => setChatOpen(false));
$("#composer-hold").addEventListener("click", () => { holdDraft(); });
$("#composer-send").addEventListener("click", sendNow);
$<HTMLTextAreaElement>("#composer-text").addEventListener("keydown", (e) => {
  if (e.key === "Escape") setChatOpen(false);
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    if (e.shiftKey) holdDraft();
    else sendNow();
  }
});
// Inside the panel: chips go to the plate, drafts can be removed, reply refs
// open the drawer, reply links light and select the thread's visual.
const threadList = $("#threads");
const cardOfThreadEl = (el: Element): HTMLElement | null => {
  const idx = el.closest<HTMLElement>(".thread")?.dataset.card;
  return idx === undefined ? null : document.querySelectorAll<HTMLElement>(".nibble")[Number(idx)] ?? null;
};
threadList.addEventListener("click", (e) => {
  const t = e.target as Element | null;
  if (!t) return;
  const section = t.closest<HTMLElement>(".thread");
  if (!section) return;
  const th = threads().find((x) => x.key === section.dataset.key);
  const rm = t.closest<HTMLElement>("[data-draft]");
  if (rm) { removeDraft(Number(rm.dataset.draft)); return; }
  const toCard = t.closest<HTMLElement>(".to-card");
  if (toCard) {
    const card = cardOfNibble(order(), Number(toCard.dataset.toNibble) - 1);
    if (card !== null) { leaveSheet(); setActive(card); focusThread(section.dataset.key ?? null); }
    return;
  }
  if (t.closest(".tchip")) { if (th) { leaveSheet(); goToThread(th); } return; }
  if (t.closest(".tlines")) { if (th && th.ref) { leaveSheet(); goToThread(th); } return; }
  const mref = t.closest<HTMLElement>(".mref");
  if (mref && section.dataset.card !== undefined && th) {
    leaveSheet();
    void openReplyRef(Number(section.dataset.card), Number(mref.dataset.round), Number(mref.dataset.comment), Number(mref.dataset.ref), th.target, th.key);
    return;
  }
  const link = t.closest(".plink[data-link-anchor]");
  const cardEl = cardOfThreadEl(t);
  if (link && cardEl) {
    const id = link.getAttribute("data-link-anchor");
    if (id) { leaveSheet(); setActive(Number(cardEl.dataset.i)); host.select(cardEl, id, true); }
    return;
  }
  focusThread(section.dataset.key ?? null);
});
// hovering a reply's phrase lights the element on the thread's card
const lightFromPanel = (t: EventTarget | null, on: boolean): void => {
  const link = t instanceof Element ? t.closest(".plink[data-link-anchor]") : null;
  if (!link) return;
  const cardEl = cardOfThreadEl(link);
  const id = link.getAttribute("data-link-anchor");
  if (!cardEl || !id) return;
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
  const seg = (e.target as Element | null)?.closest?.<HTMLElement>("[data-card]");
  if (seg) setActive(Number(seg.dataset.card));
});
// A neighbour peeking at the edge is a button: a click on it anywhere brings
// it in and does nothing else — its chips and nodes answer once it is the
// active card. (capture: the click never reaches them)
$("#strip").addEventListener("click", (e) => {
  const card = (e.target as Element | null)?.closest?.<HTMLElement>(".nibble");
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
  const card = (e.target as Element | null)?.closest?.<HTMLElement>(".nibble");
  if (card && Number(card.dataset.i) !== active) requestAnimationFrame(() => setActive(Number(card.dataset.i)));
});
// Fullscreen: ⤢ on the visual, or a double-click on it (not on a thing in it).
$("#strip").addEventListener("dblclick", (e) => {
  const t = e.target as Element | null;
  if (!t?.closest?.(".visual") || t.closest("[data-anchor], [data-code], .plink, button, input, a")) return;
  setFullscreen(!fsOn);
});
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && fsOn) setFullscreen(false); // the browser's exit leaves ours too
});
// The single-key shortcuts. A chord with ⌘, ctrl or alt is the browser's
// (copy, paste, find, save), so it passes through untouched: a `c` with ⌘
// held must copy the selection, not focus the composer.
document.addEventListener("keydown", (e) => {
  const key = shortcutKey(e, e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement);
  if (key === null) return;
  if (key === "ArrowLeft") setActive(active - 1);
  if (key === "ArrowRight") setActive(active + 1);
  if (key === "Home") setActive(0);
  if (key === "End") setActive(cards() - 1);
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
    if (body) body.dispatchEvent(new CustomEvent("zoomvisual", { detail: { delta: zoom } }));
  }
  if (key === "d") setDial(dialNext(dialLevel, !!plate && hasELI5(plate.description, plate.nibbles)));
  if (key === "c") {
    e.preventDefault(); // or the c itself lands in the focused textarea
    focusComposer();
  }
  if (key === "f") setFullscreen(!fsOn);
  if (key === "?") toggleHelp();
  if (key === "s") void submit();
  if (key === "Escape" && compact() && chatOpen) { setChatOpen(false); return; }
  if (key === "Escape") {
    const act = escAction({ help: !help.hidden, lines: drawerLines !== null, drawer: !$("#drawer").hidden, fullscreen: fsOn, selection: hostSelection !== null });
    if (act === "help") toggleHelp(false);
    else if (act === "lines") { drawerLines = null; paintDrawerLines(); onSelectionMoved(); }
    else if (act === "drawer") closeDrawer();
    else if (act === "fullscreen") setFullscreen(false);
    else if (act === "selection") clearVisualSelection($("#strip"), hostWiring);
  }
});
// Any relayout of the canvas — the window or the chat column changing
// width — recentres the active card on the spot, every frame of a width
// transition included; only navigation animates the strip. The plate
// description's fold follows the width too.
new ResizeObserver(() => { camera(false); foldPlateDesc(); }).observe($("#canvas"));
$("#canvas").addEventListener("scrollend", settleCamera);

const hostWiring: HostWiring = {
  openRef: (n, ref) => void openDrawer(n, ref),
  onTarget: onSelectionMoved,
};
// Ledger chips open the ledger drawer, message badges open the chat on
// their thread; both registered before the host wiring so
// stopImmediatePropagation keeps the click from toggling a selection,
// mirroring how code chips behave inside visuals.
$("#strip").addEventListener("click", (e) => {
  const t = e.target as Element | null;
  if (t?.closest?.(".expand")) {
    e.stopImmediatePropagation();
    setFullscreen(!fsOn);
    return;
  }
  const answeredChip = t?.closest?.<HTMLElement>(".answered-chip");
  if (answeredChip) {
    e.stopImmediatePropagation();
    const card = cardOfNibble(order(), Number(answeredChip.dataset.toNibble) - 1);
    if (card !== null) setActive(card);
    return;
  }
  const answersChip = t?.closest?.<HTMLElement>(".answers-chip");
  if (answersChip) {
    e.stopImmediatePropagation();
    setChatOpen(true);
    focusThread(threadOfComment(threads(), answersChip.dataset.answers ?? ""));
    return;
  }
  const chip = t?.closest?.("[data-ledger-path]");
  if (chip) {
    e.stopImmediatePropagation();
    void openLedgerDrawer(chip.getAttribute("data-ledger-path")!, chip.getAttribute("data-ledger-side") ?? "head");
    return;
  }
  const badge = t?.closest?.(".msg-badge");
  if (!badge) return;
  e.stopImmediatePropagation();
  const key = badge.getAttribute("data-badge-key");
  const cardIdx = badge.getAttribute("data-badge-card");
  setChatOpen(true);
  if (key) focusThread(key);
  else if (cardIdx !== null && plate) {
    const th = threads().find((x) => cardOfTarget(x.target, order()) === Number(cardIdx));
    focusThread(th ? th.key : null);
  }
});
const host = wireVisualHost($("#strip"), hostWiring);

if (compact()) setChatOpen(false);
compactQuery.addEventListener("change", () => { $("#scrim").hidden = !(chatOpen && compact()); });

void loadPlate();
listen();
