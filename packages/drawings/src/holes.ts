// Step 2.8k: the drilled holes of a modelled solid, in the words a shop reads. The Hole steps only say along which lines somebody
// drilled. Every size on the sheet is measured there on the finished solid, on the round walls that look at the line, so nothing an
// older step typed is ever said. What cannot be named for certain gets no size at all: the note says where to look.
import { cross, decimal, dimensionSize, type Vec3 } from "@gerarden-cad/core";
import { boxOf, volumeOf } from "@gerarden-cad/brep";
import type { Shape, ShopSolid } from "@gerarden-cad/shop";
import { drawCircle, makeCompound, makeCylinder, measureArea, Plane, type Sketch } from "replicad";
import { across, times } from "./plates.ts";

type Drill = Extract<NonNullable<ShopSolid["steps"]>[number], { op: "drill" }>;
/** A line somebody drilled along: a place on it, and its way out of the part. */
interface Line { at: Vec3; out: Vec3 }

const LEVEL = 1e-5; // CAD: inches; two heights nearer than this are one
const FINE = 1e-6; // CAD: inches, two radii or lines nearer than this are one; and the share of a wall that is measuring noise
const HAIR = 1e-4; // CAD: inches a cutter is taken narrower than its wall, so touching it is not cutting it
const add = (a: Vec3, b: Vec3, k = 1): [number, number, number] => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const xyz = (p: { x: number; y: number; z: number }): Vec3 => [p.x, p.y, p.z];

/** The lines of a solid's Hole steps, a row's and a mirror's too, each once however often it was drilled. */
function linesOf(s: ShopSolid): Line[] {
  const all = (s.steps ?? []).filter((f): f is Drill => f.op === "drill").flatMap(({ plane: { origin, x, normal }, circles, copies, mirror }) => {
    const y = cross(normal, x), line = (u: number, v: number, more: Vec3 = [0, 0, 0]): Line => ({ at: add(add(add(origin, x, u), y, v), more), out: normal });
    return circles.flatMap((c) => copies ? Array.from({ length: copies.row.n }, (_, i) => line(c.x, c.y, add([0, 0, 0], copies.row.step, i)))
      : [line(c.x, c.y), ...(mirror ? [mirror.axis === "x" ? line(2 * mirror.at - c.x, c.y) : line(c.x, 2 * mirror.at - c.y)] : [])]); // CAD: as far on the other side
  });
  const same = (a: Line, b: Line) => Math.hypot(...cross(a.out, b.out)) < FINE && Math.hypot(...cross(a.out, add(a.at, b.at, -1))) < FINE;
  return all.filter((a, i) => !all.slice(0, i).some((b) => same(a, b)));
}

/** A face as places on it and along its edges. looks: the way it faces at the first of them. */
interface Read { type: string; area: number; on: Vec3[]; looks: Vec3; edges: Vec3[][] }
const readFaces = (body: Shape): Read[] => body.faces.flatMap((f) => (f.geomType === "PLANE" ? [] : [{
  type: f.geomType, area: measureArea(f), on: [[0.1, 0.2], [0.4, 0.8], [0.6, 0.3], [0.9, 0.7]].map(([u, v]) => xyz(f.pointOnSurface(u!, v!))), looks: xyz(f.normalAt(f.pointOnSurface(0.1, 0.2))), // CAD: shares of the face, spread over it
  edges: f.edges.map((e) => Array.from({ length: 17 }, (_, i) => xyz(e.pointAt(i / 16)))), // CAD: shares of the edge
}]));

