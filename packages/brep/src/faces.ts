// Step 2.9g: every face, edge and corner of a finished part, each with its place, its direction and a name that lasts.
//
// What a name rests on. The modeller keeps no history, so a face of a solid is found again among the surfaces its steps make:
// the step's own name and what of its sketch pushed the face out ("Block > l2"), its two caps ("Block > near", the one that
// looks at whoever looks at the sketch, and "Block > far"), or what the step does ("Drill > o1", "Ease > round"). Where one
// such surface is left in pieces, each piece is told by what is beside it ("Block > near beside Block > l4"). An edge is
// named by its two faces and a corner by all it joins. Nothing rests on a size, a place or the order the modeller gives.
// What cannot be told that way is numbered and marked loose: it is there to pick, but nothing may follow it by its name.
// A face that goes away takes its name with it. The last item of a sketch deleted and another drawn gets the same id again
// (core nextId), and so the same name; a plate's holes, slots and typed corners are known by their number in its list.
//
// Only types come from the modeller, so plates and members (partFaces) can be read in a browser.
import { cross, onSketch, placement, profileOf, requireFoldedGeometry, stock, toWorld, type DrawnSketch, type DrawnStep, type LinearPart, type Placement, type SheetPart, type Vec3 } from "@gerarden-cad/core";
import { loopArea, pointInPolygon, segPoints, sweep, type P2, type Seg } from "@gerarden-cad/core/outlines";
import { pieces, sectionOf, type ModelEdge, type Solid } from "@gerarden-cad/geom";
import type { Copies, Feature, PlaneSpec, Profile, Region, Replay } from "./features.ts";

/** loose: numbered only because nothing tells it from others like it. A change can give its name to another, so never follow it. */
interface Named { name: string; loose?: true }
/** Flat: a place on it (one of its own edge) and the way it looks, out of the material. Round: the middle of its axis, the axis, the radius there, and whether the material is outside it. */
type Surface = { kind: "flat"; at: Vec3; normal: Vec3 } | { kind: "cylinder" | "cone" | "sphere" | "torus"; centre: Vec3; axis: Vec3; r: number; hollow: boolean } | { kind: "other" };
export type PartFace = Named & Surface;
/** A straight or round edge, as the snapping reads it (geom ModelEdge). faces: the two it lies between, by name. */
export type PartEdge = Named & ModelEdge & { faces: [string, string] };
/** An edge that is neither straight nor round (a round hole in a round bar): only its ends are told. */
export type PartCurve = Named & { a: Vec3; b: Vec3; faces: [string, string] };
export type PartCorner = Named & { at: Vec3; faces: string[] };
export interface Skin { faces: PartFace[]; edges: PartEdge[]; curves: PartCurve[]; corners: PartCorner[] }

const SAME = 1e-5; // CAD: inches, the same place or the same surface; far over rounding, far under anything made
const LOOSE = 1e-3; // CAD: inches, how loose the modeller's edges are where round faces cross
const TURN = 2 * Math.PI;
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const by = (a: Vec3, k: number): Vec3 => add([0, 0, 0], a, k);
const unit = (a: Vec3): Vec3 => by(a, 1 / Math.hypot(...a));
const gap = (a: Vec3, b: Vec3) => Math.hypot(...add(a, b, -1));
/** v turned about a direction one inch long, anticlockwise seen from where it points. */
const turned = (v: Vec3, axis: Vec3, t: number): Vec3 => add(add(by(v, Math.cos(t)), cross(axis, v), Math.sin(t)), axis, dot(axis, v) * (1 - Math.cos(t)));

// ---- naming, the same for every kind of part

/** order: which was made first. sure: false when nothing says what made it. */
interface RawFace { label: string; order: number; sure: boolean; surface: Surface }
interface RawEdge { a: Vec3; b: Vec3; round?: ModelEdge["round"]; curve?: true; sides: [number, number] }

/** Numbers places, one number to all within SAME of each other. */
function places(): (p: Vec3) => number {
  const cells = new Map<string, { p: Vec3; id: number }[]>(), wide = 1e-3; // CAD: inches, a cell far wider than SAME
  let next = 0;
  return (p) => {
    const [xs, ys, zs] = p.map((v) => [...new Set([Math.floor((v - SAME) / wide), Math.floor((v + SAME) / wide)])]);
    const keys = xs!.flatMap((x) => ys!.flatMap((y) => zs!.map((z) => `${x} ${y} ${z}`)));
    for (const k of keys) for (const seen of cells.get(k) ?? []) if (gap(seen.p, p) <= SAME) return seen.id;
    const id = next++, home = p.map((v) => Math.floor(v / wide)).join(" "), list = cells.get(home);
    if (list) list.push({ p, id }); else cells.set(home, [{ p, id }]);
    return id;
  };
}

/** Joins things into sets: the lowest number in a thing's set stands for it. */
function sets(n: number) {
  const up = Array.from({ length: n }, (_, i) => i);
  const top = (i: number): number => { while (up[i] !== i) i = up[i]!; return i; };
  return { top, join: (i: number, j: number) => { const [a, b] = [top(i), top(j)]; up[Math.max(a, b)] = Math.min(a, b); } };
}

const sameSurface = (a: Surface, b: Surface): boolean => {
  if (a.kind === "flat" && b.kind === "flat") return dot(a.normal, b.normal) > 1 - 1e-9 && Math.abs(dot(a.normal, add(a.at, b.at, -1))) <= SAME; // CAD: level but for rounding
  // Two round faces that meet along an edge and turn about one line, the same way in and as wide, are one: only a cylinder's halves come so.
  return a.kind === "cylinder" && b.kind === "cylinder" && a.hollow === b.hollow && Math.abs(a.r - b.r) <= SAME && Math.hypot(...cross(a.axis, add(a.centre, b.centre, -1))) <= SAME;
};

