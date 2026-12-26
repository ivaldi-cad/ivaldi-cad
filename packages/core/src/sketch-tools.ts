// WORKLIST D2 (spec section 3): the shape tools. Each is a pure function: it copies the sketch it is given and adds lines,
// arcs, circles and the locks that keep what the person meant. Nothing else is written, so the solver and the file know
// four item kinds only. No snapping here (that is the screen's, plan 3).
import { Refusal } from "./refusal.ts";
import type { P2 } from "./outlines.ts";
import type { SketchPlane } from "./drawn-common.ts";
import { checkSketch, nextId, type DrawnSketch, type IdLetter, type SketchItem, type SketchLock } from "./sketch.ts";

/** A place for a tool: an id shares that existing point; a pair of numbers makes a new one (snapping is the screen's, plan 3). */
export type At = P2 | string;
/** What a tool made: the new sketch (the one given is never changed) and the ids it added, in order. */
export interface Made { sketch: DrawnSketch; points: string[]; items: string[]; locks: string[] }

const SAME = 1e-9;
const ON_CIRCLE = 1e-6;
/** Adds 0 so a computed -0 never reaches a coordinate (strict deepEqual in the tests, tidy files). */
const z = (n: number): number => n + 0;
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

/** An empty sketch on a plane, at a point; toward is written only when asked. */
export function newSketch(name: string, plane: SketchPlane, at: [number, number, number], toward = false): DrawnSketch {
  const s: DrawnSketch = { kind: "sketch", name, plane, at: [...at], points: {}, items: {}, locks: {} };
  if (toward) s.toward = true;
  return s;
}

/** The working copy of a sketch and the ids it has added so far. */
export class Work {
  readonly sketch: DrawnSketch;
  readonly points: string[] = [];
  readonly items: string[] = [];
  readonly locks: string[] = [];
  constructor(given: DrawnSketch) {
    this.sketch = JSON.parse(JSON.stringify(given)) as DrawnSketch; // a sketch is plain JSON; core has no structuredClone type
    this.sketch.locks ??= {};
  }
  refuse(why: string): never { throw new Refusal(`"${this.sketch.name}": ${why}`); }
  /** Where an At is, without making it. */
  where(a: At): P2 {
    if (typeof a !== "string") return a;
    const p = Object.hasOwn(this.sketch.points, a) ? this.sketch.points[a] : undefined;
    if (!p) this.refuse(`there is no point ${a}.`);
    return p;
  }
  point(a: At): string {
    if (typeof a === "string") { this.where(a); return a; }
    const id = nextId(this.sketch, "p");
    this.sketch.points[id] = [z(a[0]), z(a[1])];
    this.points.push(id);
    return id;
  }
  item(letter: IdLetter, it: SketchItem): string {
    const id = nextId(this.sketch, letter);
    this.sketch.items[id] = it;
    this.items.push(id);
    return id;
  }
  lock(k: SketchLock): string {
    const id = nextId(this.sketch, "k");
    this.sketch.locks![id] = k;
    this.locks.push(id);
    return id;
  }
  done(): Made { return { sketch: this.sketch, points: this.points, items: this.items, locks: this.locks }; }
}

export function line(s: DrawnSketch, a: At, b: At): Made {
  const w = new Work(s);
  if (dist(w.where(a), w.where(b)) < SAME) w.refuse("a line needs two different places.");
  const pa = w.point(a), pb = w.point(b);
  w.item("l", { line: [pa, pb] });
  return w.done();
}

export function circle(s: DrawnSketch, centre: At, through: P2): Made {
  const w = new Work(s);
  const r = dist(w.where(centre), through);
  if (r < SAME) w.refuse("a circle needs a size: its point is at its centre.");
  const c = w.point(centre);
  w.item("o", { circle: c, d: 2 * r });
  return w.done();
}

export function arc(s: DrawnSketch, centre: At, start: At, end: At): Made {
  const w = new Work(s);
  const c = w.where(centre), a = w.where(start);
  const r = dist(c, a);
  if (r < SAME) w.refuse("an arc needs a radius: its start is at its centre.");
  let e: P2;
  if (typeof end === "string") {
    e = w.where(end);
    if (Math.abs(dist(c, e) - r) > ON_CIRCLE) w.refuse(`${String(start)} and ${end} are not the same distance from ${String(centre)}, so no arc about ${String(centre)} runs between them.`);
  } else {
    const d = dist(c, end);
    if (d < SAME) w.refuse("an arc needs a radius: its end is at its centre.");
    e = [z(c[0] + (end[0] - c[0]) * r / d), z(c[1] + (end[1] - c[1]) * r / d)];
  }
  if (dist(a, e) < SAME) w.refuse("an arc needs its start and end in different places; draw a circle instead.");
  const pc = w.point(centre), ps = w.point(start), pe = w.point(typeof end === "string" ? end : e);
  w.item("a", { arc: [pc, ps, pe] });
  return w.done();
}