/** A round wall about a line, from its low end to its high one along the way out. slope: how much wider each inch out, 0 for a straight one. flat: the heights at which it has a level edge. */
interface Wall { lo: number; hi: number; low: number; high: number; slope: number; area: number; flat: number[] }
const whole = ({ lo, hi, low, high, area }: Wall) => { const full = Math.PI * (low + high) * Math.hypot(hi - lo, high - low); return Math.abs(area - full) <= FINE * full; }; // CAD: the area of a cone's side
/** The walls that look at a line, those that are one surface joined, from the lowest up. Undefined when a face that is neither straight nor a cone goes on from one. */
function wallsAt({ at, out }: Line, faces: readonly Read[]): Wall[] | undefined {
  const up = (p: Vec3) => dot(add(p, at, -1), out), off = (p: Vec3) => Math.hypot(...add(add(p, at, -1), out, -up(p))), walls: Wall[] = [];
  for (const f of faces) {
    if (f.type !== "CYLINDRE" && f.type !== "CONE") continue;
    const p = f.on[0]!, s = f.on.map(up), r = f.on.map(off), [i, j] = [s.indexOf(Math.min(...s)), s.indexOf(Math.max(...s))], slope = f.type === "CONE" ? (r[j]! - r[i]!) / (s[j]! - s[i]!) : 0;
    const wide = (h: number) => r[i]! + slope * (h - s[i]!);
    if (s.some((h, k) => Math.abs(wide(h) - r[k]!) > FINE) || dot(f.looks, add(add(p, at, -1), out, -up(p))) >= 0) continue;
    const ends = f.edges.flat().map(up), lo = Math.min(...ends), hi = Math.max(...ends);
    walls.push({ lo, hi, low: wide(lo), high: wide(hi), slope, area: f.area, flat: f.edges.map((e) => e.map(up)).filter((e) => Math.max(...e) - Math.min(...e) < LEVEL).map((e) => e[0]!) });
  }
  walls.sort((a, b) => a.lo - b.lo);
  const joined: Wall[] = [];
  for (const w of walls) {
    const one = joined.find((o) => w.lo < o.hi + LEVEL && Math.abs(o.slope - w.slope) < FINE && Math.abs(o.low + o.slope * (w.lo - o.lo) - w.low) < FINE);
    if (!one) { joined.push(w); continue; }
    if (w.hi > one.hi) Object.assign(one, { hi: w.hi, high: w.high });
    one.area += w.area; one.flat.push(...w.flat);
  }
  const odd = faces.some((f) => f.type !== "CYLINDRE" && f.type !== "CONE" && f.edges.some((e) => joined.some((w) => e.every((p) => up(p) > w.lo - LEVEL && up(p) < w.hi + LEVEL && Math.abs(off(p) - w.low - w.slope * (up(p) - w.lo)) < LEVEL))));
  return odd ? undefined : joined;
}

/** A cutter's path along a line, from one height to another. */
interface Path { line: Line; from: number; to: number; low: number; high: number }
/** Where along each path there is steel of the body, as runs of heights. All paths clear of each other are asked at once: one at a time, 200 holes took 34 s. */
function steelIn(body: Shape, paths: readonly Path[]): [number, number][][] {
  const boxes = paths.map(({ line: { at, out }, from, to, low, high }) => [0, 1, 2].map((k) => { const [a, b, r] = [at[k]! + from * out[k]!, at[k]! + to * out[k]!, Math.max(low, high)]; return [Math.min(a, b) - r, Math.max(a, b) + r] as const; })), found = paths.map((): [number, number][] => []);
  const turns: number[][] = [];
  paths.forEach((_, i) => { const free = turns.find((t) => t.every((j) => boxes[i]!.some(([lo, hi], k) => lo > boxes[j]![k]![1] || hi < boxes[j]![k]![0]))); if (free) free.push(i); else turns.push([i]); }); // CAD: low and high of a box
  const solid = ({ line: { at, out }, from, to, low, high }: Path) => {
    if (low === high) return makeCylinder(low, to - from, add(at, out, from), [...out]);
    const ring = (h: number, r: number) => drawCircle(r).sketchOnPlane(new Plane(add(at, out, h), null, [...out])) as Sketch;
    return ring(from, low).loftWith(ring(to, high), { ruled: true });
  };
  for (const turn of turns) for (const piece of body.clone().intersect(makeCompound(turn.map((i) => solid(paths[i]!))) as Shape, { simplify: false }).solids) {
    if (volumeOf(piece) < 1e-9) continue; // CAD: cubic inches, no steel
    const b = boxOf(piece), low: Vec3 = [b[0], b[2], b[4]], high: Vec3 = [b[1], b[3], b[5]], i = turn.find((n) => boxes[n]!.every(([lo, hi], k) => { const m = (low[k]! + high[k]!) / 2; return m >= lo && m <= hi; }))!; // CAD: a box is x0 x1 y0 y1 z0 z1, and its middle
    const { at, out } = paths[i]!.line, ends = [low, high].map((p) => dot(add(p, at, -1), out)); // a hole runs along X, Y or Z
    found[i]!.push([Math.min(...ends), Math.max(...ends)]);
  }
  return found;
}

