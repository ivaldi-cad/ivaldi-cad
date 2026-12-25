// Step 2.8c: how each modelled solid meets the parts beside it, on their real shapes: a round bar in a tube, a hole in a plate.
// runChecks is plain arithmetic, runs in the browser too and cannot wait for the kernel, so the kernel's part of the check runs
// here, beside the measuring (solids.ts), and runChecks reads what was found (core solids.ts). The limits are its own.
// Anything the kernel is not sure of leaves the solid not checked, with the reason. It is never called clear.
import { cast, DistanceTool, getOC, makeCompound, makeVertex, measureDistanceBetween, Transformation, type Shape3D } from "replicad";
import * as brep from "@gerarden-cad/brep";
import { cross, solidId, worldBox, type Box, type Part, type SheetPart, type SolidCheck, type SolidMeet } from "@gerarden-cad/core";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { near, OVERLAP_IN3, PENETRATION_IN, TOUCH_IN } from "@gerarden-cad/geom";

const NONE = 1e-9; // CAD: cubic inches; less than a billionth is no overlap
const NUDGE = [0.0003, 0.00021, 0.00025] as const; // CAD: inches, well under the touch limit and along no drawing's direction
const NEAR = 0.9; // CAD: within a tenth of the limit, on the low side
const HOLLOW = 3 * Math.sqrt(3); // CAD: a shape with no hollow in it is never wider than this many times twice its volume over its skin

const FLAT_MESH = { tolerance: 0.001, angularTolerance: 0.1 }, ROUND_MESH = { tolerance: 5e-5, angularTolerance: 0.05 }; // CAD: inches and radians
const ACROSS = [0.02, 0.26, 0.5, 0.74, 0.98], ALONG = Array.from({ length: 24 }, (_, i) => (i + 0.5) / 24); // CAD: where on a face, as shares of it: a round one is asked every 15 degrees

/** near: the depth is worked out on round faces, and so close under the limit that it may be over. */
export interface Meeting { volume: number; depth: number; gap: number; near?: true }

/** The narrowest a shape is across any of its own faces. */
function widthOf(s: Shape3D, fine: typeof FLAT_MESH): number {
  const { vertices: v, triangles: t } = s.mesh(fine);
  const at = (i: number) => [v[3 * i]!, v[3 * i + 1]!, v[3 * i + 2]!] as const; // CAD: three numbers a corner
  const ways = new Map<string, readonly [number, number, number]>();
  for (let i = 0; i < t.length; i += 3) { // CAD: three corners a triangle
    const [a, b, c] = [at(t[i]!), at(t[i + 1]!), at(t[i + 2]!)];
    const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), l = Math.hypot(...n);
    if (l > 0) ways.set(n.map((x) => (x / l).toFixed(3)).join(), [n[0] / l, n[1] / l, n[2] / l]); // CAD: ways nearer than this are one
  }
  if (!ways.size) throw new Error("the shared piece has no skin");
  let wide = Infinity;
  for (const n of ways.values()) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < v.length; i += 3) { const d = v[i]! * n[0] + v[i + 1]! * n[1] + v[i + 2]! * n[2]; lo = Math.min(lo, d); hi = Math.max(hi, d); } // CAD: three numbers a corner
    wide = Math.min(wide, hi - lo);
  }
  return wide;
}

/** How thick a thin wrapped piece is at its thickest: from a point on one face to the nearest other face. Its ends are nearer than that to its walls, so they never decide it.
 * shortcut: every face is asked at 120 points, so a wrapped piece of hundreds of faces takes seconds; ask fewer when a design has one. */
function thickest(s: Shape3D): number {
  const faces = s.faces, tool = new DistanceTool();
  let most = 0;
  for (const [i, face] of faces.entries()) {
    const others = makeCompound(faces.filter((_, k) => k !== i).map((f) => f.clone())); // it uses up what it is given
    for (const u of ALONG) for (const v of ACROSS) {
      const p = makeVertex(face.pointOnSurface(u, v)), d = tool.distanceBetween(p, others);
      if (d > most && tool.distanceBetween(p, face) < 1e-6) most = d; // CAD: inches; a point of the surface past the face's own edge is no point of the piece
      p.delete();
    }
  }
  return most;
}

/**
 * How far one part goes into the other, from the piece they share: the narrowest it is across any of its own faces, as the
 * check of today's parts takes it. A piece wrapped round something, like the skin of a tight bar in its hole, is wide
 * every way and still thin, so there it is the thickness. exact: every face is flat, so there is nothing to miss.
 */
