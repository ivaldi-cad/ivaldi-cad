// A sketch being drawn (steps S3 and S4): its shapes by hand on its own page, each size typed where it is measured, and its
// points pulled. The shapes are shapes.ts, what a change does to the design is draw.tsx; this file is the hand, the boxes and the picture.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Refusal } from "@gerarden-cad/core/design";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import type { At as Place } from "@gerarden-cad/core/sketch-tools";
import { measured, slotWidth, type Solved } from "../sketching.ts";
import type { Ctx } from "../state.tsx";
import { change, drop, flat, land, pull, sizeKey, sketchOf, snap, toggleLocks, tryTo, under, type Grab } from "./draw.tsx";
import { Locks } from "./locks.tsx";
import { At, Line, path, pt, round, ruled, Size, tabRound } from "./marks.tsx";
import { at3, onFlat, pixel, type Lens, type P2 } from "./page.ts";
import { FAR } from "./panes.tsx";
import { halfDrawn, type Doing, type Screen } from "./screen.ts";
import { apartLock, bend, dims, ends, groups, hangsWith, heldAt, LEAST, measure, outlines, picks, tidy, track, whereIs, withApart, withPlace, withShape, withSize, type Dim } from "./shapes.ts";
import { notSize, readSize, showSize } from "./size.ts";

const CATCH = 10, LEVEL = 8, MARK = 8, NODE = 4.5, NAMED = 30, PAIR = [-96, 34] as const; // CAD: pixels: how near counts as on it, as level, the mark at zero and under the pointer, a corner's square, how far over it its name stands, and where the start's boxes stand
const GRID = { inches: [1, 6, 12, 48], least: 14, most: 120 }; // CAD: the page's squares in inches, the smallest that is at least 14 pixels wide, and never more lines than this
const HALF_TURN = 180; // CAD: degrees
const HAND = ["w", "h", "r", "turn", "mx", "my", "ex", "ey", "x", "y"]; // the boxes of a shape half drawn, by key
const apart = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const on = (a: P2, b: P2) => a[0] === b[0] && a[1] === b[1];

