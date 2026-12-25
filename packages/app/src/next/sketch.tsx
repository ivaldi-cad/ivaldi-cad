// A sketch being drawn (step S3): lines, rectangles and circles by hand on its own page, each size typed where it is measured.
// The shapes are shapes.ts, what a change does to the design is draw.tsx; this file is the hand, the boxes and the picture.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { At as Place } from "@gerarden-cad/core/sketch-tools";
import type { Ctx } from "../state.tsx";
import { change, flat, sizeKey, sketchOf, snap, tryTo, under } from "./draw.tsx";
import { At, Line, path, pt, round, ruled, Size } from "./marks.tsx";
import { at3, onFlat, pixel, type Lens, type P2 } from "./page.ts";
import { FAR } from "./panes.tsx";
import { halfDrawn, type Doing, type Screen } from "./screen.ts";
import { dims, groups, hangsWith, heldAt, outlines, whereIs, withPlace, withShape, withSize, type Dim } from "./shapes.ts";
import { notSize, readSize, showSize } from "./size.ts";

const CATCH = 10, LEVEL = 8, MARK = 8, NODE = 4.5, PAIR = [-96, 34] as const; // CAD: pixels: how near counts as on it, as level, the mark at zero and under the pointer, a corner's square, and where the start's boxes stand
const GRID = { inches: [1, 6, 12, 48], least: 14, most: 120 }; // CAD: the page's squares in inches, the smallest that is at least 14 pixels wide, and never more lines than this
const HALF_TURN = 180; // CAD: degrees