function depthOf(piece: Shape3D): { depth: number; exact: boolean } {
  let depth = 0, exact = true;
  for (const s of piece.solids) {
    const { volume, area } = brep.measure(s);
    if (volume <= NONE) continue;
    const flat = s.faces.every((f) => f.geomType === "PLANE"), thick = 2 * volume / area;
    let wide = widthOf(s, FLAT_MESH);
    if (!flat && wide < 5 * PENETRATION_IN) wide = widthOf(s, ROUND_MESH); // CAD: near the limit, the low point of a round face counts
    const hollow = wide > HOLLOW * thick;
    depth = Math.max(depth, hollow ? Math.min(wide, Math.max(thick, thickest(s))) : wide);
    exact &&= flat && !hollow;
  }
  return { depth, exact };
}

const shared = (a: Shape3D, b: Shape3D) => { const piece = a.intersect(b); return { piece, volume: piece.solids.length ? brep.volumeOf(piece) : 0 }; };

function meetOnce(a: Shape3D, b: Shape3D): Meeting | null {
  const { piece, volume } = shared(a, b), whole = brep.volumeOf(a);
  if (volume > NONE) {
    // Two operations must agree: what is left of a, and what they share, are the whole of it.
    const rest = a.cut(b), left = rest.solids.length ? brep.volumeOf(rest) : 0;
    if (Math.abs(whole - left - volume) > Math.max(1e-6, 1e-4 * volume, 1e-7 * whole)) return null; // CAD: cubic inches, and shares of a measured volume
    const { depth, exact } = depthOf(piece);
    return { volume, depth, gap: 0, ...(!exact && volume <= OVERLAP_IN3 && depth <= PENETRATION_IN && depth > NEAR * PENETRATION_IN ? { near: true as const } : {}) };
  }
  const gap = measureDistanceBetween(a, b);
  if (gap > TOUCH_IN) return { volume: 0, depth: 0, gap };
  // They touch, or the kernel missed what they share, which it does where faces only just meet. Moved a hair, a touch is still
  // a hair deep at most, and a missed overlap shows.
  const moved = shared(a, b.clone().translate(...NUDGE) as Shape3D);
  return depthOf(moved.piece).depth > PENETRATION_IN / 2 ? null : { volume: 0, depth: 0, gap };
}

/** What two shapes share, how deep, and the gap between them: the same whichever is given first. Null when the kernel's answers do not agree. */
export function meeting(a: Shape3D, b: Shape3D): Meeting | null {
  // One order for both ways round, so the kernel is asked the same question.
  const key = (s: Shape3D) => [brep.volumeOf(s), ...brep.boxOf(s)], ka = key(a), kb = key(b), i = ka.findIndex((x, k) => x !== kb[k]);
  const [p, q] = i >= 0 && ka[i]! < kb[i]! ? [b, a] : [a, b];
  for (const [x, y] of [[p, q], [q, p]] as const) {
    try { const m = meetOnce(x, y); if (m) return m; } catch { /* the kernel throws on some shapes: try them the other way round */ }
  }
  return null;
}

/** Does a loose board stand level on the other shape, or it on the board? Moved the touch limit up or down, they share a flat, level piece. */
function bearsOn(board: Shape3D, other: Shape3D, gap: number): boolean {
  return [1, -1].some((way) => { // CAD: up, then down
    const { piece, volume } = shared(board.clone().translate(0, 0, way * (TOUCH_IN + gap)) as Shape3D, other);
    if (volume <= 0) return false;
    const [x0, x1, y0, y1, z0, z1] = brep.boxOf(piece);
    return z1 - z0 <= 2 * TOUCH_IN + 1e-9 && x1 - x0 > 2 * TOUCH_IN && y1 - y0 > 2 * TOUCH_IN; // CAD: as contact() in geom interference.ts
  });
}

/** What is wrong with a solid's surface, or undefined when it is one closed, sound solid. */
export function unsound(s: Shape3D): string | undefined {
  const oc = getOC(), check = new oc.BRepCheck_Analyzer(s.wrapped);
  try {
    if (s.solids.length !== 1) return s.solids.length ? `it is ${s.solids.length} separate solids` : "its surface is open, so it is not a solid";
    const walk = new oc.TopExp_Explorer(s.wrapped, oc.TopAbs_ShapeEnum.TopAbs_SHELL, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    try { for (; walk.More(); walk.Next()) if (!oc.BRep_Tool.IsClosed(walk.Current())) return "its surface is open"; } finally { walk.delete(); }
    if (!check.IsValid()) return "its surface is bad: faces that cross or do not meet";
    if (!(brep.volumeOf(s) > 0)) return "its surface is inside out";
    return undefined;
  } finally { check.delete(); }
}

// What was worked out for the same shapes is not worked out again: on screen every change asks about the whole design.
const MOST = 2000; // CAD: shapes and pairs kept, some designs' worth
const keyed = (key: string) => `${activeRules().key} ${key}`; // a part names its stock, and the rules say how thick that is
const shapes = new Map<string, Shape3D>(), pairs = new Map<string, (Meeting & { bears: boolean }) | null>();
function kept<T>(from: Map<string, T>, of: string, make: () => T): T {
  const key = keyed(of);
  if (from.has(key)) return from.get(key)!;
  if (from.size >= MOST) from.clear();
  const made = make();
  from.set(key, made);
  return made;
}

/** A folded plate where it stands. The kernel's own frame change, from the plate's flat frame to its place. */
function folded(p: SheetPart): Shape3D {
  const { o, x, y } = p.place, flat = brep.foldedSolid(p.sheetMetal!.geom, true);
  return cast(new Transformation().coordSystemChange({ origin: [...o], xDir: [...x], zDir: [...cross(x, y)] }, "reference").transform(flat.wrapped)) as Shape3D;
}
const boxShape = ([x0, x1, y0, y1, z0, z1]: Box): Shape3D =>
  brep.runFeatures([{ op: "extrude", plane: { origin: [0, 0, z0], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [x0, y0, x1, y1] } }, depth: z1 - z0, mode: "new" }]);