export function Sketching({ c, s, lens }: { c: Ctx; s: Screen; lens: Lens }) {
  const doing = s.doing as Extract<Doing, { kind: "sketch" }>, [pulled, setPulled] = useState<Solved | null>(null), k = pulled?.sketch ?? sketchOf(c, doing.name), shape = doing.shape;
  // What is in the hand is there again after the old screen was open.
  const [from, setFrom] = useState(s.live.hand.from), [mid, setMid] = useState(s.live.hand.mid), [tip, setTip] = useState(s.live.hand.tip), [text, setText] = useState(s.live.hand.text), inHand = halfDrawn(s.live);
  s.live.hand = { from, mid, text, tip };
  const many = !!doing.locks && !shape, picked = (doing.picked ?? []).filter((id) => k && (k.items[id] || k.points[id])), setPicked = (picked: string[]) => s.setDoing((d) => (d?.kind === "sketch" ? { ...d, picked } : d));
  const [hot, setHot] = useState<string>(), [lit, setLit] = useState<string[]>([]), grab = useRef<Grab & { moves?: boolean } | null>(null), down = useRef<P2 | null>(null);
  const letGo = () => { setFrom(null); setMid(null); setText({}); };
  /** What was said of these boxes goes, as they are right now, or of every box of the shape in hand. */
  const right = (...fs: string[]) => s.hush((of) => !(fs.length ? fs : HAND).some((f) => of === sizeKey(doing.name, f)));
  const drawn = useRef(shape);
  useLayoutEffect(() => { if (drawn.current !== shape) { letGo(); right(); setHot(undefined); } drawn.current = shape; }, [shape]); // before the first key can come
  // A pull that is on its way when the sketch is left is still kept.
  useLayoutEffect(() => () => { if (s.live.pull) land(s.live.s ?? s, s.live.pull); }, []);
  // Taken back by "Undo changes" it is gone.
  useEffect(() => { if (!k) { s.setDoing(null); if (inHand) s.say(`${doing.name} is not in the design any more, so the half drawn ${inHand.split(" ")[1]} went with it.`); } }, [k]);
  const latest = useRef<{ move: (at: P2, down: P2 | null) => boolean; press: (at: P2) => void; lift: () => boolean }>({ move: () => false, press: () => {}, lift: () => false });
  // The left button draws; the others still move the view. The view's own picking sleeps, and the box being typed in keeps the keyboard.
  useLayoutEffect(() => {
    const view = c.host.current!, at = (e: PointerEvent): P2 => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const press = (e: PointerEvent) => { if (e.button) return; e.stopPropagation(); latest.current.press(down.current = at(e)); };
    // A point in the hand stays there until the button is up, outside the window too; a move with no button down lets go of it (E54).
    const move = (e: PointerEvent) => {
      if (e.buttons & ~1) return;
      e.stopPropagation();
      if (!e.buttons && down.current) lost();
      if (latest.current.move(at(e), down.current) && !view.hasPointerCapture(e.pointerId)) view.setPointerCapture(e.pointerId);
    };
    const lift = (e: PointerEvent) => { if (e.button || !down.current) return; e.stopPropagation(); const p = at(e), far = apart(p, down.current) > FAR; down.current = null; if (!latest.current.lift() && far) latest.current.press(p); };
    const lost = () => { down.current = null; latest.current.lift(); };
    const keep = (e: MouseEvent) => { if (!e.button) e.preventDefault(); };
    const all = [["pointerdown", press], ["pointermove", move], ["pointerup", lift], ["pointercancel", lost], ["mousedown", keep]] as [string, EventListener][];
    for (const [name, f] of all) view.addEventListener(name, f, true);
    return () => { for (const [name, f] of all) view.removeEventListener(name, f, true); };
  }, []);
  // Esc lets go of a point that is pulled, then of the shape half drawn, or the size half typed, before anything else, then of what is picked for a lock or to size between, then of the locks; and a number typed over the page goes to the first box.
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && grab.current) { e.stopPropagation(); drop(s, grab.current); grab.current = down.current = null; }
      else if (e.key === "Escape" && !s.pop && !s.menu && !s.finding && (from !== null || Object.keys(text).length || many || picked.some((id) => k?.points[id]))) {
        e.stopPropagation();
        if (from !== null || Object.keys(text).length) { letGo(); s.say(null); } else if (picked.length) setPicked([]); else toggleLocks(s);
      }
      const at = e.target as HTMLElement;
      if (/^[\d.-]$/.test(e.key) && !e.ctrlKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(at.tagName)) document.querySelector<HTMLElement>(".floats .sz")?.focus();
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [from, text, s.pop, s.menu, s.finding, s.doing, k]);
  if (!k) return null;

  const page = flat(k), px = (p: P2) => pixel(lens, at3(page, p)), start = from === null ? null : whereIs(k, from) ?? null, lines = outlines(k), guides = outlines(k, true);
  const size = (f: string) => (text[f] === undefined ? undefined : readSize(text[f]));
  const type = (f: string) => (t: string) => setText((now) => ({ ...now, [f]: t })), clear = (...fs: string[]) => setText((now) => Object.fromEntries(Object.entries(now).filter(([f]) => !fs.includes(f))));
  const wrong = (f: string, more = 0) => { const n = size(f); return n === null || (n !== undefined && more > 0 && n <= 0); };
  /** A box by its key and by the word it wears; a problem with it is said under both. */
  const of = (f: string) => sizeKey(k.name, f), called = (f: string) => live.find((d) => d.f === f)?.label ?? (f === "turn" ? "Angle" : `${f.length > 1 ? { c: corner, m: "Along", e: "End", v: "Point" }[f[0]!] : began} ${f.at(-1)!.toUpperCase()}`);
  const refuse = (f: string, name = called(f)) => s.say(`${name}: ${noSize(text[f])}`, true, of(f));
  /** What is said of a size that cannot be read. shortcut: a lock holds a number, so a named size is refused here, let a lock hold a name when sketches are to follow named sizes. */
  const noSize = (t: string | undefined) => (c.shownDesign?.sizes?.some(({ name }) => t?.match(/\w+/g)?.includes(name)) ? notSize(t).replace(" Write", " A sketch takes no named sizes yet. Write") : notSize(t));

  /** The point the pointer is on, and what a click there picks: that point, or the line that is near. */
  const pointAt = (at: P2) => Object.keys(k.points).find((id) => apart(px(k.points[id]!), at) < CATCH);
  const near = (at: P2) => {
    const off = (id: string) => { const pts = track(k, id).map(px); return Math.min(...pts.slice(1).map((b, i) => away(at, pts[i]!, b))); };
    return pointAt(at) ?? Object.keys(k.items).map((id) => [id, off(id)] as const).filter(([, n]) => n < CATCH).sort((a, b) => a[1] - b[1])[0]?.[0];
  };
  const snapped = (at: P2): P2 => under(lens, k, at).map(snap) as P2;
  /** The place under the pointer: on a point that is there, level or plumb with where the line or the slot began, or on the nearest sixteenth. */
  const point = (at: P2): { at: Place; p: P2 } => {
    const id = pointAt(at);
    if (id) return { at: id, p: k.points[id]! };
    const p = snapped(at), a = start && (shape === "line" || (shape === "slot" && !mid)) ? px(start) : null;
    if (a && Math.abs(at[1] - a[1]) < LEVEL) p[1] = start![1]; else if (a && Math.abs(at[0] - a[0]) < LEVEL) p[0] = start![0];
    return { at: p, p };
  };
  /** Where the shape in hand ends, or its second place is: at the pointer, and by each size that is typed. */
  const end = (hand = tip): { at: Place; p: P2 } => {
    const a = start!, to = hand?.p ?? mid?.p ?? a, w = size("w"), h = size("h"), turn = size("turn");
    if (shape === "slot" && mid) {
      const l = apart(a, mid.p), p: P2 = h ? [mid.p[0] - (mid.p[1] - a[1]) / l * h / 2, mid.p[1] + (mid.p[0] - a[0]) / l * h / 2] : to; // CAD: half the width to each side
      return { at: p, p };
    }
    if (shape === "arc") {
      const [x, y] = [size(mid ? "ex" : "mx"), size(mid ? "ey" : "my")], p: P2 = [x ?? to[0], y ?? to[1]];
      return hand && on(p, hand.p) ? hand : { at: p, p };
    }
    const dx = to[0] - a[0], dy = to[1] - a[1];
    if (w === undefined && h === undefined && turn === undefined && hand && shape !== "circle") return hand;
    if (shape === "rect") return ((p: P2) => ({ at: p, p }))([a[0] + (dx < 0 ? -1 : 1) * (w ?? Math.abs(dx)), a[1] + (dy < 0 ? -1 : 1) * (h ?? Math.abs(dy))]);
    const long = Math.hypot(dx, dy), way = shape === "circle" ? 0 : turn === undefined || turn === null ? Math.atan2(dy, dx) : turn * Math.PI / HALF_TURN, r = shape === "circle" ? (w ?? snap(2 * long)) / 2 : w ?? long;
    const p: P2 = [a[0] + r * Math.cos(way), a[1] + (Math.abs(Math.sin(way)) < 1e-9 ? 0 : r * Math.sin(way))]; // CAD: a level line is level to the last figure
    return { at: p, p };
  };
  /** The place along the arc in hand: where it was clicked, or as the typed radius bends it. Null: that radius does not reach. */
  const along = (e: P2) => { const r = shape === "arc" ? size("r") : undefined; return r ? bend(start!, e, mid!.p, r) : mid!.p; };
  const begin = (at: Place) => {
    if (wrong("x") || wrong("y")) return refuse(wrong("x") ? "x" : "y");
    const p = whereIs(k, at), x = size("x"), y = size("y");
    setText({}); setTip(null); setMid(null); right(); s.hush((of) => !!of);
    setFrom(x === undefined && y === undefined ? at : [x ?? p[0], y ?? p[1]]);
  };
  /** The start typed again while the shape is in hand: it moves there at once. */
  const restart = (i: 0 | 1) => (t: string) => { type("xy"[i]!)(t); const n = readSize(t); if (n !== null) setFrom(i ? [start![0], n] : [n, start![1]]); };
  const done = (hand = tip) => {
    const bad = HAND.find((f) => wrong(f, /^[whr]$/.test(f) ? 1 : 0));
    if (bad) return refuse(bad);
    const small = ["w", "h", "r"].find((f) => (size(f) ?? 1) < LEAST);
    if (small) return s.say(`${called(small)}: ${text[small]} is too small to draw.`, true, of(small));
    const e = end(hand);
    if ((shape === "arc" || shape === "slot") && !mid) {
      if (on(e.p, start!)) return s.say(shape === "arc" ? "Click a place along the arc, or type it." : "Click the middle of the other end, or type how far off it is.");
      setMid({ ...e, long: (shape === "slot" && size("w")) || undefined }); setText({}); setTip(null); right(); s.hush((of) => !!of);
      return;
    }
    if (shape === "slot" && !slotWidth(start!, mid!.p, e.p)) return s.say("Click how wide the slot is, or type it.");
    if (shape === "arc" && [start!, mid!.p].some((p) => on(p, e.p))) return s.say("Click where the arc ends, or type it.");
    if (shape === "rect" ? e.p[0] === start![0] || e.p[1] === start![1] : on(e.p, start!)) return s.say(shape === "rect" && (text.w || text.h) ? "Type the other size too, or click where it ends." : "Click where it ends, or type its size.");
    const bent = mid && along(e.p);
    if (mid && !bent) return s.say(`Radius: that does not reach from its start to its end. It takes ${showSize(apart(start!, e.p) / 2)} or more.`, true, of("r")); // CAD: half the way between the two
    tryTo(s, () => {
      const typed = { w: size(shape === "arc" ? "r" : shape === "slot" ? "h" : "w") ?? undefined, h: size("h") ?? undefined }, second = mid && { ...mid, p: bent! };
      const now = change(c, s, k, { of: of("shape"), what: `The ${shape === "rect" ? "rectangle" : shape}`, needs: [from!, e.at, mid?.at].filter((p) => typeof p === "string"),
        make: (k) => withShape(k, shape!, from!, e.at, typed, second) }), made = Object.keys(now.items).at(-1)!, it = now.items[made]!;
      setPicked([made]); setText({}); setTip(null); setMid(null); right();
      // A line goes on from where it ended, until it comes back to a place that was there.
      setFrom(shape === "line" && "line" in it && typeof e.at !== "string" ? it.line[1] : null);
    });
  };
  const pick = (id: string) => { setPicked(picks(picked, id, many)); setText({}); };
  latest.current = {
    move: (at, down) => {
      const g = grab.current;
      if (!g) { if (shape) setTip(point(at)); else setHot(near(at)); return false; }
      if (!g.moves && down && apart(at, down) > FAR) { g.moves = true; setText({}); if (!many) setPicked(Object.keys(k.items).filter((id) => ends(k, id).includes(g.point)).slice(0, 1)); }
      if (g.moves && !g.over) pull(s, g, snapped(at));
      return !!g.moves;
    },
    press: (at) => {
      if (shape) { const t = point(at); setTip(t); if (start) done(t); else begin(t.at); return; }
      const id = pointAt(at), line = id ?? near(at);
      if (id) grab.current = { name: k.name, point: id, show: setPulled };
      else if (line) pick(line);
    },
    lift: () => {
      const g = grab.current;
      grab.current = null;
      if (!g) return false;
      if (g.moves) land(s, g); else pick(g.point);
      return true;
    },
  };
  /** A point taken with the keyboard: the shape in hand goes there, or it is picked. */
  const take = (id: string) => { const p = k.points[id]; if (!shape || !p) return pick(id); const t = { at: id, p }; setTip(t); if (start) done(t); else begin(id); };

  const two = !many && picked.length === 2 && picked.every((id) => k.points[id]) ? picked : null, one = !many && picked.length === 1 && k.points[picked[0]!] ? picked[0]! : null;
  const item = picked.find((id) => k.items[id]) ?? Object.keys(k.items).find((id) => picked[0] && ends(k, id).includes(picked[0]));
  const group = item ? hangsWith(k, item) : groups(k).at(-1), held = group && heldAt(k, group), loose = new Set(pulled?.loose ?? doing.loose);
  const began = shape === "circle" || shape === "slot" ? "Centre" : "Start", corner = group && "circle" in k.items[group[0]!]! ? "Centre" : "Corner";
  const setSize = (d: Dim) => {
    const f = `s:${d.item}`, n = size(f);
    if (n === undefined) return;
    if (wrong(f, 1)) return refuse(f, d.word);
    clear(f);
    tryTo(s, () => change(c, s, k, { of: of(f), what: `${d.word} ${showSize(n!)}`, needs: [d.item], typed: f, make: (k) => withSize(k, d.item, n! * d.part) }));
  };
  const setPlace = () => {
    const x = size("cx"), y = size("cy");
    if (x === undefined && y === undefined) return;
    const f = x === undefined || wrong("cy") ? "cy" : "cx";
    if (wrong(f)) return refuse(f);
    clear("cx", "cy"); right("cx", "cy");
    tryTo(s, () => change(c, s, k, { of: of(f), what: `${called(f)} ${showSize((x ?? y)!)}`, needs: group!, typed: `${x === undefined ? "" : "cx"}${y === undefined ? "" : "cy"} ${group}`, make: (k) => { const { at } = heldAt(k, group!); return withPlace(k, group!, [x ?? at[0], y ?? at[1]]); } }));
  };
  /** One point sent to a typed place: a pull of one step, so its locks still say how far it goes. */
  const setPoint = () => {
    const x = size("vx"), y = size("vy"), p = k.points[one!]!;
    if (x === undefined && y === undefined) return;
    if (wrong("vx") || wrong("vy")) return refuse(wrong("vx") ? "vx" : "vy");
    clear("vx", "vy"); right("vx", "vy"); s.hush((of) => !!of);
    const g: Grab = { name: k.name, point: one!, typed: true };
    pull(s, g, [x ?? p[0], y ?? p[1]]); land(s, g);
  };
  const far = two && `d:${two}`, farLock = two && apartLock(k, two), farIs = two && (farLock ? k.locks![farLock]!.value! : tidy(measured(k, two)!));
  /** Two points that far apart: as typed, or with Enter alone as they stand. */
  const setApart = (asIs: boolean) => {
    const n = size(far!) ?? (text[far!] === undefined && asIs && !farLock ? farIs! : undefined);
    if (text[far!] === undefined && n === undefined) return;
    if (wrong(far!, 1) || !n) return s.say(text[far!] === undefined ? "Distance: the two points are in the same place." : `Distance: ${noSize(text[far!])}`, true, of(far!));
    if (n < LEAST) return s.say(`Distance: ${text[far!]} is too small to draw.`, true, of(far!));
    clear(far!);
    tryTo(s, () => change(c, s, k, { of: of(far!), what: `Distance ${showSize(n)}`, needs: two!, typed: far!, make: (k) => withApart(k, two!, n) }));
  };

  // Locks that fight are red as long as they are on the sketch, or as long as it is said that the last one was taken back.
  const { fights } = doing, bad = fights?.of === k && (!fights.back || s.word?.bad) ? fights : null;
  // The shape in hand, with a size line for each size it takes.
  const e = start ? end() : null, bent = start && e && mid ? along(e.p) ?? mid.p : null, hand = start && e && shape === "rect" ? [start, [e.p[0], start[1]], e.p, [start[0], e.p[1]]] as P2[] : null, low = (a: number, b: number) => Math.min(a, b);
  // An arc or a slot with two of its places is shown as the very shape it will be; null while these three places make none. A radius that does not reach, as while it is half typed, bends nothing yet.
  const will = start && e && mid && shape ? trial(() => withShape(blank(k), shape, start, e.p, {}, { at: bent!, p: bent! })) : null;
  const live = !start || !e ? [] : mid && shape === "arc" ? (([id]) => [{ f: "r", label: "Radius", ...(id ? { value: measure(will!, id), ...round(px, will!.points[ends(will!, id)[0]!]!, 0, track(will!, id)[8]) } : { value: "", ...round(px, [mid.p[0], mid.p[1] - 1], 0, mid.p) }) }])(Object.keys(will?.items ?? {})) // CAD: the middle of the 16 pieces an arc is drawn in; with no arc its box stands over the place along it
    : shape === "arc" ? []
    : mid ? ((w, l) => ((n: P2) => [{ f: "h", label: "Width", value: w, ...ruled(px, [mid.p[0] - n[0], mid.p[1] - n[1]], [mid.p[0] + n[0], mid.p[1] + n[1]], [mid.p[0] - start[0], mid.p[1] - start[1]]) }])([-(mid.p[1] - start[1]) / l * w / 2, (mid.p[0] - start[0]) / l * w / 2]))(slotWidth(start, mid.p, e.p), apart(start, mid.p)) // CAD: half the width to each side
    : shape === "rect" ? [
    { f: "w", label: "Width", value: Math.abs(e.p[0] - start[0]), ...ruled(px, [low(start[0], e.p[0]), low(start[1], e.p[1])], [Math.max(start[0], e.p[0]), low(start[1], e.p[1])], [0, -1]) },
    { f: "h", label: "Height", value: Math.abs(e.p[1] - start[1]), ...ruled(px, [Math.max(start[0], e.p[0]), low(start[1], e.p[1])], [Math.max(start[0], e.p[0]), Math.max(start[1], e.p[1])], [1, 0]) },
  ] : shape === "circle" ? [{ f: "w", label: "Across", value: 2 * (e.p[0] - start[0]), ...round(px, start, e.p[0] - start[0]) }]
    : [{ f: "w", label: "Length", value: Math.hypot(e.p[0] - start[0], e.p[1] - start[1]), ...ruled(px, start, e.p, [(e.p[1] - start[1]) || 0, (start[0] - e.p[0]) || -1]) }];
  const rest = start || !group || two || many ? [] : dims(k, group).map((d) => ({ d, ...(d.round ? round(px, d.a, apart(d.a, d.b), "arc" in k.items[d.item]! ? d.b : undefined) : ruled(px, d.a, d.b, d.out)) }));
  const between = two && !shape ? ((a, b) => ruled(px, a, b, [b[1] - a[1], (a[0] - b[0]) || -1]))(k.points[two[0]!]!, k.points[two[1]!]!) : null;
  /** No box stands on a point that can be pressed. */
  const all = start ? undefined : Object.values(k.points).map(px);
  const mark = (id: string) => `${bad?.on.includes(id) ? " bad" : ""}${picked.includes(id) ? " on" : ""}${id === hot || lit.includes(id) ? " hot" : ""}`;
  const zero = px([0, 0]), aim = tip ? px(tip.p) : zero, foot = held && px(held.at), spot = one && !shape ? px(k.points[one]!) : null;
  const places = (f: "x" | "mx" | "ex", word: string, at: P2, p: P2, keep: () => void) => <At p={p} class="pair" off={[]}><span>{word}</span>
    {([0, 1] as const).map((i) => ((f) => <label>{"XY"[i]} <Size label={`${word} ${"XY"[i]}`} value={at[i]} text={text[f]} bad={wrong(f)} onText={type(f)} onKeep={keep} /></label>)(`${f.slice(0, -1)}${"xy"[i]}`))}</At>;

  return <>
    <svg class="over" aria-hidden="true">
      <g class="grid">{squares(lens, page).map(([a, b]) => <path d={path([px(a), px(b)])} />)}</g>
      <path class="zero" d={`M${pt([zero[0], zero[1] - 2 * MARK])}V${zero[1]}H${zero[0] + 2 * MARK}`} />
      {guides.map((o) => <Line class="guide" d={path(o.pts.map(px), o.closed)} />)}
      {lines.map((o) => <Line class={`shape${o.closed ? " closed" : ""}${o.items.some((i) => loose.has(i)) ? " loose" : ""}`} d={path(o.pts.map(px), o.closed)} />)}
      {!shape && [...new Set([...picked, hot ?? "", ...lit, ...(bad?.on ?? [])])].filter((id) => k.items[id]).map((id) => <path class={`taken${mark(id)}`} data-item={id} d={path(track(k, id).map(px))} />)}
      {Object.entries(k.points).map(([id, p]) => { const [x, y] = px(p); return <rect class={`node${mark(id)}`} data-point={id} data-x={tidy(p[0])} data-y={tidy(p[1])} x={x - NODE} y={y - NODE} width={2 * NODE} height={2 * NODE} />; })}
      {start && e && <Line class={shape === "line" || (mid ? shape === "arc" : shape === "arc" || shape === "slot") ? "shape loose" : "shape loose closed"} d={will ? path(outlines(will)[0]!.pts.map(px), shape === "slot") : hand ? path(hand.map(px), true) : shape === "circle" ? path(outlines({ ...k, points: { p1: start }, items: { o1: { circle: "p1", d: Math.max(2 * (e.p[0] - start[0]), 0) } } })[0]!.pts.map(px), true) : path([start, ...(mid ? [mid.p] : []), e.p].map(px))} />}
      {[start, mid?.p].map((p) => p && <circle class="began" cx={px(p)[0]} cy={px(p)[1]} r={NODE} />)}
      {shape && tip && <Line class="cross" d={`M${pt([aim[0] - MARK, aim[1]])}h${2 * MARK}M${pt([aim[0], aim[1] - MARK])}v${2 * MARK}`} />}
      {[...live, ...rest, ...(between ? [between] : [])].map((d) => d.art)}
    </svg>
    <div class={many ? "floats free" : "floats"} data-stage={start ? "ends" : shape ? "starts" : "rests"}>
      {shape && !start && places("x", began, tip?.p ?? [0, 0], [aim[0] + PAIR[0], aim[1] + PAIR[1]], () => begin(tip?.at ?? [0, 0]))}
      {live.map((d, i) => <At key={d.f} p={d.box} tag={d.label}><Size label={d.label} value={d.value} text={text[d.f]} first={i === 0} bad={wrong(d.f, 1)} onText={type(d.f)} onKeep={() => done()} /></At>)}
      {start && e && shape === "arc" && places(mid ? "ex" : "mx", mid ? "End" : "Along", e.p, [aim[0] + PAIR[0], aim[1] + PAIR[1]], () => done())}
      {start && !mid && shape !== "line" && <At p={[px(start)[0] + PAIR[0], px(start)[1]]} class="pair"><span>{began}</span>
        {([0, 1] as const).map((i) => <label>{"XY"[i]} <Size label={`${began} ${"XY"[i]}`} value={start[i]} text={text["xy"[i]!]} bad={wrong("xy"[i]!)} onText={restart(i)} onKeep={() => done()} /></label>)}</At>}
      {start && e && !mid && (shape === "line" || shape === "slot") && <At p={[px(start)[0] + PAIR[0], px(start)[1] + PAIR[1]]} class="pair"><label>Angle <Size label="Angle" value={Math.round(Math.atan2(e.p[1] - start[1], e.p[0] - start[0]) * HALF_TURN / Math.PI)} text={text.turn} bad={wrong("turn")} onText={type("turn")} onKeep={() => done()} /></label></At>}
      {between && <At key={far!} p={between.box} tag="Distance" off={all}><Size label="Distance" value={farIs!} text={text[far!]} first bad={wrong(far!, 1)} onText={type(far!)} onKeep={() => setApart(true)} onLeave={() => setApart(false)} /></At>}
      {rest.map(({ d, box }, i) => <At p={box} tag={d.word} off={all}><Size label={d.word} value={d.value} text={text[`s:${d.item}`]} first={i === 0 && !shape && !one && !doing.fresh} bad={wrong(`s:${d.item}`, 1)} onText={type(`s:${d.item}`)} onKeep={() => setSize(d)} onLeave={() => setSize(d)} /></At>)}
      {!shape && !many && !picked.some((id) => k.points[id]) && foot && <At p={[foot[0] + PAIR[0], foot[1]]} class="pair" off={all}><span>{corner}</span>
        {(["cx", "cy"] as const).map((f, i) => <label>{f[1]!.toUpperCase()} <Size label={`Place ${f[1]!.toUpperCase()}`} value={held.at[i]!} text={text[f]} bad={wrong(f)} onText={type(f)} onKeep={setPlace} onLeave={setPlace} /></label>)}</At>}
      {spot && <At p={[spot[0] + PAIR[0], spot[1] + PAIR[1]]} class="pair" off={all}><span>{one}</span>
        {(["vx", "vy"] as const).map((f, i) => <label>{f[1]!.toUpperCase()} <Size label={`Point ${f[1]!.toUpperCase()}`} value={k.points[one!]![i]!} text={text[f]} bad={wrong(f)} onText={type(f)} onKeep={setPoint} onLeave={setPoint} /></label>)}</At>}
      <Marks k={k} px={px} lines={!shape} take={take} see={setHot} />
    </div>
    {many && <Locks c={c} s={s} k={k} picked={picked} bad={bad?.ids ?? []} see={setLit} />}
  </>;
}