/** An arc through three places: start, a place along it, end. The centre is made last; the arc is kept counter-clockwise. */
export function arcThrough(s: DrawnSketch, start: At, mid: P2, end: At): Made {
  const w = new Work(s);
  const a = w.where(start), b = mid, c = w.where(end);
  const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  if (Math.abs(cross) < SAME) w.refuse("the three points are in a line, so no arc runs through them.");
  // The circumcentre of a, b, c.
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  const sq = (p: readonly number[]) => p[0]! * p[0]! + p[1]! * p[1]!;
  const ux = (sq(a) * (b[1] - c[1]) + sq(b) * (c[1] - a[1]) + sq(c) * (a[1] - b[1])) / d;
  const uy = (sq(a) * (c[0] - b[0]) + sq(b) * (a[0] - c[0]) + sq(c) * (b[0] - a[0])) / d;
  const ps = w.point(start), pe = w.point(end), pc = w.point([ux, uy]);
  w.item("a", { arc: cross > 0 ? [pc, ps, pe] : [pc, pe, ps] });
  return w.done();
}

export function rectangle(s: DrawnSketch, ca: At, cb: At): Made {
  const w = new Work(s);
  const a = w.where(ca), b = w.where(cb);
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  if (x1 - x0 < SAME || y1 - y0 < SAME) w.refuse("a rectangle needs two corners apart both ways.");
  // A corner given as a point id stays that point; the other two corners are new points.
  const corner = (x: number, y: number): At => (typeof ca === "string" && a[0] === x && a[1] === y ? ca : typeof cb === "string" && b[0] === x && b[1] === y ? cb : [x, y]);
  const p = [w.point(corner(x0, y0)), w.point(corner(x1, y0)), w.point(corner(x1, y1)), w.point(corner(x0, y1))] as const;
  const l = p.map((id, i) => w.item("l", { line: [id, p[(i + 1) % 4]!] }));
  l.forEach((id, i) => w.lock(i % 2 === 0 ? { horizontal: id } : { vertical: id }));
  return w.done();
}

export function rectangleFromCentre(s: DrawnSketch, centre: P2, corner: P2): Made {
  return rectangle(s, [2 * centre[0] - corner[0], 2 * centre[1] - corner[1]], corner);
}

/** A regular polygon: a construction circle about the centre, each corner on it, every side equal. */
export function polygon(s: DrawnSketch, centre: P2, corner: P2, sides: number): Made {
  const w = new Work(s);
  if (!Number.isInteger(sides) || sides < 3 || sides > 12) w.refuse(`a polygon has 3 to 12 sides, not ${sides}.`);
  const r = dist(centre, corner);
  if (r < SAME) w.refuse("a polygon needs a size: its corner is at its centre.");
  const start = Math.atan2(corner[1] - centre[1], corner[0] - centre[0]);
  const c = w.point(centre);
  const corners = Array.from({ length: sides }, (_, k) => {
    if (k === 0) return w.point(corner);
    const t = start + 2 * Math.PI * k / sides;
    return w.point([centre[0] + r * Math.cos(t), centre[1] + r * Math.sin(t)]);
  });
  const o = w.item("o", { circle: c, d: 2 * r, construction: true });
  const l = corners.map((id, i) => w.item("l", { line: [id, corners[(i + 1) % sides]!] }));
  corners.forEach((id) => w.lock({ on: [id, o] }));
  l.slice(1).forEach((id) => w.lock({ equal: [l[0]!, id] }));
  return w.done();
}

/** A slot: two end arcs and two sides, tangent at the four joins, the arcs equal. */
export function slot(s: DrawnSketch, c1: P2, c2: P2, width: number): Made {
  const w = new Work(s);
  if (!(width > 0)) w.refuse("a slot needs a width above 0.");
  const len = dist(c1, c2);
  if (len < SAME) w.refuse("a slot needs its two centres in different places.");
  const nx = -(c2[1] - c1[1]) / len * width / 2, ny = (c2[0] - c1[0]) / len * width / 2;
  const p1 = w.point(c1), p2 = w.point(c2);
  const p3 = w.point([c1[0] - nx, c1[1] - ny]), p4 = w.point([c2[0] - nx, c2[1] - ny]);
  const p5 = w.point([c2[0] + nx, c2[1] + ny]), p6 = w.point([c1[0] + nx, c1[1] + ny]);
  const l1 = w.item("l", { line: [p3, p4] });
  const a1 = w.item("a", { arc: [p2, p4, p5] });
  const l2 = w.item("l", { line: [p5, p6] });
  const a2 = w.item("a", { arc: [p1, p6, p3] });
  w.lock({ tangent: [l1, a1] });
  w.lock({ tangent: [l2, a1] });
  w.lock({ tangent: [l2, a2] });
  w.lock({ tangent: [l1, a2] });
  w.lock({ equal: [a1, a2] });
  return w.done();
}

