// Laser DXFs (HANDOFF 4.5d). One inch DXF per laser part: closed profiles of
// exact LINE, ARC and CIRCLE entities, all on layer 0, no etch geometry. Many
// short segments standing in for a curve trip alarms P00036 and P00153 on the
// laser, so no curve is ever broken into lines here.
//
// The writer is adapted from Gorilla Tables (src/engine/core.js dxfText): R12
// (AC1009), $INSUNITS 1 (inches), entities only. Kyle nests those files today.
// Parts are laid out the way the Fusion exports are: centred on the origin,
// long side along X.
import { sweep, type FlatPattern, type Seg, type SheetPart } from "@gerarden-cad/core";

export type P2 = readonly [number, number];
export type Entity =
  | { kind: "line"; a: P2; b: P2 }
  /** Counter-clockwise from a0 to a1, degrees, as DXF draws it. */
  | { kind: "arc"; c: P2; r: number; a0: number; a1: number }
  | { kind: "circle"; c: P2; r: number };

/** A closed run of the cut, entities[from, to): the plate's edge, a round hole or a slot. */
export interface Loop { what: string; from: number; to: number }
/**
 * The cut: its entities, the edge's in order round it first, then each cutout's; and which entities make each loop.
 * plate: the part as drawn (its width, its height, and whether its file turns it a quarter), so a place on the cut can be
 * said from the plate's lower left corner.
 */
export interface Profile { entities: Entity[]; long: number; short: number; loops: Loop[]; plate?: { w: number; h: number; turned: boolean }; /** Bend lines of a flat pattern (F4), drawn on layer BEND with a text each; never cut. */ marks?: Mark[]; /** Where the bend numbers came from (core bendNote); written into the file's comment. */ note?: string }
export interface Mark { a: P2; b: P2; label: string }

type Sheet = Pick<SheetPart, "w" | "h" | "r" | "holes" | "notches" | "outline" | "slots">;

const deg = (x: number, y: number) => Math.atan2(y, x) * 180 / Math.PI;
/** An arc shorter than this is no cut (a hair of a corner radius): it is left out and the edges either side meet (QA R-04). */
const TINY = 1e-6;
const norm = (a: number) => { const v = ((a % 360) + 360) % 360; return Math.abs(v - 360) < 1e-9 ? 0 : v; };