/** Names for things some of which share one: a shared one is told apart by what is beside it, the first made that no other of them has, else the first pair, else a number. */
function tellApart(list: { base: string; sure: boolean; beside: string[]; at: Vec3 }[]): Named[] {
  const groups = new Map<string, number[]>();
  list.forEach((x, i) => groups.set(x.base, [...(groups.get(x.base) ?? []), i]));
  const out: Named[] = list.map((x) => ({ name: x.base }));
  for (const [base, group] of groups) {
    const only = (words: string[], i: number) => group.every((j) => j === i || !words.every((w) => list[j]!.beside.includes(w)));
    const unsure = !list[group[0]!]!.sure, untold: number[] = [];
    if (group.length === 1 && !unsure) continue;
    for (const i of group) {
      const { beside } = list[i]!, one = beside.find((w) => only([w], i));
      const two = one === undefined ? beside.flatMap((w, k) => beside.slice(k + 1).map((v) => [w, v])).find((pair) => only(pair, i)) : [one];
      if (unsure || !two) untold.push(i); else out[i] = { name: `${base} beside ${two.join(" and ")}` };
    }
    untold.sort((i, j) => { const d = add(list[i]!.at, list[j]!.at, -1).find((v) => Math.abs(v) > SAME); return d ?? 0; });
    untold.forEach((i, k) => { out[i] = { name: `${base} #${k + 1}`, loose: true }; });
  }
  return out;
}

/** From faces and edges as they come, in any pieces, to whole ones with names. */
function named(raw: RawFace[], rawEdges: RawEdge[]): Skin {
  // One face to a surface: the modeller and an outline both leave some in halves.
  const whole = sets(raw.length), place = places();
  for (const { sides: [i, j] } of rawEdges) if (sameSurface(raw[i]!.surface, raw[j]!.surface)) whole.join(i, j);
  const first = new Map<number, RawFace>();
  raw.forEach((f, i) => { const t = whole.top(i), was = first.get(t); if (!was || f.order < was.order) first.set(t, { ...f, surface: was?.surface ?? f.surface }); });
  let edges = rawEdges.map((e): RawEdge & { from: number; to: number } => ({ ...e, sides: e.sides.map(whole.top).sort((i, j) => first.get(i)!.order - first.get(j)!.order || i - j) as [number, number], from: place(e.a), to: place(e.b) }))
    .filter((e) => e.sides[0] !== e.sides[1]);
  // One edge to a line or a circle: where only two pieces between the same two faces meet, there is no corner.
  const at = new Map<number, typeof edges>();
  for (const e of edges) for (const p of new Set([e.from, e.to])) at.set(p, [...(at.get(p) ?? []), e]);
  for (const [p, [e, f, more]] of at) {
    if (!e || !f || more || e.curve || f.curve || !e.round !== !f.round || e.sides.join() !== f.sides.join()) continue;
    const back = (x: typeof e) => ({ ...x, a: x.b, b: x.a, from: x.to, to: x.from, ...(x.round ? { round: { centre: x.round.centre, axis: by(x.round.axis, -1) } } : {}) });
    // Head to tail through p. Round ones both run anticlockwise about one axis, so the second is turned to the first's.
    const g = f.round && dot(e.round!.axis, f.round.axis) < 0 ? back(f) : f, [h, t] = e.to === p && g.from === p ? [e, g] : g.to === p && e.from === p ? [g, e] : e.to === p ? [e, back(g)] : [back(e), g];
    const one = { ...h, b: t.b, to: t.to };
    edges = edges.filter((x) => x !== e && x !== f).concat(one);
    for (const q of new Set([e.from, e.to, f.from, f.to])) at.set(q, at.get(q)!.filter((x) => x !== e && x !== f).concat(q === one.from || q === one.to ? one : []));
  }

  const ids = [...first.keys()].sort((i, j) => first.get(i)!.order - first.get(j)!.order || i - j);
  const beside = new Map(ids.map((i) => [i, new Set<number>()])), edgeAt = new Map<number, Vec3>();
  for (const { sides: [i, j], a } of edges) { beside.get(i)!.add(j); beside.get(j)!.add(i); for (const k of [i, j]) if (!edgeAt.has(k)) edgeAt.set(k, a); }
  const inOrder = (list: Iterable<number>) => [...new Set(list)].sort((i, j) => ids.indexOf(i) - ids.indexOf(j));
  const spot = (i: number): Vec3 => { const { surface: s } = first.get(i)!; return edgeAt.get(i) ?? ("centre" in s ? s.centre : [0, 0, 0]); };
  const told = tellApart(ids.map((i) => { const f = first.get(i)!; return { base: f.label, sure: f.sure, beside: inOrder(beside.get(i)!).map((j) => first.get(j)!.label), at: spot(i) }; }));
  const called = new Map(ids.map((i, k) => [i, told[k]!]));
  const faces = ids.map((i): PartFace => { const { surface: s } = first.get(i)!; return { ...called.get(i)!, ...(s.kind === "flat" ? { ...s, at: spot(i) } : s) }; });

  /** An edge or a corner is no surer than the faces it is named by. */
  const join = (list: number[]) => ({ base: list.map((i) => called.get(i)!.name).join(" + "), loose: list.some((i) => called.get(i)!.loose) });
  const named_ = (list: { sides: number[]; beside: number[]; at: Vec3 }[]): Named[] => {
    const bases = list.map((x) => join(x.sides));
    return tellApart(list.map((x, k) => ({ base: bases[k]!.base, sure: true, beside: x.beside.map((i) => called.get(i)!.name), at: x.at })))
      .map((n, k) => (bases[k]!.loose || list[k]!.beside.some((i) => n.name.includes(" beside ") && called.get(i)!.loose) ? { ...n, loose: true } : n));
  };
  const round = (e: (typeof edges)[number]) => e.round && e.from === e.to; // a whole circle ends nowhere
  const meet = new Map<number, { at: Vec3; faces: number[] }>();
  for (const e of edges) if (!round(e)) for (const [p, v] of [[e.from, e.a], [e.to, e.b]] as const) meet.set(p, { at: v, faces: inOrder([...(meet.get(p)?.faces ?? []), ...e.sides]) });
  const names = named_(edges.map((e) => ({ sides: e.sides, at: e.a, beside: inOrder([e.from, e.to].flatMap((p) => meet.get(p)?.faces ?? [])).filter((i) => !e.sides.includes(i)) })));
  const list = edges.map(({ a, b, round: r, curve, sides }, k) => ({ curve, e: { ...names[k]!, a, b, ...(r ? { round: r } : {}), faces: sides.map((i) => called.get(i)!.name) as [string, string] } }));
  const corners = [...meet.values()], cornerNames = named_(corners.map((c) => ({ sides: c.faces, beside: [], at: c.at })));
  return {
    faces, edges: list.filter((x) => !x.curve).map((x) => x.e), curves: list.filter((x) => x.curve).map((x) => x.e),
    corners: corners.map((c, k) => ({ ...cornerNames[k]!, at: c.at, faces: c.faces.map((i) => called.get(i)!.name) })),
  };
}

