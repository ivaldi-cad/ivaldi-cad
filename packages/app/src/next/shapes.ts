// What a sketch holds, read the way the screen shows it (step S3): its outlines, its sizes and where it is held. The shapes
// and locks themselves are the design's own (core sketch-tools.ts); nothing here draws, asks the solver or keeps anything.
import { addLock, arcThrough, circle, line, rectangle, slot, type At } from "@gerarden-cad/core/sketch-tools";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { slotWidth } from "../sketching.ts";
import type { P2 } from "./page.ts";
import { showSize } from "./size.ts";

export type Shape = "line" | "rect" | "circle" | "arc" | "slot";
/** What the line of words says while a shape is in the hand, and while none is. */
export const NEXT: Record<Shape | "none", string> = {
  line: "Click where the line starts, then each corner. Or type the place, the length and the angle.", rect: "Click one corner, then the other. Or type the place and the sizes.", circle: "Click the middle, then how far across. Or type them.",
  arc: "Click where the arc starts, a place along it, then where it ends. Or type the places and the radius.", slot: "Click the middle of one end, then of the other, then how wide it is. Or type them.",
  none: "Click a line to see its sizes, or two points to size between them. Drag a point to move it. Finish sketch goes back to the model.",
};
/** What is picked in a sketch, by its ids. */
export interface Picks { picked?: string[] }
/** The second place of an arc or a slot, and how far it was typed to be from the first. */
export interface Mid { at: At; p: P2; long?: number | undefined }
/** How long each size was typed to be. */
interface Typed { w?: number | boolean | undefined; h?: number | boolean | undefined }
export const LEAST = 1e-6; // CAD: the smallest size that can be drawn, in inches
const SAME = 1e-6; // CAD: two places this close are one place, in inches
const ROUND = 48, BEND = 16; // CAD: straight pieces a circle, and an arc, are drawn in
const FINE = 1e6; // CAD: a measured size is kept to a millionth of an inch
const far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: P2, b: P2) => far(a, b) < SAME;
export const tidy = (n: number) => Math.round(n * FINE) / FINE + 0;
export const whereIs = (s: DrawnSketch, a: At): P2 => (typeof a === "string" ? s.points[a]! : a as P2);

/**
 * One more shape, from the place it starts to the place it ends. Its start is held where it was put, a level or plumb line
 * stays so, and each size that was typed is a size lock; one that was not typed stays loose. mid: a place along an arc, or the
 * middle of a slot's other end; a slot ends as far from the line between its middles as half its width.
 */
export function withShape(s: DrawnSketch, shape: Shape, a: At, b: At, typed: Typed, mid?: Mid | null): DrawnSketch {
  const from = whereIs(s, a), to = whereIs(s, b), other = mid?.p ?? to;
  const made = shape === "rect" ? rectangle(s, a, b) : shape === "circle" ? circle(s, a, to) : shape === "arc" ? arcThrough(s, a, other, b) : shape === "slot" ? slot(s, from, other, slotWidth(from, other, to)) : line(s, a, b);
  let now = made.sketch;
  const lock = (k: Parameters<typeof addLock>[1]) => { now = addLock(now, k).sketch; }, [first, second] = made.items;
  const start = made.points.find((id) => same(now.points[id]!, from));
  if (typeof a !== "string" && start) lock({ fixed: start });
  // A slot has middles of its own, so one that was put on a point is held there.
  if (shape === "slot") [a, mid!.at].forEach((at, i) => { if (typeof at === "string") lock({ coincident: [at, made.points[i]!] }); });
  const straight = shape === "line" ? to : shape === "slot" ? other : null;
  if (straight && Math.abs(from[1] - straight[1]) < SAME) lock({ horizontal: first! });
  if (straight && Math.abs(from[0] - straight[0]) < SAME) lock({ vertical: first! });
  const size = (id: string, n: Typed["w"], part = 1) => { if (n) lock({ size: id, value: n === true ? measure(now, id) : n * part }); };
  if (shape === "slot") { size(first!, mid!.long); size(second!, typed.w, 1 / 2); return now; } // CAD: the round end of a slot has half its width for a radius
  size(first!, typed.w);
  if (second) size(second, typed.h);
  return now;
}

