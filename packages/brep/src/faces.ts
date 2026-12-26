// Step 2.9g: every face, edge and corner of a finished part, each with its place, its direction and a name that lasts.
//
// What a name rests on. The modeller keeps no history, so a face of a solid is found again among the surfaces its steps make:
// the step's own name and what of its sketch pushed the face out ("Block > l2"), its two caps ("Block > near", the one that
// looks at whoever looks at the sketch, and "Block > far"), or what the step does ("Drill > o1", "Ease > round"). Where one
// such surface is left in pieces, each piece is told by what is beside it ("Block > near beside Block > l4"). An edge is
// named by its two faces and a corner by all it joins. Nothing rests on a size, a place or the order the modeller gives.
// What cannot be told that way for certain is marked loose: it is there to pick, but nothing may follow it by its name. So is
// all that is known by its number in a list: a step with no name, a flat plate's holes, slots, notches and typed corners, a side
// of an outline with no sketch. A face two steps could have made is loose too, unless an edge of it is where only one reaches.
// A name stands for the surface, and the face is what is left of it: a cut that moves can leave the other end of a face under
// the same name. So whatever follows a face also checks that its own point still lies on what is left, or says it lost it.
// A bent plate has no steps: its surfaces are worked out again from its sizes, and a lip has the name of the flange step that the
// design has on that edge ("Lip > near", "Lip > bend far"). There a hole, slot or notch with no other of its kind beside it is
// certain, and has no number in its name; replacing it by another in one change is the same as moving it. What is left of a plate
// edge that a stopped lip or a notch breaks is told by that ("bottom beside Lip > start relief side"), never by its neighbour. A
// lip's end that is level with a side of the plate is one face with it, under the side's name, for as long as some of that is left.
// The last item of a sketch deleted and another drawn gets the same id again (core nextId), and so the same name.
//
// Only types come from the modeller, so plates and members (partFaces) can be read in a browser.
import { cross, EDGES, edgeLength, edgePoint, onSketch, placement, profileOf, requireFoldedGeometry, stock, toWorld, type DrawnSketch, type DrawnStep, type CutSheet, type Edge, type LinearPart, type Placement, type SheetPart, type Vec3 } from "@gerarden-cad/core";
import { loopArea, pointInPolygon, segPoints, sweep, type P2, type Seg } from "@gerarden-cad/core/outlines";
import { pieces, sectionOf, type ModelEdge, type Solid } from "@gerarden-cad/geom";
import type { Copies, Feature, PlaneSpec, Profile, Region, Replay } from "./features.ts";

/** loose: nothing says for certain that this name will stay with it. A change can give its name to another, so never follow it. */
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

/** order: which was made first. sure: false when nothing says what made it. loose: its label is only a guess or a number in a list. */
interface RawFace { label: string; order: number; sure: boolean; loose?: boolean; surface: Surface }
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