// ---- outlines: lines and arcs with a word for each

interface Side { seg: Seg; id: string }
const line = (a: P2, b: P2): Seg => ({ kind: "line", a, b });
/** A circle as two halves, which named() makes one again. */
const circle = (x: number, y: number, r: number, id: string): Side[] => [[1, -1], [-1, 1]].map(([s, e]) => ({ id, seg: { kind: "arc", a: [x + s! * r, y], b: [x + e! * r, y], c: [x, y], ccw: true } }));
/** A box, anticlockwise from its lower left, its corners rounded by r. Rounds that take a whole side make it one end, named as that side. */
function box(x0: number, y0: number, x1: number, y1: number, r = 0): Side[] {
  const w = x1 - x0, h = y1 - y0, noLine = [w, h, w, h].map((long) => long - 2 * r <= 1e-9); // CAD: nothing left between the rounds
  const at: P2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], way: P2[] = [[1, 0], [0, 1], [-1, 0], [0, -1]], words = ["bottom", "right", "top", "left"];
  const on = (p: P2, t: P2, k: number): P2 => [p[0] + k * t[0], p[1] + k * t[1]];
  return words.flatMap((id, i) => {
    const j = (i + 1) % 4, end = at[j]!, t = way[i]!, u = way[j]!, a = on(end, t, -r); // CAD: four sides
    return [...(noLine[i] ? [] : [{ id, seg: line(on(at[i]!, t, r), a) }]),
      ...(r > 0 ? [{ id: noLine[i] ? id : noLine[j] ? words[j]! : "round", seg: { kind: "arc" as const, a, b: on(end, u, r), c: on(a, u, r), ccw: true } }] : [])];
  });
}
/** Lines are numbered round the loop. An arc is a "round", known by the sides it joins, so rounding one corner renumbers nothing. */
const loopSides = (loop: readonly Seg[]): Side[] => { let n = 0; return loop.map((seg) => ({ seg, id: seg.kind === "line" ? `side ${++n}` : "round" })); };
/** Run so that the material is on its left. */
function facing(loop: Side[], hole: boolean): Side[] {
  if (loopArea(loop.map((s) => s.seg)) > 0 !== hole) return loop;
  return [...loop].reverse().map(({ seg: s, id }) => ({ id, seg: s.kind === "line" ? line(s.b, s.a) : { ...s, a: s.b, b: s.a, ccw: !s.ccw } }));
}
const off2 = (s: Seg, q: P2): number => {
  if (s.kind === "arc") return (Math.hypot(q[0] - s.c[0], q[1] - s.c[1]) - Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1])) * (s.ccw ? 1 : -1);
  const [x, y] = out2(s, q);
  return (q[0] - s.a[0]) * x + (q[1] - s.a[1]) * y;
};
/** Out of the material at a place on it: to the right of the way it runs. */
function out2(s: Seg, q: P2): P2 {
  const [x, y]: P2 = s.kind === "line" ? [s.b[1] - s.a[1], s.a[0] - s.b[0]] : s.ccw ? [q[0] - s.c[0], q[1] - s.c[1]] : [s.c[0] - q[0], s.c[1] - q[1]], l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}
