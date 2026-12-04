// sequence — lifelines and messages, stepped one at a time. Layout and the
// step-state machine are pure (tested in test/sequence.test.ts).

interface SeqLaidActor { id: string; label: string; x: number; w: number; }
interface SeqLaidStep { y: number; }
interface SequenceLayout { w: number; h: number; topH: number; actors: SeqLaidActor[]; steps: SeqLaidStep[]; }

const SEQ_TOP = 46;
const SEQ_STEP_GAP = 46;

function seqAdvance(shown: number, delta: number, total: number): number {
  return Math.max(0, Math.min(total, shown + delta));
}

// seqCurrentId: the anchor of the step just revealed — the last of the
// `shown` drawn steps — or null before the first reveal or when that step
// carries no id. The host selects it and opens its code on every reveal.
function seqCurrentId(shown: number, drawn: readonly number[], steps: readonly SequenceVisual["steps"][number][]): string | null {
  if (shown <= 0 || shown > drawn.length) return null;
  return steps[drawn[shown - 1]]?.id ?? null;
}

// seqDrawnSteps: indices into v.steps of the steps drawn at a dial level.
// Stepping advances through these only; positions come from the full layout.
function seqDrawnSteps(v: SequenceVisual, level: DialLevel): number[] {
  const out: number[] = [];
  v.steps.forEach((s, i) => {
    if (visibleAt(level, s.level)) out.push(i);
  });
  return out;
}

function layoutSequence(v: SequenceVisual): SequenceLayout {
  const PAD = 24;
  let x = PAD;
  const actors: SeqLaidActor[] = v.actors.map((a) => {
    const w = Math.max(104, a.label.length * 7.5 + 28);
    const cx = x + w / 2;
    x += w + 40;
    return { id: a.id, label: a.label, x: cx, w };
  });
  const steps: SeqLaidStep[] = v.steps.map((_, i) => ({ y: SEQ_TOP + 34 + i * SEQ_STEP_GAP }));
  return {
    w: x - 40 + PAD,
    h: SEQ_TOP + 34 + v.steps.length * SEQ_STEP_GAP + PAD,
    topH: SEQ_TOP,
    actors,
    steps,
  };
}

let seqIdSeq = 0;

function renderSequenceVisual(v: SequenceVisual, ctx: RenderCtx): Element {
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
  const marker = (name: string, path: string, cls: string) => {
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
    if (chip) g.appendChild(chip);
    actorsG.appendChild(g);
  }
  svg.appendChild(actorsG);

  // steps
  const stepsG = svgEl("g");
  v.steps.forEach((s, i) => {
    if (!posOf.has(i)) return; // hidden at this dial level
    const a = byId.get(s.from);
    const b = byId.get(s.to);
    const y = l.steps[i].y;
    if (!a || !b) return; // validation forbids dangling steps
    const g = svgEl("g", { class: `step ${s.kind ?? "call"}`, "data-step": i });
    if (s.id) g.setAttribute("data-anchor", s.id);
    const end = s.kind === "async" ? "async" : "call";
    if (a.id === b.id) {
      // self message: a small loop to the right
      const d = `M ${a.x} ${y - 10} C ${a.x + 46} ${y - 12}, ${a.x + 46} ${y + 12}, ${a.x + 7} ${y + 10}`;
      g.appendChild(svgEl("path", { d, class: "msg", "marker-end": `url(#${uid}-${end})` }));
    } else {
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
    if (chip) g.appendChild(chip);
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
  const mkBtn = (cls: string, label: string, name: Parameters<typeof icon>[0]): HTMLButtonElement => {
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
    stepsG.querySelectorAll<SVGGElement>(".step").forEach((g) => {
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
  const step = (delta: number) => { shown = seqAdvance(shown, delta, total); apply(); announce(); };
  back.addEventListener("click", (e) => { e.stopPropagation(); step(-1); });
  fwd.addEventListener("click", (e) => { e.stopPropagation(); step(1); });
  stepsG.addEventListener("click", (e) => {
    const g = (e.target as Element).closest<SVGGElement>(".step");
    if (!g) return;
    const pos = posOf.get(Number(g.getAttribute("data-step")));
    if (pos === undefined) return;
    e.preventDefault(); // handled here: the host must not toggle the selection off again
    shown = pos + 1;
    apply();
    announce();
  });
  wrap.addEventListener("stepvisual", (e) => {
    step((e as CustomEvent<{ delta: number }>).detail.delta);
  });
  apply();

  return wrap;
}

visualRenderers.sequence = renderSequenceVisual;