/** The cut geometry of a sheet part, centred on the origin, long side on X. */
export function profile(s: Sheet): Profile {
  const { w, h, r } = s;
  const out: Entity[] = [];
  const loops: Loop[] = [];
  if (s.outline) {
    // A shop standard outline (core outlines.ts): its lines and true arcs as they are; its own cutouts are slots.
    [s.outline.outer, ...s.outline.holes].forEach((run, k) => {
      const from = out.length;
      for (const g of tidy(run)) {
        if (g.kind === "line") { out.push({ kind: "line", a: g.a, b: g.b }); continue; }
        const [p, q] = g.ccw ? [g.a, g.b] : [g.b, g.a];
        out.push({ kind: "arc", c: g.c, r: Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]), a0: norm(deg(p[0] - g.c[0], p[1] - g.c[1])), a1: norm(deg(q[0] - g.c[0], q[1] - g.c[1])) });
      }
      loops.push({ what: k === 0 ? "the edge" : `slot ${k}`, from, to: out.length });
    });
    // A drawn plate's shaped outline (END-RESULT B9) keeps its round holes (CIRCLEs, so the thin-web check sees them) and slots.
    cutouts(s, out, loops);
    return centred(out, w, h, loops);
  }
  if (r < 0 || 2 * r > Math.min(w, h) + 1e-9) throw new Error(`corner radius ${r} does not fit a ${w} x ${h} sheet`);
  const line = (a: P2, b: P2) => { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) out.push({ kind: "line", a, b }); };
  // Edges counter-clockwise: start, end, direction t, inward normal m (as geom/outline.ts).
  const edges: { a: P2; b: P2; t: P2; on: (x: number, y: number) => boolean }[] = [
    { a: [r, 0], b: [w - r, 0], t: [1, 0], on: (_x, y) => Math.abs(y) < 1e-9 },
    { a: [w, r], b: [w, h - r], t: [0, 1], on: (x) => Math.abs(x - w) < 1e-9 },
    { a: [w - r, h], b: [r, h], t: [-1, 0], on: (_x, y) => Math.abs(y - h) < 1e-9 },
    { a: [0, h - r], b: [0, r], t: [0, -1], on: (x) => Math.abs(x) < 1e-9 },
  ];
  const corners: [number, number, number][] = [[w - r, r, -90], [w - r, h - r, 0], [r, h - r, 90], [r, r, 180]];
  let used = 0;
  edges.forEach((e, i) => {
    const along = (x: number, y: number) => (x - e.a[0]) * e.t[0] + (y - e.a[1]) * e.t[1];
    const len = along(e.b[0], e.b[1]);
    const ns = s.notches.filter((n) => e.on(n.x, n.y)).sort((p, q) => along(p.x, p.y) - along(q.x, q.y));
    let cur = e.a;
    for (const n of ns) {
      used++;
      const at = along(n.x, n.y);
      if (at - n.r < along(cur[0], cur[1]) - 1e-9 || at + n.r > len + 1e-9) throw new Error("a notch runs into a corner or another notch");
      line(cur, [n.x - n.r * e.t[0], n.y - n.r * e.t[1]]);
      // The notch bites into the sheet: DXF runs it counter-clockwise from +t to -t.
      out.push({ kind: "arc", c: [n.x, n.y], r: n.r, a0: deg(e.t[0], e.t[1]), a1: deg(-e.t[0], -e.t[1]) });
      cur = [n.x + n.r * e.t[0], n.y + n.r * e.t[1]];
    }
    line(cur, e.b);
    const [cx, cy, a0] = corners[i]!;
    if (r * Math.PI / 2 > TINY) out.push({ kind: "arc", c: [cx, cy], r, a0, a1: a0 + 90 });
  });
  if (used !== s.notches.length) throw new Error("a notch is not centred on an edge of its sheet");
  loops.push({ what: "the edge", from: 0, to: out.length });
  cutouts(s, out, loops);
  return centred(out, w, h, loops);
}

/** The round holes and rounded slots cut inside a sheet, each its own loop, numbered after any the outline has. */
function cutouts(s: Sheet, out: Entity[], loops: Loop[]): void {
  const line = (a: P2, b: P2) => { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) out.push({ kind: "line", a, b }); };
  s.holes.forEach((o, k) => {
    loops.push({ what: `hole ${k + 1}`, from: out.length, to: out.length + 1 });
    out.push({ kind: "circle", c: [o.x, o.y], r: o.d / 2 });
  });
  const before = loops.filter((l) => l.what.startsWith("slot ")).length;
  // A rounded slot (a backer's cable slot, Client A 15): four lines and four true corner arcs, as Client A's tower backer has it.
  for (const [k, o] of (s.slots ?? []).entries()) {
    const from = out.length;
    if (o.r < 0 || 2 * o.r > Math.min(o.w, o.h) + 1e-9) throw new Error(`a slot's corner radius ${o.r} does not fit its ${o.w} x ${o.h}`);
    const a = o.w / 2 - o.r, b = o.h / 2 - o.r, X = o.x, Y = o.y, A = o.w / 2, B = o.h / 2;
    line([X - a, Y - B], [X + a, Y - B]);
    line([X + A, Y - b], [X + A, Y + b]);
    line([X + a, Y + B], [X - a, Y + B]);
    line([X - A, Y + b], [X - A, Y - b]);
    if (o.r * Math.PI / 2 > TINY) for (const [cx, cy, a0] of [[a, -b, 270], [a, b, 0], [-a, b, 90], [-a, -b, 180]] as const) out.push({ kind: "arc", c: [X + cx, Y + cy], r: o.r, a0, a1: (a0 + 90) % 360 });
    loops.push({ what: `slot ${before + k + 1}`, from, to: out.length });
  }
}

function centred(out: Entity[], w: number, h: number, loops: Loop[]): Profile {
  // Centre on the origin; a tall part turns a quarter turn so its long side runs along X.
  const turn = h > w + 1e-9;
  const map = (p: P2): P2 => {
    const x = p[0] - w / 2, y = p[1] - h / 2;
    return turn ? [-y, x] : [x, y];
  };
  const da = turn ? 90 : 0;
  const entities = out.map((e): Entity => {
    switch (e.kind) {
      case "line": return { kind: "line", a: map(e.a), b: map(e.b) };
      case "arc": return { kind: "arc", c: map(e.c), r: e.r, a0: norm(e.a0 + da), a1: norm(e.a1 + da) };
      case "circle": return { kind: "circle", c: map(e.c), r: e.r };
    }
  });
  return { entities, long: Math.max(w, h), short: Math.min(w, h), loops, plate: { w, h, turned: turn } };
}

