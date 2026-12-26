// Step 2.8k: the drilled holes of a modelled solid, in the words a shop reads. Which holes there are comes from the Hole steps the
// solid was built by; what is said of each is held against the built solid, so a hole that lost its steel is not on the sheet, and
// one that a sketch off the face, or a later step, made shallower says the depth that is there.
import { COUNTERSINK, cross, decimal, dimensionSize, type Vec3 } from "@gerarden-cad/core";
import { boxOf, volumeOf } from "@gerarden-cad/brep";
import type { Shape, ShopSolid } from "@gerarden-cad/shop";
import { makeCompound, makeCylinder } from "replicad";
import { across, times } from "./plates.ts";

type Step = NonNullable<ShopSolid["steps"]>[number];
type Drill = Extract<Step, { op: "drill" }>;
/** One round hole: the middle of its circle in the room, the way out of the part its sketch looks, and its step's sizes. */
interface Hole extends Pick<Drill, "depth" | "counterbore" | "countersink"> { at: Vec3; out: Vec3; d: number }

const SAME = 1e-4; // CAD: inches; a sketch put on a face is kept to 4 decimals, and so is a size on paper
const RIM = 0.01; // CAD: inches past the end of a hole that are looked at
const add = (a: Vec3, b: Vec3, k = 1): [number, number, number] => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const xyz = (p: { x: number; y: number; z: number }): Vec3 => [p.x, p.y, p.z];

const drills = (s: ShopSolid) => (s.steps ?? []).filter((f): f is Drill => f.op === "drill");
/** Every hole of a Hole step, a row's and a mirror's too. */
function holesOf({ plane: { origin, x, normal }, circles, copies, mirror, depth, counterbore, countersink }: Drill): Hole[] {
  const y = cross(normal, x), hole = (u: number, v: number, d: number, more: Vec3 = [0, 0, 0]): Hole => ({ at: add(add(add(origin, x, u), y, v), more), out: normal, d, depth, counterbore, countersink });
  return circles.flatMap((c) => copies ? Array.from({ length: copies.row.n }, (_, i) => hole(c.x, c.y, c.d, add([0, 0, 0], copies.row.step, i)))
    : [hole(c.x, c.y, c.d), ...(mirror ? [mirror.axis === "x" ? hole(2 * mirror.at - c.x, c.y, c.d) : hole(c.x, 2 * mirror.at - c.y, c.d)] : [])]); // CAD: as far on the other side
}

/** A round face that looks at its own middle: places on it, and its edges as places along them. */
interface Round { cone: boolean; on: Vec3[]; edges: { long: number; on: Vec3[] }[]; looks: Vec3 }
const roundFaces = (body: Shape): Round[] => body.faces.flatMap((f) => (f.geomType === "CYLINDRE" || f.geomType === "CONE" ? [{
  cone: f.geomType === "CONE", on: [[0.1, 0.2], [0.4, 0.8], [0.6, 0.3], [0.9, 0.7]].map(([u, v]) => xyz(f.pointOnSurface(u!, v!))), looks: xyz(f.normalAt(f.pointOnSurface(0.1, 0.2))), // CAD: shares of the face, spread over it
  edges: f.edges.map((e) => ({ long: e.length, on: Array.from({ length: 17 }, (_, i) => xyz(e.pointAt(i / 16))) })), // CAD: shares of the edge
}] : []));

/** A round bar along a hole's own line, to ask if there is steel in it. */
interface Pin { at: Vec3; along: Vec3; long: number; r: number }
/** Which of these have steel of the body in them. All that stand clear of each other are asked at once: one at a time, 200 holes took 34 s. */
function steelIn(body: Shape, pins: readonly Pin[]): boolean[] {
  const box = ({ at, along, long, r }: Pin) => [0, 1, 2].map((k) => { const end = at[k]! + long * along[k]!; return [Math.min(at[k]!, end) - r, Math.max(at[k]!, end) + r] as const; }), boxes = pins.map(box), out = pins.map(() => false);
  const turns: number[][] = [];
  pins.forEach((_, i) => { const free = turns.find((t) => t.every((j) => boxes[i]!.some(([lo, hi], k) => lo > boxes[j]![k]![1] || hi < boxes[j]![k]![0]))); if (free) free.push(i); else turns.push([i]); }); // CAD: low and high of a box
  for (const turn of turns) {
    const bars = makeCompound(turn.map((i) => { const { at, along, long, r } = pins[i]!; return makeCylinder(r, long, at as [number, number, number], along as [number, number, number]); })) as Shape;
    for (const piece of body.clone().intersect(bars).solids) {
      if (volumeOf(piece) < 1e-9) continue; // CAD: cubic inches, no steel
      const b = boxOf(piece), mid = [0, 2, 4].map((k) => (b[k]! + b[k + 1]!) / 2); // CAD: a box is x0 x1 y0 y1 z0 z1, and its middle
      out[turn.find((i) => boxes[i]!.every(([lo, hi], k) => mid[k]! >= lo && mid[k]! <= hi))!] = true;
    }
  }
  return out;
}