/** A place on the arc from a to b with this radius, bent the way the place along it says. Null: an arc that small does not reach. */
export function bend(a: P2, b: P2, along: P2, r: number): P2 | null {
  const long = far(a, b), half = long / 2, n: P2 = [(a[1] - b[1]) / long, (b[0] - a[0]) / long], m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (!long || r < half - SAME) return null;
  const side = (along[0] - m[0]) * n[0] + (along[1] - m[1]) * n[1] < 0 ? -1 : 1, more = far(along, m) > half ? 1 : -1; // further out than a half circle: the long way round
  const rise = side * (r + more * Math.sqrt(Math.max(r * r - half * half, 0)));
  return [m[0] + n[0] * rise, m[1] + n[1] * rise];
}

/** What is picked after one more click. many: each click adds, one on something that is picked lets go of it, and a lock takes three things at most. Else only a second point joins the first. */
export function picks(was: string[], id: string, many: boolean): string[] {
  if (many) return was.includes(id) ? was.filter((x) => x !== id) : was.length < 3 ? [...was, id] : [id]; // CAD: a count, the most a lock takes
  return was.length === 1 && was[0] !== id && was[0]!.startsWith("p") && id.startsWith("p") ? [was[0]!, id] : [id];
}

/** How long a line is, or how far across a circle is. An arc has a radius. */
export function measure(s: DrawnSketch, id: string): number {
  const i = s.items[id]!, p = s.points;
  return tidy("circle" in i ? i.d : "arc" in i ? far(p[i.arc[0]]!, p[i.arc[1]]!) : far(p[i.line[0]]!, p[i.line[1]]!));
}
/** The points a line, an arc or a circle stands on; an arc's and a circle's middle first. */
export const ends = (s: DrawnSketch, id: string): string[] => { const i = s.items[id]!; return "circle" in i ? [i.circle] : "arc" in i ? i.arc : i.line; };
export const sizeLock = (s: DrawnSketch, id: string) => Object.entries(s.locks ?? {}).find(([, k]) => k.size === id)?.[0];

/** The size asked for, as a lock: the solver then moves what has to move. */
export function withSize(s: DrawnSketch, id: string, value: number): DrawnSketch {
  const k = sizeLock(s, id), i = s.items[id]!, items = "circle" in i ? { ...s.items, [id]: { ...i, d: value } } : s.items;
  return k ? { ...s, items, locks: { ...s.locks, [k]: { size: id, value } } } : addLock({ ...s, items }, { size: id, value }).sketch;
}

/** The lock that says how far apart two points are. */
export const apartLock = (s: DrawnSketch, [a, b]: string[]) => Object.entries(s.locks ?? {}).find(([, k]) => Array.isArray(k.distance) && k.distance.includes(a!) && k.distance.includes(b!))?.[0];
/** Two points that far apart. */
export function withApart(s: DrawnSketch, two: string[], value: number): DrawnSketch {
  const k = apartLock(s, two);
  return k ? { ...s, locks: { ...s.locks, [k]: { ...s.locks![k], value } } } : addLock(s, { distance: two, value }).sketch;
}

/** The lines, arcs and circles that hang together with this one, by the points they share. */
export function hangsWith(s: DrawnSketch, id: string): string[] {
  const all = Object.keys(s.items), got = new Set([id]), points = new Set(ends(s, id));
  for (let more = true; more;) {
    more = false;
    for (const k of all) if (!got.has(k) && ends(s, k).some((p) => points.has(p))) { got.add(k); ends(s, k).forEach((p) => points.add(p)); more = true; }
  }
  return all.filter((k) => got.has(k));
}
/** Every group of things that hang together, in the order they were drawn. */
export function groups(s: DrawnSketch): string[][] {
  const out: string[][] = [];
  for (const id of Object.keys(s.items)) if (!out.some((g) => g.includes(id))) out.push(hangsWith(s, id));
  return out;
}