/** The number in a refusal: plain, to 6 places, no trailing noise. */
const say = (n: number): string => String(Number(n.toFixed(6)));
const idNo = (id: string): number => Number(id.slice(1));

/** Rounds the corner where exactly two lines meet with an arc of radius r, tangent to both; each line keeps its id and is shortened to its tangent point. */
export function fillet(s: DrawnSketch, corner: string, r: number): Made {
  const w = new Work(s);
  const P = w.where(corner);
  const held = Object.entries(w.sketch.locks!).find(([, k]) => Object.values(k).some((v) => v === corner || (Array.isArray(v) && v.includes(corner))));
  if (held) w.refuse(`${corner} is held by lock ${held[0]}; take the lock off before rounding the corner.`);
  if (!(r > 0) || !Number.isFinite(r)) w.refuse("a fillet needs a radius above 0.");
  const naming = Object.entries(w.sketch.items).filter(([, it]) => Object.values(it).some((v) => v === corner || (Array.isArray(v) && v.includes(corner))));
  const lines = naming.filter(([, it]) => "line" in it).sort((a, b) => idNo(a[0]) - idNo(b[0]));
  if (naming.length !== 2 || lines.length !== 2) w.refuse(`${corner} is not a corner of two lines; a fillet rounds the corner where exactly two lines meet.`);
  for (const [id, it] of lines) if (it.construction) w.refuse(`line ${id} is construction; a fillet rounds a corner of the outline.`);
  const far = lines.map(([, it]) => (it as { line: [string, string] }).line.find((e) => e !== corner)!);
  const dir = far.map((f) => {
    const q = w.where(f), len = dist(q, P);
    return { u: [(q[0] - P[0]) / len, (q[1] - P[1]) / len] as const, len };
  });
  const [d1, d2] = [dir[0]!, dir[1]!];
  const cross = d1.u[0] * d2.u[1] - d1.u[1] * d2.u[0], dot = d1.u[0] * d2.u[0] + d1.u[1] * d2.u[1];
  if (Math.abs(cross) < SAME) w.refuse(`lines ${lines[0]![0]} and ${lines[1]![0]} run straight on at ${corner}, so there is no corner to round.`);
  const tanPhi = Math.abs(cross) / (1 + dot); // tan of half the angle between the lines
  const t = r / tanPhi;
  for (let i = 0; i < 2; i++) if (!(t < dir[i]!.len - SAME)) w.refuse(`a fillet of radius ${say(r)} at ${corner} needs ${say(t)} of each line, and line ${lines[i]![0]} is only ${say(dir[i]!.len)} long.`);
  const bx = d1.u[0] + d2.u[0], by = d1.u[1] + d2.u[1], bl = Math.hypot(bx, by);
  const sin = Math.sin(Math.atan(tanPhi));
  const k = r / sin / bl;
  const t1 = w.point([P[0] + d1.u[0] * t, P[1] + d1.u[1] * t]);
  const t2 = w.point([P[0] + d2.u[0] * t, P[1] + d2.u[1] * t]);
  const c = w.point([P[0] + bx * k, P[1] + by * k]);
  const ends = [t1, t2];
  lines.forEach(([, it], i) => {
    const ln = (it as { line: [string, string] }).line;
    ln[0] = ln[0] === corner ? ends[i]! : ln[0];
    ln[1] = ln[1] === corner ? ends[i]! : ln[1];
  });
  const a = w.item("a", { arc: cross > 0 ? [c, t2, t1] : [c, t1, t2] });
  w.lock({ tangent: [lines[0]![0], a] });
  w.lock({ tangent: [lines[1]![0], a] });
  w.lock({ size: a, value: r });
  delete w.sketch.points[corner];
  return w.done();
}

/** One more lock on the sketch, checked the way a saved file is (it must name things that are there, of the right sort). */
export function addLock(s: DrawnSketch, k: SketchLock): Made {
  const w = new Work(s);
  w.lock(k);
  checkSketch(`"${s.name}"`, w.sketch as unknown as Record<string, unknown>);
  return w.done();
}

/** The sketch without one lock. */
export function removeLock(s: DrawnSketch, id: string): DrawnSketch {
  const w = new Work(s);
  if (!Object.hasOwn(w.sketch.locks!, id)) w.refuse(`there is no lock ${id}.`);
  delete w.sketch.locks![id];
  return w.sketch;
}