const flag = (loose: boolean | undefined) => (loose ? { loose: true as const } : {});
/** An id or a step's name as it goes into a longer name: in quotes if it holds, or is, a word or mark that names are made of. */
const plain = (id: string) => (/^[\w.-]+$/.test(id) && !/^(near|far|start|finish|hole|round|bevel|bottom|right|top|left)$/.test(id) ? id : JSON.stringify(id));
const plainStep = (name: string) => (/[>+#"]|\b(beside|and)\b/.test(name) ? JSON.stringify(name) : name);

/**
 * Names for things some of which share one: a shared one is told apart by what is beside it, the first made that no other of them
 * has, else the first pair, else a number. One that is certain goes before one that is loose, which makes the name loose.
 */
function tellApart(list: { base: string; sure: boolean; loose?: boolean; beside: Named[] }[]): Named[] {
  const groups = new Map<string, number[]>();
  list.forEach((x, i) => { const g = groups.get(x.base); if (g) g.push(i); else groups.set(x.base, [i]); });
  const out: Named[] = list.map((x) => ({ name: x.base, ...flag(x.loose) }));
  for (const [base, group] of groups) {
    const unsure = !list[group[0]!]!.sure, untold: number[] = [];
    if (group.length === 1 && !unsure) continue;
    const having = new Map<string, Set<number>>();
    for (const i of group) for (const { name } of list[i]!.beside) { const has = having.get(name); if (has) has.add(i); else having.set(name, new Set([i])); }
    const only = (words: Named[], i: number) => { const [a, b] = words.map((w) => having.get(w.name)!); return b ? ![...a!].some((j) => j !== i && b.has(j)) : a!.size === 1; };
    for (const i of group) {
      const beside = [...list[i]!.beside].sort((x, y) => Number(!!x.loose) - Number(!!y.loose)), one = beside.find((w) => only([w], i));
      let told = one && [one];
      for (let k = 0; !told && !unsure && k < beside.length; k++) { const v = beside.slice(k + 1).find((x) => only([beside[k]!, x], i)); if (v) told = [beside[k]!, v]; }
      if (unsure || !told) untold.push(i); else out[i] = { name: `${base} beside ${told.map((w) => w.name).join(" and ")}`, ...flag(list[i]!.loose || told.some((w) => w.loose)) };
    }
    untold.forEach((i, k) => { out[i] = { name: `${base} #${k + 1}`, loose: true }; });
  }
  // Whatever was typed into a design, one name never stands for two without saying so.
  const times = new Map<string, number>();
  for (const { name } of out) times.set(name, (times.get(name) ?? 0) + 1);
  return out.map((n) => (times.get(n.name)! > 1 ? { ...n, loose: true } : n));
}

/** From faces and edges as they come, in any pieces, to whole ones with names, and which of the whole faces each piece is of. onePlace: a label stands for one place, so two on one surface with one label are one face. */
function named(raw: RawFace[], rawEdges: RawEdge[], onePlace = false): [Skin, number[]] {
  // One face to a surface: the modeller and an outline both leave some in halves.
  const whole = sets(raw.length), place = places();
  const ends = raw.map((): Vec3[] => []);
  for (const { a, b, sides } of rawEdges) for (const i of sides) ends[i]!.push(a, b);
  // Level where they meet is not enough: over 10 ft a bend too slight to see is a few thousandths. So the far ends of each are tried on the other.
  const level = (i: number, j: number) => { const { surface: s } = raw[i]!; return s.kind !== "flat" || ends[j]!.every((p) => Math.abs(dot(s.normal, add(p, ends[i]![0]!, -1))) <= SAME); };
  for (const { sides: [i, j] } of rawEdges) if (whole.top(i) !== whole.top(j) && sameSurface(raw[i]!.surface, raw[j]!.surface) && level(i, j) && level(j, i)) whole.join(i, j);
  const labelled = new Map<string, number>();
  if (onePlace) raw.forEach((f, i) => { const j = labelled.get(f.label); if (j === undefined) labelled.set(f.label, i); else if (f.sure && sameSurface(raw[j]!.surface, f.surface)) whole.join(i, j); });
  const first = new Map<number, RawFace>();
  raw.forEach((f, i) => { const t = whole.top(i), was = first.get(t); if (!was || (!f.loose === !was.loose ? f.order < was.order : !f.loose)) first.set(t, { ...f, surface: was?.surface ?? f.surface }); });
  const live = new Set(rawEdges.map((e): RawEdge & { from: number; to: number } => ({ ...e, sides: e.sides.map(whole.top).sort((i, j) => first.get(i)!.order - first.get(j)!.order || i - j) as [number, number], from: place(e.a), to: place(e.b) }))
    .filter((e) => e.sides[0] !== e.sides[1]));
  // One edge to a line or a circle: where only two pieces between the same two faces meet, there is no corner.
  type Edge = RawEdge & { from: number; to: number };
  const at = new Map<number, Edge[]>();
  for (const e of live) for (const p of new Set([e.from, e.to])) { const here = at.get(p); if (here) here.push(e); else at.set(p, [e]); }
  for (const [p, [e, f, more]] of at) {
    if (!e || !f || more || e.curve || f.curve || !e.round !== !f.round || e.sides.join() !== f.sides.join()) continue;
    const back = (x: Edge) => ({ ...x, a: x.b, b: x.a, from: x.to, to: x.from, ...(x.round ? { round: { centre: x.round.centre, axis: by(x.round.axis, -1) } } : {}) });
    // Head to tail through p. Round ones both run anticlockwise about one axis, so the second is turned to the first's.
    const g = f.round && dot(e.round!.axis, f.round.axis) < 0 ? back(f) : f, [h, t] = e.to === p && g.from === p ? [e, g] : g.to === p && e.from === p ? [g, e] : e.to === p ? [e, back(g)] : [back(e), g];
    // One line only if the place they meet at is on the line from end to end, and one circle only if both are of it.
    const c = h.round && t.round, long = gap(h.a, t.b);
    if (c ? gap(h.round!.centre, c.centre) > SAME || Math.abs(gap(h.a, c.centre) - gap(t.b, c.centre)) > SAME : long <= SAME || gap(h.a, h.b) + gap(h.b, t.b) - long > SAME || Math.hypot(...cross(add(h.b, h.a, -1), add(t.b, h.a, -1))) / long > SAME) continue;
    const one = { ...h, b: t.b, to: t.to };
    live.delete(e); live.delete(f); live.add(one);
    for (const q of new Set([e.from, e.to, f.from, f.to])) at.set(q, at.get(q)!.filter((x) => x !== e && x !== f).concat(q === one.from || q === one.to ? one : []));
  }

  const edges = [...live];
  const ids = [...first.keys()].sort((i, j) => first.get(i)!.order - first.get(j)!.order || i - j);
  const rank = new Map(ids.map((i, k) => [i, k])), beside = new Map(ids.map((i) => [i, new Set<number>()])), edgeAt = new Map<number, Vec3>();
  for (const { sides: [i, j], a } of edges) { beside.get(i)!.add(j); beside.get(j)!.add(i); for (const k of [i, j]) if (!edgeAt.has(k)) edgeAt.set(k, a); }
  const inOrder = (list: Iterable<number>) => [...new Set(list)].sort((i, j) => rank.get(i)! - rank.get(j)!);
  const spot = (i: number): Vec3 => { const { surface: s } = first.get(i)!; return edgeAt.get(i) ?? ("centre" in s ? s.centre : s.kind === "flat" ? s.at : [0, 0, 0]); };
  const told = tellApart(ids.map((i) => { const f = first.get(i)!; return { base: f.label, sure: f.sure, loose: f.loose, beside: inOrder(beside.get(i)!).map((j) => { const { label: name, loose, sure } = first.get(j)!; return { name, ...flag(loose || !sure) }; }) }; }));
  const called = new Map(ids.map((i, k) => [i, told[k]!]));
  const faces = ids.map((i): PartFace => { const { surface: s } = first.get(i)!; return { ...called.get(i)!, ...(s.kind === "flat" ? { ...s, at: spot(i) } : s) }; });

  /** An edge or a corner is no surer than the faces it is named by. */
  const nameAll = (list: { sides: number[]; beside: number[] }[]): Named[] => tellApart(list.map((x) => {
    const by = x.sides.map((i) => called.get(i)!);
    return { base: by.map((n) => n.name).join(" + "), sure: true, loose: by.some((n) => n.loose), beside: x.beside.map((i) => called.get(i)!) };
  }));
  const round = (e: (typeof edges)[number]) => e.round && e.from === e.to; // a whole circle ends nowhere
  const meet = new Map<number, { at: Vec3; faces: number[] }>();
  for (const e of edges) if (!round(e)) for (const [p, v] of [[e.from, e.a], [e.to, e.b]] as const) meet.set(p, { at: v, faces: inOrder([...(meet.get(p)?.faces ?? []), ...e.sides]) }); // a corner joins only a few
  const names = nameAll(edges.map((e) => ({ sides: e.sides, beside: inOrder([e.from, e.to].flatMap((p) => meet.get(p)?.faces ?? [])).filter((i) => !e.sides.includes(i)) })));
  const list = edges.map(({ a, b, round: r, curve, sides }, k) => ({ curve, e: { ...names[k]!, a, b, ...(r ? { round: r } : {}), faces: sides.map((i) => called.get(i)!.name) as [string, string] } }));
  const corners = [...meet.values()], cornerNames = nameAll(corners.map((c) => ({ sides: c.faces, beside: [] })));
  return [{
    faces, edges: list.filter((x) => !x.curve).map((x) => x.e), curves: list.filter((x) => x.curve).map((x) => x.e),
    corners: corners.map((c, k) => ({ ...cornerNames[k]!, at: c.at, faces: c.faces.map((i) => called.get(i)!.name) })),
  }, raw.map((_, i) => rank.get(whole.top(i))!)];
}

// ---- outlines: lines and arcs with a word for each

/** loose: known only by its number in a list. */
interface Side { seg: Seg; id: string; loose?: true }
const line = (a: P2, b: P2): Seg => ({ kind: "line", a, b });
/** A circle as two halves, which named() makes one again. */
const circle = (x: number, y: number, r: number, id: string): Side[] => [[1, -1], [-1, 1]].map(([s, e]) => ({ id, seg: { kind: "arc", a: [x + s! * r, y], b: [x + e! * r, y], c: [x, y], ccw: true } }));
/** A box, anticlockwise from its lower left, its corners rounded by r. Rounds that take a whole side make it one end, named as that side; if they take all four it is one circle, a "round" (draw2d roundRect). */
function box(x0: number, y0: number, x1: number, y1: number, r = 0): Side[] {
  const w = x1 - x0, h = y1 - y0, noLine = [w, h, w, h].map((long) => long - 2 * r <= 2e-6), disc = noLine.every(Boolean); // CAD: nothing left between the rounds, as roundRect reads it
  const at: P2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], way: P2[] = [[1, 0], [0, 1], [-1, 0], [0, -1]], words = ["bottom", "right", "top", "left"];
  const on = (p: P2, t: P2, k: number): P2 => [p[0] + k * t[0], p[1] + k * t[1]];
  return words.flatMap((id, i) => {
    const j = (i + 1) % 4, end = at[j]!, t = way[i]!, u = way[j]!, a = on(end, t, -r); // CAD: four sides
    return [...(noLine[i] ? [] : [{ id, seg: line(on(at[i]!, t, r), a) }]),
      ...(r > 0 ? [{ id: disc ? "round" : noLine[i] ? id : noLine[j] ? words[j]! : "round", seg: { kind: "arc" as const, a, b: on(end, u, r), c: on(a, u, r), ccw: true } }] : [])];
  });
}
/** Lines are numbered round the loop. An arc is a "round", known by the sides it joins, so rounding one corner renumbers nothing. */
const loopSides = (loop: readonly Seg[]): Side[] => { let n = 0; return loop.map((seg) => ({ seg, id: seg.kind === "line" ? `side ${++n}` : "round", loose: true })); };
/** Run so that the material is on its left. */
function facing(loop: Side[], hole: boolean): Side[] {
  if (loopArea(loop.map((s) => s.seg)) > 0 !== hole) return loop;
  return [...loop].reverse().map(({ seg: s, ...rest }) => ({ ...rest, seg: s.kind === "line" ? line(s.b, s.a) : { ...s, a: s.b, b: s.a, ccw: !s.ccw } }));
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
type Called = (middle: Vec3, centre?: Vec3) => string | undefined;
/**
 * What a sketch calls the line, arc or circle that runs through a place in the room: a side's middle, and its centre if it is round.
 * Edges of an outline meet only at their ends. Looked up by centre or by middle; a side that is only part of its line is looked for.
 */
function itemAt(sk: DrawnSketch): Called {
  const at = (id: string): P2 => sk.points[id]!, place = places(), flat = (p: P2) => place([p[0], p[1], 0]);
  const items = Object.entries(sk.items).filter(([, it]) => !it.construction).map(([id, it]) => ({ id: plain(id), segs: "line" in it ? [line(at(it.line[0]), at(it.line[1]))]
    : "arc" in it ? [{ kind: "arc" as const, c: at(it.arc[0]), a: at(it.arc[1]), b: at(it.arc[2]), ccw: true }] : circle(...at(it.circle) as [number, number], it.d / 2, id).map((s) => s.seg) })); // CAD: a radius is half a diameter
  const known = new Map<number, typeof items>();
  for (const it of items) { const [s] = it.segs, k = flat(it.segs.length > 1 && s!.kind === "arc" ? s!.c : middle2(s!)), here = known.get(k); if (here) here.push(it); else known.set(k, [it]); }
  return (p, c) => {
    const q = onSketch(sk, p).at, far = (it: (typeof items)[number]) => Math.min(...it.segs.map((s) => far2(s, q)));
    const by = [c && onSketch(sk, c).at, q].flatMap((v) => (v && known.get(flat(v))) ?? []).find((it) => far(it) <= SAME);
    const best = by ?? items.reduce((x, it) => (far(it) < far(x) ? it : x));
    return far(best) <= LOOSE ? best.id : undefined;
  };
}

// ---- solids: the surfaces each step makes, and the modeller's faces found among them

/** Which plane or which line it turns about, to look it up by: its way out or the way it runs, and a place on it. */
interface Key { way: Vec3; at: Vec3; flat: boolean }
/** One surface a step makes. key: none when it is neither flat nor straight and round. off: how far out from it a place is; out: the way out of the steel there; on: whether the step made the surface there. */
interface Made { label: string; loose?: boolean; order: number; key?: Key; off(p: Vec3): number; out(p: Vec3): Vec3; on(p: Vec3): boolean }
type Bare = Omit<Made, "order">;

const loopOf = (p: Profile): Side[] => "rect" in p ? box(...p.rect) : "circle" in p ? circle(p.circle.x, p.circle.y, p.circle.r, "round")
  : "slot" in p ? box(p.slot.x - p.slot.w / 2, p.slot.y - p.slot.h / 2, p.slot.x + p.slot.w / 2, p.slot.y + p.slot.h / 2, p.slot.r) // CAD: half its size each way
    : loopSides("loop" in p ? p.loop : p.polygon.map((a, i) => line(a, p.polygon[(i + 1) % p.polygon.length]!)));
const loopsOf = (r: Region): Side[][] => [facing(loopOf(r.outer), false), ...(r.holes ?? []).map((h, i) => facing(loopOf(h).map((s) => ({ ...s, id: `hole ${i + 1} ${s.id}`, loose: true as const })), true))];

/** An outline pushed or turned. flat: a place in the outline's own plane, and how far along the push it is, from least to most; lift: a direction there, back in the room; key: what a side of it lies on. */
interface Path { flat(p: Vec3): [P2, number]; lift(v: P2, p: Vec3): Vec3; span: P2; key(s: Seg): Key | undefined }
function sidesOf(path: Path, loops: Side[][], word: (s: Side) => { label: string; loose?: boolean }): Bare[] {
  return loops.flat().map((s) => ({
    ...word(s), key: path.key(s.seg), off: (p) => off2(s.seg, path.flat(p)[0]), out: (p) => path.lift(out2(s.seg, path.flat(p)[0]), p),
    on: (p) => { const [q, w] = path.flat(p); return far2(s.seg, q) <= LOOSE && w >= path.span[0] - LOOSE && w <= path.span[1] + LOOSE; },
  }));
}
/** The flat end of a push or a turn. toward: the side of the axis a turn's end is on. */
function cap(label: string, at: Vec3, normal: Vec3, path: Path, loops: Side[][], toward?: Vec3): Bare {
  const rings = loops.map((l) => l.flatMap((s) => segPoints(s.seg)));
  return { label, key: { way: normal, at, flat: true }, off: (p) => dot(normal, add(p, at, -1)), out: () => normal, on: (p) => {
    if (toward && dot(toward, add(p, at, -1)) < -LOOSE) return false;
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
  const lift = (v: P2) => add(by(X, v[0]), Y, v[1]), room = (p: P2) => add(o, lift(p));
  return { span: [Math.min(0, long), Math.max(0, long)], lift, flat: (p) => { const d = add(p, o, -1); return [[dot(d, X), dot(d, Y)], dot(d, N)]; },
    key: (s) => (s.kind === "line" ? { way: lift(out2(s, s.a)), at: room(s.a), flat: true } : { way: N, at: room(s.c), flat: false }) };
}

/**
 * Turned about an axis: the outline's own plane is how far along the axis, then how far out from it.
 * shortcut: it does not say how far round a place is, so two part turns as wide about one axis are both loose, measure the turn when that is drawn.
 */
function turning(at: Vec3, axis: Vec3): Path {
  const out = (p: Vec3) => { const d = add(p, at, -1); return add(d, axis, -dot(d, axis)); };
  return {
    span: [0, 0], key: (s) => (s.kind === "line" ? { way: axis, at: add(at, axis, s.a[0]), flat: Math.abs(s.a[0] - s.b[0]) <= SAME } : undefined), lift: (v, p) => { const r = out(p); return add(by(axis, v[0]), r, v[1] / (Math.hypot(...r) || 1)); },
    flat: (p) => [[dot(add(p, at, -1), axis), Math.hypot(...out(p))], 0],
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
  return sidesOf(turning(add(add(o, X, h.x), Y, h.y), by(N, -1)), [sides], (s) => ({ label: s.id }));
}

/** The same surface moved: back takes a place to where it was, turn a direction to where it is. */
const movedTo = (m: Bare, more: string, back: (p: Vec3) => Vec3, turn: (v: Vec3) => Vec3): Bare =>
  // Back is a turn and a shift, so a place goes forward by the turn from where the room's own zero comes back to.
  ({ label: m.label + more, loose: m.loose, key: m.key && { ...m.key, way: turn(m.key.way), at: turn(add(m.key.at, back([0, 0, 0]), -1)) }, off: (p) => m.off(back(p)), out: (p) => turn(m.out(back(p))), on: (p) => m.on(back(p)) });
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
function madeBy(f: Feature, id: Called | undefined): Bare[] {
  const word = (s: Side, room: (p: P2) => Vec3) => { const hit = id?.(room(middle2(s.seg)), s.seg.kind === "arc" ? room(s.seg.c) : undefined); return hit === undefined ? { label: s.id, loose: s.loose } : { label: hit }; };
  if (f.op === "extrude") {
    const { o, X, Y, N } = frame(f.plane), loops = loopsOf(f.region), path = pushed(f.plane, f.depth);
    // A push below 0 goes the other way from the plane: near is still the end that looks along the plane's normal.
    return copied([cap("near", add(o, N, path.span[1]), N, path, loops), cap("far", add(o, N, path.span[0]), by(N, -1), path, loops), ...sidesOf(path, loops, (s) => word(s, (p) => add(add(o, X, p[0]), Y, p[1])))], f.copies, f.mirror);
  }
  if (f.op === "revolve") {
    const { o, X, Y } = frame(f.plane), [dx, dy] = f.axis.dir, l = Math.hypot(dx, dy), D: P2 = [dx / l, dy / l], A = f.axis.origin;
    const room = (p: P2) => add(add(o, X, p[0]), Y, p[1]), flat = loopsOf(f.region);
    const out = (p: P2) => (p[1] - A[1]) * D[0] - (p[0] - A[0]) * D[1], way = flat[0]!.reduce((far, { seg }) => { const at = out(middle2(seg)); return Math.abs(at) > Math.abs(far) ? at : far; }, 0) < 0 ? -1 : 1;
    const put = (p: P2): P2 => [(p[0] - A[0]) * D[0] + (p[1] - A[1]) * D[1], way * out(p)];
    const loops = flat.map((loop, i) => facing(loop.map((side) => ({ side, s: side.seg })).map(({ side, s }) => ({ id: word(side, room).label, ...flag(word(side, room).loose), seg: s.kind === "line" ? line(put(s.a), put(s.b)) : { ...s, a: put(s.a), b: put(s.b), c: put(s.c), ccw: s.ccw === (way > 0) } })), i > 0));
    const axis = add(by(X, D[0]), Y, D[1]), start = by(add(by(X, -D[1]), Y, D[0]), way), at = room(A), t = (f.angle ?? 360) * Math.PI / 180, path = turning(at, axis); // CAD: degrees
    const back = by(cross(start, axis), Math.sign(t)), end = turned(start, axis, t); // out of the steel at the start, whichever way it turns
    const ends = TURN - Math.abs(t) > 1e-9 ? [cap("start", at, back, path, loops, start), cap("finish", at, turned(by(back, -1), axis, t), path, loops, end)] : []; // CAD: a whole turn, but for rounding
    return copied([...ends, ...sidesOf(path, loops, (s) => ({ label: s.id, loose: s.loose }))], f.copies, f.mirror);
  }
  if (f.op === "hole") return copied(drilled(f, "hole"), f.copies, f.mirror);
  if (f.op !== "drill") return [];
  return f.circles.flatMap(({ id: word, ...c }) => {
    const hole = (more: string, at: { x: number; y: number }) => drilled({ plane: f.plane, depth: f.depth, d: c.d, ...at }, plain(word)).map((m) => ({ ...m, label: m.label + more }));
    return [...copied(hole("", c), f.copies, undefined), ...(f.mirror ? hole(" mirror", { ...c, [f.mirror.axis]: 2 * f.mirror.at - c[f.mirror.axis] }) : [])]; // CAD: as far on the other side
  });
}

/**
 * What a bent plate is folded from, in the room: the plate, and each lip as its cross-section run along its edge (sheet-step).
 * An edge holds one lip, so the design's list says by its edge which step made it. near is the plate's near face and all that
 * runs on from it round the bends, so a lip bent the other way keeps its faces.
 */
function bentSurfaces(p: SheetPart, drawn: readonly DrawnStep[]): Made[] {
  const g: CutSheet = p.sheetMetal!.geom, { t, inside_r: R } = g.row, { x, y } = p.place, Z = cross(x, y), made: Bare[] = [];
  const room = (v: Vec3) => toWorld(p.place, v);
  const plate = [box(0, 0, g.plate.w, g.plate.h)], up = pushed({ origin: p.place.o, x, normal: Z }, t);
  /** The holes and slots of the plate or of one lip. One that is the only one there is known for certain: of two, only a number in a list says which. */
  const walls = (path: Path, edge?: string, who = "", unlisted = false) => [true, false].flatMap((hole) => (g.cuts ?? []).filter((c) => c.edge === edge && !!c.hole === hole).flatMap((c, i, { length }) => {
    const id = `${hole ? "hole" : "slot"}${length > 1 ? ` ${i + 1}` : ""}`;
    const loop = hole ? circle(c.x, c.y, c.r, id) : box(c.x - c.w / 2, c.y - c.h / 2, c.x + c.w / 2, c.y + c.h / 2, c.r).map((s) => ({ ...s, id: `${id} ${s.id}` })); // CAD: half its size each way
    return sidesOf(path, [facing(loop, true)], (s) => ({ label: who + s.id, ...flag(unlisted || length > 1) }));
  }));
  made.push(cap("near", room([0, 0, t]), Z, up, plate), cap("far", room([0, 0, 0]), by(Z, -1), up, plate));
  /** Lines through the plate, the material on their left, from places along an edge and out from it. */
  const cutAlong = (edge: Edge, ids: string[], pts: P2[], loose: boolean) => made.push(...sidesOf(up, [ids.map((id, i) => ({ id, seg: line([...edgePoint(g.plate, edge, ...pts[i]!)], [...edgePoint(g.plate, edge, ...pts[i + 1]!)]) }))], (s) => ({ label: s.id, ...flag(loose) })));
  // Edge by edge, so the order of the steps in the design changes no name.
  const lips = EDGES.flatMap((edge) => g.flanges.filter((f) => f.flange.edge === edge)).map((f) => {
    const { edge } = f.flange, step = drawn.find((d) => d.kind === "flange" && !d.off && d.plate === p.where && d.edge === edge);
    return { f, step, who: `${step ? plainStep(step.name) : `${edge} lip`} > ` };
  });
  for (const edge of EDGES) {
    const long = edgeLength(g.plate, edge), lip = lips.find((l) => l.f.flange.edge === edge), notches = (g.notches ?? []).filter((n) => n.edge === edge);
    /** Where the edge is broken, from its start to its end, and what the walls there are called. */
    const cuts = lip ? [{ from: lip.f.flange.from ? lip.f.a - t : 0, to: lip.f.flange.to ? lip.f.b + t : long, start: `${lip.who}start relief side`, finish: `${lip.who}finish relief side`, loose: !lip.step }]
      : notches.map((n, i) => {
        // Two in one edge are only told by their number, like holes.
        const id = `${edge} notch${notches.length > 1 ? ` ${i + 1}` : ""}`, loose = notches.length > 1;
        const from = (edge === "top" || edge === "left" ? long - n.at : n.at) - n.w / 2, to = from + n.w; // CAD: half its width
        cutAlong(edge, [`${id} start`, `${id} floor`, `${id} finish`], [[from, 0], [from, -n.depth], [to, -n.depth], [to, 0]], loose);
        return { from, to, start: `${id} start`, finish: `${id} finish`, loose };
      }).sort((m, n) => m.from - n.from);
    // What is left of a broken edge is told by what broke it, even if it is all that is left: not by its neighbour, which may come and go.
    if (!cuts.length) cutAlong(edge, [edge], [[0, 0], [long, 0]], false);
    cuts.forEach((c, i) => { const from = cuts[i - 1]?.to ?? 0; if (c.from - from > SAME) cutAlong(edge, [`${edge} beside ${c.start}`], [[from, 0], [c.from, 0]], c.loose); });
    const last = cuts.at(-1);
    if (last && long - last.to > SAME) cutAlong(edge, [`${edge} beside ${last.finish}`], [[last.to, 0], [long, 0]], last.loose);
  }
  made.push(...walls(up));
  for (const { f, step, who } of lips) {
    const { edge, angle } = f.flange, rise = f.flange.way === "up" ? 1 : -1, word = (s: Side) => ({ label: who + s.id, ...flag(!step) });
    // The cross-section: how far out from the plate's edge, then Z. The lip is measured from where the two outside faces would cross.
    const A = angle * Math.PI / 180, dir: P2 = [Math.cos(A), rise * Math.sin(A)], long = f.flange.height - f.setback; // CAD: degrees
    const c: P2 = [-f.setback, rise > 0 ? t + R : -R], at = (r: number, a: number): P2 => [c[0] + r * Math.sin(a), c[1] - rise * r * Math.cos(a)], on = (q: P2, k: number): P2 => [q[0] + k * dir[0], q[1] + k * dir[1]];
    const [near, far] = rise > 0 ? [R, R + t] : [R + t, R], [n0, n1, f0, f1] = [at(near, 0), at(near, A), at(far, 0), at(far, A)];
    const section = facing([
      { id: "bend far", seg: { kind: "arc", a: f0, b: f1, c, ccw: rise > 0 } }, { id: "far", seg: line(f1, on(f1, long)) }, { id: "tip", seg: line(on(f1, long), on(n1, long)) },
      { id: "near", seg: line(on(n1, long), n1) }, { id: "bend near", seg: { kind: "arc", a: n1, b: n0, c, ccw: rise < 0 } }, { id: "root", seg: line(n0, f0) }], false);
    const spot = (s: number, n: number, z = 0): Vec3 => room([...edgePoint(g.plate, edge, s, n), z]), along = add(spot(1, 0), spot(0, 0), -1), out = add(spot(0, 1), spot(0, 0), -1);
    const run = pushed({ origin: spot(f.b, 0), x: out, normal: by(along, -1) }, f.b - f.a);
    // Beside a corner relief the fold can put a second end a few millionths of an inch past this one (sheet-step), which is no end of the lip.
    const end = (word: string, at: Vec3, normal: Vec3): Bare => { const c = cap(who + word, at, normal, run, [section]); return { ...c, ...flag(!step), off: (q) => (Math.abs(c.off(q)) < 5e-7 ? 0 : Infinity) }; }; // CAD: inches, under the least the fold adds, 1e-6
    // The root is inside the steel, where the bend runs on into the plate. The rest goes in one order, up or down.
    const skin = section.filter((s) => s.id !== "root").sort((a, b) => (a.id < b.id ? -1 : 1));
    made.push(...sidesOf(run, [skin], word), end("start", spot(f.a, 0), by(along, -1)), end("finish", spot(f.b, 0), along));
    // A stopped end has a slot beside it, as wide as the steel is thick and that much deeper than the bend. The lip's side runs on down it.
    const { a, b, setback } = f, deep = -setback - t;
    if (f.flange.from) cutAlong(edge, ["start relief side", "start relief floor", "start"].map((id) => who + id), [[a - t, 0], [a - t, deep], [a, deep], [a, -setback]], !step);
    if (f.flange.to) cutAlong(edge, ["finish", "finish relief floor", "finish relief side"].map((id) => who + id), [[b, -setback], [b, deep], [b + t, deep], [b + t, 0]], !step);
    // A lip's holes are placed along the plate's edge and up its outside leg, and go in from the near face.
    const foot = on(n1, -f.setback), leg = add(by(out, dir[0]), Z, dir[1]);
    made.push(...walls(pushed({ origin: spot(0, foot[0], foot[1]), x: along, normal: cross(along, leg) }, t), edge, who, !step));
  }
  return made.map((m, order) => ({ ...m, order }));
}

/** A solid as the modeller left it (brep replay or replayDrawn), with what its Combines used up. bent: the plate a folded body (foldedSolid) is of, which stands in its own frame. nth: which of the bodies of one bought part it is, from 1, for its names; left out when it is the only one. */
export type BuiltSolid = Replay & { consumed?: { name: string; steps: Replay["steps"] }[]; bent?: SheetPart; nth?: number };
/** takes: whether a step that dresses edges could have made a face of that shape; fits: whether two of its own part's faces meet as that needs. */
type Dress = { label: string; loose: boolean; order: number; takes(s: Surface): boolean; fits(s: Surface, places: Vec3[]): boolean };

/** Two of these surfaces that a round of radius r or a bevel of size d lies between, at one of the places given. */
function between(own: Made[], s: Surface, size: number, places: Vec3[]): boolean {
  if (s.kind === "cylinder") {
    const need = s.hollow ? size : -size; // the round's middle is that far in from both faces, or out from them
    return places.some((p) => { const c = add(s.centre, s.axis, dot(s.axis, add(p, s.centre, -1))); return own.filter((m) => Math.abs(m.off(c) - need) <= SAME && m.on(add(c, m.out(c), -need))).length > 1; });
  }
  if (s.kind !== "flat") return true; // shortcut: a round or a bevel along a curve is not tried, so two steps that could have made it leave it loose
  return places.some((p) => {
    // Set back as far on both faces, a bevel looks half way between them, and how far it is under the two adds up to the same all over it.
    const close = own.filter((m) => Math.abs(m.off(p)) < size + SAME && dot(m.out(p), s.normal) > 0 && m.on(add(p, m.out(p), -m.off(p)))).map((m) => ({ n: m.out(p), off: m.off(p) }));
    return close.some((a, i) => close.slice(i + 1).some((b) => gap(unit(add(a.n, b.n)), s.normal) <= SAME && Math.abs(Math.abs(a.off + b.off) - size * Math.hypot(...cross(a.n, b.n))) <= SAME));
  });
}

/** Every surface the steps make, first made first, and the steps that dress edges, whose faces have no outline of their own. */
function surfacesOf(part: BuiltSolid, drawn: readonly DrawnStep[]): { made: Made[]; dress: Dress[]; unknown: boolean } {
  const made: Made[] = [], dress: Dress[] = [], used = new Map((part.consumed ?? []).map((c) => [c.name, c.steps]));
  const sketchOf = (step: string) => { const s = drawn.find((d) => d.name === step); return s && "sketch" in s ? drawn.find((d): d is DrawnSketch => d.kind === "sketch" && d.name === s.sketch) : undefined; };
  let order = 0, unknown = false;
  const turnedIn = (m: Bare, cut: boolean): Bare => (cut ? { ...m, off: (p) => -m.off(p), out: (p) => by(m.out(p), -1) } : m);
  const walk = (steps: Replay["steps"], cut: boolean) => { const from = made.length, dressed = dress.length; steps.forEach(({ feature: f, status }, i) => {
    if (status !== "ok") return;
    const loose = !("sourceName" in f), step = "sourceName" in f ? plainStep(String(f.sourceName)) : `Step ${i + 1}`, own = made.length;
    // A step dresses only its own part as it was then. An edge an earlier one had dressed has no surface here to try, so then it may always fit.
    const fits = (size: number) => { const sides = made.slice(from, own), any = unknown || dress.length > dressed; return (s: Surface, places: Vec3[]) => any || between(sides, s, size, places); };
    if (f.op === "combine") return walk(used.get(f.tool) ?? [], cut !== (f.mode === "cut"));
    if (f.op === "fillet") dress.push({ label: `${step} > round`, loose, order: order++, fits: fits(f.r), takes: (s) => s.kind !== "flat" && s.kind !== "other" && (s.kind !== "cylinder" || Math.abs(s.r - f.r) <= SAME) });
    else if (f.op === "chamfer") dress.push({ label: `${step} > bevel`, loose, order: order++, fits: fits(f.d), takes: (s) => s.kind === "flat" || s.kind === "cone" });
    else if (f.op === "shell") {
      // The inside of a wall is its outside moved in by the thickness, looking the other way.
      for (const m of made.slice(0, own)) made.push({ label: `${step} > inside ${m.label}`, loose: loose || m.loose, order: order++, key: m.key && (m.key.flat ? { ...m.key, at: add(m.key.at, m.out(m.key.at), -f.thickness) } : m.key), off: (p) => -m.off(p) - f.thickness, out: (p) => by(m.out(p), -1), on: (p) => m.on(add(p, m.out(p), f.thickness)) });
    } else {
      const sk = f.op === "drill" ? undefined : sketchOf(step), takes = f.op === "hole" || f.op === "drill" || ("mode" in f && f.mode === "cut");
      for (const m of madeBy(f, sk && itemAt(sk))) made.push({ ...turnedIn(m, cut !== takes), label: `${step} > ${m.label}`, loose: loose || m.loose, order: order++ });
      if (made.length === own) unknown = true; // a loft or a sweep
    }
  }); };
  walk(part.steps, false);
  return { made, dress, unknown };
}

const tuple = (p: { X(): number; Y(): number; Z(): number; delete(): void }): Vec3 => { const v: Vec3 = [p.X(), p.Y(), p.Z()]; p.delete(); return v; };
/** The circle through three places a third of a turn apart, met in that order: its middle, and the way it runs anticlockwise about. */
function ring(at: (turn: number) => Vec3): { centre: Vec3; axis: Vec3; r: number } {
  const [a, b, c] = [0, TURN / 3, 2 * TURN / 3].map(at) as [Vec3, Vec3, Vec3], centre = by(add(add(a, b), c), 1 / 3); // CAD: three places
  return { centre, axis: unit(cross(add(b, a, -1), add(c, a, -1))), r: gap(a, centre) };
}

/** The surfaces that lie on the plane or turn about the line of a face, by key; all of them for a face with no key. */
function lookup(made: Made[]): (k: Key | undefined) => Made[] {
  const ways = places(), spots = places(), known = new Map<string, Made[]>(), odd = made.filter((m) => !m.key);
  const key = ({ way, at, flat }: Key, k: number) => { const t = dot(way, at); return `${flat} ${ways(by(way, k))} ${spots(flat ? by(way, t) : add(at, way, -t))}`; };
  for (const m of made) if (m.key) for (const k of [1, -1]) { const at = key(m.key, k), here = known.get(at); if (here) here.push(m); else known.set(at, [m]); } // a line runs both ways
  return (k) => (k ? [...(known.get(key(k, 1)) ?? []), ...odd] : made);
}

const ROUND = { CYLINDRE: "cylinder", CONE: "cone", SPHERE: "sphere", TORUS: "torus" } as const;

/**
 * The faces, edges and corners of a finished solid. drawn: the design's list, so a face has the name its sketch gives the line
 * that made it; without it an outline's lines are numbered, which only a change of the outline itself can shift.
 * own: for each of the body's own faces in turn, which of these it is a piece of, by its place in faces.
 * shortcut: a loft's and a sweep's own faces, and the small flat ones the fold makes a round corner relief of, are found but only
 * numbered, name them when one can be drawn on.
 */
export function facesOf(part: BuiltSolid, drawn: readonly DrawnStep[] = []): Skin & { own: number[] } {
  if (!part.body) return { faces: [], edges: [], curves: [], corners: [], own: [] };
  const place = part.bent?.place, room = (v: Vec3) => (place ? toWorld(place, v) : v), way = (v: Vec3) => add(room(v), room([0, 0, 0]), -1);
  const { made, dress, unknown } = part.bent ? { made: bentSurfaces(part.bent, drawn), dress: [], unknown: false } : surfacesOf(part, drawn), on = lookup(made), solid = part.body.faces;
  type Kept = Omit<RawEdge, "sides"> & { middle: Vec3; shape: { isSame(o: never): boolean }; sides: Set<number> };
  const byHash = new Map<number, Kept[]>(), edges: Kept[] = [];
  const ofFace = solid.map((face, i) => face.edges.map((shape) => {
    const same = byHash.get(shape.hashCode) ?? [];
    let e = same.find((x) => x.shape.isSame(shape as never));
    if (!e) {
      const c = shape.curve.wrapped, from = c.FirstParameter(), to = c.LastParameter(), at = (t: number) => room(tuple(c.Value(t))), type = shape.geomType;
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
    const spots = [[0.5, 0.5], [0.1, 0.2], [0.8, 0.3], [0.3, 0.9]].map(([u, v]) => room(at(u!, v!))), p = spots[0]!, n = unit(way(face.normalAt([...at(0.5, 0.5)]).toTuple())); // CAD: shares of the face's own spread
    let surface: Surface = { kind: "other" };
    if (type === "PLANE") surface = { kind: "flat", at: p, normal: n };
    else if (type in ROUND) {
      const { centre, axis, r } = ring((t) => room(tuple(s.Value(uMin + t, (vMin + vMax) / 2)))); // CAD: the middle
      surface = { kind: ROUND[type as keyof typeof ROUND], centre, axis, r, hollow: dot(n, add(p, centre, -1)) < 0 };
    }
    const mids = ofFace[i]!.map((e) => e.middle), hits = new Map<string, Made[]>(); // both halves of a circle are one
    for (const m of on(surface.kind === "flat" ? { way: n, at: p, flat: true } : surface.kind === "cylinder" || surface.kind === "cone" ? { way: surface.axis, at: surface.centre, flat: false } : undefined))
      if (spots.every((q) => Math.abs(m.off(q)) <= SAME) && dot(m.out(p), n) > 0 && mids.some((q) => m.on(q))) hits.set(m.label, [...(hits.get(m.label) ?? []), m]);
    const could = [...hits.values()];
    if (could.length) {
      // Where an edge runs that only one of them reaches, that one made the face. Else any could have.
      const alone = could.length === 1 ? 0 : Math.min(...mids.map((q) => could.flatMap((ms, k) => (ms.some((m) => m.on(q)) ? [k] : []))).filter((l) => l.length === 1).map(([k]) => k!));
      const { label, order, loose } = could[Number.isFinite(alone) ? alone : 0]![0]!;
      return { label, order, sure: true, loose: loose || !Number.isFinite(alone), surface };
    }
    const might = dress.filter((d) => d.takes(surface)), fit = might.length > 1 ? might.filter((d) => d.fits(surface, [p, ...mids])) : might, from = fit[0] ?? might[0];
    return from ? { label: from.label, order: from.order, sure: true, loose: from.loose || unknown || fit.length !== 1, surface } : { label: part.nth ? `body ${part.nth} face` : "face", order: Infinity, sure: false, surface };
  });
  // The modeller's own seam down a round face has that one face on both sides, and is no edge.
  // Nor is a hair the fold of a bent plate leaves, whose ends and middle are one place.
  const hair = (e: Kept) => !!part.bent && gap(e.a, e.b) <= SAME && gap(e.a, e.middle) <= SAME;
  const [skin, own] = named(raw, edges.filter((e) => e.sides.size === 2 && !hair(e)).map(({ shape: _, middle: __, sides, ...e }) => ({ ...e, sides: [...sides] as [number, number] })), !!part.bent);
  return { ...skin, own };
}

// ---- plates and members, from the part itself

/** A plate's or a board's outline, thickness t, in its own frame. */
function slab(loops: Side[][], t: number, place: Placement): Skin {
  const at = (p: P2, z: number) => toWorld(place, [p[0], p[1], z]), Z = cross(place.x, place.y), way = (v: P2) => add(by(place.x, v[0]), place.y, v[1]);
  const faces: RawFace[] = [], edges: RawEdge[] = [];
  const face = (label: string, surface: Surface, loose?: boolean) => faces.push({ label, order: faces.length, sure: true, loose, surface }) - 1;
  const near = face("near", { kind: "flat", at: at([0, 0], t), normal: Z }), far = face("far", { kind: "flat", at: at([0, 0], 0), normal: by(Z, -1) });
  for (const loop of loops) {
    const sides = loop.map(({ seg: s, id, loose }) => face(id, s.kind === "line" ? { kind: "flat", at: at(s.a, 0), normal: way(out2(s, s.a)) }
      : { kind: "cylinder", centre: at(s.c, t / 2), axis: Z, r: Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]), hollow: !s.ccw }, loose)); // CAD: the middle of the thickness
    loop.forEach(({ seg: s }, i) => {
      for (const [z, cap] of [[t, near], [0, far]] as const) edges.push({ a: at(s.a, z), b: at(s.b, z), sides: [cap, sides[i]!], ...(s.kind === "arc" ? { round: { centre: at(s.c, z), axis: s.ccw ? Z : by(Z, -1) } } : {}) });
      edges.push({ a: at(s.a, 0), b: at(s.a, t), sides: [sides.at(i - 1)!, sides[i]!] });
    });
  }
  return named(faces, edges)[0];
}

/** A half-round notch taken out of the straight side its centre is on; the side is left in two. */
function bitten(outer: Side[], n: SheetPart["notches"][number], id: string): Side[] {
  const c: P2 = [n.x, n.y], i = outer.findIndex(({ seg }) => seg.kind === "line" && far2(seg, c) <= SAME), hit = outer[i];
  if (!hit) return outer;
  const { a, b } = hit.seg, [x, y] = out2(hit.seg, a), p: P2 = [c[0] + y * n.r, c[1] - x * n.r], q: P2 = [c[0] - y * n.r, c[1] + x * n.r]; // the side runs a quarter turn on from the way out
  const parts: Side[] = [{ ...hit, seg: line(a, p) }, { id, loose: true, seg: { kind: "arc", a: p, b: q, c, ccw: false } }, { ...hit, seg: line(q, b) }];
  return [...outer.slice(0, i), ...parts.filter(({ seg: s }) => Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > SAME), ...outer.slice(i + 1)];
}

function plateLoops(p: SheetPart, id: Called | undefined): Side[][] {
  const o = p.formed?.outline ?? p.outline, room = (q: P2) => toWorld(p.place, [q[0], q[1], 0]);
  const word = (s: Side): Side => { const hit = id?.(room(middle2(s.seg)), s.seg.kind === "arc" ? room(s.seg.c) : undefined); return hit === undefined ? s : { seg: s.seg, id: hit }; };
  const outer = o ? facing(loopSides(o.outer).map(word), false) : p.notches.reduce((l, n, i) => bitten(l, n, `notch ${i + 1}`), box(0, 0, p.w, p.h, p.r));
  const cuts = (o?.holes ?? []).map((h, i) => loopSides(h).map((s) => word({ ...s, id: `opening ${i + 1} ${s.id}` })));
  const cut = [...(p.formed ? [] : p.holes.map((h, i) => circle(h.x, h.y, h.d / 2, `hole ${i + 1}`).map((s) => ({ ...s, loose: true as const })).map((s) => (o ? word(s) : s)))), // CAD: a radius is half a diameter
    ...(p.formed ? [] : (p.slots ?? []).map((q, i) => box(q.x - q.w / 2, q.y - q.h / 2, q.x + q.w / 2, q.y + q.h / 2, q.r).map((s) => ({ ...s, id: `slot ${i + 1} ${s.id}`, loose: true as const }))))]; // CAD: half its size each way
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
    return { label, order: way < 0 ? WAYS.length : way, sure: true, loose: label.startsWith("notch "), surface: { kind: "flat", at: out(pts[0]!), normal: add(out(n), o, -1) } };
  });
  const pairs = new Map<string, typeof found>();
  for (const e of found) pairs.set(e.key, [...(pairs.get(e.key) ?? []), e]);
  const edges = [...pairs.values()].map(([e, f]): RawEdge => ({ a: out(e!.a), b: out(e!.b), sides: [tops.indexOf(face.top(e!.poly)), tops.indexOf(face.top(f!.poly))] }));
  // A grommet hole goes through the one wall it is in, which the pieces leave whole: from the face it is on to the first that looks back.
  p.features.filter((f) => f.kind === "grommet hole").forEach((f, k) => {
    const j = f.face[1] === "y" ? 1 : 2, up = f.face[0] === "+", top = up ? sectionOf(p)[j - 1]! : 0, way1 = up ? 1 : -1;
    const c: Vec3 = j === 1 ? [f.at, top, f.across] : [f.at, f.across, top], n: Vec3 = j === 1 ? [0, way1, 0] : [0, 0, way1];
    const under = polys.map((q, i) => ({ i, turn: dot(q.n, n), deep: dot(n, add(c, q.pts[0]!, -1)) })).filter(({ i, turn, deep }) => {
      const { n: m, pts } = polys[i]!, at = add(c, n, -deep);
      return Math.abs(turn) > 1 - 1e-9 && deep > -SAME && tops.includes(face.top(i)) && pts.every((a, t) => dot(cross(m, unit(add(pts[(t + 1) % pts.length]!, a, -1))), add(at, a, -1)) >= -SAME); // CAD: square to the hole but for rounding
    }).sort((x, y) => x.deep - y.deep);
    const inTo = under.find((u) => u.turn > 0), outOf = under.find((u) => u.turn < 0 && inTo && u.deep > inTo.deep), r = f.d / 2; // CAD: a radius is half a diameter
    if (!inTo || !outOf) return;
    const way = add(out(n), o, -1), at = (deep: number) => out(add(c, n, -deep)), side: Vec3 = add(out([1, 0, 0]), o, -1);
    const wall = raw.push({ label: `hole ${k + 1}`, order: WAYS.length + 1, sure: true, loose: true, surface: { kind: "cylinder", centre: at((inTo.deep + outOf.deep) / 2), axis: way, r, hollow: true } }) - 1; // CAD: the middle of the wall
    for (const u of [inTo, outOf]) { const centre = at(u.deep), a = add(centre, side, r); edges.push({ a, b: a, round: { centre, axis: way }, sides: [tops.indexOf(face.top(u.i)), wall] }); }
  });
  return named(raw, edges)[0];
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