/** Where a group is held: its fixed point, else its lowest and leftmost one. A circle is held by its middle. */
export function heldAt(s: DrawnSketch, group: string[]): { id: string; at: P2; fixed: boolean } {
  const ids = [...new Set(group.flatMap((k) => ends(s, k)))], fixed = ids.find((p) => Object.values(s.locks ?? {}).some((k) => k.fixed === p));
  const id = fixed ?? ids.sort((a, b) => s.points[a]![0] + s.points[a]![1] - s.points[b]![0] - s.points[b]![1])[0]!;
  return { id, at: s.points[id]!, fixed: !!fixed };
}
/** The whole group moved so that the point it is held by stands at a place. */
export function withPlace(s: DrawnSketch, group: string[], to: P2): DrawnSketch {
  const { id, at, fixed } = heldAt(s, group), by: P2 = [to[0] - at[0], to[1] - at[1]], ids = new Set(group.flatMap((k) => ends(s, k)));
  const points = Object.fromEntries(Object.entries(s.points).map(([k, p]) => [k, ids.has(k) ? [tidy(p[0] + by[0]), tidy(p[1] + by[1])] as P2 : p]));
  return fixed ? { ...s, points } : addLock({ ...s, points }, { fixed: id }).sketch;
}

/** A point sent to a place, and with it what is level or plumb with it, up to a fixed point: how a pull looks until the solver has answered. */
export function withPoint(s: DrawnSketch, id: string, to: P2): DrawnSketch {
  const locks = Object.values(s.locks ?? {}), points = { ...s.points, [id]: [...to] as P2 };
  for (const [axis, kind] of [[1, "horizontal"], [0, "vertical"]] as const) {
    const lines = locks.flatMap((k) => { const i = s.items[String(k[kind])]; return i && "line" in i ? [i.line] : []; }), go = [id];
    for (const at of go) for (const p of lines.filter((l) => l.includes(at)).flat()) if (!go.includes(p) && !locks.some((k) => k.fixed === p)) { go.push(p); points[p] = points[p]!.with(axis, to[axis]) as P2; }
  }
  return { ...s, points };
}

/** The sketch without a group: its lines, their points and every lock on them. */
export function without(s: DrawnSketch, group: string[]): DrawnSketch {
  const gone = new Set([...group, ...group.flatMap((k) => ends(s, k))]), keep = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([k]) => !gone.has(k)));
  const names = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(names) : []);
  return { ...s, points: keep(s.points), items: keep(s.items), locks: Object.fromEntries(Object.entries(s.locks ?? {}).filter(([, l]) => !names(Object.values(l)).some((n) => gone.has(n)))) };
}