/**
 * The laser profile of a flat pattern (F3) with its bend lines (F4): the outline is cut as any outline is, and each bend is a
 * mark on its own layer reading "UP 90" or "DOWN 45", centred and turned with the plate so it stays on its bend.
 */
export function flatProfile(f: FlatPattern, note: string): Profile {
  const pr = profile({ w: f.w, h: f.h, r: 0, holes: [], notches: [], outline: f.outline });
  const g = pr.plate!;
  const map = (p: P2): P2 => { const x = p[0] - g.w / 2, y = p[1] - g.h / 2; return g.turned ? [-y, x] : [x, y]; };
  return { ...pr, note, marks: f.bends.map((b) => ({ a: map(b.a), b: map(b.b), label: `${b.way.toUpperCase()} ${+b.angle.toFixed(1)}` })) };
}

/** A place on the centred cut, said on the plate as drawn: from its lower left corner, its width across and its height up. */
function onPlate(pr: Profile, p: P2): P2 {
  const g = pr.plate;
  if (!g) return p;
  const [x, y] = g.turned ? [p[1], -p[0]] : p;
  return [x + g.w / 2, y + g.h / 2];
}

/**
 * A run of an outline as it is cut (QA R-04): a line or arc too short to cut left out, and a line that runs straight
 * back along the line before it folded into one, so no stretch is cut twice. A square notch flush with a square corner
 * came out of the outline as up the corner and straight back down; it is cut as the plain L it is.
 */
function tidy(run: readonly Seg[]): Seg[] {
  const long = (g: Seg) => g.kind === "line" ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 1e-9
    : Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]) * Math.abs(sweep(g)) > TINY;
  let out = run.filter(long);
  for (let again = true; again && out.length > 2;) {
    again = false;
    for (let i = 0; i < out.length; i++) {
      const g = out[i]!, h = out[(i + 1) % out.length]!;
      if (g.kind !== "line" || h.kind !== "line") continue;
      const u = [g.b[0] - g.a[0], g.b[1] - g.a[1]] as const, v = [h.b[0] - h.a[0], h.b[1] - h.a[1]] as const;
      if (u[0] * v[0] + u[1] * v[1] >= 0 || Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-9 * Math.hypot(...u) * Math.hypot(...v)) continue;
      // g runs out and h straight back over it: one line from where g starts to where h ends.
      // The last and the first: start the run at the last, so the two sit side by side.
      const k = i === out.length - 1 ? 0 : i;
      if (k !== i) out = [g, ...out.slice(0, -1)];
      const one: Seg = { kind: "line", a: g.a, b: h.b };
      out.splice(k, 2, ...(long(one) ? [one] : []));
      again = true;
      break;
    }
  }
  return out;
}

export interface Web {
  web: number; between: string;
  /** Where the thinnest steel is (QA R-09): from the plate's lower left corner as drawn, across then up. */
  at?: P2;
  /** What to do about it, in plain words, starting lower case. */
  fix?: string;
  /** A point of the edge too sharp to cut (QA R-02): its angle in degrees; the steel narrows to nothing at its tip. */
  point?: number;
  /** The cutout named in between lies wholly off the plate, outside its edge (QA R-03); at is its middle. */
  off?: boolean;
}

type Arc = Extract<Entity, { kind: "arc" }>;
type Circle = Extract<Entity, { kind: "circle" }>;
const gap = (p: P2, q: P2) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const onArc = (e: Arc, a: number) => norm(a - e.a0) <= norm(e.a1 - e.a0) + 1e-9;
const atAngle = (e: Arc | Circle, a: number): P2 => [e.c[0] + e.r * Math.cos(a * Math.PI / 180), e.c[1] + e.r * Math.sin(a * Math.PI / 180)];
/** A line's or an arc's two ends, as stored (an arc counter-clockwise, a0 to a1). */
const endsOf = (e: Entity): P2[] => e.kind === "line" ? [e.a, e.b] : e.kind === "arc" ? [atAngle(e, e.a0), atAngle(e, e.a1)] : [];