/**
 * Every point, and every line too when they can be picked, one after another for a hand on the keys: the arrow keys step, Enter
 * takes it. Only the one in hand shows, by its name; a mouse never meets it.
 */
function Marks({ k, px, lines, take, see }: { k: DrawnSketch; px: (p: P2) => P2; lines: boolean; take: (id: string) => void; see: (id: string | undefined) => void }) {
  const [at, setAt] = useState(0), all = [...Object.keys(k.points), ...(lines ? Object.keys(k.items) : [])], id = all[Math.min(at, all.length - 1)];
  if (!id) return null;
  const p = k.points[id], [x, y] = px(p ?? ((t) => t[Math.floor(t.length / 2)]!)(track(k, id))), it = k.items[id];
  const name = p ? `Point ${id} at ${showSize(p[0])}, ${showSize(p[1])}` : `${"circle" in it! ? "Circle" : "arc" in it! ? "Arc" : "Line"} ${id}`;
  const step = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return tabRound(e);
    e.preventDefault(); e.stopPropagation();
    const to = (all.indexOf(id) + by + all.length) % all.length;
    setAt(to); see(all[to]);
  };
  return <At p={[x, y - NAMED]} class="mark"><button onFocus={() => see(id)} onBlur={() => see(undefined)} onKeyDown={step} onClick={() => take(id)} title="Arrow keys step through the drawing. Enter takes it.">{name}</button></At>;
}

/** The page of a sketch with nothing on it, and a shape made there to look at: null when its places make none. */
const blank = (k: DrawnSketch): DrawnSketch => ({ ...k, points: {}, items: {}, locks: {} });
function trial(make: () => DrawnSketch | null): DrawnSketch | null {
  try { return make(); } catch (e) { if (!(e instanceof Refusal)) throw e; return null; }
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