const LOST = "lost";
/**
 * Walls that stand in one run of air along their line, as one hole in words; undefined when they are no hole the shop has a name
 * for. air: from its low end to its high one, endless where nothing closes it.
 */
function named(walls: readonly Wall[], [under, over]: readonly [number, number], out: Vec3): string | undefined {
  const k = out.findIndex((v) => Math.abs(v) > 0.5), front = (k === 1 ? -out[1] : out[k]!) > 0; // CAD: the axis it runs along; the sheet looks from the front, the right and the top
  // The way in from outside is tried first, and of two the one a view looks at.
  for (const way of (front ? over === Infinity : under !== -Infinity) ? [1, -1] : [-1, 1]) {
    const up = way === 1, run = walls.map((w) => (up ? { ...w, top: w.hi, foot: w.lo, mouth: w.high, neck: w.low } : { ...w, top: -w.lo, foot: -w.hi, mouth: w.low, neck: w.high })).sort((a, b) => b.top - a.top);
    const [first, second] = run, [ceiling, floor] = up ? [over, under] : [-under, -over], level = (w: Wall, h: number) => w.flat.some((f) => Math.abs((up ? f : -f) - h) < LEVEL);
    const top = second && first!.mouth > second.mouth + FINE ? first! : undefined, pilot = top ? run.slice(1) : run, d = pilot[0]!.neck, last = pilot.at(-1)!, start = first!.top;
    if (ceiling - start < LEVEL || pilot.some((w) => w.slope || Math.abs(w.neck - d) > FINE)) continue;
    if (top && (Math.abs(top.foot - pilot[0]!.top) > LEVEL || (top.slope && Math.abs(top.neck - d) > LEVEL))) continue;
    const open = ceiling === Infinity && floor === -Infinity, stops = last.foot - floor < LEVEL;
    if (!open && !stops && pilot.some((w, i) => i > 0 && pilot[i - 1]!.foot - w.top > LEVEL)) continue;
    // A depth is measured from a level edge to a level edge, or not said.
    if ((stops && !level(last, last.foot)) || ((stops || top) && !level(first!, start)) || (top && !top.slope && !level(top, top.foot))) continue;
    const side = [["right", "left"], ["back", "front"], ["top", "bottom"]][k]![out[k]! * way > 0 ? 0 : 1]!, seen = up === front && ceiling === Infinity;
    return [
      `${across(2 * d)} ${open ? "through" : stops ? `x ${dimensionSize(start - last.foot)} deep` : "through one wall"}`, // CAD: a diameter
      ...(top ? [top.slope ? `countersink ${across(2 * top.mouth)} at ${decimal(Math.atan(Math.abs(top.slope)) * 360 / Math.PI)} degrees` : `counterbore ${across(2 * top.mouth)} x ${dimensionSize(start - top.foot)} deep`] : []), // CAD: diameters, and the whole angle of a cone in degrees
      ...(run.every(whole) ? [] : ["its wall not whole all round"]),
      ...(seen || (open && !top) ? [] : [`from the ${side}`]),
    ].join(", ");
  }
  return undefined;
}