/** How far a place is from the line or arc itself, its ends counted. */
function far2(s: Seg, q: P2): number {
  const to = (p: P2) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (s.kind === "line") {
    const x = s.b[0] - s.a[0], y = s.b[1] - s.a[1], t = Math.min(1, Math.max(0, ((q[0] - s.a[0]) * x + (q[1] - s.a[1]) * y) / (x * x + y * y)));
    return to([s.a[0] + t * x, s.a[1] + t * y]);
  }
  const from = s.ccw ? s.a : s.b, turn = ((Math.atan2(q[1] - s.c[1], q[0] - s.c[0]) - Math.atan2(from[1] - s.c[1], from[0] - s.c[0])) % TURN + TURN) % TURN;
  return turn <= Math.abs(sweep(s)) ? Math.abs(off2(s, q)) : Math.min(to(s.a), to(s.b));
}
function middle2(s: Seg): P2 {
  if (s.kind === "line") return [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
  const t = sweep(s) / 2, x = s.a[0] - s.c[0], y = s.a[1] - s.c[1];
  return [s.c[0] + x * Math.cos(t) - y * Math.sin(t), s.c[1] + x * Math.sin(t) + y * Math.cos(t)];
}
/** What a sketch calls the line, arc or circle that runs through a place in the room. Edges of an outline meet only at their ends, so it is the nearest to a side's middle. */
function itemAt(sk: DrawnSketch): (p: Vec3) => string {
  const at = (id: string): P2 => sk.points[id]!;
  const items = Object.entries(sk.items).filter(([, it]) => !it.construction).map(([id, it]) => ({ id, segs: "line" in it ? [line(at(it.line[0]), at(it.line[1]))]
    : "arc" in it ? [{ kind: "arc" as const, c: at(it.arc[0]), a: at(it.arc[1]), b: at(it.arc[2]), ccw: true }] : circle(...at(it.circle) as [number, number], it.d / 2, id).map((s) => s.seg) })); // CAD: a radius is half a diameter
  return (p) => { const q = onSketch(sk, p).at, far = (it: (typeof items)[number]) => Math.min(...it.segs.map((s) => far2(s, q))); return items.reduce((best, it) => (far(it) < far(best) ? it : best)).id; };
}

// ---- solids: the surfaces each step makes, and the modeller's faces found among them

/** One surface a step makes. off: how far out from it a place is; out: the way out of the steel there; on: whether the step made the surface there. */
interface Made { label: string; order: number; off(p: Vec3): number; out(p: Vec3): Vec3; on(p: Vec3): boolean }
type Bare = Omit<Made, "order">;

const loopOf = (p: Profile): Side[] => "rect" in p ? box(...p.rect) : "circle" in p ? circle(p.circle.x, p.circle.y, p.circle.r, "round")
  : "slot" in p ? box(p.slot.x - p.slot.w / 2, p.slot.y - p.slot.h / 2, p.slot.x + p.slot.w / 2, p.slot.y + p.slot.h / 2, p.slot.r) // CAD: half its size each way
    : loopSides("loop" in p ? p.loop : p.polygon.map((a, i) => line(a, p.polygon[(i + 1) % p.polygon.length]!)));
const loopsOf = (r: Region): Side[][] => [facing(loopOf(r.outer), false), ...(r.holes ?? []).map((h, i) => facing(loopOf(h).map((s) => ({ ...s, id: `hole ${i + 1} ${s.id}` })), true))];

/** An outline pushed or turned. flat: a place in the outline's own plane, and how far along the push or round the turn it is; lift: a direction there, back in the room. */
interface Path { flat(p: Vec3): [P2, number]; lift(v: P2, p: Vec3): Vec3; long: number }
function sidesOf(path: Path, loops: Side[][], word: (s: Side) => string): Bare[] {
  return loops.flat().map((s) => ({
    label: word(s), off: (p) => off2(s.seg, path.flat(p)[0]), out: (p) => path.lift(out2(s.seg, path.flat(p)[0]), p),
    on: (p) => { const [q, w] = path.flat(p); return far2(s.seg, q) <= LOOSE && w >= -LOOSE && w <= path.long + LOOSE; },
  }));
}
/** The flat end of a push or a turn. */
function cap(label: string, at: Vec3, normal: Vec3, path: Path, loops: Side[][]): Bare {
  const rings = loops.map((l) => l.flatMap((s) => segPoints(s.seg)));
  return { label, off: (p) => dot(normal, add(p, at, -1)), out: () => normal, on: (p) => {
    const [q] = path.flat(p);
    return loops.some((l) => l.some((s) => far2(s.seg, q) <= LOOSE)) || rings.every((r, i) => pointInPolygon(r, q[0], q[1]) === (i === 0));
  } };
}
/** The frame of a sketch plane, its directions one inch long and square. */
function frame(p: PlaneSpec): { o: Vec3; X: Vec3; Y: Vec3; N: Vec3 } {
  const N = unit(p.normal), X = unit(add(p.x, N, -dot(p.x, N)));
  return { o: p.origin, X, Y: cross(N, X), N };
}
function pushed(plane: PlaneSpec, long: number): Path {
  const { o, X, Y, N } = frame(plane);
  return { long, flat: (p) => { const d = add(p, o, -1); return [[dot(d, X), dot(d, Y)], dot(d, N)]; }, lift: (v) => add(by(X, v[0]), Y, v[1]) };
}

/** Turned about an axis from the way `start` points: the outline's own plane is how far along the axis, then how far out from it. */
function turning(at: Vec3, axis: Vec3, start: Vec3, long: number): Path {
  const side = cross(axis, start), out = (p: Vec3) => { const d = add(p, at, -1); return add(d, axis, -dot(d, axis)); };
  return {
    long, lift: (v, p) => { const r = out(p); return add(by(axis, v[0]), r, v[1] / (Math.hypot(...r) || 1)); },
    flat: (p) => { const r = out(p), t = Math.atan2(dot(r, side), dot(r, start)); return [[dot(add(p, at, -1), axis), Math.hypot(...r)], t < -LOOSE ? t + TURN : t]; },
  };
}

type Hole = { plane: PlaneSpec; x: number; y: number; d: number; depth: number | "through"; bore?: { d: number; depth: number }; sink?: { d: number; angle: number } };
const PAST = 1e5; // CAD: inches, farther than anything here may be
/** What a drill takes out, as the drill's own skin: it turns about a line that goes in along minus the plane's normal. */
function drilled(h: Hole, word: string): Bare[] {
  const { o, X, Y, N } = frame(h.plane), r = h.d / 2, deep = h.depth === "through" ? PAST : h.depth; // CAD: a radius is half a diameter
  const wide = (h.bore ?? h.sink)?.d, w = wide === undefined ? r : wide / 2, from = h.bore?.depth ?? (h.sink ? (w - r) / Math.tan(h.sink.angle * Math.PI / 360) : 0); // CAD: half the diameter, and half the angle in radians
  const sides: Side[] = [
    { id: word, seg: line([deep, r], [from, r]) },
    ...(h.depth === "through" ? [{ id: word, seg: line([0, r], [-PAST, r]) }] : [{ id: `${word} floor`, seg: line([deep, 0], [deep, r]) }]),
    ...(h.bore ? [{ id: `${word} shoulder`, seg: line([from, r], [from, w]) }, { id: `${word} counterbore`, seg: line([from, w], [0, w]) }] : []),
    ...(h.sink ? [{ id: `${word} countersink`, seg: line([from, r], [0, w]) }] : []),
  ];
  return sidesOf(turning(add(add(o, X, h.x), Y, h.y), by(N, -1), X, TURN), [sides], (s) => s.id);
}

/** The same surfaces moved: go and back move a place there and back, turn a direction. */
const movedTo = (m: Bare, more: string, back: (p: Vec3) => Vec3, turn: (v: Vec3) => Vec3): Bare =>
  ({ label: m.label + more, off: (p) => m.off(back(p)), out: (p) => turn(m.out(back(p))), on: (p) => m.on(back(p)) });
function copied(made: Bare[], c: Copies | undefined, mirror: { origin: Vec3; normal: Vec3 } | undefined): Bare[] {
  let all = made;
  if (c) all = Array.from({ length: "row" in c ? c.row.n : c.circle.n }, (_, i) => {
    if (i === 0) return made;
    if ("row" in c) return made.map((m) => movedTo(m, ` copy ${i + 1}`, (p) => add(p, c.row.step, -i), (v) => v));
    const { n, origin, axis, angle = 360 } = c.circle, u = unit(axis), t = angle / n * i * Math.PI / 180; // CAD: degrees
    return made.map((m) => movedTo(m, ` copy ${i + 1}`, (p) => add(origin, turned(add(p, origin, -1), u, -t)), (v) => turned(v, u, t)));
  }).flat();
  if (!mirror) return all;
  const n = unit(mirror.normal), flip = (v: Vec3) => add(v, n, -2 * dot(v, n)); // CAD: to the same distance on the other side
  return [...all, ...all.map((m) => movedTo(m, " mirror", (p) => add(mirror.origin, flip(add(p, mirror.origin, -1))), flip))];
}

/** The skin of what one step pushes, turns or drills, before it is joined or cut. id: what a sketch calls the line through a place. */
function madeBy(f: Feature, id: ((p: Vec3) => string) | undefined): Bare[] {
  if (f.op === "extrude") {
    const { o, X, Y, N } = frame(f.plane), loops = loopsOf(f.region), path = pushed(f.plane, f.depth);
    const word = (s: Side) => { const m = middle2(s.seg); return id ? id(add(add(o, X, m[0]), Y, m[1])) : s.id; };
    return copied([cap("near", add(o, N, f.depth), N, path, loops), cap("far", o, by(N, -1), path, loops), ...sidesOf(path, loops, word)], f.copies, f.mirror);
  }
  if (f.op === "revolve") {
    const { o, X, Y } = frame(f.plane), [dx, dy] = f.axis.dir, l = Math.hypot(dx, dy), D: P2 = [dx / l, dy / l], A = f.axis.origin;
    const room = (p: P2) => add(add(o, X, p[0]), Y, p[1]), flat = loopsOf(f.region);
    const out = (p: P2) => (p[1] - A[1]) * D[0] - (p[0] - A[0]) * D[1], way = flat[0]!.reduce((far, { seg }) => { const at = out(middle2(seg)); return Math.abs(at) > Math.abs(far) ? at : far; }, 0) < 0 ? -1 : 1;
    const put = (p: P2): P2 => [(p[0] - A[0]) * D[0] + (p[1] - A[1]) * D[1], way * out(p)];
    const loops = flat.map((loop, i) => facing(loop.map(({ seg: s, id: word }) => ({ id: id ? id(room(middle2(s))) : word, seg: s.kind === "line" ? line(put(s.a), put(s.b)) : { ...s, a: put(s.a), b: put(s.b), c: put(s.c), ccw: s.ccw === (way > 0) } })), i > 0));
    const axis = add(by(X, D[0]), Y, D[1]), start = by(add(by(X, -D[1]), Y, D[0]), way), at = room(A), t = (f.angle ?? 360) * Math.PI / 180, path = turning(at, axis, start, t); // CAD: degrees
    const ends = TURN - t > 1e-9 ? [cap("start", at, cross(start, axis), path, loops), cap("finish", at, turned(cross(axis, start), axis, t), path, loops)] : []; // CAD: a whole turn, but for rounding
    return copied([...ends, ...sidesOf(path, loops, (s) => s.id)], f.copies, f.mirror);
  }
  if (f.op === "hole") return copied(drilled(f, "hole"), f.copies, f.mirror);
  if (f.op !== "drill") return [];
  return f.circles.flatMap(({ id: word, ...c }) => {
    const hole = (more: string, at: { x: number; y: number }) => drilled({ plane: f.plane, depth: f.depth, d: c.d, ...at }, word).map((m) => ({ ...m, label: m.label + more }));
    return [...copied(hole("", c), f.copies, undefined), ...(f.mirror ? hole(" mirror", { ...c, [f.mirror.axis]: 2 * f.mirror.at - c[f.mirror.axis] }) : [])]; // CAD: as far on the other side
  });
}

/** A solid as the modeller left it (brep replay or replayDrawn), with what its Combines used up. */
export type BuiltSolid = Replay & { consumed?: { name: string; steps: Replay["steps"] }[] };
type Dress = { label: string; order: number; takes(s: Surface): boolean };

/** Every surface the steps make, first made first, and the steps that dress edges, whose faces have no outline of their own. */
function surfacesOf(part: BuiltSolid, drawn: readonly DrawnStep[]): { made: Made[]; dress: Dress[] } {
  const made: Made[] = [], dress: Dress[] = [], used = new Map((part.consumed ?? []).map((c) => [c.name, c.steps]));
  const sketchOf = (step: string) => { const s = drawn.find((d) => d.name === step); return s && "sketch" in s ? drawn.find((d): d is DrawnSketch => d.kind === "sketch" && d.name === s.sketch) : undefined; };
  let order = 0;
  const turnedIn = (m: Bare, cut: boolean): Bare => (cut ? { ...m, off: (p) => -m.off(p), out: (p) => by(m.out(p), -1) } : m);
  const walk = (steps: Replay["steps"], cut: boolean) => steps.forEach(({ feature: f, status }, i) => {
    if (status !== "ok") return;
    const step = "sourceName" in f ? String(f.sourceName) : `Step ${i + 1}`, own = made.length;
    if (f.op === "combine") return walk(used.get(f.tool) ?? [], cut !== (f.mode === "cut"));
    if (f.op === "fillet") dress.push({ label: `${step} > round`, order: order++, takes: (s) => s.kind !== "flat" && s.kind !== "other" && (s.kind !== "cylinder" || Math.abs(s.r - f.r) <= SAME) });
    else if (f.op === "chamfer") dress.push({ label: `${step} > bevel`, order: order++, takes: (s) => s.kind === "flat" || s.kind === "cone" });
    else if (f.op === "shell") {
      // The inside of a wall is its outside moved in by the thickness, looking the other way.
      for (const m of made.slice(0, own)) made.push({ label: `${step} > inside ${m.label}`, order: order++, off: (p) => -m.off(p) - f.thickness, out: (p) => by(m.out(p), -1), on: (p) => m.on(add(p, m.out(p), f.thickness)) });
    } else {
      const sk = f.op === "drill" ? undefined : sketchOf(step), takes = f.op === "hole" || f.op === "drill" || ("mode" in f && f.mode === "cut");
      for (const m of madeBy(f, sk && itemAt(sk))) made.push({ ...turnedIn(m, cut !== takes), label: `${step} > ${m.label}`, order: order++ });
    }
  });
  walk(part.steps, false);
  return { made, dress };
}

const tuple = (p: { X(): number; Y(): number; Z(): number; delete(): void }): Vec3 => { const v: Vec3 = [p.X(), p.Y(), p.Z()]; p.delete(); return v; };
/** The circle through three places a third of a turn apart, met in that order: its middle, and the way it runs anticlockwise about. */
function ring(at: (turn: number) => Vec3): { centre: Vec3; axis: Vec3; r: number } {
  const [a, b, c] = [0, TURN / 3, 2 * TURN / 3].map(at) as [Vec3, Vec3, Vec3], centre = by(add(add(a, b), c), 1 / 3); // CAD: three places
  return { centre, axis: unit(cross(add(b, a, -1), add(c, a, -1))), r: gap(a, centre) };
}

const ROUND = { CYLINDRE: "cylinder", CONE: "cone", SPHERE: "sphere", TORUS: "torus" } as const;

/**
 * The faces, edges and corners of a finished solid. drawn: the design's list, so a face has the name its sketch gives the line
 * that made it; without it an outline's lines are numbered, which only a change of the outline itself can shift.
 * shortcut: a loft's and a sweep's own faces, and a bent plate's, are found but only numbered, name them when one can be drawn on.
 */
export function facesOf(part: BuiltSolid, drawn: readonly DrawnStep[] = []): Skin {
  if (!part.body) return { faces: [], edges: [], curves: [], corners: [] };
  const { made, dress } = surfacesOf(part, drawn), solid = part.body.faces;
  type Kept = Omit<RawEdge, "sides"> & { middle: Vec3; shape: { isSame(o: never): boolean }; sides: Set<number> };
  const byHash = new Map<number, Kept[]>(), edges: Kept[] = [];
  const ofFace = solid.map((face, i) => face.edges.map((shape) => {
    const same = byHash.get(shape.hashCode) ?? [];
    let e = same.find((x) => x.shape.isSame(shape as never));
    if (!e) {
      const c = shape.curve.wrapped, from = c.FirstParameter(), to = c.LastParameter(), at = (t: number) => tuple(c.Value(t)), type = shape.geomType;
      e = { shape, sides: new Set(), a: at(from), b: at(to), middle: at((from + to) / 2), // CAD: half way along
        ...(type === "CIRCLE" ? { round: (({ centre, axis }) => ({ centre, axis }))(ring((t) => at(from + t))) } : type === "LINE" ? {} : { curve: true as const }) };
      byHash.set(shape.hashCode, [...same, e]); edges.push(e);
    }
    e.sides.add(i);
    return e;
  }));
  const raw = solid.map((face, i): RawFace => {
    const type = face.geomType, s = face.surface.wrapped, { uMin, uMax, vMin, vMax } = face.UVBounds;
    const at = (u: number, v: number) => tuple(s.Value(uMin + u * (uMax - uMin), vMin + v * (vMax - vMin)));
    // Places on the surface, which need not be on the face, spread so that no two different surfaces hold them all.
    const spots = [[0.5, 0.5], [0.1, 0.2], [0.8, 0.3], [0.3, 0.9]].map(([u, v]) => at(u!, v!)), p = spots[0]!, n = unit(face.normalAt([...p]).toTuple()); // CAD: shares of the face's own spread
    let surface: Surface = { kind: "other" };
    if (type === "PLANE") surface = { kind: "flat", at: p, normal: n };
    else if (type in ROUND) {
      const { centre, axis, r } = ring((t) => tuple(s.Value(uMin + t, (vMin + vMax) / 2))); // CAD: the middle
      surface = { kind: ROUND[type as keyof typeof ROUND], centre, axis, r, hollow: dot(n, add(p, centre, -1)) < 0 };
    }
    const from = made.find((m) => spots.every((q) => Math.abs(m.off(q)) <= SAME) && dot(m.out(p), n) > 0 && ofFace[i]!.some((e) => m.on(e.middle)))
      ?? dress.find((d) => d.takes(surface));
    return from ? { label: from.label, order: from.order, sure: true, surface } : { label: "face", order: Infinity, sure: false, surface };
  });
  // The modeller's own seam down a round face has that one face on both sides, and is no edge.
  return named(raw, edges.filter((e) => e.sides.size === 2).map(({ shape: _, middle: __, sides, ...e }) => ({ ...e, sides: [...sides] as [number, number] })));
}

// ---- plates and members, from the part itself

/** A plate's or a board's outline, thickness t, in its own frame. */
function slab(loops: Side[][], t: number, place: Placement): Skin {
  const at = (p: P2, z: number) => toWorld(place, [p[0], p[1], z]), Z = cross(place.x, place.y), way = (v: P2) => add(by(place.x, v[0]), place.y, v[1]);
  const faces: RawFace[] = [], edges: RawEdge[] = [];
  const face = (label: string, surface: Surface) => faces.push({ label, order: faces.length, sure: true, surface }) - 1;
  const near = face("near", { kind: "flat", at: at([0, 0], t), normal: Z }), far = face("far", { kind: "flat", at: at([0, 0], 0), normal: by(Z, -1) });
  for (const loop of loops) {
    const sides = loop.map(({ seg: s, id }) => face(id, s.kind === "line" ? { kind: "flat", at: at(s.a, 0), normal: way(out2(s, s.a)) }
      : { kind: "cylinder", centre: at(s.c, t / 2), axis: Z, r: Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]), hollow: !s.ccw })); // CAD: the middle of the thickness
    loop.forEach(({ seg: s }, i) => {
      for (const [z, cap] of [[t, near], [0, far]] as const) edges.push({ a: at(s.a, z), b: at(s.b, z), sides: [cap, sides[i]!], ...(s.kind === "arc" ? { round: { centre: at(s.c, z), axis: s.ccw ? Z : by(Z, -1) } } : {}) });
      edges.push({ a: at(s.a, 0), b: at(s.a, t), sides: [sides.at(i - 1)!, sides[i]!] });
    });
  }
  return named(faces, edges);
}