const ROUND = new Set(["bolt", "bolt head", "nut", "pin", "magnet"]); // the names of the round bodies of a bought item (part.ts ItemBody)

/**
 * A round body as the round bar its box holds: along the one side that is not like the other two, as wide as those. A head
 * or a nut is taken as round as its box is wide, which holds a washer that wide and the corners of a hex head on it.
 * Undefined when no two sides are alike, or all three are: then the box is kept, which is never smaller than the part.
 */
function roundBar(box: Box): (() => Shape3D) | undefined {
  const long = [0, 1, 2].map((i) => box[2 * i + 1]! - box[2 * i]!), like = (i: number, j: number) => Math.abs(long[i]! - long[j]!) < 1e-6; // CAD: inches, float noise on a box's sides
  const axes = [0, 1, 2].filter((i) => like((i + 1) % 3, (i + 2) % 3)), [axis] = axes; // CAD: three axes
  if (axes.length !== 1 || axis === undefined) return undefined; // CAD: one side unlike the two that are alike
  const u = (axis + 1) % 3, w = (axis + 2) % 3, unit = (i: number) => [0, 1, 2].map((k) => +(k === i)) as [number, number, number]; // CAD: three axes
  const origin: [number, number, number] = [0, 0, 0]; // CAD: the world's origin, moved to the bar's low end
  origin[axis] = box[2 * axis]!; // CAD: a box is x0 x1 y0 y1 z0 z1
  return () => brep.runFeatures([{ op: "extrude", plane: { origin, x: unit(u), normal: unit(axis) }, region: { outer: { circle: { x: (box[2 * u]! + box[2 * u + 1]!) / 2, y: (box[2 * w]! + box[2 * w + 1]!) / 2, r: (long[u]!) / 2 } } }, depth: long[axis]!, mode: "new" }]); // CAD: the middle of the two alike sides, half their width
}

/** Another part as the check meets it: where it may be, and its bodies, made only when something is near. key: the same key is the same shape. faces: how many a body of a bought part has. */
interface Other { id: string; name: string; board: boolean; box: readonly number[]; bodies: { key: string; make: () => Shape3D }[]; faces?: number }
function others(parts: readonly Part[]): Other[] {
  return parts.flatMap((p): Other[] => {
    const { id, name } = p;
    // shortcut: a bought item is the box or boxes the checks know it by, but for its round bodies (steps 2.36 and 2.49); give a
    // hinge or a handle its own shape when a solid is made to take one.
    if (p.shape === "item") return (p.bodies ?? []).map(({ what, box }) => {
      const round = ROUND.has(what) ? roundBar(box) : undefined;
      return { id, name, board: false, box, bodies: [{ key: `${round ? "round" : "box"} ${box.join()}`, make: round ?? (() => boxShape(box)) }] };
    });
    const { id: _i, name: _n, where: _w, role: _r, assembly: _a, finish: _f, color: _c, ...shape } = p, key = JSON.stringify(shape);
    const bent = p.shape === "sheet" && p.sheetMetal ? p : undefined;
    return [{ id, name, board: p.shape === "board", box: worldBox(p), bodies: [{ key, make: () => (bent ? folded(bent) : brep.solid(p)) }] }];
  });
}

/** A solid as the modeller built it. key: the steps that made it, for the same steps make the same shape. left: a step of it that did not work, and why.
 * bought: one body of a bought part, whose bodies all have its name, and what is wrong with the part's surface. Its file was looked at as it was read. */
export interface Modelled { name: string; key: string; shape: Shape3D; left?: string | undefined; bought?: { bad?: string | undefined } }