/** One line of the drawing, run together end to end: the places it passes, and whether it comes back to where it began. */
export interface Outline { pts: P2[]; closed: boolean; items: string[] }
/** One line, arc or circle as the places it passes. */
export const track = (s: DrawnSketch, id: string): P2[] => outlines({ ...s, items: { [id]: { ...s.items[id]!, construction: false } } })[0]!.pts;
/** An arc by its middle and radius, the angle it starts at and how far it goes round, in radians. */
function bow(s: DrawnSketch, arc: string[]) {
  const [c, a, b] = arc.map((k) => s.points[k]!) as [P2, P2, P2], from = Math.atan2(a[1] - c[1], a[0] - c[0]), sweep = Math.atan2(b[1] - c[1], b[0] - c[0]) - from;
  return { c, r: far(a, c), from, sweep: sweep <= 0 ? sweep + 2 * Math.PI : sweep };
}
/** The places a line, an arc or a circle reaches furthest: its ends, and where it is level or plumb on its way round. */
function reach(s: DrawnSketch, id: string): P2[] {
  const i = s.items[id]!, all = (c: P2, r: number): P2[] => [[c[0] + r, c[1]], [c[0], c[1] + r], [c[0] - r, c[1]], [c[0], c[1] - r]];
  if ("circle" in i) return all(s.points[i.circle]!, i.d / 2);
  if ("line" in i) return i.line.map((p) => s.points[p]!);
  const { c, r, from, sweep } = bow(s, i.arc), round = 2 * Math.PI;
  return [...i.arc.slice(1).map((p) => s.points[p]!), ...all(c, r).filter((_, n) => (((n * Math.PI / 2 - from) % round) + round) % round < sweep)]; // CAD: a quarter turn each
}
/** Every line of a sketch run together, guide lines left out (or only those). */
export function outlines(s: DrawnSketch, guides = false): Outline[] {
  const p = s.points, left = new Set(Object.keys(s.items).filter((k) => !!s.items[k]!.construction === guides)), out: Outline[] = [];
  const turn = (c: P2, r: number, from: number, sweep: number, n: number) => Array.from({ length: n + 1 }, (_, k): P2 => [c[0] + r * Math.cos(from + sweep * k / n), c[1] + r * Math.sin(from + sweep * k / n)]);
  /** A line or an arc as the places it passes, from one of its ends to the other. */
  const piece = (id: string, from: string): { to: string; pts: P2[] } | null => {
    const i = s.items[id]!;
    if ("line" in i) return i.line.includes(from) ? { to: i.line[i.line[0] === from ? 1 : 0]!, pts: [p[i.line[0]]!, p[i.line[1]]!] } : null;
    if (!("arc" in i) || !i.arc.slice(1).includes(from)) return null;
    const { c, r, from: t, sweep } = bow(s, i.arc), pts = turn(c, r, t, sweep, BEND);
    return i.arc[1] === from ? { to: i.arc[2], pts } : { to: i.arc[1], pts: pts.reverse() };
  };
  for (const id of [...left]) {
    if (!left.delete(id)) continue;
    const i = s.items[id]!;
    if ("circle" in i) { out.push({ pts: turn(p[i.circle]!, i.d / 2, 0, 2 * Math.PI, ROUND), closed: true, items: [id] }); continue; }
    const start = "line" in i ? i.line[0] : i.arc[1], first = piece(id, start)!, items = [id];
    let at = first.to, pts = "line" in i ? [p[start]!, p[at]!] : first.pts;
    for (let next = [...left].find((k) => piece(k, at)); next && at !== start; next = [...left].find((k) => piece(k, at))) {
      const more = piece(next, at)!;
      left.delete(next); items.push(next);
      pts = [...pts, ...("line" in s.items[next]! ? [p[more.to]!] : more.pts.slice(1))];
      at = more.to;
    }
    out.push({ pts, closed: at === start, items });
  }
  return out;
}