/** A half-round notch taken out of the straight side its centre is on; the side is left in two. */
function bitten(outer: Side[], n: SheetPart["notches"][number], id: string): Side[] {
  const c: P2 = [n.x, n.y], i = outer.findIndex(({ seg }) => seg.kind === "line" && far2(seg, c) <= SAME), hit = outer[i];
  if (!hit) return outer;
  const { a, b } = hit.seg, [x, y] = out2(hit.seg, a), p: P2 = [c[0] + y * n.r, c[1] - x * n.r], q: P2 = [c[0] - y * n.r, c[1] + x * n.r]; // the side runs a quarter turn on from the way out
  const parts: Side[] = [{ id: hit.id, seg: line(a, p) }, { id, seg: { kind: "arc", a: p, b: q, c, ccw: false } }, { id: hit.id, seg: line(q, b) }];
  return [...outer.slice(0, i), ...parts.filter(({ seg: s }) => Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > SAME), ...outer.slice(i + 1)];
}

function plateLoops(p: SheetPart, id: ((p: Vec3) => string) | undefined): Side[][] {
  const o = p.formed?.outline ?? p.outline, word = (s: Side): Side => { const m = middle2(s.seg); return id ? { ...s, id: id(toWorld(p.place, [m[0], m[1], 0])) } : s; };
  const outer = o ? facing(loopSides(o.outer).map(word), false) : p.notches.reduce((l, n, i) => bitten(l, n, `notch ${i + 1}`), box(0, 0, p.w, p.h, p.r));
  const cuts = (o?.holes ?? []).map((h, i) => loopSides(h).map((s) => word({ ...s, id: `opening ${i + 1} ${s.id}` })));
  const cut = [...(p.formed ? [] : p.holes.map((h, i) => circle(h.x, h.y, h.d / 2, `hole ${i + 1}`).map((s) => (o ? word(s) : s)))), // CAD: a radius is half a diameter
    ...(p.formed ? [] : (p.slots ?? []).map((q, i) => box(q.x - q.w / 2, q.y - q.h / 2, q.x + q.w / 2, q.y + q.h / 2, q.r).map((s) => ({ ...s, id: `slot ${i + 1} ${s.id}` }))))]; // CAD: half its size each way
  return [outer, ...[...cuts, ...cut].map((l) => facing(l, true))];
}