/** The holes drilled in one solid of a group, each kind once with how many, in the order they were made. */
export function holeNotes(g: readonly ShopSolid[]): string[] {
  // The solids of a group are one shape, but one may have a round opening of its sketch where another has a hole: the one with most says most.
  const { s, lines } = g.map((x) => ({ s: x, lines: linesOf(x) })).reduce((a, b) => (b.lines.length > a.lines.length ? b : a));
  if (!lines.length) return [];
  const body = s.shapes[0]!, faces = readFaces(body), box = boxOf(body), far = 1 + Math.max(...lines.flatMap(({ at }) => box.map((v, i) => Math.abs(v - at[i >> 1]!)))); // CAD: a box is x0 x1 y0 y1 z0 z1, and an inch past it from the furthest line
  const read = lines.map((line) => ({ line, walls: wallsAt(line, faces) }));
  // The narrowest cutter goes along the whole line, to find what closes it; then each wider wall's own cutter along that
  // wall and on to the next one, or all the way out: a wider top or a way through is only one when its cutter gets there.
  const paths = read.map(({ line, walls }): Path[] => {
    if (!walls?.length) return [];
    const r = Math.min(...walls.flatMap((w) => [w.low, w.high])) - HAIR;
    return [{ line, from: -far, to: far, low: r, high: r }, ...walls.filter((w) => Math.max(w.low, w.high) - HAIR > r).flatMap((w): Path[] => {
      const to = Math.min(far, ...walls.map((n) => n.lo).filter((h) => h > w.hi - LEVEL)), from = Math.max(-far, ...walls.map((n) => n.hi).filter((h) => h < w.lo + LEVEL)), wide = Math.max(w.low, w.high) - HAIR;
      if (!w.slope) return [{ line, from, to, low: wide, high: wide }];
      return [{ line, from: w.lo, to: w.hi, low: w.low - HAIR, high: w.high - HAIR }, ...(w.slope > 0 ? [{ line, from: w.hi, to, low: wide, high: wide }] : [{ line, from, to: w.lo, low: wide, high: wide }]).filter((x) => x.to - x.from > LEVEL)];
    })];
  });
  const steel = steelIn(body, paths.flat()), count = new Map<string, number>();
  read.forEach(({ line, walls }, i) => {
    const [along = [], ...inWalls] = steel.splice(0, paths[i]!.length);
    if (walls && !walls.length) return; // nothing is left of it
    let said: (string | undefined)[] = [undefined];
    if (walls && inWalls.flat().every(([lo, hi]) => along.some(([a, b]) => a < lo + LEVEL && b > hi - LEVEL)) && !walls.some((w) => along.some(([a, b]) => a < w.hi - LEVEL && b > w.lo + LEVEL))) {
      const airs = new Map<string, { air: [number, number]; walls: Wall[] }>();
      for (const w of walls) {
        const air: [number, number] = [Math.max(-Infinity, ...along.map(([, b]) => b).filter((b) => b < w.lo + LEVEL)), Math.min(Infinity, ...along.map(([a]) => a).filter((a) => a > w.hi - LEVEL))], here = airs.get(String(air));
        if (here) here.walls.push(w); else airs.set(String(air), { air, walls: [w] });
      }
      said = [...airs.values()].flatMap(({ air, walls: ws }) => {
        const one = named(ws, air, line.out);
        if (one !== undefined) return [one];
        // Walls with air between them that are no one hole are each a hole through its own.
        const groups: Wall[][] = [];
        for (const w of ws) { const g0 = groups.at(-1); if (g0 && w.lo < Math.max(...g0.map((x) => x.hi)) + LEVEL) g0.push(w); else groups.push([w]); }
        const tops = groups.map((x) => Math.max(...x.map((w) => w.hi)));
        return groups.length > 1 ? groups.map((x, n) => named(x, [tops[n - 1] ?? air[0], groups[n + 1]?.[0]!.lo ?? air[1]], line.out)) : [undefined];
      });
    }
    // A line with anything on it that has no name says no size at all.
    for (const text of said.includes(undefined) ? [LOST] : said as string[]) count.set(text, (count.get(text) ?? 0) + 1);
  });
  const each = g.length > 1 ? " in each" : "";
  return [...count].map(([text, n]) => (text === LOST ? `Drilled in ${n} ${n > 1 ? "places" : "place"}${each}, but not as a plain round hole: take every size there from the STEP file in Exports.` : `${n > 1 ? "Holes" : "Hole"}${each}: ${times(n)}${text}.`));
}