/** What to ask of the body about one hole, and what the answers make of it in words. whole: false when it can only point at the STEP file. */
interface Look { ask: Pin[]; say(steel: boolean[]): { text: string; whole: boolean } }

/** One hole held against the built solid. Nothing when its wall and its top are gone. */
function look(h: Hole, faces: readonly Round[], past: number): Look | undefined {
  const top = h.counterbore ?? h.countersink, up = (p: Vec3) => dot(add(p, h.at, -1), h.out), off = (p: Vec3) => Math.hypot(...add(add(p, h.at, -1), h.out, -up(p)));
  /** The faces round the hole's own middle line that look at it, each from its low end to its high one along the way out. */
  const about = faces.flatMap((f) => {
    const p = f.on[0]!;
    if (dot(f.looks, add(add(p, h.at, -1), h.out, -up(p))) >= 0) return [];
    const ends = f.edges.flatMap((e) => e.on).map(up);
    return [{ ...f, r: f.on.map(off), lo: Math.min(...ends), hi: Math.max(...ends) }];
  });
  const through = h.depth === "through", floor = h.depth === "through" ? -Infinity : -h.depth;
  const pipe = (d: number) => about.filter((f) => !f.cone && f.hi > floor + SAME && (through || f.lo < -SAME) && f.r.every((r) => Math.abs(r - d / 2) < SAME)); // CAD: half a diameter
  const slope = h.countersink && Math.tan((h.countersink.angle ?? COUNTERSINK.angle) * Math.PI / 360); // CAD: half the angle, in radians
  const wall = pipe(h.d), wide = h.counterbore ? pipe(h.counterbore.d) : slope ? about.filter((f) => f.cone && [1, -1].some((way) => f.on.every((p, i) => Math.abs(f.r[i]! - h.countersink!.d / 2 - way * up(p) * slope) < SAME))) : []; // CAD: half a diameter
  if (!wall.length && !wide.length) return undefined;
  const lost = { text: `${across(h.d)}, not a plain hole from a flat face: take its depth and its top from the STEP file in Exports`, whole: false }, noMore: Look = { ask: [], say: () => lost };
  if (!wall.length) return noMore;
  const ends = (fs: typeof about) => [Math.min(...fs.map((f) => f.lo)), Math.max(...fs.map((f) => f.hi))] as const, [low, high] = ends(wall);
  // A hole that goes through may have its top on the far side of its sketch. From here on, up is out of the side it goes in at.
  const [topLow, topHigh] = wide.length ? ends(wide) : [high, high], turn = wide.length && topLow + topHigh < low + high ? -1 : 1;
  const [foot, neck, seat, mouth] = turn === 1 ? [low, high, topLow, topHigh] : [-high, -low, -topHigh, -topLow], out = add([0, 0, 0], h.out, turn);
  if (wide.length && Math.abs(seat - neck) > SAME) return noMore;
  // Where the hole goes in is where its sketch lies, or a whole flat rim at another height: then what is there is what is said.
  let r = (wide.length ? top!.d : h.d) / 2, plain = true; // CAD: a radius
  if (Math.abs(mouth) > SAME) {
    const rim = (wide.length ? wide : wall).flatMap((f) => f.edges).filter((e) => e.on.every((p) => Math.abs(turn * up(p) - mouth) < SAME));
    r = rim.length ? off(rim[0]!.on[0]!) : r;
    // The rim is the end of it only if no more of a hole as wide goes on from there.
    plain = Math.abs(rim.reduce((t, e) => t + e.long, 0) - 2 * Math.PI * r) < SAME && !about.some((f) => !f.cone && Math.abs((turn === 1 ? f.lo : -f.hi) - mouth) < SAME && Math.abs(f.r[0]! - r) < SAME);
  }
  const pin = (from: number, to: number): Pin => ({ at: add(h.at, out, from), along: out, long: to - from, r: 0.49 * h.d }); // CAD: a hair under half the diameter
  return { ask: [pin(mouth + RIM, mouth + past), pin(foot + SAME, mouth + RIM), pin(foot - RIM, foot - SAME), pin(foot - past, foot)], say: ([over, inside, under, below]) => {
    // Nothing in it from end to end: it goes through, however deep its step was. Out of the wall it is in, with more of the part beyond, it goes through that wall.
    const open = !over && !inside && !below, oneWall = !open && !through && !under && wall.every((f) => f.lo === low && f.hi === high);
    if (inside || (through && !open) || (!open && !oneWall && (under !== true || Math.abs(foot - floor) > SAME)) || (!plain && (wide.length || !open))) return lost;
    const at = out.findIndex((v) => Math.abs(v) > 0.5), seen = (at === 1 ? -out[1]! : out[at]!) > 0 && !over; // CAD: the axis it runs along; the sheet looks from the front, the right and the top
    const side = [["right", "left"], ["back", "front"], ["top", "bottom"]][at]![out[at]! > 0 ? 0 : 1]!;
    return { whole: true, text: [
      `${across(h.d)} ${open ? "through" : oneWall ? "through one wall" : `x ${dimensionSize(mouth - foot)} deep`}`,
      ...(wide.length && h.counterbore ? [`counterbore ${across(h.counterbore.d)} x ${dimensionSize(mouth - seat)} deep`] : []),
      ...(wide.length && h.countersink ? [`countersink ${across(2 * r)} at ${decimal(h.countersink.angle ?? COUNTERSINK.angle)} degrees`] : []), // CAD: a diameter
      ...(seen || (open && !wide.length) ? [] : [`from the ${side}`]),
    ].join(", ") };
  } };
}