/** The point of an entity's curve nearest p. */
function nearest(p: P2, e: Entity): P2 {
  if (e.kind === "line") {
    const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1];
    const k = Math.max(0, Math.min(1, ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-30)));
    return [e.a[0] + k * dx, e.a[1] + k * dy];
  }
  const a = gap(p, e.c) < 1e-12 ? (e.kind === "arc" ? e.a0 : 0) : deg(p[0] - e.c[0], p[1] - e.c[1]);
  if (e.kind === "circle" || onArc(e, a)) return atAngle(e, a);
  const [s, t] = endsOf(e) as [P2, P2];
  return gap(p, s) <= gap(p, t) ? s : t;
}

/** Where two lines or arcs cross or touch, if they do. */
function meeting(e: Entity, f: Entity): P2 | null {
  if (e.kind === "circle" || f.kind === "circle") return null;
  if (e.kind === "line" && f.kind === "line") {
    const r: P2 = [e.b[0] - e.a[0], e.b[1] - e.a[1]], q: P2 = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
    const den = r[0] * q[1] - r[1] * q[0];
    if (Math.abs(den) < 1e-15) return null; // parallel: an end of one is then nearest the other
    const w: P2 = [f.a[0] - e.a[0], f.a[1] - e.a[1]];
    const t = (w[0] * q[1] - w[1] * q[0]) / den, u = (w[0] * r[1] - w[1] * r[0]) / den;
    return t >= -1e-12 && t <= 1 + 1e-12 && u >= -1e-12 && u <= 1 + 1e-12 ? [e.a[0] + t * r[0], e.a[1] + t * r[1]] : null;
  }
  if (e.kind === "arc" && f.kind === "line") return meeting(f, e);
  if (e.kind === "line" && f.kind === "arc") {
    const d: P2 = [e.b[0] - e.a[0], e.b[1] - e.a[1]], m: P2 = [e.a[0] - f.c[0], e.a[1] - f.c[1]];
    const A = d[0] * d[0] + d[1] * d[1], B = 2 * (m[0] * d[0] + m[1] * d[1]), C = m[0] * m[0] + m[1] * m[1] - f.r * f.r;
    const disc = B * B - 4 * A * C;
    if (disc < 0 || A < 1e-30) return null;
    for (const t of [(-B - Math.sqrt(disc)) / (2 * A), (-B + Math.sqrt(disc)) / (2 * A)]) {
      const p: P2 = [e.a[0] + t * d[0], e.a[1] + t * d[1]];
      if (t >= -1e-12 && t <= 1 + 1e-12 && onArc(f, deg(p[0] - f.c[0], p[1] - f.c[1]))) return p;
    }
    return null;
  }
  const g = e as Arc, h = f as Arc;
  const D = gap(g.c, h.c);
  if (D < 1e-12 || D > g.r + h.r || D < Math.abs(g.r - h.r)) return null;
  const a = (g.r * g.r - h.r * h.r + D * D) / (2 * D), k = Math.sqrt(Math.max(0, g.r * g.r - a * a));
  const ux = (h.c[0] - g.c[0]) / D, uy = (h.c[1] - g.c[1]) / D, mx = g.c[0] + a * ux, my = g.c[1] + a * uy;
  for (const p of [[mx - k * uy, my + k * ux], [mx + k * uy, my - k * ux]] as P2[]) {
    if (onArc(g, deg(p[0] - g.c[0], p[1] - g.c[1])) && onArc(h, deg(p[0] - h.c[0], p[1] - h.c[1]))) return p;
  }
  return null;
}

/**
 * The least distance between two lines or arcs, and where: at an end of one, or where both are square to the line
 * between them (which for an arc runs through its centre), unless they cross.
 */
