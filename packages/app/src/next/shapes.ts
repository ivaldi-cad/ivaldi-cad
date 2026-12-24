// What a sketch holds, read the way the screen shows it (step S3): its outlines, its sizes and where it is held. The shapes
// and locks themselves are the design's own (core sketch-tools.ts); nothing here draws, asks the solver or keeps anything.
import { addLock, circle, line, rectangle, type At } from "@gerarden-cad/core/sketch-tools";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import type { P2 } from "./page.ts";
import { showSize } from "./size.ts";

export type Shape = "line" | "rect" | "circle";
const SAME = 1e-6; // CAD: two places this close are one place, in inches
const ROUND = 48, BEND = 16; // CAD: straight pieces a circle, and an arc, are drawn in
const FINE = 1e6; // CAD: a measured size is kept to a millionth of an inch
const far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: P2, b: P2) => far(a, b) < SAME;
const tidy = (n: number) => Math.round(n * FINE) / FINE + 0;
export const whereIs = (s: DrawnSketch, a: At): P2 => (typeof a === "string" ? s.points[a]! : a as P2);

/**
 * One more shape, from the place it starts to the place it ends. Its start is held where it was put, a level or plumb line
 * stays so, and each size that was typed is a size lock; one that was not typed stays loose.
 */
export function withShape(s: DrawnSketch, shape: Shape, a: At, b: At, typed: { w?: boolean | undefined; h?: boolean | undefined }): DrawnSketch {
  const from = whereIs(s, a), to = whereIs(s, b), made = shape === "rect" ? rectangle(s, a, b) : shape === "circle" ? circle(s, a, to) : line(s, a, b);
  let now = made.sketch;
  const lock = (k: Parameters<typeof addLock>[1]) => { now = addLock(now, k).sketch; }, [first, second] = made.items;
  const start = made.points.find((id) => same(now.points[id]!, from));
  if (typeof a !== "string" && start) lock({ fixed: start });
  if (shape === "line" && Math.abs(from[1] - to[1]) < SAME) lock({ horizontal: first! });
  if (shape === "line" && Math.abs(from[0] - to[0]) < SAME) lock({ vertical: first! });
  if (typed.w) lock({ size: first!, value: measure(now, first!) });
  if (typed.h) lock({ size: second!, value: measure(now, second!) });
  return now;
}

/** How long a line is, or how far across a circle is. An arc has a radius. */
export function measure(s: DrawnSketch, id: string): number {
  const i = s.items[id]!, p = s.points;
  return tidy("circle" in i ? i.d : "arc" in i ? far(p[i.arc[0]]!, p[i.arc[1]]!) : far(p[i.line[0]]!, p[i.line[1]]!));
}
const ends = (s: DrawnSketch, id: string): string[] => { const i = s.items[id]!; return "circle" in i ? [i.circle] : "arc" in i ? i.arc : i.line; };
export const sizeLock = (s: DrawnSketch, id: string) => Object.entries(s.locks ?? {}).find(([, k]) => k.size === id)?.[0];

/** The size asked for, as a lock: the solver then moves what has to move. */
export function withSize(s: DrawnSketch, id: string, value: number): DrawnSketch {
  const k = sizeLock(s, id), i = s.items[id]!, items = "circle" in i ? { ...s.items, [id]: { ...i, d: value } } : s.items;
  return k ? { ...s, items, locks: { ...s.locks, [k]: { size: id, value } } } : addLock({ ...s, items }, { size: id, value }).sketch;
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

/** The sketch without a group: its lines, their points and every lock on them. */
export function without(s: DrawnSketch, group: string[]): DrawnSketch {
  const gone = new Set([...group, ...group.flatMap((k) => ends(s, k))]), keep = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([k]) => !gone.has(k)));
  const names = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(names) : []);
  return { ...s, points: keep(s.points), items: keep(s.items), locks: Object.fromEntries(Object.entries(s.locks ?? {}).filter(([, l]) => !names(Object.values(l)).some((n) => gone.has(n)))) };
}