/** The holes drilled in one solid of a group, each kind once with how many, in the order they were made. */
export function holeNotes(g: readonly ShopSolid[]): string[] {
  // The solids of a group are one shape, but one may have a round opening of its sketch where another has a hole: the one with most says most.
  const each = g.map((s) => ({ s, holes: drills(s).flatMap(holesOf) })), { s, holes } = each.reduce((a, b) => (b.holes.length > a.holes.length ? b : a));
  if (!holes.length) return [];
  const body = s.shapes[0]!, faces = roundFaces(body), box = boxOf(body), past = 1 + Math.hypot(box[1] - box[0], box[3] - box[2], box[5] - box[4]); // CAD: a box is x0 x1 y0 y1 z0 z1, and an inch past it
  const looks = holes.flatMap((h) => { const l = look(h, faces, past); return l ? [{ h, l }] : []; }), steel = steelIn(body, looks.flatMap(({ l }) => l.ask));
  const found = looks.map(({ h, l }) => { const w = l.say(steel.splice(0, l.ask.length)); return { h, ...w, open: / through(?! one)/.test(w.text) }; });
  const oneLine = (a: Hole, b: Hole) => Math.abs(a.d - b.d) < SAME && Math.hypot(...cross(a.out, b.out)) < SAME && Math.hypot(...cross(a.out, add(a.at, b.at, -1))) < SAME;
  // A plain hole that a hole as wide goes right through, on the same line, is part of that one.
  const own = found.filter((a, i) => !found.some((b, j) => i !== j && b.open && oneLine(a.h, b.h) && (!a.whole || (!a.h.counterbore && !a.h.countersink && (j < i || !!(b.h.counterbore ?? b.h.countersink))))));
  const count = new Map<string, number>();
  for (const { text } of own) count.set(text, (count.get(text) ?? 0) + 1);
  return [...count].map(([text, n]) => `${n > 1 ? "Holes" : "Hole"}${g.length > 1 ? " in each" : ""}: ${times(n)}${text}.`);
}