function nearPair(e: Entity, f: Entity): { d: number; p: P2; q: P2 } {
  const x = meeting(e, f);
  if (x) return { d: 0, p: x, q: x };
  // Points of one that may be nearest the other: its ends, and where it is square to the other.
  const square = (g: Entity, o: Entity): P2[] => {
    if (g.kind === "line") return o.kind === "line" ? [] : [nearest(o.c, g)];
    if (g.kind === "circle") return [];
    const to = o.kind === "line" ? nearest(g.c, { kind: "line", a: [o.a[0] - (o.b[0] - o.a[0]) * 1e6, o.a[1] - (o.b[1] - o.a[1]) * 1e6], b: [o.b[0] + (o.b[0] - o.a[0]) * 1e6, o.b[1] + (o.b[1] - o.a[1]) * 1e6] }) : o.c;
    if (gap(to, g.c) < 1e-12) return [];
    const a = deg(to[0] - g.c[0], to[1] - g.c[1]);
    return [a, a + 180].filter((t) => onArc(g, norm(t))).map((t) => atAngle(g, t));
  };
  let best = { d: Infinity, p: [0, 0] as P2, q: [0, 0] as P2 };
  for (const p of [...endsOf(e), ...square(e, f)]) { const q = nearest(p, f), d = gap(p, q); if (d < best.d) best = { d, p, q }; }
  for (const q of [...endsOf(f), ...square(f, e)]) { const p = nearest(q, e), d = gap(p, q); if (d < best.d) best = { d, p, q }; }
  return best;
}

/** Which way round the loop each of its entities runs: 1 as stored, -1 against; and +1 for a counter-clockwise loop. */
function runOf(es: Entity[]): { way: number[]; turn: number } {
  const n = es.length;
  const way = es.map((e, i) => {
    const [s, t] = endsOf(e) as [P2, P2], next = endsOf(es[(i + 1) % n]!);
    return Math.min(...next.map((p) => gap(t, p))) <= Math.min(...next.map((p) => gap(s, p))) ? 1 : -1;
  });
  // Twice the signed area, from points along each entity in the way it runs.
  const pts: P2[] = es.flatMap((e, i) => {
    if (e.kind === "line") return [way[i]! > 0 ? e.a : e.b];
    if (e.kind === "circle") return [];
    const span = norm(e.a1 - e.a0);
    return Array.from({ length: 8 }, (_, k) => atAngle(e, way[i]! > 0 ? e.a0 + span * k / 8 : e.a1 - span * k / 8));
  });
  const area = pts.reduce((m, p, i) => { const q = pts[(i + 1) % pts.length]!; return m + p[0] * q[1] - q[0] * p[1]; }, 0);
  return { way, turn: area >= 0 ? 1 : -1 };
}

/** The unit normal into the steel at a point of the edge: to the left of the way a counter-clockwise edge runs. */
function intoSteel(e: Entity, way: number, turn: number, p: P2): P2 {
  let t: P2;
  if (e.kind === "line") { const L = gap(e.a, e.b); t = [(e.b[0] - e.a[0]) / L, (e.b[1] - e.a[1]) / L]; }
  else { const L = gap(p, e.c); t = [-(p[1] - e.c[1]) / L, (p[0] - e.c[0]) / L]; }
  const k = way * turn;
  return [-t[1] * k, t[0] * k];
}

/**
 * The sharpest point of an edge that is not a web: 20 degrees, a needle (Claude's call, 12 Dec 2026; Kyle has not set the
 * sharpest point the laser cuts, so it is his and Dave's to change). A sharper point is judged as the same point rounded
 * by a hair, whose sides read as a web narrowing to nothing (QA R-02). The shop's ordinary gussets (45, 30-60 and 60
 * degree triangles) are blunter and cut as drawn; the first limit, 60 degrees, refused them all.
 */
export const SHARPEST_POINT = 20;
/**
 * How square two stretches of edge must face each other, across the steel, to make a web: each within half the sharpest
 * point of the line between them. Tied to SHARPEST_POINT so a point is never let through sharp and refused rounded.
 */
const FACING = Math.cos((SHARPEST_POINT / 2) * Math.PI / 180);