const WAYS = ["start", "end", "+y", "-y", "+z", "-z"];
/** What a member's face is called, by the way it looks and how far out it is, in the member's own frame. */
function memberWord(p: LinearPart, n: Vec3, at: Vec3): string {
  const notches = p.features.filter((f) => f.kind === "notch"), size = sectionOf(p);
  if (Math.abs(n[0]) > SAME) {
    const k = notches.findIndex((f) => (n[0] > 0 ? Math.abs(at[0] - f.at) : Math.abs(at[0] - f.at - f.length)) <= SAME && 1 - Math.abs(n[0]) <= SAME);
    return k < 0 ? (n[0] < 0 ? "start" : "end") : `notch ${k + 1} ${n[0] > 0 ? "start" : "end"}`;
  }
  const k = Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2, up = n[k]! > 0, face = `${up ? "+" : "-"}${"xyz"[k]}`, deep = up ? size[k - 1]! - at[k]! : at[k]!;
  if (deep <= SAME) return face;
  const cut = notches.findIndex((f) => f.face === face && Math.abs(deep - f.depth) <= SAME);
  return cut < 0 ? `inside ${face}` : `notch ${cut + 1} floor`;
}

/**
 * A member's skin, from the flat-sided pieces its shape is made of (geom pieces). On each plane, a line of some piece is an edge
 * of the part where what shows changes across it: a face on one side, and on the other none, or one that looks the other way.
 */