export function Sketching({ c, s, lens }: { c: Ctx; s: Screen; lens: Lens }) {
  const doing = s.doing as Extract<Doing, { kind: "sketch" }>, k = sketchOf(c, doing.name), shape = doing.shape;
  // What is in the hand is there again after the old screen was open.
  const [from, setFrom] = useState(s.live.hand.from), [tip, setTip] = useState(s.live.hand.tip), [text, setText] = useState(s.live.hand.text), inHand = halfDrawn(s.live);
  s.live.hand = { from, text, tip };
  const on = doing.item, setOn = (item: string) => s.setDoing((d) => (d?.kind === "sketch" ? { ...d, item } : d));
  const drawn = useRef(shape);
  useLayoutEffect(() => { if (drawn.current !== shape) { setFrom(null); setText({}); } drawn.current = shape; }, [shape]); // before the first key can come
  // Taken back by "Undo changes" it is gone.
  useEffect(() => { if (!k) { s.setDoing(null); if (inHand) s.say(`${doing.name} is not in the design any more, so the half drawn ${inHand} went with it.`); } }, [k]);
  const latest = useRef({ move: (_: P2) => {}, press: (_: P2) => {} });
  // The left button draws; the others still move the view. The view's own picking sleeps, and the box being typed in keeps the keyboard.
  useLayoutEffect(() => {
    const view = c.host.current!, at = (e: PointerEvent): P2 => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let down: P2 | null = null;
    const press = (e: PointerEvent) => { if (e.button) return; e.stopPropagation(); down = at(e); latest.current.press(down); };
    const move = (e: PointerEvent) => { if (e.buttons & ~1) return; e.stopPropagation(); latest.current.move(at(e)); };
    const lift = (e: PointerEvent) => { if (e.button || !down) return; e.stopPropagation(); const p = at(e), far = Math.hypot(p[0] - down[0], p[1] - down[1]) > FAR; down = null; if (far) latest.current.press(p); };
    const keep = (e: MouseEvent) => { if (!e.button) e.preventDefault(); };
    const all = [["pointerdown", press], ["pointermove", move], ["pointerup", lift], ["mousedown", keep]] as [string, EventListener][];
    for (const [name, f] of all) view.addEventListener(name, f, true);
    return () => { for (const [name, f] of all) view.removeEventListener(name, f, true); };
  }, []);
  // Esc lets go of the shape half drawn, or the size half typed, before anything else, and a number typed over the page goes to the first box.
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (from !== null || Object.keys(text).length) && !s.pop && !s.menu && !s.finding) { e.stopPropagation(); setFrom(null); setText({}); s.say(null); }
      const at = e.target as HTMLElement;
      if (/^[\d.-]$/.test(e.key) && !e.ctrlKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(at.tagName)) document.querySelector<HTMLElement>(".floats .sz")?.focus();
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [from, text, s.pop, s.menu, s.finding]);
  if (!k) return null;

  const page = flat(k), px = (p: P2) => pixel(lens, at3(page, p)), start = from === null ? null : whereIs(k, from) ?? null, lines = outlines(k), guides = outlines(k, true);
  const size = (f: string) => (text[f] === undefined ? undefined : readSize(text[f]));
  const type = (f: string) => (t: string) => setText((now) => ({ ...now, [f]: t })), clear = (...fs: string[]) => setText((now) => Object.fromEntries(Object.entries(now).filter(([f]) => !fs.includes(f))));
  const wrong = (f: string, more = 0) => { const n = size(f); return n === null || (n !== undefined && more > 0 && n <= 0); };
  /** A box by its key and by the word it wears; a problem with it is said under both. */
  const of = (f: string) => sizeKey(k.name, f), called = (f: string) => live.find((d) => d.f === f)?.label ?? (f === "turn" ? "Angle" : `${f.length > 1 ? corner : began} ${f.at(-1)!.toUpperCase()}`);
  const refuse = (f: string, name = called(f)) => s.say(`${name}: ${notSize(text[f])}`, true, of(f));

  /** The place under the pointer: on a point that is there, level or plumb with where the line began, or on the nearest sixteenth. */
  const point = (at: P2): { at: Place; p: P2 } => {
    for (const [id, p] of Object.entries(k.points)) { const q = px(p); if (Math.hypot(q[0] - at[0], q[1] - at[1]) < CATCH) return { at: id, p }; }
    const [x, y] = under(lens, k, at), p: P2 = [snap(x), snap(y)], a = shape === "line" && start ? px(start) : null;
    if (a && Math.abs(at[1] - a[1]) < LEVEL) p[1] = start![1]; else if (a && Math.abs(at[0] - a[0]) < LEVEL) p[0] = start![0];
    return { at: p, p };
  };
  /** Where the shape in hand ends: at the pointer, and by each size that is typed. */
  const end = (hand = tip): { at: Place; p: P2 } => {
    const a = start!, to = hand?.p ?? a, dx = to[0] - a[0], dy = to[1] - a[1], w = size("w"), h = size("h"), turn = size("turn");
    if (w === undefined && h === undefined && turn === undefined && hand && shape !== "circle") return hand;
    if (shape === "rect") return ((p: P2) => ({ at: p, p }))([a[0] + (dx < 0 ? -1 : 1) * (w ?? Math.abs(dx)), a[1] + (dy < 0 ? -1 : 1) * (h ?? Math.abs(dy))]);
    const long = Math.hypot(dx, dy), way = shape === "circle" ? 0 : turn === undefined || turn === null ? Math.atan2(dy, dx) : turn * Math.PI / HALF_TURN, r = shape === "circle" ? (w ?? snap(2 * long)) / 2 : w ?? long;
    const p: P2 = [a[0] + r * Math.cos(way), a[1] + (Math.abs(Math.sin(way)) < 1e-9 ? 0 : r * Math.sin(way))]; // CAD: a level line is level to the last figure
    return { at: p, p };
  };
  const begin = (at: Place) => {
    if (wrong("x") || wrong("y")) return refuse(wrong("x") ? "x" : "y");
    const p = whereIs(k, at), x = size("x"), y = size("y");
    setText({}); setTip(null); s.hush((of) => !!of);
    setFrom(x === undefined && y === undefined ? at : [x ?? p[0], y ?? p[1]]);
  };
  /** The start typed again while the shape is in hand: it moves there at once. */
  const restart = (i: 0 | 1) => (t: string) => { type("xy"[i]!)(t); const n = readSize(t); if (n !== null) setFrom(i ? [start![0], n] : [n, start![1]]); };
  const done = (hand = tip) => {
    const bad = ["w", "h", "turn", "x", "y"].find((f) => wrong(f, /[wh]/.test(f) ? 1 : 0));
    if (bad) return refuse(bad);
    const e = end(hand);
    if (shape === "rect" ? e.p[0] === start![0] || e.p[1] === start![1] : e.p[0] === start![0] && e.p[1] === start![1]) return s.say(shape === "rect" && (text.w || text.h) ? "Type the other size too, or click where it ends." : "Click where it ends, or type its size.");
    tryTo(s, () => {
      const now = change(c, s, k, { of: of("shape"), what: `The ${shape === "rect" ? "rectangle" : shape}`, needs: [from!, e.at].filter((p) => typeof p === "string"),
        make: (k) => withShape(k, shape!, from!, e.at, { w: text.w !== undefined, h: text.h !== undefined }) }), made = Object.keys(now.items).at(-1)!, it = now.items[made]!;
      setOn(made); setText({}); setTip(null);
      // A line goes on from where it ended, until it comes back to a place that was there.
      setFrom(shape === "line" && "line" in it && typeof e.at !== "string" ? it.line[1] : null);
    });
  };
  latest.current = {
    move: (at) => { if (shape) setTip(point(at)); },
    press: (at) => {
      if (shape) { const t = point(at); setTip(t); if (start) done(t); else begin(t.at); return; }
      const off = (o: { pts: P2[] }) => Math.min(...o.pts.slice(1).map((b, i) => away(at, px(o.pts[i]!), px(b)))), near = [...lines].sort((a, b) => off(a) - off(b))[0];
      if (near && off(near) < CATCH) { setOn(near.items[0]!); setText({}); }
    },
  };

  const all = groups(k), group = on && k.items[on] ? hangsWith(k, on) : all.at(-1), held = group && heldAt(k, group), loose = new Set(doing.loose);
  const began = shape === "circle" ? "Centre" : "Start", corner = group && "circle" in k.items[group[0]!]! ? "Centre" : "Corner";
  const setSize = (d: Dim) => {
    const f = `s:${d.item}`, n = size(f);
    if (n === undefined) return;
    if (wrong(f, 1)) return refuse(f, d.word);
    clear(f);
    tryTo(s, () => change(c, s, k, { of: of(f), what: `${d.word} ${showSize(n!)}`, needs: [d.item], typed: f, make: (k) => withSize(k, d.item, n!) }));
  };
  const setPlace = () => {
    const x = size("cx"), y = size("cy");
    if (x === undefined && y === undefined) return;
    const f = x === undefined || wrong("cy") ? "cy" : "cx";
    if (wrong(f)) return refuse(f);
    clear("cx", "cy");
    tryTo(s, () => change(c, s, k, { of: of(f), what: `${called(f)} ${showSize((x ?? y)!)}`, needs: group!, typed: `${x === undefined ? "" : "cx"}${y === undefined ? "" : "cy"} ${group}`, make: (k) => { const { at } = heldAt(k, group!); return withPlace(k, group!, [x ?? at[0], y ?? at[1]]); } }));
  };

  // The shape in hand, with a size line for each size it takes.
  const e = start ? end() : null, hand = start && e && shape === "rect" ? [start, [e.p[0], start[1]], e.p, [start[0], e.p[1]]] as P2[] : null, low = (a: number, b: number) => Math.min(a, b);
  const live = !start || !e ? [] : shape === "rect" ? [
    { f: "w", label: "Width", value: Math.abs(e.p[0] - start[0]), ...ruled(px, [low(start[0], e.p[0]), low(start[1], e.p[1])], [Math.max(start[0], e.p[0]), low(start[1], e.p[1])], [0, -1]) },
    { f: "h", label: "Height", value: Math.abs(e.p[1] - start[1]), ...ruled(px, [Math.max(start[0], e.p[0]), low(start[1], e.p[1])], [Math.max(start[0], e.p[0]), Math.max(start[1], e.p[1])], [1, 0]) },
  ] : shape === "circle" ? [{ f: "w", label: "Across", value: 2 * (e.p[0] - start[0]), ...round(px, start, e.p[0] - start[0]) }]
    : [{ f: "w", label: "Length", value: Math.hypot(e.p[0] - start[0], e.p[1] - start[1]), ...ruled(px, start, e.p, [(e.p[1] - start[1]) || 0, (start[0] - e.p[0]) || -1]) }];
  const rest = start || !group ? [] : dims(k, group).map((d) => ({ d, ...(d.round ? round(px, d.a, Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1])) : ruled(px, d.a, d.b, d.out)) }));
  const zero = px([0, 0]), aim = tip ? px(tip.p) : zero, foot = held && px(held.at);

  return <>
    <svg class="over" aria-hidden="true">
      <g class="grid">{squares(lens, page).map(([a, b]) => <path d={path([px(a), px(b)])} />)}</g>
      <path class="zero" d={`M${pt([zero[0], zero[1] - 2 * MARK])}V${zero[1]}H${zero[0] + 2 * MARK}`} />
      {guides.map((o) => <Line class="guide" d={path(o.pts.map(px), o.closed)} />)}
      {lines.map((o) => <Line class={`shape${o.closed ? " closed" : ""}${o.items.some((i) => loose.has(i)) ? " loose" : ""}`} d={path(o.pts.map(px), o.closed)} />)}
      {Object.values(k.points).map((p) => { const [x, y] = px(p); return <rect class="node" x={x - NODE} y={y - NODE} width={2 * NODE} height={2 * NODE} />; })}
      {start && e && <Line class={shape === "line" ? "shape loose" : "shape loose closed"} d={hand ? path(hand.map(px), true) : shape === "circle" ? path(outlines({ ...k, points: { p1: start }, items: { o1: { circle: "p1", d: Math.max(2 * (e.p[0] - start[0]), 0) } } })[0]!.pts.map(px), true) : path([px(start), px(e.p)])} />}
      {start && <circle class="began" cx={px(start)[0]} cy={px(start)[1]} r={NODE} />}
      {shape && tip && <path class="cross" d={`M${pt([aim[0] - MARK, aim[1]])}h${2 * MARK}M${pt([aim[0], aim[1] - MARK])}v${2 * MARK}`} />}
      {[...live, ...rest].map((d) => d.art)}
    </svg>
    <div class="floats" data-stage={start ? "ends" : shape ? "starts" : "rests"}>
      {shape && !start && <At p={[aim[0] + PAIR[0], aim[1] + PAIR[1]]} class="pair"><span>{began}</span>
        {(["x", "y"] as const).map((f, i) => <label>{f.toUpperCase()} <Size label={`${began} ${f.toUpperCase()}`} value={tip?.p[i] ?? 0} text={text[f]} bad={wrong(f)} onText={type(f)} onKeep={() => begin(tip?.at ?? [0, 0])} /></label>)}</At>}
      {live.map((d, i) => <At p={d.box} tag={d.label}><Size label={d.label} value={d.value} text={text[d.f]} first={i === 0} bad={wrong(d.f, 1)} onText={type(d.f)} onKeep={() => done()} /></At>)}
      {start && shape !== "line" && <At p={[px(start)[0] + PAIR[0], px(start)[1]]} class="pair"><span>{began}</span>
        {([0, 1] as const).map((i) => <label>{"XY"[i]} <Size label={`${began} ${"XY"[i]}`} value={start[i]} text={text["xy"[i]!]} bad={wrong("xy"[i]!)} onText={restart(i)} onKeep={() => done()} /></label>)}</At>}
      {start && e && shape === "line" && <At p={[px(start)[0] + PAIR[0], px(start)[1] + PAIR[1]]} class="pair"><label>Angle <Size label="Angle" value={Math.round(Math.atan2(e.p[1] - start[1], e.p[0] - start[0]) * HALF_TURN / Math.PI)} text={text.turn} bad={wrong("turn")} onText={type("turn")} onKeep={() => done()} /></label></At>}
      {rest.map(({ d, box }, i) => <At p={box} tag={d.word}><Size label={d.word} value={d.value} text={text[`s:${d.item}`]} first={i === 0 && !shape && !doing.fresh} bad={wrong(`s:${d.item}`, 1)} onText={type(`s:${d.item}`)} onKeep={() => setSize(d)} onLeave={() => setSize(d)} /></At>)}
      {!shape && foot && <At p={[foot[0] + PAIR[0], foot[1]]} class="pair"><span>{corner}</span>
        {(["cx", "cy"] as const).map((f, i) => <label>{f[1]!.toUpperCase()} <Size label={`Place ${f[1]!.toUpperCase()}`} value={held.at[i]!} text={text[f]} bad={wrong(f)} onText={type(f)} onKeep={setPlace} onLeave={setPlace} /></label>)}</At>}
    </div>
  </>;
}

/** How far a place is from a line between two others. */
function away(p: P2, a: P2, b: P2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** The squares of the page over the whole window, as lines from edge to edge. */
function squares(lens: Lens, page: Parameters<typeof onFlat>[1]): [P2, P2][] {
  const c = ([[0, 0], [lens.w, 0], [lens.w, lens.h], [0, lens.h]] as P2[]).map((p) => onFlat(lens, page, p)), xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] as const;
  const step = GRID.inches.find((n) => n * lens.w / (x1 - x0) >= GRID.least);
  if (!step || !Number.isFinite(x1 - x0)) return [];
  const marks = (a: number, b: number) => Array.from({ length: Math.min(GRID.most, Math.floor(b / step) - Math.ceil(a / step) + 1) }, (_, i) => (Math.ceil(a / step) + i) * step);
  return [...marks(x0, x1).map((x): [P2, P2] => [[x, y0], [x, y1]]), ...marks(y0, y1).map((y): [P2, P2] => [[x0, y], [x1, y]])];
}