/** One line of the drawing, run together end to end: the places it passes, and whether it comes back to where it began. */
export interface Outline { pts: P2[]; closed: boolean; items: string[] }
/** Every line of a sketch run together, guide lines left out (or only those). */
export function outlines(s: DrawnSketch, guides = false): Outline[] {
  const p = s.points, left = new Set(Object.keys(s.items).filter((k) => !!s.items[k]!.construction === guides)), out: Outline[] = [];
  const turn = (c: P2, r: number, from: number, sweep: number, n: number) => Array.from({ length: n + 1 }, (_, k): P2 => [c[0] + r * Math.cos(from + sweep * k / n), c[1] + r * Math.sin(from + sweep * k / n)]);
  /** A line or an arc as the places it passes, from one of its ends to the other. */
  const piece = (id: string, from: string): { to: string; pts: P2[] } | null => {
    const i = s.items[id]!;
    if ("line" in i) return i.line.includes(from) ? { to: i.line[i.line[0] === from ? 1 : 0]!, pts: [p[i.line[0]]!, p[i.line[1]]!] } : null;
    if (!("arc" in i) || !i.arc.slice(1).includes(from)) return null;
    const [c, a, b] = i.arc.map((k) => p[k]!) as [P2, P2, P2], t = Math.atan2(a[1] - c[1], a[0] - c[0]);
    let sweep = Math.atan2(b[1] - c[1], b[0] - c[0]) - t;
    if (sweep <= 0) sweep += 2 * Math.PI;
    const pts = turn(c, far(a, c), t, sweep, BEND);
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

/** One size of a group, and where it is measured: a line from a to b, or a circle by its middle and one place on it. */
export interface Dim { item: string; word: string; value: number; set: boolean; a: P2; b: P2; round: boolean; out: P2 }
/** The sizes worth showing: each one that is set, and for the rest one of every pair that must be the same anyway. */
export function dims(s: DrawnSketch, group: string[]): Dim[] {
  const held = (kind: "horizontal" | "vertical", id: string) => Object.values(s.locks ?? {}).some((k) => k[kind] === id), out: (Dim & { way: string })[] = [];
  const places = [...new Set(group.flatMap((k) => ends(s, k)))].map((k) => s.points[k]!), mid = [0, 1].map((n) => places.reduce((t, q) => t + q[n]!, 0) / places.length);
  for (const id of [...group].sort((x, y) => Number(!!sizeLock(s, y)) - Number(!!sizeLock(s, x)))) {
    const i = s.items[id]!, set = !!sizeLock(s, id), value = measure(s, id);
    if ("circle" in i) { const c = s.points[i.circle]!; out.push({ item: id, word: "Across", value, set, a: c, b: [c[0] + i.d / 2, c[1]], round: true, out: [1, 1], way: id }); continue; }
    if ("arc" in i) { const c = s.points[i.arc[0]]!; out.push({ item: id, word: "Radius", value, set, a: c, b: s.points[i.arc[1]]!, round: true, out: [1, 1], way: id }); continue; }
    const a = s.points[i.line[0]]!, b = s.points[i.line[1]]!, way = held("horizontal", id) ? "Width" : held("vertical", id) ? "Height" : id;
    if (!set && out.some((d) => d.way === way && Math.abs(d.value - value) < SAME)) continue;
    const n: P2 = [(b[1] - a[1]) / (value || 1), (a[0] - b[0]) / (value || 1)], off = ((a[0] + b[0]) / 2 - mid[0]!) * n[0] + ((a[1] + b[1]) / 2 - mid[1]!) * n[1];
    out.push({ item: id, word: way === id ? "Length" : way, value, set, a, b, round: false, out: off < -SAME ? [-n[0], -n[1]] : n, way });
  }
  return out.map(({ way: _, ...d }) => d);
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
  const [w, h] = [0, 1].map((n) => { const v = one.pts.map((q) => q[n]!); return showSize(tidy(Math.max(...v) - Math.min(...v))); });
  return `${w} x ${h}`;
}