type Box = readonly [number, number, number, number];
/** An entity's box: x0, y0, x1, y1 (an arc's takes each quarter point it passes). */
function boxOf(e: Entity): Box {
  const ps = e.kind === "line" ? [e.a, e.b] : e.kind === "circle" ? [[e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]] as P2[]
    : [...endsOf(e), ...[0, 90, 180, 270].filter((a) => onArc(e, a)).map((a) => atAngle(e, a))];
  return [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))];
}
const joinBoxes = (bs: Box[]): Box => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
/** How far apart two boxes are: no two points of what they hold are nearer. */
const boxGap = (p: Box, q: Box) => Math.hypot(Math.max(0, q[0] - p[2], p[0] - q[2]), Math.max(0, q[1] - p[3], p[1] - q[3]));
const mid = (p: P2, q: P2): P2 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
/** A point partway along a line or an arc. */
const midOf = (e: Entity): P2 => e.kind === "line" ? mid(e.a, e.b) : e.kind === "arc" ? atAngle(e, e.a0 + norm(e.a1 - e.a0) / 2) : e.c;

/** Whether p lies inside a closed loop of lines and arcs run the ways given: how many times the loop goes round it. */
function inside(p: P2, es: Entity[], way: number[]): boolean {
  let turns = 0;
  es.forEach((e, i) => {
    if (e.kind === "circle") return;
    const [a, b] = endsOf(e) as [P2, P2];
    const ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    let t = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    // Inside the arc's circle and on the arc's side of its chord, the arc goes round p where its chord does not.
    if (e.kind === "arc" && gap(p, e.c) < e.r) {
      const side = (q: P2) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
      if (gap(a, b) < 1e-12 || side(p) * side(midOf(e)) > 0) t += 2 * Math.PI;
    }
    turns += way[i]! * t;
  });
  return Math.abs(turns) > Math.PI;
}

/** Which way a line or an arc runs at its start or its end, the way the loop runs it. */
function heading(e: Entity, way: number, atEnd: boolean): P2 {
  if (e.kind === "line") { const L = gap(e.a, e.b); return [way * (e.b[0] - e.a[0]) / L, way * (e.b[1] - e.a[1]) / L]; }
  const a = (e.kind === "arc" ? (atEnd === way > 0 ? e.a1 : e.a0) : 0) * Math.PI / 180;
  return [-way * Math.sin(a), way * Math.cos(a)];
}

/**
 * The thinnest web of steel in the part: round each hole, to the outline (corners and notches included) and to every
 * other cutout; round each slot, to the outline and to every other slot (QA NEW-02); across the part between two
 * stretches of its own edge that are not next to each other and face each other across the steel: a finger left between
 * two notches, a neck between facing notches, a narrow tooth (QA NEW-02), a round part's two halves (QA R-10); and at a
 * point of the edge sharper than SHARPEST_POINT, where the steel narrows to nothing (QA R-02). The edges either side of
 * a corner, however small its rounding or chamfer, meet at an angle and are not a web unless they face each other. A
 * part narrower than the web across is refused whatever its shape (QA R-10), and a cutout wholly off the part, outside
 * its edge, is named (QA R-03). Pairs further apart than the thinnest web found so far are not measured, so a plate
 * with a thousand slots is as quick as one with a few (QA R-01). Starting limit 0.0625" from Gorilla Tables until Kyle
 * gives his per gauge (HANDOFF 4.5d).
 */