/**
 * The most the checks do for bought parts, whose files nobody drew to be quick: a body of 1500 faces took 31 s against one plate, one of 500 took 6 s.
 * shortcut: the modeller cannot be stopped inside a pair, so these are looked at between pairs. In the server the checks now run
 * on a thread of their own (step 2.37), so these could be raised there; a command still waits on them.
 */
const BOUGHT_MOST = { faces: 1000, seconds: 15 }; // CAD: from timing them, docs/steps/2.4a.md

/**
 * Every solid against every part and every other solid. The parts that hold no solid are the business of analyse() in geom.
 * stop: asked before each pair, and throws when nobody waits for the answer any more.
 */
export function checkSolids(solids: readonly Modelled[], parts: readonly Part[], stop: () => void = () => {}): Map<string, SolidCheck> {
  const found = new Map<string, SolidCheck>();
  const beside = others(parts);
  const each = solids.map((s): Other => ({ id: solidId(s.name), name: s.name, board: false, box: brep.boxOf(s.shape), bodies: [{ key: s.key, make: () => s.shape }], ...(s.bought ? { faces: s.shape.faces.length } : {}) }));
  const sound = solids.map((s) => { if (s.bought) return s.bought.bad; try { return unsound(s.shape); } catch { return "its surface cannot be read"; } });
  const all = new Map(solids.map((s) => [s.name, new Map<string, SolidMeet>()]));
  solids.forEach((s, i) => found.set(s.name, { meets: [], ...(sound[i] ? { bad: sound[i], why: sound[i] } : s.left !== undefined ? { why: s.left } : {}) }));
  const tooNear = (name: string, other: string, depth: number) => { const c = found.get(name)!; c.near = true; c.why ??= `it goes into ${other} by about ${depth.toFixed(5)} in, too near the limit of ${PENETRATION_IN} to tell`; }; // CAD: decimals shown
  const unsure = (name: string, other: string) => { const c = found.get(name)!; c.why ??= `the modeller cannot tell how it meets ${other}`; };
  const began = performance.now();
  /** Why a pair with a bought part in it is not tried, as said of x. */
  const tooSlow = (x: Other, y: Other): string | undefined => {
    const big = [x, y].find((o) => (o.faces ?? 0) > BOUGHT_MOST.faces);
    if (big) return `trying it against ${y.name} takes too long: ${big === x ? "it" : big.name} has ${big.faces} faces, and the most is ${BOUGHT_MOST.faces}`;
    return (x.faces ?? y.faces) !== undefined && performance.now() - began > BOUGHT_MOST.seconds * 1000 ? `there was no time to try it against ${y.name}: the checks stop at ${BOUGHT_MOST.seconds} s` : undefined; // CAD: milliseconds
  };
  solids.forEach((s, i) => {
    const a = each[i]!, meets = all.get(s.name)!;
    if (sound[i]) { for (const b of each.slice(i + 1)) if (near(a.box, b.box, TOUCH_IN)) unsure(b.name, s.name); return; }
    for (const b of [...each.slice(i + 1), ...beside]) {
      if (b.id === a.id || !near(a.box, b.box, TOUCH_IN)) continue; // the bodies of one bought part are one thing
      const other = b.id.startsWith("solid:") ? b.name : undefined;
      if (other !== undefined && found.get(other)!.bad) { unsure(s.name, other); continue; }
      for (const body of b.bodies) {
        stop();
        const pair = `${a.bodies[0]!.key}|${body.key}`, slow = pairs.has(keyed(pair)) ? undefined : tooSlow(a, b);
        if (slow) { found.get(s.name)!.why ??= slow; if (other !== undefined) found.get(other)!.why ??= tooSlow(b, a); continue; }
        const m = kept(pairs, pair, () => {
          try {
            const shape = other === undefined ? kept(shapes, body.key, body.make) : body.make(), met = meeting(s.shape, shape);
            return met && { ...met, bears: b.board && met.gap <= TOUCH_IN && bearsOn(shape, s.shape, met.gap) };
          } catch { return null; } // a shape the modeller cannot make
        });
        if (!m) { unsure(s.name, b.name); if (other !== undefined) unsure(other, s.name); continue; }
        if (m.gap > TOUCH_IN) continue;
        if (m.near) for (const [x, y] of [[s.name, b.name], ...(other === undefined ? [] : [[other, s.name]])] as [string, string][]) tooNear(x, y, m.depth);
        const was = meets.get(b.id);
        meets.set(b.id, { a: a.id, b: b.id, volume: (was?.volume ?? 0) + m.volume, depth: Math.max(was?.depth ?? 0, m.depth), touch: true, bears: !!was?.bears || m.bears });
      }
    }
  });
  for (const [name, meets] of all) found.get(name)!.meets.push(...meets.values());
  return found;
}