/** One size of a group, and where it is measured: a line from a to b, or a circle or an arc by its middle and one place on it. part: how much of what is shown is the size of the item. */
export interface Dim { item: string; word: string; value: number; set: boolean; a: P2; b: P2; round: boolean; out: P2; part: number }
/** The sizes worth showing: each one that is set, and for the rest one of every pair that must be the same anyway. */
export function dims(s: DrawnSketch, group: string[]): Dim[] {
  const held = (kind: "horizontal" | "vertical", id: string) => Object.values(s.locks ?? {}).some((k) => k[kind] === id), out: (Dim & { way: string; long?: number })[] = [];
  const places = [...new Set(group.flatMap((k) => ends(s, k)))].map((k) => s.points[k]!), mid = [0, 1].map((n) => places.reduce((t, q) => t + q[n]!, 0) / places.length);
  /** What a line or an arc touches without a corner: the two sides of a slot touch the same two ends, and its ends the same two sides. */
  const touches = (id: string) => Object.values(s.locks ?? {}).flatMap(({ tangent: t }) => (Array.isArray(t) && t.includes(id) ? t.filter((x) => x !== id) : [])).sort().join();
  const slotted = new Map(group.map((id) => [id, touches(id)] as const).filter(([id, t]) => /^\w+,\w+$/.test(t) && group.some((x) => x !== id && x[0] === id[0] && touches(x) === t)));
  for (const id of [...group].sort((x, y) => Number(!!sizeLock(s, y)) - Number(!!sizeLock(s, x)))) {
    const i = s.items[id]!, lock = sizeLock(s, id), set = !!lock, value = lock ? s.locks![lock]!.value! : measure(s, id), pair = slotted.get(id);
    if ("circle" in i) { const c = s.points[i.circle]!; out.push({ item: id, word: "Across", value, set, a: c, b: [c[0] + i.d / 2, c[1]], round: true, out: [1, 1], way: id, part: 1 }); continue; }
    if (pair && !set && out.some((d) => d.way === pair)) continue;
    if ("arc" in i) {
      const [c, a, b] = i.arc.map((p) => s.points[p]!) as [P2, P2, P2], turn = track(s, id)[BEND / 2]!;
      out.push(pair ? { item: id, word: "Width", value: 2 * value, set, a, b, round: false, out: [turn[0] - c[0], turn[1] - c[1]], way: pair, part: 1 / 2 } // CAD: a slot is as wide as its round end is across
        : { item: id, word: "Radius", value, set, a: c, b: turn, round: true, out: [1, 1], way: id, part: 1 });
      continue;
    }
    const a = s.points[i.line[0]]!, b = s.points[i.line[1]]!, way = pair ?? (held("horizontal", id) ? "Width" : held("vertical", id) ? "Height" : id);
    const long = measure(s, id); // as it is drawn: a size that was just typed is ahead of the drawing until the solver answers
    if (!set && out.some((d) => d.way === way && Math.abs((d.long ?? d.value) - long) < SAME)) continue;
    const n: P2 = [(b[1] - a[1]) / (long || 1), (a[0] - b[0]) / (long || 1)], off = ((a[0] + b[0]) / 2 - mid[0]!) * n[0] + ((a[1] + b[1]) / 2 - mid[1]!) * n[1];
    out.push({ item: id, word: pair || way === id ? "Length" : way, value, set, a, b, round: false, out: off < -SAME ? [-n[0], -n[1]] : n, way, long, part: 1 });
  }
  return out.map(({ way: _, long: _long, ...d }) => d);
}

/** What still has a size to set, in the order "Fix sizes" sets them: every size as it stands, then where each group is held. */
export function looseLocks(s: DrawnSketch): Parameters<typeof addLock>[1][] {
  return groups(s).flatMap((g) => [...g.filter((id) => !sizeLock(s, id)).map((id) => ({ size: id, value: measure(s, id) })),
    ...[...new Set(g.flatMap((k) => ends(s, k)))].filter((p) => !Object.values(s.locks ?? {}).some((k) => k.fixed === p)).map((p) => ({ fixed: p }))]);
}

/** A sketch in a few words, for the timeline: 6 x 4, 3/8 across, or how many shapes it has. */
export function sketchWords(s: DrawnSketch): string {
  const all = outlines(s), one = all.length === 1 && all[0]!.closed ? all[0]! : null;
  if (!one) return all.length ? `${all.length} shapes` : "empty";
  const first = s.items[one.items[0]!]!;
  if ("circle" in first) return `${showSize(first.d)} across`;
  const [w, h] = [0, 1].map((n) => { const v = one.items.flatMap((id) => reach(s, id)).map((q) => q[n]!); return showSize(tidy(Math.max(...v) - Math.min(...v))); });
  return `${w} x ${h}`;
}