export function thinnestWeb(pr: Profile): Web {
  const E = pr.entities;
  const box = E.map(boxOf);
  let best: Web = { web: Infinity, between: "no holes" };
  const take = (web: number, between: string, at: P2, fix: string, point?: number) => {
    if (web < best.web) best = { web, between, at, fix, ...(point !== undefined ? { point } : {}) };
  };
  const done = (w: Web): Web => (w.at ? { ...w, at: onPlate(pr, w.at) } : w);
  const holes = pr.loops.filter((l) => E[l.from]!.kind === "circle");
  const runs = pr.loops.filter((l) => E[l.from]!.kind !== "circle");
  const edge = runs.find((l) => l.what === "the edge");
  const cuts = runs.filter((l) => l !== edge);
  const loopBox = new Map(pr.loops.map((l) => [l, joinBoxes(box.slice(l.from, l.to))]));
  const num = (l: Loop) => l.what.replace(/^\D+/, "");
  const es = edge ? E.slice(edge.from, edge.to) : [];
  const { way, turn } = es.length ? runOf(es) : { way: [], turn: 1 };

  // A cutout wholly off the part: the laser would cut it in the air, and the weight would take off steel that is not there.
  if (edge) {
    for (const l of [...holes, ...cuts]) {
      if (inside(midOf(E[l.from]!), es, way)) continue;
      const b = loopBox.get(l)!;
      return done({ web: 0, between: l.what, at: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], fix: "move it onto the plate.", off: true });
    }
  }
  const apart = "move them apart or make one smaller.";
  const inFrom = (what: string) => `move ${what} in from the edge or make it smaller.`;
  holes.forEach((hl, i) => {
    const o = E[hl.from] as Circle;
    for (const l of runs) {
      if (boxGap(box[hl.from]!, loopBox.get(l)!) > best.web) continue;
      for (let k = l.from; k < l.to; k++) {
        if (boxGap(box[hl.from]!, box[k]!) > best.web) continue;
        const q = nearest(o.c, E[k]!), d = gap(o.c, q);
        const p: P2 = d > 1e-12 ? [o.c[0] + (q[0] - o.c[0]) * o.r / d, o.c[1] + (q[1] - o.c[1]) * o.r / d] : q;
        take(d - o.r, `${hl.what} and ${l.what}`, mid(p, q), l === edge ? inFrom(hl.what) : apart);
      }
    }
    holes.forEach((ql, j) => {
      if (j <= i) return;
      const q = E[ql.from] as Circle, d = gap(o.c, q.c);
      if (d - o.r - q.r >= best.web) return;
      const u: P2 = d > 1e-12 ? [(q.c[0] - o.c[0]) / d, (q.c[1] - o.c[1]) / d] : [1, 0];
      take(d - o.r - q.r, `holes ${num(hl)} and ${num(ql)}`, mid([o.c[0] + u[0] * o.r, o.c[1] + u[1] * o.r], [q.c[0] - u[0] * q.r, q.c[1] - u[1] * q.r]), apart);
    });
  });
  /** The nearest two pieces of two runs, each pair of pieces measured only if their boxes are nearer than the best so far. */
  const nearRuns = (A: Loop, B: Loop) => {
    let m = { d: Infinity, p: [0, 0] as P2, q: [0, 0] as P2 };
    for (let i = A.from; i < A.to; i++) for (let j = B.from; j < B.to; j++) {
      if (boxGap(box[i]!, box[j]!) > Math.min(best.web, m.d)) continue;
      const x = nearPair(E[i]!, E[j]!);
      if (x.d < m.d) m = x;
    }
    return m;
  };
  // A slot to the edge, then to every other slot: in order across, so the search stops at slots further off than the best.
  if (edge) for (const A of cuts) { const m = nearRuns(A, edge); take(m.d, `${A.what} and the edge`, mid(m.p, m.q), inFrom(A.what)); }
  const across = [...cuts].sort((a, b) => loopBox.get(a)![0] - loopBox.get(b)![0]);
  for (let a = 0; a < across.length; a++) {
    const A = across[a]!, ba = loopBox.get(A)!;
    for (let b = a + 1; b < across.length; b++) {
      const B = across[b]!, bb = loopBox.get(B)!;
      if (bb[0] - ba[2] > best.web) break;
      if (boxGap(ba, bb) > best.web) continue;
      const m = nearRuns(A, B);
      const [x, y] = Number(num(A)) < Number(num(B)) ? [A, B] : [B, A];
      take(m.d, `slots ${num(x)} and ${num(y)}`, mid(m.p, m.q), apart);
    }
  }
  // The edge against itself.
  const there = 'leave at least 1/16" of steel there.';
  const n = es.length;
  if (n >= 4) {
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const e = es[i]!, f = es[j]!;
      // Two arcs about one centre, on opposite sides of it: the steel across is both radii (a disc, a round tab).
      if (e.kind === "arc" && f.kind === "arc" && gap(e.c, f.c) < 1e-9) {
        const a = [norm(f.a0 + 180), norm(f.a1 + 180)].find((t) => onArc(e, t)) ?? [e.a0, e.a1].find((t) => onArc(f, norm(t + 180)));
        if (a !== undefined) {
          const p = atAngle(e, a), q = atAngle(f, a + 180), d = e.r + f.r, u: P2 = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
          const ni = intoSteel(e, way[i]!, turn, p), nj = intoSteel(f, way[j]!, turn, q);
          if (ni[0] * u[0] + ni[1] * u[1] > FACING && -(nj[0] * u[0] + nj[1] * u[1]) > FACING) take(d, "two parts of its edge", mid(p, q), there);
        }
      }
      if (boxGap(box[edge!.from + i]!, box[edge!.from + j]!) > best.web) continue;
      const m = nearPair(e, f);
      if (m.d >= best.web) continue;
      if (m.d < 1e-9) { take(0, "two parts of its edge", m.p, there); continue; }
      const u: P2 = [(m.q[0] - m.p[0]) / m.d, (m.q[1] - m.p[1]) / m.d];
      const ni = intoSteel(e, way[i]!, turn, m.p), nj = intoSteel(f, way[j]!, turn, m.q);
      if (ni[0] * u[0] + ni[1] * u[1] > FACING && -(nj[0] * u[0] + nj[1] * u[1]) > FACING) take(m.d, "two parts of its edge", mid(m.p, m.q), there);
    }
  }
  // A point sharper than SHARPEST_POINT: the steel inside the corner between two pieces that meet.
  for (let k = 0; k < n && n >= 2; k++) {
    const e = es[k]!, f = es[(k + 1) % n]!;
    const t = heading(e, way[k]!, true), s = heading(f, way[(k + 1) % n]!, false);
    const steel = 180 - turn * Math.atan2(t[0] * s[1] - t[1] * s[0], t[0] * s[0] + t[1] * s[1]) * 180 / Math.PI;
    if (steel < SHARPEST_POINT - 1e-7) {
      const [a, b] = endsOf(e) as [P2, P2];
      take(0, "a point of its edge", way[k]! > 0 ? b : a, `round it (a 1/16" radius is enough) or make it blunter than ${SHARPEST_POINT} degrees.`, Math.round(steel));
    }
  }
  // A part narrower than a web across, whatever its shape.
  if (edge && pr.short < best.web) take(pr.short, "two parts of its edge", [0, 0], there);
  return done(best);
}