function memberSkin(p: LinearPart): Skin {
  const polys = pieces({ ...p, place: placement([0, 0, 0], [1, 0, 0], [0, 1, 0]) }).flatMap((x) => x.poly.faces), place = places();
  const corners = new Map(polys.flatMap((f) => f.pts).map((v) => [place(v), v]));
  const planes: { n: Vec3; at: Vec3; polys: number[] }[] = [];
  polys.forEach((f, i) => {
    const level = planes.find((q) => Math.abs(dot(q.n, f.n)) > 1 - 1e-9 && Math.abs(dot(q.n, add(f.pts[0]!, q.at, -1))) <= SAME); // CAD: level but for rounding
    if (level) level.polys.push(i); else planes.push({ n: f.n, at: f.pts[0]!, polys: [i] });
  });
  const face = sets(polys.length), found: { a: Vec3; b: Vec3; key: string; poly: number }[] = [];
  for (const { n, polys: list } of planes) {
    /** The piece whose face shows at a place on the plane: none in the open, nor where two lie against each other. */
    const shows = (q: Vec3) => {
      const over = list.filter((i) => { const { n: m, pts } = polys[i]!; return pts.every((a, k) => dot(cross(m, add(pts[(k + 1) % pts.length]!, a, -1)), add(q, a, -1)) > 0); });
      return over.length === 1 ? over[0] : undefined;
    };
    const seen = new Set<string>();
    for (const i of list) polys[i]!.pts.forEach((a, k, pts) => {
      const b = pts[(k + 1) % pts.length]!, along = unit(add(b, a, -1)), long = gap(a, b);
      const stops = [...corners].map(([id, v]) => ({ id, v, t: dot(add(v, a, -1), along) })).filter(({ v, t }) => t > -SAME && t < long + SAME && gap(v, add(a, along, t)) <= SAME).sort((x, y) => x.t - y.t);
      stops.slice(1).forEach((to, j) => {
        const from = stops[j]!, key = [from.id, to.id].sort((x, y) => x - y).join(" ");
        if (seen.has(key)) return;
        seen.add(key);
        const mid = by(add(from.v, to.v), 0.5), aside = by(cross(n, along), 1e-4), [l, r] = [shows(add(mid, aside)), shows(add(mid, aside, -1))]; // CAD: half way, and a step far under any wall
        if (l !== undefined && r !== undefined && dot(polys[l]!.n, polys[r]!.n) > 0) face.join(l, r);
        else for (const poly of [l, r]) if (poly !== undefined) found.push({ a: from.v, b: to.v, key, poly });
      });
    });
  }
  const tops = [...new Set(found.map((e) => face.top(e.poly)))], out = (v: Vec3) => toWorld(p.place, v), o = p.place.o;
  const raw = tops.map((i): RawFace => {
    const { n, pts } = polys[i]!, label = memberWord(p, n, pts[0]!), way = WAYS.indexOf(label);
    return { label, order: way < 0 ? WAYS.length : way, sure: true, surface: { kind: "flat", at: out(pts[0]!), normal: add(out(n), o, -1) } };
  });
  const pairs = new Map<string, typeof found>();
  for (const e of found) pairs.set(e.key, [...(pairs.get(e.key) ?? []), e]);
  return named(raw, [...pairs.values()].map(([e, f]) => ({ a: out(e!.a), b: out(e!.b), sides: [tops.indexOf(face.top(e!.poly)), tops.indexOf(face.top(f!.poly))] })));
}

/**
 * The faces, edges and corners of a plate, a member or a board, from the part itself. sketch: the one a plate is made from,
 * whose lines then name its sides. A bent plate is refused: its folded shape comes from the modeller (facesOf).
 */
export function partFaces(p: Solid, sketch?: DrawnSketch): Skin {
  requireFoldedGeometry([p]);
  if (p.shape === "linear") return memberSkin(p);
  const s = stock(p.stock);
  if (s.kind !== "sheet" && s.kind !== "wood") throw new Error(`${p.name}: ${p.shape} part on ${s.kind} stock`);
  if (p.shape === "sheet") return slab(plateLoops(p, sketch && itemAt(sketch)), p.formed ? p.formed.depth : s.t, p.place);
  const [w, h] = p.shape === "panel" ? [p.w, p.h] : [p.length, s.kind === "wood" ? s.w : 0];
  return slab([box(0, 0, w, h)], s.t, p.place);
}