export const MIN_WEB = 0.0625;

const f = (v: number) => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6);

/** R12 DXF text, inches, every entity on layer 0. */
export function dxfText(pr: Profile, comment: string): string {
  const xs = pr.entities.flatMap((e) => e.kind === "line" ? [e.a[0], e.b[0]] : [e.c[0] - e.r, e.c[0] + e.r]);
  const ys = pr.entities.flatMap((e) => e.kind === "line" ? [e.a[1], e.b[1]] : [e.c[1] - e.r, e.c[1] + e.r]);
  const o = ["999", (pr.note ? `${comment} ${pr.note}` : comment).replace(/[\u0000-\u001f\u007f]+/g, " "), "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "1",
    "9", "$EXTMIN", "10", f(Math.min(...xs)), "20", f(Math.min(...ys)), "30", f(0),
    "9", "$EXTMAX", "10", f(Math.max(...xs)), "20", f(Math.max(...ys)), "30", f(0),
    "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  for (const e of pr.entities) {
    if (e.kind === "line") o.push("0", "LINE", "8", "0", "10", f(e.a[0]), "20", f(e.a[1]), "30", f(0), "11", f(e.b[0]), "21", f(e.b[1]), "31", f(0));
    else if (e.kind === "arc") o.push("0", "ARC", "8", "0", "10", f(e.c[0]), "20", f(e.c[1]), "30", f(0), "40", f(e.r), "50", f(e.a0), "51", f(e.a1));
    else o.push("0", "CIRCLE", "8", "0", "10", f(e.c[0]), "20", f(e.c[1]), "30", f(0), "40", f(e.r));
  }
  // Bend lines are layer BEND, apart from the cut on layer 0, so the laser never cuts them (F4). TEXT sits at each line's middle.
  for (const m of pr.marks ?? []) {
    o.push("0", "LINE", "8", "BEND", "10", f(m.a[0]), "20", f(m.a[1]), "30", f(0), "11", f(m.b[0]), "21", f(m.b[1]), "31", f(0));
    o.push("0", "TEXT", "8", "BEND", "10", f((m.a[0] + m.b[0]) / 2), "20", f((m.a[1] + m.b[1]) / 2 + 0.1), "30", f(0), "40", f(0.15), "1", m.label.replace(/[\u0000-\u001f\u007f]+/g, " ")); // CAD: bend line label height and lift on the drawing, not a shop number
  }
  o.push("0", "ENDSEC", "0", "EOF");
  return o.join("\r\n") + "\r\n";
}
